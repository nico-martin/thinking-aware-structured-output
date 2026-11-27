import { MOODS } from './brains';
import type { Mood } from './brains';
import type { Move } from './protocol';

export function readMove(content: unknown, columns: readonly number[]): Move | null {
  if (typeof content !== 'string') return null;
  try {
    const value = JSON.parse(content) as Partial<Move> | null;
    if (!value || typeof value.column !== 'number' || !columns.includes(value.column)
      || !MOODS.includes(value.mood as Mood) || Object.keys(value).length !== 2) return null;
    return { column: value.column, mood: value.mood as Mood };
  } catch { return null; }
}

/** Only observe parsed Commit content, never raw output, thinking, or tool arguments. */
export function collectCommit(columns: readonly number[], onMove: (move: Move) => void) {
  let text = '';
  let accepted: Move | null = null;
  return (chunk: string) => {
    if (accepted) return;
    text += chunk;
    if (!text.includes('}')) return;
    // The schema is a flat object with an integer and an enum string. A streamer
    // may deliver the closing brace and a trailing turn marker in one chunk.
    accepted = readMove(text.slice(0, text.indexOf('}') + 1), columns);
    if (accepted) onMove(accepted);
  };
}
