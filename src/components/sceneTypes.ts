import type { Mood, Seat } from '../brains';
import type { Cell, Game, Side } from '../game';

export interface CloudState {
  side: Side; seat: Seat; active: boolean; thinking: boolean;
  mood?: Mood; winner?: Side; danger: boolean; busy: boolean; loading?: number; gust?: number;
}
export interface SceneProps {
  game: Game; clouds: CloudState[]; canDrop: boolean; onDrop: (column: number) => void;
  winner?: { side: Side; cells: Cell[] } | null; legal: boolean; reduced: boolean;
  speed: number; aim?: { side: Side; column: number }; drop?: { row: number; column: number; key: number }; onFallback: () => void;
  onCloudAnchor: (side: Side, x: number, y: number) => void;
}
export const DISC = { X: '#ffc266', O: '#a6b6fb' };
