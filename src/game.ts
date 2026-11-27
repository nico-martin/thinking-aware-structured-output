export type Side = 'X' | 'O';
export type Cell = [row: number, column: number];
export type Grid = (Side | null)[][];
export const COLUMNS = [1, 2, 3, 4, 5, 6, 7];
const directions = [[1, 0], [0, 1], [1, 1], [1, -1]];
export const other = (side: Side): Side => side === 'X' ? 'O' : 'X';

export class Game {
  constructor(public grid: Grid = Array.from({ length: 6 }, () => Array<Side | null>(7).fill(null)), public side: Side = 'X') {}
  clone() { return new Game(this.grid.map(row => [...row]), this.side); }
  landing(column: number) {
    if (!COLUMNS.includes(column)) return null;
    const index = this.grid.findLastIndex(row => row[column - 1] === null);
    return index === -1 ? null : index + 1;
  }
  drop(column: number): Cell | null {
    const row = this.landing(column);
    if (row === null || this.winner()) return null;
    this.grid[row - 1][column - 1] = this.side;
    this.side = other(this.side);
    return [row, column];
  }
  openColumns() { return COLUMNS.filter(column => this.landing(column) !== null); }
  winner(): { side: Side; cells: Cell[] } | null {
    for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
      const side = this.grid[r][c];
      if (!side) continue;
      for (const [dr, dc] of directions) {
        const cells = Array.from({ length: 4 }, (_, i): Cell => [r + dr * i + 1, c + dc * i + 1]);
        if (cells.every(([row, col]) => this.grid[row - 1]?.[col - 1] === side)) return { side, cells };
      }
    }
    return null;
  }
  isDraw() { return this.openColumns().length === 0 && !this.winner(); }
}

export function longestLine(game: Game, side: Side) {
  let longest = 0;
  game.grid.forEach((row, r) => row.forEach((cell, c) => {
    if (cell !== side) return;
    for (const [dr, dc] of directions) {
      let n = 1;
      while (game.grid[r + dr * n]?.[c + dc * n] === side) n++;
      longest = Math.max(n, longest);
    }
  }));
  return longest;
}
export function winningColumns(game: Game, side: Side) {
  return game.openColumns().filter(column => {
    const next = game.clone();
    next.side = side;
    return next.drop(column) !== null && next.winner()?.side === side;
  });
}
export function analyse(game: Game, side: Side) {
  return { you_can_win_in: winningColumns(game, side), opponent_can_win_in: winningColumns(game, other(side)) };
}
export function hover(game: Game, side: Side, column: number) {
  if (!COLUMNS.includes(column)) return { error: 'Column must be an integer from 1 to 7.' };
  const next = game.clone();
  next.side = side;
  const cell = next.drop(column);
  if (!cell) return { error: `Column ${column} is full.` };
  return {
    lands_on_row: 7 - cell[0],
    wins_immediately: next.winner()?.side === side,
    your_longest_line: longestLine(next, side),
    opponent_can_win_next_in: winningColumns(next, other(side)),
  };
}
