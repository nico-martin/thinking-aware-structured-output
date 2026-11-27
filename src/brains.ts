import type { Side } from './game';

export const BRAINS = {
  lfm: { name: 'LFM3', repo: 'onnx-community/LFM3-1.7B-ONNX', detail: 'The cheeky tactician', look: 'glasses', sampling: { do_sample: true, temperature: 0.1, top_k: 50, repetition_penalty: 1.1 } },
  gemma: { name: 'Gemma 4', repo: 'onnx-community/gemma-4-E2B-it-ONNX', detail: 'The polite strategist', look: 'gem',  sampling: { do_sample: false } },
} as const;
export type Brain = keyof typeof BRAINS;
export type Seat = Brain | 'human';
export type ModelStatus =
  | { state: 'checking' | 'ready' }
  | { state: 'missing'; bytes?: number }
  | { state: 'loading'; progress?: number };
export const seatName = (seat: Seat) => seat === 'human' ? 'You' : BRAINS[seat].name;
export const sideName = (side: Side) => side === 'X' ? 'Sunrise' : 'Dusk';
export const MOODS = ['confident', 'smug', 'nervous', 'panicking'] as const;
export type Mood = typeof MOODS[number];
