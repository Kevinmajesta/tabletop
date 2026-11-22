import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene, addWalk, walkAllowed } from '../dist-server/tabletop.js';

test('jarak tempuh dihitung per kotak grid, dan batas menolak gerakan berlebih', () => {
  const scene = newScene('Maze', 'm');
  const hero = { id: 'h', ownerId: 'p', name: 'H', image: '', x: 2.5, y: 50 };
  const step = 100 / scene.grid.columns; // satu kotak = 5 ft
  addWalk(scene, hero, { x: hero.x + step, y: 50 });
  assert.equal(scene.walked, undefined, 'mati secara bawaan');
  scene.walkMeter = true;
  addWalk(scene, hero, { x: hero.x + step, y: 50 });
  hero.x += step;
  addWalk(scene, hero, { x: hero.x + 2 * step, y: 50 });
  hero.x += 2 * step;
  assert.equal(scene.walked.h, 15);
  scene.walkLimit = 20;
  assert.equal(walkAllowed(scene, hero, { x: hero.x + step, y: 50 }), true, '15 + 5 = 20 masih boleh');
  assert.equal(walkAllowed(scene, hero, { x: hero.x + 2 * step, y: 50 }), false, '15 + 10 melewati batas');
  assert.equal(walkAllowed(scene, { ...hero, minigame: 'lich' }, { x: 90, y: 50 }), true, 'token minigame tidak dibatasi');
});

test('lewat server: hanya gerakan pemilik dihitung, batas ditegakkan, reset saat giliran berganti dan oleh GM', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'walk-meter-'));
  const scene = newScene('Maze', 'scene');
  scene.walkMeter = true;
  scene.walkLimit = 15;
  scene.tokens = [
    { id: 'hero', ownerId: 'player', name: 'Hero', image: '', x: 2.5, y: 50, initiative: 20 },
    { id: 'orc', ownerId: 'dm', name: 'Orc', image: '', x: 97.5, y: 50, initiative: 5 },
  ];
  const rooms = { MAZE: { id: 'MAZE', title: 'MAZE', dmKey: 'dm-key', map: null, members: {}, messages: [], tokens: scene.tokens, scenes: [scene], activeSceneId: scene.id, preparedSceneId: scene.id } };
  writeFileSync(join(data, 'rooms.json'), JSON.stringify(rooms));
  const port = 47000 + Math.floor(Math.random() * 1000), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  server.stdout.on('data', c => output += c);
  server.stderr.on('data', c => output += c);
  const sockets = [];
  const pause = ms => new Promise(r => setTimeout(r, ms));
  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      try { await fetch(base); ready = true; } catch { if (server.exitCode !== null) break; await pause(100); }
    }
    assert.ok(ready, `server tidak jalan: ${output}`);
    const join = async playerId => {
      const socket = io(base, { transports: ['websocket'], reconnection: false, timeout: 3000 });
      sockets.push(socket);
      await once(socket, 'connect');
      const states = [];
      socket.on('room:state', s => states.push(s));
      const result = await socket.timeout(3000).emitWithAck('room:join', { roomId: 'MAZE', playerId, name: playerId, playerSecret: `secret-${playerId}` });
      assert.equal(result.ok, true, JSON.stringify(result));
      return { socket, states, last: () => states.at(-1).scenes[0] };
    };
    const dm = await join('dm');
    const player = await join('player');
    await pause(300);
    const act = (who, payload) => who.socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'scene', ...payload }).catch(() => null);
    // Pemain melangkah 2 kotak (10 ft), lalu mencoba 2 kotak lagi (total 20 > 15): ditolak.
    player.socket.emit('token:move', { id: 'hero', x: 7.5, y: 50 });
    player.socket.emit('token:move', { id: 'hero', x: 12.5, y: 50 });
    player.socket.emit('token:move', { id: 'hero', x: 22.5, y: 50 });
    await pause(500);
    assert.equal(player.last().walked.hero, 10);
    assert.equal(player.last().tokens.find(t => t.id === 'hero').x, 12.5, 'gerakan melewati batas ditolak');
    // GM memindah token pemain: reposisi, tidak dihitung.
    dm.socket.emit('token:move', { id: 'hero', x: 32.5, y: 50 });
    await pause(400);
    assert.equal(player.last().walked.hero, 10);
    // Giliran combat berganti: hitungan kembali nol.
    await act(dm, { type: 'combat:set', ids: ['hero', 'orc'] });
    await pause(200);
    player.socket.emit('token:move', { id: 'hero', x: 37.5, y: 50 });
    await pause(300);
    assert.equal(player.last().walked.hero, 5);
    await act(player, { type: 'combat:next' });
    await pause(300);
    assert.equal(player.last().walked, undefined, 'reset saat giliran berganti');
    player.socket.emit('token:move', { id: 'hero', x: 42.5, y: 50 });
    await pause(300);
    assert.equal(player.last().walked.hero, 5);
    // Pemain tidak boleh reset; GM boleh.
    await act(player, { type: 'walk:reset' });
    await pause(200);
    assert.equal(player.last().walked.hero, 5);
    await act(dm, { type: 'walk:reset' });
    await pause(300);
    assert.equal(player.last().walked, undefined, 'GM mereset');
  } finally {
    sockets.forEach(s => s.disconnect());
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});
