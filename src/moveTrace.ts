import type { Brain } from './brains';
import type { Side } from './game';
import type { GenerationUsage, Move } from './protocol';

export interface AttemptTrace {
  thinking: boolean;
  reasoning: string;
  content: string;
  raw: string;
  parseError?: string;
  tools: { name: string; args: unknown; content: string }[];
  usage?: GenerationUsage;
}

export type PlayedMove = { side: Side } & (
  { brain: 'human'; column: number } |
  ({ brain: Brain; attempts: AttemptTrace[] } & Move)
);
