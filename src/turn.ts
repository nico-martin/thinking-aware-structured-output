import { InterruptableStoppingCriteria } from '@huggingface/transformers';
import type { AutoModelForCausalLM, Gemma4ForConditionalGeneration } from '@huggingface/transformers';
import { StructuredOutputProcessor } from '@huggingface/transformers-structured-output';
import type { ResponseFormat } from '@huggingface/transformers-structured-output';
import { BRAINS, MOODS } from './brains';
import type { Brain } from './brains';
import { describeBoard } from './boardPrompt';
import CommitStreamer from './CommitStreamer';
import { collectCommit, readMove } from './commit';
import { hover } from './game';
import type { Game } from './game';
import type { Move, Reply, Tokenizer, Turn } from './protocol';

type Message = Parameters<Tokenizer['apply_chat_template']>[0][number];
const tools = [{
  type: 'function',
  function: {
    name: 'hover',
    description: 'Preview a column for your next disc without playing it.',
    parameters: { type: 'object', properties: { column: { type: 'integer', minimum: 1, maximum: 7 } }, required: ['column'] },
  },
}];
const maxToolRounds = 3;
export interface Player {
  id: Brain; tokenizer: Tokenizer;
  model: Awaited<ReturnType<typeof AutoModelForCausalLM.from_pretrained>> | Awaited<ReturnType<typeof Gemma4ForConditionalGeneration.from_pretrained>>;
}
type TurnReply = Extract<Reply, { id: number }>;
interface Context {
  turn: Turn; stop: InterruptableStoppingCriteria; emit: (event: TurnReply) => void;
  check: () => void;
}

const system = (id: Brain) => [
  'Play Connect Four. Use the game-engine facts as given. A landing row is where your next disc would land. The last move is already on the board.',
  'Take an immediate win. Otherwise follow the engine’s urgent blocking advice when a block exists. Avoid moves that give the opponent a win on their very next turn if you can.',
  'Use the board to compare future lines. Prefer the center among equally good moves.',
  'If hover is available and you need to inspect a candidate, call it with the column. Use the result to decide; do not call tools once you have enough information.',
  'Finish by returning only a JSON move with an integer column and a mood (confident, smug, nervous, or panicking).',
  'When thinking is enabled, give one short sentence about the deciding factor, then return the move JSON. Do not restate the board, reconstruct past moves, or list columns with the same outcome.',
].join(' ');
function schemaFor(columns: number[]): ResponseFormat {
  return { type: 'json_schema', json_schema: { type: 'object', properties: {
    column: { enum: columns }, mood: { enum: [...MOODS] },
  }, required: ['column', 'mood'], additionalProperties: false } };
}
export async function generate(player: Player, messages: Message[], ctx: Context, thinking: boolean, columns: number[], allowTools: boolean) {
  const { tokenizer, model } = player;
  const { id } = ctx.turn;
  const opts = {
    add_generation_prompt: true,
    enable_thinking: thinking,
    tools: allowTools || messages.some(message => message.role === 'tool') ? tools : undefined,
  };
  const prefix = tokenizer.apply_chat_template(messages, { ...opts, tokenize: false });
  const inputs = tokenizer(prefix, { add_special_tokens: false });
  const parser = tokenizer.get_response_parser({ prefix, tools: opts.tools });
  const done = new InterruptableStoppingCriteria();
  let parseError: string | undefined;
  function parse<T>(read: () => T): T | undefined {
    if (parseError) return;
    try {
      return read();
    } catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith('json parser could not parse region as JSON.')) throw error;
      parseError = error.message;
      done.interrupt();
    }
  }
  let accepted: Move | null = null;
  const collect = collectCommit(columns, move => { accepted = move; done.interrupt(); });
  const events = (list: typeof parser.initial_events) => list.forEach(event => {
    ctx.emit({ type: 'event', id, event });
    if (event.type === 'region_chunk' && event.field === 'content') collect(event.text);
  });
  // The JSON constraint masks native tool delimiters, so use it only for the final-answer path.
  const schema = allowTools ? undefined : schemaFor(columns);
  const logits_processor = schema && new StructuredOutputProcessor(tokenizer, schema, { enable_thinking: thinking });
  ctx.emit({ type: 'attempt', id, thinking, schema });
  events(parser.initial_events);
  let tokens = 0;
  const streamer = new CommitStreamer(tokenizer, {
    skip_prompt: true,
    skip_special_tokens: false,
    token_callback_function: batch => { tokens += batch.length; },
    callback_function: text => {
      ctx.emit({ type: 'raw', id, text });
      const chunks = parse(() => parser.feed(text));
      if (chunks) events(chunks);
    },
  });
  const eos = model.generation_config?.eos_token_id;
  const eos_token_id = [...new Set([tokenizer.eos_token_id, ...[eos].flat().filter((id): id is number => typeof id === 'number')])];
  const start = performance.now();
  await model.generate({ ...inputs, ...BRAINS[player.id].sampling, eos_token_id, streamer, logits_processor, stopping_criteria: [ctx.stop, done], max_new_tokens: thinking ? 5_000 : 72 });
  const ms = performance.now() - start;
  ctx.check();
  const [message, finalEvents]: ReturnType<typeof parser.finalize> =
    parse(() => parser.finalize()) ?? [{ role: 'assistant', content: '' }, []];
  events(finalEvents);
  ctx.emit({ type: 'parsed', id, message, error: parseError, usage: { tokens, ms } });
  return { message, move: parseError ? null : accepted ?? readMove(message.content, columns) };
}

function runTool(game: Game, name: string, args: unknown) {
  if (name !== 'hover') return { error: `Unknown tool: ${name}` };
  if (typeof args !== 'object' || args === null || !('column' in args) || typeof args.column !== 'number') {
    return { error: 'Provide an integer column from 1 to 7.' };
  }
  return hover(game, game.side, args.column);
}

export async function takeTurn(player: Player, game: Game, ctx: Context): Promise<Move> {
  const { id, thinking } = ctx.turn;
  const messages: Message[] = [{ role: 'system', content: system(player.id) }, { role: 'user', content: describeBoard(game, ctx.turn.lastMove) }];
  const columns = game.openColumns();
  if (!columns.length || game.winner()) throw new Error('This match has already ended.');
  let rounds = 0;
  let toolCalls: NonNullable<Awaited<ReturnType<typeof generate>>['message']['tool_calls']> | null = null;
  let move: Move | null = null;
  for (; toolCalls === null || toolCalls.length > 0;) {
    ctx.check();
    const allowTools = rounds < maxToolRounds;
    const { message, move: choice } = await generate(player, messages, ctx, thinking, columns, allowTools);
    messages.push({ ...message, role: 'assistant' });
    toolCalls = allowTools ? message.tool_calls ?? [] : [];
    for (const call of toolCalls) {
      const { name, arguments: args } = call.function;
      const content = JSON.stringify(runTool(game, name, args));
      messages.push({ role: 'tool', name, tool_call_id: call.id, content });
      ctx.emit({ type: 'tool_result', id, name, args, content });
    }
    move = choice;
    rounds++;
  }
  if (!move) {
    ctx.emit({ type: 'retry', id });
    // The assistant's incomplete final answer is not part of the retry prompt.
    messages.pop();
    ({ move } = await generate(player, messages, ctx, false, columns, false));
  }
  if (move) return move;
  console.error('Invalid constrained move.', { brain: player.id, columns });
  return { column: columns[Math.floor(Math.random() * columns.length)], mood: 'nervous', warning: 'Constraint failed. Used a legal fallback.' };
}
