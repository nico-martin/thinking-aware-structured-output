import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectCommit, readMove } from '../src/commit';
import { Game } from '../src/game';
import type { Move } from '../src/protocol';

test('only a complete, legal choice is accepted, and only once', () => {
  const moves: Move[] = [];
  const collect = collectCommit([2, 4], move => moves.push(move));
  collect('{"column":');
  collect('4,"mood":"smug"');
  assert.deepEqual(moves, []);
  collect('}<turn|>');
  collect('{"column":2,"mood":"confident"}');
  assert.deepEqual(moves, [{ column: 4, mood: 'smug' }]);
});

test('invalid choices cannot create a disc', () => {
  for (const text of ['{"column":1,"mood":"smug"}', '{"column":"4","mood":"smug"}',
    '{"column":4,"mood":"other"}', '{"column":4,"mood":"smug","extra":true}']) {
    assert.equal(readMove(text, [2, 4]), null);
  }
});

test('each accepted move advances exactly one seat and uses the latest board', () => {
  const game = new Game();
  for (const side of ['X', 'O', 'X', 'O', 'X', 'O']) {
    const move = readMove('{"column":4,"mood":"confident"}', game.openColumns());
    assert.equal(game.side, side);
    assert.ok(move && game.drop(move.column));
  }
  assert.equal(readMove('{"column":4,"mood":"confident"}', game.openColumns()), null);
  assert.equal(game.side, 'X');
  assert.deepEqual(game.grid.map(row => row[3]), ['O', 'X', 'O', 'X', 'O', 'X']);
});
