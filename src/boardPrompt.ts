import { hover, other, winningColumns } from './game';
import type { Game } from './game';

const list = (columns: number[]) => columns.length ? columns.join(', ') : 'none';

export function describeBoard(game: Game, lastMove?: number) {
  const side = game.side;
  const previews = game.openColumns().flatMap(column => {
    const preview = hover(game, side, column);
    return 'error' in preview ? [] : [{ column, ...preview }];
  });
  const wins = previews.filter(p => p.wins_immediately).map(p => p.column);
  const blocks = previews.filter(p => !p.wins_immediately && p.opponent_can_win_next_in.length === 0).map(p => p.column);
  const threats = wins.length === 0 ? winningColumns(game, other(side)) : [];
  const urgent = wins.length === 0 && threats.length > 0
    ? `Urgent: the opponent can win next in ${threats.length === 1 ? 'column' : 'columns'} ${list(threats)}. ${
      blocks.length > 0
        ? `To survive this turn, play ${blocks.length === 1 ? 'column' : 'one of these columns:'} ${list(blocks)}.`
        : 'No legal move prevents every immediate win.'
    }`
    : undefined;
  return [
    `You are ${side}; the opponent is ${other(side)}. The board has six rows and seven columns. Row 1 is the bottom; a dot is empty.`,
    ...(urgent ? [urgent] : []),
    '       1 2 3 4 5 6 7',
    ...game.grid.map((row, index) => `Row ${6 - index}: ${row.map(cell => cell ?? '.').join(' ')}`),
    ...(lastMove ? [`Opponent's last move: column ${lastMove}`] : []),
    'Game-engine facts for this turn:',
    `Legal columns: ${list(game.openColumns())}. Your immediate winning columns: ${list(wins)}.`,
    ...previews.map(p => `Column ${p.column} lands on row ${p.lands_on_row}; ${
      p.wins_immediately ? 'wins now (game ends)' : `opponent winning replies: ${list(p.opponent_can_win_next_in)}`
    }.`),
    'Choose your move and return its JSON.',
  ].join('\n');
}
