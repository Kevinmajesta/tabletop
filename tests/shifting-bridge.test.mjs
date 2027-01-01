import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { io } from 'socket.io-client';
import { bridgeAngle, bridgeBoards, bridgeConnections, bridgeGatePairs, bridgeMap, bridgeStations, previewBridgeTurn } from '../dist-server/bridge-board.js';
import { bridgePreview, bridgeView, newBridge, reclaimBridgeSeats, removeBridgeSeat, updateBridge } from '../dist-server/shifting-bridge.js';
import { newScene } from '../dist-server/tabletop.js';

const seatIds = ['a', 'b', 'c', 'd'];
// Putaran yang sah dan tetap dalam jatah tiap tuas, termasuk titik pemasangan kedua pasak.
const plans = [
  [[1, 1], [3, 1], [2, -1], ['latch', 1], [1, 1], [3, -1], [1, 1], ['latch', 0], [0, 1], [0, 1], [0, 1], [1, 1], [3, -1], [3, -1]],
  [[0, 1], [0, 1], [0, 1], [0, 1], ['latch', 1], [1, -1], [1, -1], [1, -1], [1, -1], ['latch', 0], [2, 1], [2, -1], [2, 1], [2, -1], [3, 1]],
  [[0, 1], [0, 1], [0, 1], [2, 1], [1, 1], [2, 1], ['latch', 0], [2, 1], [1, -1], [0, -1], [3, 1], ['latch', 1], [2, -1], [3, -1], [3, -1], [3, -1]],
];
const commands = plan => plan.flatMap(([station, direction]) => station === 'latch'
  ? bridgeGatePairs[direction].map(seat => ({ type: 'bridge:latch', station: seat }))
  : [{ type: 'bridge:turn', station, direction }]);

function activeBridge(board) {
  return Object.assign(newBridge(board), { seats: [...seatIds], phase: 'playing' });
}

function apply(bridge, command) {
  return updateBridge(bridge, { ...command, revision: bridge.revision }, {
    dm: false, id: seatIds[command.station], canSeat: () => true, online: () => true,
  });
}

function shortestWithinBudget(board, { firstGate, omitSeat } = {}) {
  const bridge = activeBridge(board);
  const targets = seatIds.map(id => bridgeView(bridge, id).crank.latch.target);
  // When omitting one seat, track the remaining seats' individual caps too.
  const limit = omitSeat === undefined ? bridgeBoards[board].turnLimit : 12;
  const layers = Array.from({ length: limit + 1 }, () => []);
  const seen = new Map();
  const enqueue = (moves, turns, engaged, uses) => {
    const state = turns.reduce((key, turn, i) => key | (bridgeAngle(turn) << (3 * i)), (uses << 14) | (engaged << 12));
    if ((seen.get(state) ?? Infinity) <= moves) return;
    seen.set(state, moves);
    layers[moves].push({ state, turns, engaged, uses });
  };
  enqueue(0, bridge.turns, 0, 0);
  for (const [moves, layer] of layers.entries()) {
    for (const { state, turns, engaged, uses } of layer) {
      if (seen.get(state) !== moves) continue;
      if (engaged === 3 && bridgeConnections(turns).every(Boolean)) return moves;
      for (const [gate, pair] of bridgeGatePairs.entries()) {
        if ((engaged & (1 << gate)) || (engaged === 0 && firstGate !== undefined && gate !== firstGate)) continue;
        if (pair.every(station => bridgeAngle(turns[station]) === targets[station])) enqueue(moves, turns, engaged | (1 << gate), uses);
      }
      if (moves === limit) continue;
      for (const station of bridgeStations) {
        if (station === omitSeat || ((uses >> (3 * station)) & 7) === 4) continue;
        for (const direction of [-1, 1]) {
          const choice = bridgePreview({ board, turns, gatesState: { engaged } }, station, direction);
          const nextUses = omitSeat === undefined ? 0 : uses + (1 << (3 * station));
          enqueue(moves + 1, previewBridgeTurn(turns, station, choice), engaged, nextUses);
        }
      }
    }
  }
}

test('ketiga papan perlu 12–14 putaran, empat tuas, dan urutan pasak yang tepat', () => {
  assert.deepEqual(bridgeBoards.map((_, i) => shortestWithinBudget(i)), [12, 13, 14]);
  for (const [board, plan] of plans.entries()) {
    const wrongFirst = 1 - plan.find(([action]) => action === 'latch')[1];
    assert.equal(shortestWithinBudget(board, { firstGate: wrongFirst }), undefined);
    if (board === 0) for (const omitSeat of bridgeStations) assert.equal(shortestWithinBudget(board, { omitSeat }), undefined);
    const bridge = activeBridge(board);
    for (const command of commands(plan)) assert.equal(apply(bridge, command), undefined);
    assert.equal(bridge.phase, 'solved');
    assert.ok(bridge.used.every(used => used > 0 && used <= 4));
  }
});

test('pasak butuh dua konfirmasi dan putaran membatalkan konfirmasi tuas yang bergeser', () => {
  const bridge = activeBridge(0);
  const latch = station => ({ type: 'bridge:latch', station });
  assert.match(apply(bridge, latch(0)), /Sejajarkan/);
  bridge.turns = seatIds.map(id => bridgeView(bridge, id).crank.latch.target);
  assert.equal(apply(bridge, latch(2)), undefined);
  assert.deepEqual(bridgeView(bridge, '').gates[1], { locked: false, confirmations: [2] });
  assert.match(apply(bridge, latch(2)), /sudah/);
  assert.equal(apply(bridge, { type: 'bridge:turn', station: 2, direction: 1 }), undefined);
  assert.equal(apply(bridge, latch(3)), undefined);
  assert.deepEqual(bridgeView(bridge, '').gates[1], { locked: false, confirmations: [3] });
  assert.equal(bridgeView(bridge, 'a').gatesState, undefined);
});

test('ronde lama yang sudah berjalan memakai aturan lama sampai diulang', () => {
  const bridge = activeBridge(0);
  delete bridge.gatesState;
  bridge.turns = [2, 5, 6, 1];
  const view = bridgeView(bridge, 'b');
  assert.equal(view.gates, null);
  assert.equal(view.turnLimit, 8);
  for (const [station, direction] of [[1, 1], [1, 1], [2, 1], [2, -1], [3, -1], [3, -1], [0, -1]])
    assert.equal(apply(bridge, { type: 'bridge:turn', station, direction }), undefined);
  assert.equal(bridge.phase, 'solved');
});

test('penggantian identitas dan penghapusan anggota menjaga ronde serta kursi unik', () => {
  const bridge = newBridge();
  bridge.seats = ['a', 'b', 'c', 'd'];
  bridge.phase = 'playing';
  bridge.used[0] = 1;
  reclaimBridgeSeats(bridge, 'a2', new Set(['a']));
  assert.deepEqual(bridge.seats, ['a2', 'b', 'c', 'd']);
  reclaimBridgeSeats(bridge, 'a2', new Set(['b']));
  removeBridgeSeat(bridge, 'd');
  assert.deepEqual(bridge.seats, ['a2', null, 'c', null]);
  assert.equal(bridge.used[0], 1);
  assert.equal(bridge.phase, 'playing');
});

test('empat klien menyelesaikan jembatan lewat scene, preview privat dan langkah kedaluwarsa ditolak', { timeout: 30000 }, async () => {
  const data = await mkdtemp(join(tmpdir(), 'bridge-test-'));
  const scene = newScene('Sungai', 'river');
  const other = newScene('Lobi', 'lobby');
  const fixture = { BRIDGE: { id: 'BRIDGE', title: 'Bridge test', dmKey: 'test-key', map: null, members: {}, messages: [], tokens: [],
    scenes: [scene, other], activeSceneId: scene.id, preparedSceneId: scene.id } };
  await writeFile(join(data, 'rooms.json'), JSON.stringify(fixture));
  const port = 46800 + Math.floor(Math.random() * 500);
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], {
    env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stdout.on('data', chunk => { output += chunk; });
  server.stderr.on('data', chunk => { output += chunk; });
  const sockets = [];
  try {
    let alive = false;
    for (let i = 0; i < 100; i++) {
      try { await fetch(base); alive = true; break; } catch { await pause(80); }
    }
    assert.ok(alive, output);
    async function enter(id) {
      const socket = io(base, { transports: ['websocket'], reconnection: false, timeout: 3000 });
      sockets.push(socket);
      const client = { socket, state: null };
      socket.on('room:state', state => { client.state = state; });
      socket.on('room:patch', ({ patch }) => { client.state = { ...client.state, ...patch }; });
      await once(socket, 'connect');
      assert.equal((await socket.timeout(3000).emitWithAck('room:join', { roomId: 'BRIDGE', playerId: id, name: id, playerSecret: `secret-${id}` })).ok, true);
      socket.emit('room:patches');
      return client;
    }
    const dm = await enter('DM');
    const players = [];
    for (const name of ['Jacob', 'Drusilla', 'Warden', 'Linko']) players.push(await enter(name));
    const watcher = await enter('Tamu');
    const act = (client, type, payload = {}) => client.socket.timeout(3000).emitWithAck('tabletop:action', {
      type, sceneId: 'river', revision: client.state?.bridge?.revision, ...payload,
    });
    const waitFor = async predicate => {
      for (let i = 0; i < 80; i++) { if (predicate()) return; await pause(20); }
      assert.fail('Status jembatan tidak tersinkron');
    };
    assert.ok((await act(players[0], 'bridge:setup')).error);
    assert.equal((await act(dm, 'bridge:map')).ok, true);
    await waitFor(() => players.every(player => player.state?.map === bridgeMap));
    const map = await fetch(`${base}${bridgeMap}`);
    assert.match(map.headers.get('content-type'), /image\/webp/);
    assert.equal((await act(dm, 'bridge:setup')).ok, true);
    await waitFor(() => players.every(player => player.state?.bridge?.phase === 'lobby'));
    assert.ok((await act(dm, 'bridge:start', { board: 2 })).error);
    const sameLobby = dm.state.bridge.revision;
    const claimed = await Promise.all(players.map((player, station) =>
      act(player, 'bridge:seat', { station, revision: sameLobby })));
    assert.ok(claimed.every(result => result.ok));
    await waitFor(() => [dm, ...players, watcher].every(client => client.state?.bridge?.seats.every(Boolean)));
    assert.ok((await act(watcher, 'bridge:seat', { station: 0 })).error);
    assert.equal((await act(dm, 'bridge:start', { board: 2 })).ok, true);
    await waitFor(() => [dm, ...players, watcher].every(client => client.state?.bridge?.phase === 'playing'));
    assert.equal(watcher.state.bridge.crank, null);
    assert.equal(dm.state.bridge.crank, null);
    assert.equal(players[0].state.scenes[0].shiftingBridge, undefined);
    players.forEach((player, station) => assert.equal(player.state.bridge.crank.station, station));
    assert.ok((await act(players[0], 'bridge:turn', { station: 1, direction: 1 })).error);
    assert.ok((await act(watcher, 'bridge:turn', { station: 0, direction: 1 })).error);
    assert.ok((await act(players[0], 'bridge:latch', { station: 0 })).error);
    const steps = commands(plans[2]);
    const initialRevision = dm.state.bridge.revision;
    for (const { type, ...step } of steps) {
      const player = players[step.station];
      const old = player.state.bridge.revision;
      const choice = player.state.bridge.crank.options.find(option => option.direction === step.direction);
      const expected = choice ? previewBridgeTurn(player.state.bridge.turns, step.station, choice) : player.state.bridge.turns;
      assert.equal((await act(player, type, step)).ok, true);
      await waitFor(() => [dm, ...players, watcher].every(client => client.state.bridge.revision !== old));
      assert.deepEqual(watcher.state.bridge.turns, expected);
      assert.ok((await act(player, type, { ...step, revision: initialRevision })).error);
    }
    assert.equal(watcher.state.bridge.phase, 'solved');
    assert.ok(watcher.state.bridge.gates.every(gate => gate.locked));
    assert.deepEqual(watcher.state.bridge.used, [4, 2, 4, 4]);
    assert.equal((await act(dm, 'bridge:reset', { board: 2 })).ok, true);
    await waitFor(() => dm.state.bridge.phase === 'lobby');
    assert.equal((await act(dm, 'bridge:clear')).ok, true);
    await waitFor(() => players.every(player => player.state.bridge === null));
  } finally {
    sockets.forEach(socket => socket.close());
    if (server.exitCode === null) { server.kill(); await once(server, 'exit'); }
    await rm(data, { recursive: true, force: true, maxRetries: 4 });
  }
});
