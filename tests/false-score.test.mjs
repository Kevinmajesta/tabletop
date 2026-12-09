import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newScorePuzzle, scoreAudio, scoreView } from '../dist-server/false-score.js';
import { gameAction, gameView, newGame } from '../dist-server/minigames.js';

test('tiga ronde memiliki dua jalur, delapan posisi per jalur, dan 5–7 koreksi nyata', () => {
  for (let round = 0; round < 3; round++) {
    const puzzle = newScorePuzzle(round);
    const dm = scoreView(puzzle, true);
    assert.equal(puzzle.mistakes, 5 + round);
    assert.equal(dm.corrections.length, puzzle.mistakes);
    assert.deepEqual(puzzle.draft.map(track => track.length), [8, 8]);
    assert.ok(dm.corrections.some(({ note }) => note.pitch === null));
    const publicBoard = scoreView(puzzle, false);
    for (const key of ['answer', 'original', 'corrections']) assert.equal(Object.hasOwn(publicBoard, key), false);
  }
});

test('audio rekaman dan draft berbeda, dapat diputar sendiri per jalur dan birama', () => {
  const puzzle = newScorePuzzle(0);
  const reference = scoreAudio(puzzle, 'reference', -1, -1);
  const draft = scoreAudio(puzzle, 'draft', -1, -1);
  assert.equal(reference.toString('ascii', 0, 4), 'RIFF');
  assert.equal(reference.readUInt32LE(40), reference.length - 44);
  assert.equal(reference.length, draft.length);
  assert.notDeepEqual(reference, draft);
  const solo = scoreAudio(puzzle, 'reference', 1, 0);
  assert.ok(solo.length < reference.length);
  assert.notDeepEqual(solo, scoreAudio(puzzle, 'reference', 0, 0));
  assert.notDeepEqual(solo, scoreAudio(puzzle, 'reference', 1, 1));
  for (const args of [['answer', 0, 0], ['draft', 2, 0], ['draft', 0, 4], ['draft', 0, 0.5]]) assert.equal(scoreAudio(puzzle, ...args), undefined);
});

test('edit bersama, pemeriksaan kedaluwarsa ditolak, koreksi sulit harus persis, dan reset mengganti ronde', () => {
  const game = newGame('score', 'falsescore');
  const act = (type, fields = {}, actor = 'p1') => gameAction(game, actor, actor === 'dm', { type, round: game.round, ...fields });
  assert.ok(act('start'));
  assert.equal(act('start', {}, 'dm'), null);
  assert.ok(act('score:set', { lane: 0, slot: 0, field: 'pitch', value: 99 }));
  assert.ok(act('score:set', { round: 0, lane: 0, slot: 0, field: 'pitch', value: 1 }));
  assert.equal(act('score:set', { lane: 0, slot: 0, field: 'pitch', value: 3 }), null);
  assert.equal(act('score:set', { lane: 0, slot: 1, field: 'pitch', value: 2 }, 'p2'), null);
  assert.deepEqual(gameView(game, 'p2', false).scorePuzzle.draft[0].slice(0, 2).map(note => note.pitch), [3, 2]);
  assert.ok(act('score:check', { revision: 1 }));
  assert.equal(act('score:check', { revision: 2 }), null);
  assert.equal(act('score:check', { revision: 2 }), null);
  assert.deepEqual(game.scorePuzzle.checked, { revision: 2, corrected: 1, extra: 1 });
  assert.equal(game.scorePuzzle.attempts, 1);
  assert.equal(act('score:restore', { lane: 0, slot: 0 }), null);
  for (const { lane, slot, note } of gameView(game, 'dm', true).scorePuzzle.corrections) {
    assert.equal(act('score:set', { lane, slot, field: 'pitch', value: note.pitch }), null);
    if (note.pitch !== null) assert.equal(act('score:set', { lane, slot, field: 'length', value: note.length }), null);
  }
  assert.equal(game.phase, 'open');
  assert.equal(act('score:check', { revision: game.scorePuzzle.revision }), null);
  assert.equal(game.phase, 'finished');
  assert.equal(gameView(game, 'p1', false).scorePuzzle.corrections, undefined);
  assert.ok(act('score:restore', { lane: 0, slot: 0 }));
  assert.equal(act('reset', {}, 'dm'), null);
  assert.equal(act('start', {}, 'dm'), null);
  assert.equal(game.scorePuzzle.mistakes, 6);
});
