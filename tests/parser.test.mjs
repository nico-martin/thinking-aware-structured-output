import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AutoTokenizer, InterruptableStoppingCriteria, Tensor, TextStreamer } from '@huggingface/transformers';
import { StructuredOutputProcessor } from '@huggingface/transformers-structured-output';
import { collectCommit } from '../src/commit.ts';
import CommitStreamer from '../src/CommitStreamer.ts';
import { Game } from '../src/game.ts';
import { takeTurn } from '../src/turn.ts';

const tools = ['hover', 'taunt'].map(name => ({
  type: 'function', function: { name, description: name, parameters: {
    type: 'object', properties: name === 'hover' ? { column: { type: 'integer' } } : { message: { type: 'string' } },
  } },
}));
const models = [
  ['LFM3-1.7B-ONNX', '<think>Check the middle.</think>', '<tool_call><function=hover><parameter=column>4</parameter></function></tool_call>', '<tool_call><function=taunt><parameter=message>Nice try!</parameter></function></tool_call>', [124900]],
  ['gemma-4-E2B-it-ONNX', '<|channel>thought\nCheck the middle.<channel|>', '<|tool_call>call:hover{column:4}<tool_call|>', '<|tool_call>call:taunt{message:<|"|>Nice try!<|"|>}<tool_call|>', [1, 106, 50]],
];

for (const [id, thought, hover, taunt, modelEOS] of models) {
  test(`${id}: parser, streamer, chat roles, EOS and constraint masks`, async () => {
    const tokenizer = await AutoTokenizer.from_pretrained(`onnx-community/${id}`);
    const messages = [{ role: 'system', content: 'Play Connect Four.' }, { role: 'user', content: 'Look around.' }];
    const options = { tokenize: false, add_generation_prompt: true, enable_thinking: true, tools };
    const prefix = tokenizer.apply_chat_template(messages, options);
    const opening = thought.slice(0, thought.indexOf('Check'));
    const response = (prefix.endsWith(opening) ? thought.slice(opening.length) : thought) + hover + taunt;
    const expected = tokenizer.parse_response(response, { prefix, tools });
    assert.match(expected.reasoning_content, /Check the middle/);
    assert.deepEqual(expected.tool_calls.map(c => c.function.arguments), [{ column: 4 }, { message: 'Nice try!' }]);
    const parser = tokenizer.get_response_parser({ prefix, tools });
    const events = [...parser.initial_events];
    const streamer = new TextStreamer(tokenizer, {
      skip_special_tokens: false, callback_function: chunk => events.push(...parser.feed(chunk)),
    });
    for (const token of tokenizer.encode(response, { add_special_tokens: false })) streamer.put([[BigInt(token)]]);
    streamer.end();
    const [actual, finalEvents] = parser.finalize();
    events.push(...finalEvents);
    assert.deepEqual(actual.tool_calls.map(c => c.function.arguments), expected.tool_calls.map(c => c.function.arguments));
    assert.match(actual.reasoning_content, /Check the middle/);
    assert.ok(events.some(e => e.field === 'tool_calls' && e.type === 'region_close'));
    const followup = tokenizer.apply_chat_template([...messages, expected, ...expected.tool_calls.map(c => ({
      role: 'tool', name: c.function.name, tool_call_id: c.id, content: '{"ok":true}',
    })), { role: 'user', content: 'Make your move.' }], options);
    assert.match(followup, /"ok"/);
    assert.ok(modelEOS.includes(tokenizer.eos_token_id));
    StructuredOutputProcessor.warmup(tokenizer);
    const processor = new StructuredOutputProcessor(tokenizer, {
      type: 'json_schema', json_schema: { type: 'object', properties: { column: { enum: [2, 4] } }, required: ['column'] },
    }, { enable_thinking: true });
    const encode = text => tokenizer.encode(text, { add_special_tokens: false }).map(BigInt);
    const vocab = [...tokenizer.get_vocab().values()].reduce((largest, id) => Math.max(largest, id), 0) + 1;
    const ids = encode(prefix);
    const mask = () => processor([ids], new Tensor('float32', new Float32Array(vocab), [1, vocab])).data;
    let scores = mask();
    const toolOpener = encode(id.startsWith('LFM') ? '<tool_call>' : '<|tool_call>')[0];
    for (const token of encode(prefix.endsWith(opening) ? thought.slice(opening.length) : thought)) {
      assert.ok(Number.isFinite(scores[Number(token)]), `thinking token was masked: ${tokenizer.decode([token])}`);
      ids.push(token);
      scores = mask();
    }
    assert.equal(scores[Number(toolOpener)], -Infinity, 'tool opener after thinking must be masked');
    for (const token of encode('{"column":4}')) {
      assert.ok(Number.isFinite(scores[Number(token)]), `legal JSON token was masked: ${tokenizer.decode([token])}`);
      ids.push(token);
      scores = mask();
    }
    assert.ok(Number.isFinite(scores[tokenizer.eos_token_id]));
    const commitPrefix = tokenizer.apply_chat_template(messages, { ...options, tools: undefined });
    const commitParser = tokenizer.get_response_parser({ prefix: commitPrefix });
    const moves = [];
    const collect = collectCommit([2, 4], move => moves.push(move));
    const consume = events => events.forEach(e => {
      if (e.type === 'region_chunk' && e.field === 'content') collect(e.text);
    });
    consume(commitParser.initial_events);
    const commitStream = new CommitStreamer(tokenizer, { skip_prompt: true, skip_special_tokens: false, callback_function: chunk => consume(commitParser.feed(chunk)) });
    const answer = (commitPrefix.endsWith(opening) ? thought.slice(opening.length) : thought) + '{"column":4,"mood":"smug"}';
    commitStream.put([encode(commitPrefix)]);
    for (const token of encode(answer)) commitStream.put([[token]]);
    assert.deepEqual(moves, [{ column: 4, mood: 'smug' }], 'commit must be recognized without waiting for EOS');
    commitStream.put([[BigInt(tokenizer.eos_token_id)]]);
    commitStream.end();
    consume(commitParser.finalize()[1]);
    assert.deepEqual(moves, [{ column: 4, mood: 'smug' }]);
    let stoppedAt;
    let generations = 0;
    const answerIds = encode(answer);
    const scriptedModel = {
      generation_config: { eos_token_id: modelEOS },
      async generate({ input_ids, streamer, stopping_criteria }) {
        generations++;
        const accumulated = Array.from(input_ids.data);
        streamer.put([accumulated]);
        for (const [i, token] of [...answerIds, ...encode(' trailing text')].entries()) {
          accumulated.push(token);
          streamer.put([[token]]);
          if (stopping_criteria.some(criterion => criterion([accumulated])[0])) { stoppedAt = i + 1; break; }
        }
        streamer.end();
      },
    };
    const game = new Game();
    const usage = [];
    const played = await takeTurn({ id: id.startsWith('LFM') ? 'lfm' : 'gemma', tokenizer, model: scriptedModel }, game, {
      turn: { id: 1, side: 'X', thinking: true }, stop: new InterruptableStoppingCriteria(),
      check() {}, emit(event) { if (event.type === 'parsed') usage.push(event.usage); },
    });
    assert.deepEqual(played, { column: 4, mood: 'smug' });
    assert.equal(generations, 1, 'one request generates one move on the happy path');
    assert.equal(stoppedAt, answerIds.length, 'production generation stops at the complete choice');
    assert.deepEqual(usage.map(item => item.tokens), [answerIds.length], 'counts generated tokens without counting the prompt');
    assert.ok(Number.isFinite(usage[0].ms) && usage[0].ms >= 0);
    assert.equal(game.side, 'X', 'the worker does not place the disc');
    let attempts = 0;
    const retryEvents = [];
    const retryModel = {
      ...scriptedModel,
      async generate({ input_ids, streamer }) {
        streamer.put([Array.from(input_ids.data)]);
        const reply = ++attempts === 1
          ? (commitPrefix.endsWith(opening) ? '' : opening) + 'I am still thinking'
          : '{"column":5,"mood":"confident"}';
        for (const token of encode(reply)) streamer.put([[token]]);
        streamer.end();
      },
    };
    assert.deepEqual(await takeTurn({ id: id.startsWith('LFM') ? 'lfm' : 'gemma', tokenizer, model: retryModel }, game, {
      turn: { id: 2, side: 'X', thinking: true }, stop: new InterruptableStoppingCriteria(),
      check() {}, emit(event) { retryEvents.push(event.type); },
    }), { column: 5, mood: 'confident' });
    assert.equal(attempts, 2);
    assert.equal(retryEvents.filter(type => type === 'retry').length, 1);
    const toolReplies = [];
    const toolGame = new Game();
    toolGame.drop(4);
    let toolGenerations = 0;
    const toolModel = {
      ...scriptedModel,
      async generate({ input_ids, streamer, logits_processor }) {
        const prompt = tokenizer.decode(Array.from(input_ids.data), { skip_special_tokens: false });
        assert.equal(logits_processor, undefined, 'native tool output must not be masked');
        streamer.put([Array.from(input_ids.data)]);
        let response;
        if (toolGenerations++ === 0) {
          response = (prompt.endsWith(opening) ? thought.slice(opening.length) : thought) + hover;
        } else {
          assert.match(prompt, /"lands_on_row":2/, 'the next generation receives the hover result');
          assert.match(prompt, /hover/, 'the next generation keeps the native assistant tool call');
          response = (prompt.endsWith(opening) ? thought.slice(opening.length) : thought) + '{"column":4,"mood":"smug"}';
        }
        for (const token of encode(response)) streamer.put([[token]]);
        streamer.put([[BigInt(tokenizer.eos_token_id)]]);
        streamer.end();
      },
    };
    assert.deepEqual(await takeTurn({ id: id.startsWith('LFM') ? 'lfm' : 'gemma', tokenizer, model: toolModel }, toolGame, {
      turn: { id: 3, side: 'O', thinking: true }, stop: new InterruptableStoppingCriteria(),
      check() {}, emit(event) { if (event.type === 'tool_result') toolReplies.push(event); },
    }), { column: 4, mood: 'smug' });
    assert.equal(toolGenerations, 2);
    assert.equal(toolReplies.length, 1);
    assert.deepEqual(toolReplies[0].args, { column: 4 });
    assert.equal(JSON.parse(toolReplies[0].content).lands_on_row, 2);
    assert.equal(toolGame.landing(4), 5, 'preview leaves the current board untouched');
    if (id.startsWith('gemma')) {
      const malformedEvents = [];
      let malformedAttempts = 0;
      const malformedModel = {
        ...scriptedModel,
        async generate({ input_ids, streamer, logits_processor }) {
          const promptIds = Array.from(input_ids.data);
          streamer.put([promptIds]);
          const first = malformedAttempts++ === 0;
          const prompt = tokenizer.decode(promptIds, { skip_special_tokens: false });
          const reasoning = prompt.endsWith(opening) ? thought.slice(opening.length) : thought;
          const reply = first
            ? reasoning + '<|tool_call>call:hover{column:4,mood:confident}<tool_call|>'
            : '{"column":4,"mood":"confident"}';
          if (!first) assert.ok(logits_processor, 'malformed output retries with JSON constraints');
          for (const token of encode(reply)) streamer.put([[token]]);
          streamer.end();
        },
      };
      assert.deepEqual(await takeTurn({ id: 'gemma', tokenizer, model: malformedModel }, toolGame, {
        turn: { id: 4, side: 'O', thinking: true }, stop: new InterruptableStoppingCriteria(),
        check() {}, emit(event) { malformedEvents.push(event); },
      }), { column: 4, mood: 'confident' });
      assert.equal(malformedAttempts, 2);
      assert.match(malformedEvents.find(event => event.type === 'parsed')?.error, /could not parse region as JSON/);
      assert.equal(malformedEvents.filter(event => event.type === 'tool_result').length, 0);
    }
    const withoutTools = tokenizer.apply_chat_template([...messages, { role: 'user', content: 'Now make your move.' }],
      { ...options, tools: undefined, enable_thinking: false });
    assert.match(withoutTools, /Now make your move/);
  });
}
