import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';

test('paired scenes share two authorized views with independent tokens and grids, persist and revoke safely', { timeout: 30000 }, async () => {
  const data = await mkdtemp(join(tmpdir(), 'paired-scenes-'));
  const world = newScene('World', 'world'), tavern = newScene('Tavern', 'tavern'), secret = newScene('DM Secret', 'secret');
  const hero = { id: 'world-hero', ownerId: 'alice', name: 'World Hero', image: '', x: 20, y: 50 };
  const guest = { id: 'tavern-hero', ownerId: 'bob', name: 'Tavern Hero', image: '', x: 30, y: 50 };
  world.tokens.push(hero); tavern.tokens.push(guest);
  tavern.grid.columns = 12;
  tavern.pairedSceneId = 'secret';
  await writeFile(join(data, 'rooms.json'), JSON.stringify({ PAIR: { id: 'PAIR', title: 'Paired scenes', dmKey: 'test-dm-key', members: {}, messages: [], map: null, tokens: world.tokens, scenes: [world, tavern, secret], activeSceneId: world.id, preparedSceneId: world.id } }));
  const port = 43100 + Math.floor(Math.random() * 500), base = `http://127.0.0.1:${port}`;
  let server;
  const sockets = [];
  const pause = () => new Promise(r => setTimeout(r, 30));
  async function until(check) {
    for (let i = 0; i < 200; i++) { if (await check()) return; await pause(); }
    throw new Error('Timed out waiting for paired scene state');
  }
  async function start() {
    server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: 'ignore' });
    await until(async () => { try { return (await fetch(base)).ok; } catch { return false; } });
  }
  async function stop() {
    for (const s of sockets.splice(0)) s.close();
    if (server && server.exitCode === null && server.signalCode === null) { const exited = once(server, 'exit'); server.kill(); await exited; }
  }
  async function enter(id, view) {
    const socket = io(base, { transports: ['websocket'], reconnection: false }); sockets.push(socket);
    const peer = { socket, state: null, pointers: [] };
    socket.on('room:state', state => { peer.state = state; });
    socket.on('room:patch', ({ patch }) => { peer.state = { ...peer.state, ...patch }; });
    socket.on('tabletop:pointer', p => peer.pointers.push(p));
    await once(socket, 'connect');
    const joined = await socket.timeout(3000).emitWithAck('room:join', { roomId: 'PAIR', playerId: id, playerSecret: 'secret-' + id, name: id, ...(id === 'dm' ? { dmKey: 'test-dm-key' } : {}), ...(view ? { view } : {}) });
    assert.equal(joined.ok, true);
    await until(() => !!peer.state);
    socket.emit('room:patches');
    peer.act = patch => socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: peer.state.activeSceneId, ...patch });
    peer.move = (id, x, sceneId = peer.state.activeSceneId) => socket.timeout(3000).emitWithAck('token:move', { sceneId, id, x, y: 50, final: true });
    return peer;
  }
  try {
    await start();
    const dm = await enter('dm'), alice = await enter('alice'), bob = await enter('bob');
    const denied = await enter('alice', 'tavern');
    assert.equal(denied.state.activeSceneId, 'world', 'unshared companion is inaccessible');
    assert.equal(denied.state.pairedScene, null);
    assert.ok((await alice.act({ type: 'scene:pair', id: 'tavern' })).error);
    for (const id of ['world', 'missing', 3]) assert.ok((await dm.act({ type: 'scene:pair', id })).error);
    assert.equal((await dm.act({ type: 'scene:pair', id: 'tavern' })).ok, true);
    await until(() => alice.state.pairedScene?.id === 'tavern');
    const right = await enter('alice', 'tavern'), observer = await enter('bob', 'tavern');
    const dmRight = await enter('dm', 'tavern');
    assert.equal(right.state.activeSceneId, 'tavern');
    assert.deepEqual(right.state.tokens.map(t => t.id), ['tavern-hero']);
    assert.deepEqual(alice.state.tokens.map(t => t.id), ['world-hero']);
    assert.equal(right.state.scenes.length, 1);
    assert.equal(right.state.pairedScene, null, 'companion access does not reveal a further paired scene');
    assert.equal(right.state.scenes[0].pairedSceneId, undefined);
    assert.equal(right.state.scenes[0].grid.columns, 12);
    assert.equal(alice.state.scenes[0].grid.columns, 20);
    const intruder = await enter('alice', 'secret');
    assert.equal(intruder.state.activeSceneId, 'world');
    assert.ok(!intruder.state.scenes.some(s => s.id === 'secret'));
    assert.deepEqual(await alice.move('tavern-hero', 40, 'tavern'), []);
    assert.deepEqual(await right.move('world-hero', 40), []);
    assert.deepEqual(await right.move('tavern-hero', 40), [{ id: 'tavern-hero', x: 40, y: 50 }]);
    await until(() => observer.state.tokens[0].x === 40);
    assert.equal(alice.state.tokens[0].x, 20);
    assert.equal((await dmRight.act({ type: 'grid', columns: 31 })).ok, true);
    await until(() => right.state.scenes[0].grid.columns === 31);
    assert.equal(alice.state.scenes[0].grid.columns, 20);
    right.socket.emit('tabletop:pointer', { sceneId: 'tavern', x: 50, y: 50, active: true });
    await until(() => observer.pointers.some(p => p.active && p.sceneId === 'tavern'));
    assert.equal(bob.pointers.filter(p => p.sceneId === 'tavern' && p.active).length, 0);
    assert.ok(bob.pointers.filter(p => p.sceneId === 'tavern').every(p => p.x === 0 && p.y === 0), 'inactive clear events reveal no coordinates');
    assert.equal((await dm.act({ type: 'scene:pair', id: null })).ok, true);
    await until(() => alice.state.pairedScene === null && right.state.activeSceneId === 'world');
    assert.deepEqual(await right.move('tavern-hero', 70, 'tavern'), []);
    assert.equal((await dm.act({ type: 'scene:pair', id: 'tavern' })).ok, true);
    assert.equal((await dm.act({ type: 'scene:activate', id: 'secret' })).ok, true);
    await until(() => dm.state.activeSceneId === 'secret');
    assert.equal((await dm.act({ type: 'scene:send', players: ['alice'] })).ok, true);
    await until(() => alice.state.activeSceneId === 'secret' && right.state.activeSceneId === 'secret');
    assert.equal(alice.state.pairedScene, null, 'split-party destinations use their own companion permissions');
    assert.equal((await enter('alice', 'tavern')).state.activeSceneId, 'secret');
    assert.equal((await dm.act({ type: 'scene:activate', id: 'world' })).ok, true);
    await until(() => dm.state.activeSceneId === 'world');
    assert.equal((await dm.act({ type: 'scene:send', players: ['alice'] })).ok, true);
    await until(async () => { try { const stored = JSON.parse(await readFile(join(data, 'rooms.json'), 'utf8')); return stored.PAIR.scenes[0].pairedSceneId === 'tavern' && !stored.PAIR.playerScenes?.alice && stored.PAIR.preparedSceneId === 'world'; } catch { return false; } });
    await stop(); await start();
    const restored = await enter('alice');
    assert.equal(restored.state.pairedScene.id, 'tavern');
    assert.equal((await enter('alice', 'tavern')).state.activeSceneId, 'tavern');
    const dmAgain = await enter('dm');
    assert.equal((await dmAgain.act({ type: 'scene:delete', id: 'tavern' })).ok, true);
    await until(() => restored.state.pairedScene === null);
    assert.equal(restored.state.scenes[0].pairedSceneId, undefined, 'deleting a companion clears references');
    assert.equal((await enter('alice', 'tavern')).state.activeSceneId, 'world');
  } finally {
    await stop();
    assert.ok(resolve(data).startsWith(resolve(tmpdir()) + sep));
    await rm(data, { recursive: true, force: true });
  }
});
