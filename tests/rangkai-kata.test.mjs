import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transferOwnership } from '../dist-server/members.js';
import { gameAction, gameView, newGame } from '../dist-server/minigames.js';
import { expandRangkaiKataBoard } from '../dist-server/rangkai-kata.js';
import { boardSize, cellBonus, evaluateMove, expandLegacyCell, legacyBoardSize, startCell } from '../dist-server/rangkai-kata-board.js';

const players = ['a', 'b', 'c', 'd'];
const cell = (row, col) => expandLegacyCell(row * legacyBoardSize + col);
const empty = () => Array(boardSize ** 2).fill(null);
const tile = (id, letter) => ({ id, letter });
const random = () => 0;

function send(game, who, type, options = {}) {
  return gameAction(game, who, who === 'host', {
    type: `rangkai:${type}`, round: game.round, version: game.rangkaiKata?.version, boardSize, ...options,
  }, random);
}

function started() {
  const game = newGame('rangkai-kata', 'rangkai-kata');
  assert.equal(send(game, 'host', 'start', { players }), null);
  return game;
}

test('requires four players and projects only the requesting player’s rack', () => {
  const lobby = newGame('rangkai-kata', 'rangkai-kata');
  assert.ok(send(lobby, 'a', 'start', { players }));
  assert.ok(send(lobby, 'host', 'start', { players: ['a', 'b', 'c', 'c'] }));
  const game = started();
  assert.deepEqual(game.rangkaiKata.racks.map(rack => rack.length), [8, 8, 8, 8]);
  assert.equal(game.rangkaiKata.board.length, 529);
  assert.equal(cellBonus(1 * boardSize + 1), 'word');
  assert.equal(cellBonus((boardSize - 2) * boardSize + boardSize - 2), 'word');
  for (const [seat, player] of players.entries()) {
    const view = gameView(game, player, false).rangkaiKata;
    assert.deepEqual(view.ownRack, game.rangkaiKata.racks[seat]);
    assert.equal(view.bagCount, game.rangkaiKata.bag.length);
    assert.equal(Object.hasOwn(view, 'bag'), false);
    assert.equal(Object.hasOwn(view, 'racks'), false);
  }
  assert.deepEqual(gameView(game, 'host', true).rangkaiKata.ownRack, []);
});

test('validates the center, alignment, gaps, boundaries, ownership and connections', () => {
  const board = empty();
  const rack = [tile(1, 'A'), tile(2, 'I')];
  const attempt = (first, second, secondId = 2) =>
    evaluateMove(board, rack, [{ cell: first, tileId: 1 }, { cell: second, tileId: secondId }]);
  assert.match(attempt(0, 1).error, /tengah/);
  assert.match(attempt(startCell, startCell + 2).error, /celah/);
  assert.match(attempt(startCell, startCell + boardSize + 1).error, /baris atau kolom/);
  assert.match(attempt(startCell, startCell + 1, 1).error, /tidak tersedia/);
  assert.match(attempt(startCell, startCell + 1, 17).error, /tidak tersedia/);
  assert.match(attempt(startCell, 1.5).error, /tidak tersedia/);
  assert.match(attempt(boardSize - 1, boardSize).error, /baris atau kolom/);
  assert.equal(attempt(startCell, startCell + 1).points, 2);
  board[startCell] = 'A';
  assert.match(attempt(0, 1).error, /Sambungkan/);
  assert.match(attempt(startCell, startCell + 1).error, /tidak tersedia/);
});

test('scores LARIK as 10 and counts every newly formed cross word without reusing bonus cells', () => {
  const board = empty();
  [...'RUMAH'].forEach((letter, col) => { board[cell(6, 4 + col)] = letter; });
  const rack = [tile(1, 'L'), tile(2, 'A'), tile(3, 'I'), tile(4, 'K')];
  const placements = [4, 5, 7, 8].map((row, index) => ({ cell: cell(row, 4), tileId: index + 1 }));
  const move = evaluateMove(board, rack, placements);
  assert.deepEqual(move.words.map(({ word, letters, wordBonus, points }) => [word, letters, wordBonus, points]), [['LARIK', 7, 3, 10]]);

  const crossing = empty();
  crossing[cell(3, 4)] = 'A';
  crossing[cell(4, 3)] = 'K';
  assert.deepEqual(evaluateMove(crossing, rack, [{ cell: cell(4, 4), tileId: 1 }]).words
    .map(({ word, points }) => [word, points]).sort(), [['AL', 6], ['KL', 7]]);
  crossing[cell(4, 4)] = 'L';
  const extension = evaluateMove(crossing, rack, [{ cell: cell(4, 5), tileId: 1 }]);
  assert.equal(extension.words[0].wordBonus, 0);
});

test('DM can reject and restore a draft or accept a word without a dictionary', () => {
  const game = started();
  game.rangkaiKata.racks[0] = [tile(500, 'X'), tile(501, 'Z')];
  const placements = [{ cell: startCell, tileId: 500 }, { cell: startCell + 1, tileId: 501 }];
  assert.ok(send(game, 'b', 'play', { placements }));
  assert.equal(send(game, 'a', 'play', { placements }), null);
  assert.equal(game.turn, 0);
  assert.equal(game.scores.a, 0);
  assert.deepEqual(gameView(game, 'host', true).rangkaiKata.review, {
    words: ['XZ'], points: 15, letters: [{ cell: startCell, letter: 'X' }, { cell: startCell + 1, letter: 'Z' }],
  });
  assert.ok(send(game, 'a', 'judge', { accepted: true }));
  assert.ok(send(game, 'a', 'pass'));
  const saved = JSON.parse(JSON.stringify(game));
  assert.equal(send(saved, 'host', 'judge', { accepted: false }), null);
  assert.equal(saved.turn, 0);
  assert.equal(saved.rangkaiKata.scoreless, 0);
  assert.deepEqual(gameView(saved, 'a', false).rangkaiKata.rejectedDraft, placements);
  assert.equal(gameView(saved, 'b', false).rangkaiKata.rejectedDraft, undefined);
  assert.equal(send(saved, 'a', 'play', { placements }), null);
  assert.ok(send(saved, 'host', 'judge', { accepted: true, version: 1 }));
  assert.equal(send(saved, 'host', 'judge', { accepted: true }), null);
  assert.equal(saved.scores.a, 15);
  assert.equal(saved.rangkaiKata.board[startCell + 1], 'Z');
  assert.equal(saved.turn, 1);
  assert.equal(saved.rangkaiKata.history[0].words[0], 'XZ');
});

test('exchange draws from the bag before returning the selected tiles and counts as scoreless', () => {
  const game = started();
  const before = game.rangkaiKata.racks[0].map(tile => tile.id);
  const count = game.rangkaiKata.bag.length;
  assert.ok(send(game, 'a', 'exchange', { tileIds: [before[0], before[0]] }));
  assert.equal(send(game, 'a', 'exchange', { tileIds: [before[0]] }), null);
  assert.equal(game.rangkaiKata.bag.length, count);
  assert.equal(game.rangkaiKata.racks[0].length, 8);
  assert.ok(!game.rangkaiKata.racks[0].some(tile => tile.id === before[0]));
  assert.equal(game.rangkaiKata.scoreless, 1);
  assert.equal(game.turn, 1);
});

test('ends with an empty bag and rack or eight scoreless turns, deducting tiles and allowing ties', () => {
  const game = started();
  game.rangkaiKata.racks = [[tile(500, 'A'), tile(501, 'I')], [tile(502, 'Z')], [tile(503, 'A')], [tile(504, 'T')]];
  game.rangkaiKata.bag = [];
  assert.equal(send(game, 'a', 'play', { placements: [{ cell: startCell, tileId: 500 }, { cell: startCell + 1, tileId: 501 }] }), null);
  assert.equal(game.phase, 'open');
  assert.equal(send(game, 'host', 'judge', { accepted: true }), null);
  assert.equal(game.phase, 'finished');
  assert.equal(game.rangkaiKata.result.reason, 'empty');
  assert.deepEqual(game.rangkaiKata.result.standings.map(entry => entry.total), [2, -1, -1, -7]);

  const stalled = started();
  stalled.rangkaiKata.racks = players.map((_, id) => [tile(id, 'A')]);
  for (let i = 0; i < 8; i++) assert.equal(send(stalled, players[i % 4], 'pass'), null);
  assert.equal(stalled.rangkaiKata.result.reason, 'stalled');
  assert.deepEqual(stalled.rangkaiKata.result.winners, [0, 1, 2, 3]);
  assert.equal(stalled.result, 'Seri.');
});

test('identity recovery keeps the seat, score, rack and DM review in progress', () => {
  const game = started();
  game.scores.a = 20;
  const rack = game.rangkaiKata.racks[0];
  const placements = [{ cell: startCell, tileId: rack[0].id }, { cell: startCell + 1, tileId: rack[1].id }];
  assert.equal(send(game, 'a', 'play', { placements }), null);
  const points = game.rangkaiKata.review.points;
  transferOwnership({ members: {}, minigames: [game] }, 'new-a', ['a']);
  assert.equal(game.players[0], 'new-a');
  assert.equal(game.scores['new-a'], 20);
  assert.deepEqual(gameView(game, 'new-a', false).rangkaiKata.ownRack, rack);
  assert.deepEqual(gameView(game, 'a', false).rangkaiKata.ownRack, []);
  assert.equal(send(game, 'host', 'judge', { accepted: true }), null);
  assert.equal(game.scores['new-a'], 20 + points);
});

test('expands a saved 13×13 game around the original center without losing its DM review', () => {
  const game = started();
  const oldCenter = 6 * legacyBoardSize + 6;
  const state = game.rangkaiKata;
  state.board = Array(legacyBoardSize ** 2).fill(null);
  state.board[oldCenter] = 'A';
  state.racks[0] = [tile(777, 'I')];
  state.review = { placements: [{ cell: oldCenter + 1, tileId: 777 }], words: ['AI'], points: 2 };
  state.rejected = [{ cell: oldCenter - 1, tileId: 777 }];
  state.history = [{ seat: 1, kind: 'play', words: ['AA'], points: 2, cells: [oldCenter] }];
  const snapshot = JSON.parse(JSON.stringify(game));

  assert.equal(expandRangkaiKataBoard(snapshot), true);
  assert.equal(expandRangkaiKataBoard(snapshot), false);
  assert.equal(snapshot.rangkaiKata.board.length, 529);
  assert.equal(snapshot.rangkaiKata.board[startCell], 'A');
  assert.equal(snapshot.rangkaiKata.version, 1);
  assert.deepEqual(snapshot.rangkaiKata.history[0].cells, [startCell]);
  assert.deepEqual(gameView(snapshot, 'a', false).rangkaiKata.rejectedDraft, [{ cell: startCell - 1, tileId: 777 }]);
  assert.deepEqual(gameView(snapshot, 'host', true).rangkaiKata.review.letters, [{ cell: startCell + 1, letter: 'I' }]);
  assert.equal(send(snapshot, 'host', 'judge', { accepted: true }), null);
  assert.equal(snapshot.rangkaiKata.board[startCell + 1], 'I');
  assert.equal(snapshot.scores.a, 2);
});

test('an older client cannot submit cell coordinates after the board expands', () => {
  const game = started();
  assert.match(send(game, 'a', 'play', { boardSize: legacyBoardSize, placements: [] }), /Muat ulang/);
});
