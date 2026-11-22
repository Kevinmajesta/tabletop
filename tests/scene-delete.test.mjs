import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';

test('GM menghapus dan mengurutkan scene: scene utama, scene berisi pemain, dan scene terakhir dilindungi; bisa di-undo', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'scene-delete-'));
  const main = newScene('Utama', 'main'), side = newScene('Samping', 'side'), spare = newScene('Cadangan', 'spare');
  main.tokens = [{ id: 'hero', ownerId: 'player', name: 'Hero', image: '', x: 50, y: 50 }];
  const rooms = { DEL: { id: 'DEL', title: 'DEL', dmKey: 'dm-key', map: null, members: {}, messages: [], tokens: main.tokens, scenes: [main, side, spare], activeSceneId: 'main', preparedSceneId: 'spare', playerScenes: {} } };
  writeFileSync(join(data, 'rooms.json'), JSON.stringify(rooms));
  const port = 44000 + Math.floor(Math.random() * 1000), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  server.stdout.on('data', c => output += c);
  server.stderr.on('data', c => output += c);
  const sockets = [];
  const pause = ms => new Promise(r => setTimeout(r, ms));
  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) { try { await fetch(base); ready = true; } catch { if (server.exitCode !== null) break; await pause(100); } }
    assert.ok(ready, `server tidak jalan: ${output}`);
    const join = async playerId => {
      const socket = io(base, { transports: ['websocket'], reconnection: false, timeout: 3000 });
      sockets.push(socket);
      await once(socket, 'connect');
      const states = [];
      socket.on('room:state', s => states.push(s));
      const result = await socket.timeout(3000).emitWithAck('room:join', { roomId: 'DEL', playerId, name: playerId, playerSecret: `secret-${playerId}` });
      assert.equal(result.ok, true);
      return { socket, states, last: () => states.at(-1) };
    };
    const dm = await join('dm');
    await join('player');
    await pause(300);
    const act = payload => dm.socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: dm.last().activeSceneId, ...payload });
    const names = () => dm.last().scenes.map(s => s.name);
    // Pemain tidak boleh menghapus.
    const player = sockets[1];
    assert.deepEqual(await player.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'main', type: 'scene:delete', id: 'side' }), { error: 'Scene tidak tersedia.' });
    // Scene utama dilindungi.
    assert.match((await act({ type: 'scene:delete', id: 'main' })).error, /scene utama/);
    // Scene tempat pemain dipisahkan dilindungi.
    await act({ type: 'scene:activate', id: 'side' });
    await pause(200);
    await act({ type: 'scene:send', players: ['player'] });
    await pause(200);
    assert.match((await act({ type: 'scene:delete', id: 'side' })).error, /Masih ada pemain/);
    // Scene yang sedang dibuka GM (Cadangan, tanpa pemain) bisa dihapus; GM pindah ke scene utama.
    await act({ type: 'scene:activate', id: 'spare' });
    await pause(200);
    assert.deepEqual(await act({ type: 'scene:delete', id: 'spare' }), { ok: true });
    await pause(300);
    assert.deepEqual(names(), ['Utama', 'Samping']);
    assert.equal(dm.last().activeSceneId, 'main', 'GM pindah ke scene utama');
    // Undo mengembalikan scene yang terhapus.
    assert.equal((await dm.socket.timeout(3000).emitWithAck('campaign:undo')).ok, true);
    await pause(300);
    assert.deepEqual(names().sort(), ['Cadangan', 'Samping', 'Utama']);
    // Urutkan scene: harus berisi semua scene tepat sekali.
    const ids = dm.last().scenes.map(s => s.id);
    const openBefore = dm.last().activeSceneId;
    assert.match((await act({ type: 'scene:reorder', ids: ids.slice(1) })).error, /tidak valid/, 'kurang satu scene');
    assert.match((await act({ type: 'scene:reorder', ids: [ids[0], ids[0], ids[1]] })).error, /tidak valid/, 'kembar');
    assert.deepEqual(await act({ type: 'scene:reorder', ids: [...ids].reverse() }), { ok: true });
    await pause(300);
    assert.deepEqual(dm.last().scenes.map(s => s.id), [...ids].reverse());
    assert.equal(dm.last().activeSceneId, openBefore, 'urutan tidak mengubah scene yang dibuka');
  } finally {
    sockets.forEach(s => s.disconnect());
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});
