import type { AutoTokenizer } from '@huggingface/transformers';
import type { Brain, Mood } from './brains';
import type { Grid, Side } from './game';

export type Tokenizer = Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>>;
export type Parser = ReturnType<Tokenizer['get_response_parser']>;
export type Parsed = ReturnType<Parser['finalize']>[0];
export type ParserEvent = ReturnType<Parser['feed']>[number];
export interface Move { column: number; mood: Mood; warning?: string }
export interface GenerationUsage { tokens: number; ms: number }
export interface Turn {
  type: 'next_step'; id: number; brain: Brain; side: Side; grid: Grid;
  lastMove?: number; thinking: boolean; single: boolean;
}
export type Request = Turn | { type: 'check' | 'dispose'; brain: Brain }
  | { type: 'load'; brain: Brain; single: boolean; approved: boolean }
  | { type: 'abort'; id: number };
export type Reply =
  | { type: 'cache'; brain: Brain; cached: boolean; bytes?: number }
  | { type: 'progress'; brain: Brain; progress: number }
  | { type: 'ready' | 'disposed'; brain: Brain }
  | { type: 'model_error'; brain: Brain; message: string; gpu: boolean }
  | { type: 'turn_loading'; id: number }
  | { type: 'attempt'; id: number; thinking: boolean; schema: unknown }
  | { type: 'raw'; id: number; text: string }
  | { type: 'parsed'; id: number; message: Parsed; error?: string; usage: GenerationUsage }
  | { type: 'tool_result'; id: number; name: string; args: unknown; content: string }
  | { type: 'event'; id: number; event: ParserEvent }
  | { type: 'retry'; id: number }
  | { type: 'move'; id: number; move: Move; ms: number }
  | { type: 'turn_error'; id: number; message: string; gpu: boolean };
