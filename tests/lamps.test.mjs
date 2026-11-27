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
  } finally { sockets.forEach(s => s.disconnect()); server.kill(); rmSync(data, { recursive: true, force: true }); }
});
