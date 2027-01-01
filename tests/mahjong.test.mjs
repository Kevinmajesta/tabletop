import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';
import { newGame, gameAction, gameView } from '../dist-server/minigames.js';
import { expireMahjongClaim } from '../dist-server/mahjong.js';

const players = ['a', 'b', 'c', 'd'];
const view = (game, player) => gameView(game, player, player === 'dm').mahjong;
const start = (game, seats = players, id = 'dm') =>
  gameAction(game, id, id === 'dm', { type: 'mahjong:start', round: 0, players: seats });
function act(game, player, move, step = view(game, player).step) {
  return gameAction(game, player, player === 'dm', { type: 'mahjong:move', move, step, round: game.round });
}
function removeTiles(pool, tiles) {
  for (const tile of tiles) {
    const index = pool.indexOf(tile);
    assert.ok(index >= 0, `fixture ran out of ${tile}`);
    pool.splice(index, 1);
  }
}
function fixedTable(southHand, eastDraw) {
  const game = newGame('mahjong', 'mahjong');
  const pool = ['m', 'p', 's', 'z'].flatMap(suit =>
    Array.from({ length: suit === 'z' ? 7 : 9 }, (_, i) => Array.from({ length: 4 }, (_, j) =>
      suit + (suit !== 'z' && i === 4 && j === 0 ? 0 : i + 1))).flat());
  removeTiles(pool, [...southHand, eastDraw]);
  const east = pool.splice(0, 13);
  const west = pool.splice(0, 13);
  const north = pool.splice(0, 13);
  Object.assign(game, {
    players, phase: 'open', round: 1, declaration: 1,
    mahjong: { dealer: 2, walls: [[...pool, eastDraw, ...north, ...west, ...southHand, ...east]], history: [], pending: [null, null, null, null], deadline: 0 },
  });
  return game;
}
const pair = ['z1', 'z1', 'm2', 'm3', 'm4', 'm5', 'm6', 'p1', 'p2', 'p3', 's4', 's5', 's6'];

test('DM seats exactly four and each player receives only their own hand', () => {
  const game = newGame('mahjong', 'mahjong');
  assert.ok(start(game, ['a', 'b', 'c']));
  assert.ok(start(game, ['a', 'b', 'c', 'c']));
  assert.ok(start(game, players, 'a'));
  assert.equal(start(game), null);
  const table = view(game, 'dm');
  assert.equal(table.seats.length, 4);
  assert.equal(table.hand.length, 0);
  assert.equal(table.remaining, 69);
  assert.deepEqual(table.seats.map(s => s.count), [14, 13, 13, 13]);
  for (const player of players) {
    const privateView = view(game, player);
    assert.equal(privateView.hand.length, player === table.turn ? 14 : 13);
    assert.equal(privateView.hand.some(tile => tile.discard), player === table.turn);
    assert.equal('walls' in privateView, false);
    assert.equal('history' in privateView, false);
  }
});

test('Pon resolves in relative seat order, removes the claimed discard, and survives a server restart', () => {
  const game = fixedTable(pair, 'z1');
  assert.equal(view(game, 'c').turn, 'c');
  assert.ok(act(game, 'd', 'discard:z1_'));
  const oldStep = view(game, 'c').step;
  assert.equal(act(game, 'c', 'discard:z1_'), null);
  assert.ok(act(game, 'c', 'discard:z1_', oldStep));
  const south = view(game, 'd');
  const pon = south.moves.find(move => move.kind === 'pon');
  assert.ok(pon);
  assert.ok(act(game, 'a', pon.id));
  const reloaded = JSON.parse(JSON.stringify(game));
  assert.deepEqual(view(reloaded, 'd'), south);
  assert.equal(act(reloaded, 'd', pon.id), null);
  assert.ok(expireMahjongClaim(reloaded, Number.MAX_SAFE_INTEGER) || view(reloaded, 'd').stage === 'turn');
  const resolved = view(reloaded, 'd');
  assert.equal(resolved.turn, 'd');
  assert.deepEqual(resolved.seats[1].melds, [['z1', 'z1', 'z1']]);
  assert.equal(resolved.seats[0].discards[0].taken, true);
  assert.ok(resolved.hand.every(tile => tile.tile !== 'z1'));
});

test('a timed-out claim becomes a pass and resumes after restart', () => {
  const game = fixedTable(pair, 'z1');
  assert.equal(act(game, 'c', 'discard:z1_'), null);
  const copy = JSON.parse(JSON.stringify(game));
  const deadline = view(copy, 'd').deadline;
  assert.ok(deadline > Date.now());
  assert.equal(expireMahjongClaim(copy, deadline - 1), false);
  assert.equal(expireMahjongClaim(copy, deadline), true);
  assert.equal(view(copy, 'd').stage, 'turn');
  assert.equal(view(copy, 'd').hand.length, 14);
  assert.equal(view(copy, 'd').seats[0].discards[0].taken, false);
});

test('Ron scores a legal yaku and applies the payout on continuing', () => {
  const game = fixedTable(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'p1', 'p2', 'p3', 's1', 's2', 's3', 'z5'], 'z5');
  assert.equal(act(game, 'c', 'discard:z5_'), null);
  assert.ok(view(game, 'd').moves.some(move => move.kind === 'ron'));
  assert.equal(act(game, 'd', 'ron'), null);
  expireMahjongClaim(game, Number.MAX_SAFE_INTEGER);
  const table = view(game, 'dm');
  assert.equal(table.result.kind, 'ron');
  assert.equal(table.result.winner, 'd');
  assert.equal(table.result.from, 'c');
  assert.ok(table.result.points > 0);
  assert.equal(table.result.adjustments.reduce((sum, adjustment) => sum + adjustment.points, 0), 0);
  assert.equal(act(game, 'dm', 'next'), null);
  assert.ok(game.scores.d > 25_000);
  assert.ok(game.scores.c < 25_000);
});

test('automated players complete an East match with valid discards and ranks', () => {
  const game = newGame('mahjong', 'mahjong');
  assert.equal(start(game), null);
  for (let turn = 0; turn < 1800 && game.phase === 'open'; turn++) {
    const table = view(game, 'dm');
    if (table.stage === 'result') assert.equal(act(game, 'dm', 'next'), null);
    if (table.stage === 'claim') assert.equal(expireMahjongClaim(game, table.deadline), true);
    if (table.stage === 'turn') {
      const own = view(game, table.turn);
      const special = own.moves.find(move => move.kind === 'tsumo' || move.kind === 'kan');
      const discard = own.hand.findLast(tile => tile.discard)?.discard;
      assert.ok(special || discard);
      assert.equal(act(game, table.turn, special?.id ?? discard), null);
    }
  }
  assert.equal(view(game, 'dm').stage, 'finished');
  assert.deepEqual(view(game, 'dm').seats.map(seat => seat.rank).sort(), [1, 2, 3, 4]);
  assert.ok(players.includes(game.result));
});

async function waitFor(read) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const value = read();
    if (value) return value;
    await pause(40);
  }
  assert.fail('Mahjong room did not synchronize');
}

test('four Socket.IO players receive private state through a real token and reconnect', { timeout: 30000 }, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tabletop-mahjong-'));
  const scene = newScene('Mahjong', 'main');
  const room = { id: 'MAHJONG', title: 'Mahjong', dmKey: 'host-key', members: {}, messages: [], characters: [],
    scenes: [scene], tokens: [], map: null, activeSceneId: 'main', preparedSceneId: 'main', minigames: [] };
  writeFileSync(join(directory, 'rooms.json'), JSON.stringify({ MAHJONG: room }));
  const allocatePort = createServer();
  allocatePort.listen(0, '127.0.0.1');
  await once(allocatePort, 'listening');
  const { port } = allocatePort.address();
  await new Promise(resolve => allocatePort.close(resolve));

  const server = spawn(process.execPath, ['dist-server/index.js'], {
    env: { ...process.env, PORT: String(port), DATA_DIR: directory }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const sockets = [];
  let stdout = '';
  server.stdout.on('data', chunk => { stdout += chunk; });
  server.stderr.on('data', chunk => { stdout += chunk; });
  async function connect(id, dm = false) {
    const socket = io(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    let state;
    socket.on('room:state', next => { state = next; });
    socket.on('room:patch', ({ patch }) => { state = { ...state, ...patch }; });
    await once(socket, 'connect');
    const result = await socket.timeout(3000).emitWithAck('room:join', {
      roomId: 'MAHJONG', playerId: id, name: id === 'dm' ? 'Host' : `Pemain ${id}`,
      playerSecret: `mahjong-secret-${id}`, ...(dm ? { dmKey: 'host-key' } : {}),
    });
    assert.ok(result.ok, JSON.stringify(result));
    await waitFor(() => state);
    socket.emit('room:patches');
    return { id, socket, game: () => state.minigames.find(game => game.kind === 'mahjong') };
  }
  const send = (peer, action) => peer.socket.timeout(3000).emitWithAck('minigame:action', action);
  try {
    await waitFor(() => {
      assert.equal(server.exitCode, null, stdout);
      return stdout.includes('berjalan');
    });
    const host = await connect('dm', true);
    const peers = await Promise.all(players.map(id => connect(id)));
    assert.equal((await send(host, { type: 'create', kind: 'mahjong' })).ok, true);
    const tokenId = await waitFor(() => host.game()?.tokenId);
    const startAction = { tokenId, type: 'mahjong:start', round: 0, players };
    assert.ok((await send(peers[0], startAction)).error);
    assert.ok((await send(host, { ...startAction, players: ['a', 'b', 'c', 'absent'] })).error);
    assert.equal((await send(host, startAction)).ok, true);
    await waitFor(() => peers.every(peer => peer.game()?.mahjong.stage === 'turn'));
    assert.equal(host.game().mahjong.hand.length, 0);
    assert.deepEqual(peers.map(peer => peer.game().mahjong.hand.length).sort(), [13, 13, 13, 14]);
    const active = peers.find(peer => peer.game().mahjong.turn === peer.id);
    const move = {
      tokenId, round: 1, type: 'mahjong:move', step: active.game().mahjong.step,
      move: active.game().mahjong.hand.find(tile => tile.drawn).discard,
    };
    assert.ok((await send(peers.find(peer => peer !== active), move)).error);
    assert.equal((await send(active, move)).ok, true);
    assert.ok((await send(active, move)).error);
    await waitFor(() => peers.every(peer => peer.game().mahjong.step > move.step));
    for (const peer of peers) {
      const table = peer.game().mahjong;
      const pass = table.moves.find(option => option.kind === 'pass');
      if (pass) assert.equal((await send(peer, { ...move, step: table.step, move: pass.id })).ok, true);
    }
    await waitFor(() => peers.every(peer => peer.game().mahjong.stage === 'turn'));
    const hand = active.game().mahjong.hand;
    active.socket.disconnect();
    const rejoined = await connect(active.id);
    assert.deepEqual(rejoined.game().mahjong.hand, hand);
  } finally {
    sockets.forEach(socket => socket.disconnect());
    if (server.exitCode === null) {
      const stopped = once(server, 'exit');
      server.kill();
      await stopped;
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
