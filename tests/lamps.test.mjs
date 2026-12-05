import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene, visible } from '../dist-server/tabletop.js';

const dark = () => {
  const s = newScene('Gelap', 'main');
  Object.assign(s, { fog: true, vision: true, daylight: false });
  s.tokens = [{ id: 'hero', ownerId: 'player', name: 'Hero', image: '', x: 10, y: 50, visionSource: true, visionRange: 30 }];
  return s;
};
const lamp = (extra = {}) => ({ id: 'lamp', ownerId: 'dm', kind: 'light', a: { x: 80, y: 50 }, b: { x: 80, y: 50 }, text: '', radius: 20, ...extra });

test('lampu membuka area dari jauh walau fog & vision menyala; dinding menghalangi; lampu mati tidak menerangi', () => {
  const s = dark(), at = { x: 78, y: 50 };
  assert.equal(visible(at, s, 'player'), false, 'gelap tanpa lampu');
  s.marks = [lamp()];
  assert.equal(visible(at, s, 'player'), true, 'terlihat dari jauh, di luar jangkauan pandang token');
  assert.equal(visible({ x: 50, y: 50 }, s, 'player'), false, 'di luar jangkauan lampu tetap gelap');
  s.marks = [lamp({ off: true })];
  assert.equal(visible(at, s, 'player'), false);
  s.marks = [lamp(), { id: 'w', ownerId: 'dm', kind: 'wall', a: { x: 40, y: 0 }, b: { x: 40, y: 100 }, text: '' }];
  assert.equal(visible(at, s, 'player'), false, 'dinding antara token dan lampu');
  s.marks = [lamp(), { id: 'w', ownerId: 'dm', kind: 'wall', a: { x: 79, y: 0 }, b: { x: 79, y: 100 }, text: '' }];
  assert.equal(visible(at, s, 'player'), false, 'dinding antara lampu dan titik');
});

test('hanya DM yang bisa menempel, mengatur, dan menghapus lampu', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'lamps-'));
  const scene = dark();
  writeFileSync(join(data, 'rooms.json'), JSON.stringify({ LMP: { id: 'LMP', title: 'LMP', dmKey: 'k', map: null, members: {}, messages: [], tokens: scene.tokens, scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {} } }));
  const port = 50900 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: 'ignore' });
  const sockets = [], pause = ms => new Promise(r => setTimeout(r, ms));
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await pause(100); } }
    const enter = async id => {
      const socket = io(base, { transports: ['websocket'], reconnection: false });
      sockets.push(socket);
      await once(socket, 'connect');
      let state;
      socket.on('room:state', s => { state = s; });
      assert.equal((await socket.timeout(3000).emitWithAck('room:join', { roomId: 'LMP', playerId: id, name: id, playerSecret: `s-${id}` })).ok, true);
      return { act: p => socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'main', ...p }), lamp: () => state.scenes[0].marks.find(m => m.kind === 'light') };
    };
    const dm = await enter('dm'), player = await enter('player');
    const add = { type: 'mark:add', kind: 'light', a: { x: 70, y: 50 }, b: { x: 70, y: 50 }, radius: 40 };
    assert.match((await player.act(add)).error, /khusus DM/);
    assert.deepEqual(await dm.act(add), { ok: true });
    await pause(150);
    const id = dm.lamp().id;
    assert.equal(player.lamp().radius, 40);
    assert.match((await player.act({ type: 'light:update', id, off: true })).error, /tidak tersedia/);
    assert.match((await player.act({ type: 'mark:remove', id })).error, /bukan milikmu/);
    assert.deepEqual(await dm.act({ type: 'light:update', id, off: true, a: { x: 20, y: 30 }, radius: 9999 }), { ok: true });
    await pause(150);
    const m = player.lamp();
    assert.deepEqual([m.off, m.a, m.radius], [true, { x: 20, y: 30 }, 40]);
    assert.deepEqual(await dm.act({ type: 'mark:remove', id }), { ok: true });
    await pause(150);
    assert.equal(player.lamp(), undefined);
  } finally { sockets.forEach(s => s.disconnect()); server.kill(); await once(server, 'exit'); rmSync(data, { recursive: true, force: true }); }
});

test('familiar: DM memberikan token burung hantu ke pemain, pemain melihat dari dua token dan bisa menggerakkannya', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'owl-'));
  const scene = dark();
  Object.assign(scene, { fog: false, daylight: true });
  scene.tokens.push({ id: 'owl', ownerId: 'dm', name: 'Owl', image: '', x: 85, y: 50, visionRange: 30 });
  writeFileSync(join(data, 'rooms.json'), JSON.stringify({ OWL: { id: 'OWL', title: 'OWL', dmKey: 'k', map: null, members: {}, messages: [], tokens: scene.tokens, scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {} } }));
  const port = 51000 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: 'ignore' });
  const sockets = [], pause = ms => new Promise(r => setTimeout(r, ms));
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await pause(100); } }
    const enter = async id => {
      const socket = io(base, { transports: ['websocket'], reconnection: false });
      sockets.push(socket);
      await once(socket, 'connect');
      let state;
      socket.on('room:state', s => { state = s; });
      socket.on('room:patch', ({ patch }) => { state = { ...state, ...patch }; });
      assert.equal((await socket.timeout(3000).emitWithAck('room:join', { roomId: 'OWL', playerId: id, name: id, playerSecret: `s-${id}` })).ok, true);
      return { socket, act: p => socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'main', ...p }), tokens: () => state.scenes[0].tokens };
    };
    const dm = await enter('dm'), player = await enter('player');
    await pause(200);
    assert.ok(!player.tokens().some(t => t.id === 'owl'), 'burung hantu belum terlihat (gelap, jauh)');
    assert.match((await player.act({ type: 'token:update', id: 'hero', ownerId: 'dm' })).error, /Hanya DM/);
    assert.deepEqual(await dm.act({ type: 'token:update', id: 'owl', ownerId: 'player' }), { ok: true });
    await pause(200);
    const owl = player.tokens().find(t => t.id === 'owl');
    assert.equal(owl?.ownerId, 'player');
    assert.equal(owl.visionSource, true, 'otomatis jadi sumber penglihatan');
    const s = { ...scene, tokens: player.tokens() };
    assert.ok(visible({ x: 88, y: 50 }, s, 'player'), 'melihat dari burung hantu');
    assert.ok(visible({ x: 12, y: 50 }, s, 'player'), 'tetap melihat dari token sendiri');
    player.socket.emit('token:move', { id: 'owl', x: 70, y: 40, final: true });
    await pause(200);
    assert.deepEqual([player.tokens().find(t => t.id === 'owl').x, player.tokens().find(t => t.id === 'owl').y], [70, 40], 'pemain bisa menggerakkan burung hantu');
    assert.deepEqual(await dm.act({ type: 'token:update', id: 'owl', ownerId: 'dm' }), { ok: true });
  } finally { sockets.forEach(s => s.disconnect()); server.kill(); await once(server, 'exit'); rmSync(data, { recursive: true, force: true }); }
});

test('benang Ariadne: pemegang meninggalkan jejak, titik segaris digabung, lepas berhenti, hanya DM yang menghapus', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'thread-'));
  const scene = newScene('Labirin', 'main');
  scene.tokens = [{ id: 'hero', ownerId: 'player', name: 'Hero', image: '', x: 10, y: 50 }, { id: 'npc', ownerId: 'dm', name: 'NPC', image: '', x: 20, y: 50 }];
  writeFileSync(join(data, 'rooms.json'), JSON.stringify({ THR: { id: 'THR', title: 'THR', dmKey: 'k', map: null, members: {}, messages: [], tokens: scene.tokens, scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {} } }));
  const port = 51100 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: 'ignore' });
  const sockets = [], pause = ms => new Promise(r => setTimeout(r, ms));
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await pause(100); } }
    const enter = async id => {
      const socket = io(base, { transports: ['websocket'], reconnection: false });
      sockets.push(socket);
      await once(socket, 'connect');
      let state;
      socket.on('room:state', s => { state = s; });
      socket.on('room:patch', ({ patch }) => { state = { ...state, ...patch }; });
      assert.equal((await socket.timeout(3000).emitWithAck('room:join', { roomId: 'THR', playerId: id, name: id, playerSecret: `s-${id}` })).ok, true);
      return { socket, act: p => socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'main', ...p }), thread: () => state.scenes[0].thread };
    };
    const dm = await enter('dm'), player = await enter('player');
    const move = async (x, y) => { player.socket.emit('token:move', { id: 'hero', x, y, final: true }); await pause(120); };
    assert.match((await player.act({ type: 'thread:hold', id: 'npc' })).error, /tidak bisa memegang/);
    assert.deepEqual(await player.act({ type: 'thread:hold', id: 'hero' }), { ok: true });
    await move(12, 50); await move(14, 50); await move(14, 40); await move(18, 40);
    await pause(150);
    assert.deepEqual(player.thread().points, [{ x: 10, y: 50 }, { x: 14, y: 50 }, { x: 14, y: 40 }, { x: 18, y: 40 }], 'titik segaris digabung');
    assert.equal(dm.thread().tokenId, 'hero');
    assert.deepEqual(await player.act({ type: 'thread:release' }), { ok: true });
    await move(25, 40);
    await pause(150);
    assert.equal(player.thread().points.length, 4, 'setelah dilepas tidak bertambah');
    assert.match((await player.act({ type: 'thread:clear' })).error, /Hanya DM/);
    assert.deepEqual(await dm.act({ type: 'thread:clear' }), { ok: true });
    await pause(150);
    assert.equal(player.thread(), undefined);
  } finally { sockets.forEach(s => s.disconnect()); server.kill(); await once(server, 'exit'); rmSync(data, { recursive: true, force: true }); }
});
