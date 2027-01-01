import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, gameAction } from '../dist-server/minigames.js';
import { linkedGameView, removeMinigameTokens, resolveMinigame, setCoopLink } from '../dist-server/minigame-links.js';

test('linked entrances share one puzzle while retaining private team views and independent unlinked games', () => {
  let games = ['a', 'b', 'c'].map(id => newGame(id, 'cooprooms'));
  games = setCoopLink(games, 'b', 'a').games;
  const root = resolveMinigame(games, 'a');
  assert.equal(resolveMinigame(games, 'b'), root);
  assert.notEqual(resolveMinigame(games, 'c'), root);
  assert.equal(gameAction(root, 'dm', true, { type: 'coop:assign', teams: [['p1','p2'],['p3','p4']] }), null);
  assert.equal(gameAction(root, 'dm', true, { type: 'start' }), null);
  const view = (token, player) => linkedGameView(games, games.find(g => g.tokenId === token), player, false);
  const chairs = view('b', 'p1'), cipher = view('a', 'p3');
  assert.equal(chairs.tokenId, 'b'); assert.equal(chairs.sessionTokenId, 'a'); assert.equal(chairs.linkedTokenCount, 2);
  assert.equal(chairs.coop.room, 'chairs'); assert.ok(chairs.coop.wordSearch); assert.equal(chairs.coop.cipher, undefined);
  assert.equal(cipher.coop.room, 'cipher'); assert.equal(cipher.coop.wordSearch, undefined);
  assert.equal(chairs.coop.wordSearch.solutions, undefined);
  assert.equal(view('c', 'p1').phase, 'waiting');
  assert.ok(setCoopLink(games, 'b', null).error, 'a running session must be reset before unlinking');
});

test('linking validates targets, flattens aliases, and unlinking keeps the other entrances intact', () => {
  let games = ['a','b','c'].map(id => newGame(id, 'cooprooms'));
  games.push(newGame('uno', 'unoclassic'));
  for (const target of ['a','missing','uno',12,{}]) assert.ok(setCoopLink(games,'a',target).error);
  games = setCoopLink(games,'b','a').games;
  games = setCoopLink(games,'c','b').games;
  assert.equal(games.find(g => g.tokenId === 'c').linkedTokenId, 'a');
  games = setCoopLink(games,'a',null).games;
  assert.notEqual(resolveMinigame(games,'a'), resolveMinigame(games,'b'));
  assert.equal(resolveMinigame(games,'b'), resolveMinigame(games,'c'));
  assert.equal(linkedGameView(games,games.find(g=>g.tokenId==='b'),'dm',true).linkedTokenCount,2);
  assert.equal(resolveMinigame([{...newGame('a','cooprooms'),linkedTokenId:'b'},{...newGame('b','cooprooms'),linkedTokenId:'a'}],'a'), undefined);
});

test('deleting either entrance or several tokens preserves the surviving live state after serialization', () => {
  let games = ['a','b','c'].map(id => newGame(id,'cooprooms'));
  games = setCoopLink(games,'b','a').games;
  games = setCoopLink(games,'c','a').games;
  const root = resolveMinigame(games,'a'); root.round = 8; root.result = 'saved-progress';
  for (const ids of [['a'],['b'],['a','b']]) {
    const kept = JSON.parse(JSON.stringify(removeMinigameTokens(games,new Set(ids))));
    for (const game of kept) {
      assert.equal(resolveMinigame(kept,game.tokenId).round,8);
      assert.equal(resolveMinigame(kept,game.tokenId).result,'saved-progress');
    }
  }
  assert.deepEqual(removeMinigameTokens(games,new Set(['a','b','c'])),[]);
});
