import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, gameAction, gameView } from '../dist-server/minigames.js';

const act = (g, id, type, data = {}, dm = false, rnd = () => 0) => gameAction(g, id, dm, { type, ...data }, rnd);

test('Crossword: crossword:letter syncs cell letters in realtime across players and auto-solves valid words', () => {
  const g = newGame('cw', 'crossword');
  assert.equal(act(g, 'gm', 'start', {}, true), null);
  assert.equal(g.phase, 'open');

  // 1M entry has cells [0, 1, 2, 3, 4] and answer RUMAH
  // Player A types 'R' in cell 0
  assert.equal(act(g, 'playerA', 'crossword:letter', { cell: 0, letter: 'r' }), null);

  // Player B immediately sees 'R' in cell 0
  const viewB = gameView(g, 'playerB', false);
  assert.equal(viewB.crosswordLetters[0], 'R');
  assert.equal(viewB.crosswordLetters[1], '');

  // Player B types 'U', 'M', 'A', 'H'
  act(g, 'playerB', 'crossword:letter', { cell: 1, letter: 'U' });
  act(g, 'playerB', 'crossword:letter', { cell: 2, letter: 'M' });
  act(g, 'playerB', 'crossword:letter', { cell: 3, letter: 'A' });
  act(g, 'playerB', 'crossword:letter', { cell: 4, letter: 'H' });

  // Word 1M auto-solves upon completion of correct letters
  assert.ok(g.crosswordSolved.includes('1M'));
  const viewA = gameView(g, 'playerA', false);
  assert.equal(viewA.crosswordLetters.slice(0, 5).join(''), 'RUMAH');
});
