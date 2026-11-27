import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeBoard } from '../src/boardPrompt';
import { readMove } from '../src/commit';
import { Game } from '../src/game';
import type { Side } from '../src/game';

test('the screenshot position exposes the diagonal win and the gravity trap', () => {
  const game = new Game(['.O.....', '.X.....', '.X.....', 'OXO....', 'OOXXX..', 'OXOXO..']
    .map(row => Array.from(row, cell => cell === '.' ? null : cell as Side)));
  const before = game.clone();
  const prompt = describeBoard(game);
  assert.match(prompt, /Legal columns: 1, 3, 4, 5, 6, 7\. Your immediate winning columns: 1\./);
  assert.match(prompt, /Column 1 lands on row 4; wins now/);
  assert.match(prompt, /Column 6 lands on row 1; opponent winning replies: 1/);
  assert.equal(readMove('{"column":6,"mood":"confident"}', game.openColumns())?.column, 6, 'advice does not disallow a legal move');
  assert.deepEqual(game.grid, before.grid);
  assert.equal(game.side, before.side);
});

test('three stacked discs flag the only block even when the opponent also has a stack', () => {
  const game = new Game();
  for (const column of [4, 7, 4, 7, 4]) assert.ok(game.drop(column));
  assert.match(describeBoard(game, 4), /Urgent: the opponent can win next in column 4\. To survive this turn, play column 4\./);
  assert.ok(game.drop(7));
  assert.ok(game.drop(4));
  assert.equal(game.winner()?.side, 'X');
});
