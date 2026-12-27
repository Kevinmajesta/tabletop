import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, gameAction, gameView } from '../dist-server/minigames.js';
import { transferOwnership } from '../dist-server/members.js';

const members = ['rg', 'rp', 'bg', 'bp'];
const unchanged = max => max - 1;
const view = (game, player) => gameView(game, player, player === 'dm').sandiRegu;
const act = (game, player, type, details = {}) => gameAction(game, player, player === 'dm', {
  type: `sandi:${type}`, round: game.round, version: game.sandiRegu?.version, ...details,
}, unchanged);

function table() {
  const game = newGame('sandi', 'sandi-regu');
  assert.equal(act(game, 'dm', 'start', { players: members }), null);
  return game;
}

test('DM fills exactly four seats and the original deck has six targets per team', () => {
  const game = newGame('sandi', 'sandi-regu');
  assert.ok(act(game, 'rg', 'start', { players: members }));
  assert.ok(act(game, 'dm', 'start', { players: members.slice(0, 3) }));
  assert.ok(act(game, 'dm', 'start', { players: ['rg', 'rp', 'bg', 'rg'] }));
  assert.equal(act(game, 'dm', 'start', { players: members }), null);
  assert.deepEqual(view(game, 'dm').teams.map(({ color, guide, guesser }) => [color, guide, guesser]),
    [['red', 'rg', 'rp'], ['blue', 'bg', 'bp']]);
  const deck = game.sandiRegu.cards;
  assert.equal(deck.length, 24);
  assert.equal(new Set(deck.map(card => card.word)).size, 24);
  assert.equal(deck.filter(card => card.color === 'red').length, 6);
  assert.equal(deck.filter(card => card.color === 'blue').length, 6);
  assert.ok(act(game, 'dm', 'start', { players: members }));
});

test('each guide sees only their own targets and spectators and guessers see only revealed results', () => {
  const game = table();
  for (const player of [...members, 'dm', 'watcher']) {
    const publicState = view(game, player);
    assert.ok(publicState.cards.every(card => !Object.hasOwn(card, 'color') && card.revealed === null));
    const targets = publicState.cards.flatMap((card, index) => card.ownTarget ? [index] : []);
    const expected = game.sandiRegu.cards.flatMap((card, index) =>
      (player === 'rg' && card.color === 'red') || (player === 'bg' && card.color === 'blue') ? [index] : []);
    assert.deepEqual(targets, expected);
  }
});

test('only the active guide gives a clue and only their guesser can lock in guesses', () => {
  const game = table();
  assert.equal(view(game, 'bg').active, 'blue');
  const clue = { word: 'Langit', count: 2 };
  assert.ok(act(game, 'bp', 'clue', clue));
  assert.ok(act(game, 'rg', 'clue', clue));
  assert.ok(act(game, 'dm', 'clue', clue));
  assert.ok(act(game, 'bp', 'guess', { index: 6 }));
  assert.match(act(game, 'bg', 'clue', { word: 'BAHARI', count: 2 }), /tidak boleh sama/);
  assert.match(act(game, 'bg', 'clue', { word: 'langit malam', count: 2 }), /satu kata/);
  assert.ok(act(game, 'bg', 'clue', { ...clue, count: 4 }));
  assert.equal(act(game, 'bg', 'clue', clue), null);
  assert.ok(act(game, 'bg', 'clue', clue));
  assert.ok(act(game, 'bg', 'guess', { index: 6 }));
  assert.ok(act(game, 'rp', 'guess', { index: 6 }));
  assert.ok(act(game, 'bp', 'guess', { index: 6, version: 0 }));
  assert.equal(act(game, 'bp', 'guess', { index: 6 }), null);
  assert.equal(view(game, 'dm').cards[6].revealed, 'blue');
  assert.equal(view(game, 'bp').clue.remaining, 1);
  assert.ok(act(game, 'bp', 'guess', { index: 6 }));
  assert.equal(act(game, 'bp', 'guess', { index: 7 }), null);
  assert.equal(view(game, 'rp').active, 'red');
  assert.equal(view(game, 'rp').clue, null);
});

test('neutral and opponent cards end a turn, and an opponent reveal counts toward its victory', () => {
  const game = table();
  assert.equal(act(game, 'bg', 'clue', { word: 'Benda', count: 2 }), null);
  assert.equal(act(game, 'bp', 'guess', { index: 12 }), null);
  assert.equal(view(game, 'rp').cards[12].revealed, 'neutral');
  assert.equal(view(game, 'rp').active, 'red');
  assert.equal(act(game, 'rg', 'clue', { word: 'Tumbuhan', count: 2 }), null);
  assert.equal(act(game, 'rp', 'guess', { index: 6 }), null);
  assert.equal(view(game, 'bp').teams[1].found, 1);
  assert.equal(view(game, 'bp').active, 'blue');

  game.sandiRegu.active = 'red';
  game.sandiRegu.cards.slice(6, 11).forEach(card => { card.revealed = true; });
  assert.equal(act(game, 'rg', 'clue', { word: 'Suasana', count: 1 }), null);
  assert.equal(act(game, 'rp', 'guess', { index: 11 }), null);
  assert.equal(view(game, 'dm').winner, 'blue');
  assert.equal(game.phase, 'finished');
  assert.ok(act(game, 'bp', 'guess', { index: 3 }));
});

test('saved turns retain secret views and identity recovery preserves team roles', () => {
  const game = table();
  assert.equal(act(game, 'bg', 'clue', { word: 'Cuaca', count: 2 }), null);
  assert.equal(act(game, 'bp', 'guess', { index: 6 }), null);
  const restored = JSON.parse(JSON.stringify(game));
  assert.deepEqual(view(restored, 'bg'), view(game, 'bg'));
  transferOwnership({ minigames: [restored], members: {} }, 'bp-new', ['bp']);
  assert.deepEqual(view(restored, 'bp-new').you, { team: 'blue', role: 'guesser' });
  assert.equal(view(restored, 'bp').you, null);
  assert.equal(act(restored, 'bp-new', 'end'), null);
  assert.equal(view(restored, 'rg').active, 'red');
  assert.equal(view(restored, 'dm').history[1].playerId, 'bp-new');
  assert.ok(act(restored, 'rp', 'reset'));
  assert.equal(act(restored, 'dm', 'reset'), null);
  assert.equal(view(restored, 'dm'), undefined);
});
