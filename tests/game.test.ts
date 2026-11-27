import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Game, analyse, hover } from '../src/game';
import type { Grid, Side } from '../src/game';

for (const [row, col, dr, dc] of [[6, 1, 0, 1], [3, 1, 1, 0], [3, 1, 1, 1], [3, 4, 1, -1]]) {
  test(`winning line ${dr},${dc}`, () => {
    const game = new Game();
    for (let i = 0; i < 4; i++) game.grid[row + dr * i - 1][col + dc * i - 1] = 'X';
    assert.equal(game.winner()?.side, 'X');
    assert.equal(game.winner()?.cells.length, 4);
  });
}
test('draw and full columns', () => {
  const game = new Game(['XXOOXXO','OOXXOOX','XXOOXXO','OOXXOOX','XXOOXXO','OOXXOOX'].map(row => row.split('')) as Grid);
  assert.equal(game.isDraw(), true);
  assert.equal(game.drop(1), null);
  assert.deepEqual(game.openColumns(), []);
  assert.deepEqual(hover(game, 'X', 1), { error: 'Column 1 is full.' });
});
test('hover and peek threats do not mutate the board', () => {
  const game = new Game();
  for (const col of [1, 7, 2, 7, 3, 7]) assert.ok(game.drop(col));
  assert.deepEqual(analyse(game, 'X'), { you_can_win_in: [4], opponent_can_win_in: [7] });
  assert.deepEqual(hover(game, 'X', 4), { lands_on_row: 1, wins_immediately: true, your_longest_line: 4, opponent_can_win_next_in: [] });
  assert.deepEqual(hover(game, 'X', 5), { lands_on_row: 1, wins_immediately: false, your_longest_line: 3, opponent_can_win_next_in: [7] });
  assert.equal(game.grid[5][3], null);
  assert.equal(game.side satisfies Side, 'X');
});
