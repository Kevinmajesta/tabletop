import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';

test('GM mengosongkan obrolan; token bisa dicerminkan pemiliknya', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'chat-clear-'));
  const scene = newScene('Utama', 'main');
  scene.tokens = [{ id: 'hero', ownerId: 'player', name: 'Hero', image: '', x: 50, y: 50 }, { id: 'orc', ownerId: 'dm', name: 'Orc', image: '', x: 40, y: 40 }];
  const messages = Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, name: 'A', text: `pesan ${i}`, time: i, kind: 'chat' }));
  const rooms = { CHT: { id: 'CHT', title: 'CHT', dmKey: 'dm-key', map: null, members: {}, messages, tokens: scene.tokens, scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {} } };
  writeFileSync(join(data, 'rooms.json'), JSON.stringify(rooms));
  const port = 46000 + Math.floor(Math.random() * 1000), base = `http://localhost:${port}`;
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
      let state;
      socket.on('room:state', s => { state = s; });
      socket.on('room:patch', ({ patch }) => { state = { ...state, ...patch }; });
      const result = await socket.timeout(3000).emitWithAck('room:join', { roomId: 'CHT', playerId, name: playerId, playerSecret: `secret-${playerId}` });
      assert.equal(result.ok, true);
      return { socket, last: () => state };
    };
    const dm = await join('dm');
    const player = await join('player');
    await pause(300);
    assert.equal(player.last().messages.length, 80);
    assert.match((await player.socket.timeout(3000).emitWithAck('chat:clear')).error, /Hanya DM/);
    assert.deepEqual(await dm.socket.timeout(3000).emitWithAck('chat:clear'), { ok: true });
    await pause(300);
    assert.equal(player.last().messages.length, 0, 'pemain melihat obrolan kosong');
    assert.equal(dm.last().messages.length, 0);
    // Cermin token.
    const act = (who, p) => who.socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'main', type: 'token:update', ...p });
    assert.deepEqual(await act(player, { id: 'hero', flipped: true }), { ok: true });
    await pause(200);
    const hero = () => dm.last().scenes[0].tokens.find(t => t.id === 'hero');
    assert.equal(hero().flipped, true);
    assert.match((await act(player, { id: 'orc', flipped: true })).error, /bukan milikmu/);
    await act(player, { id: 'hero', flipped: false });
    await pause(200);
    assert.equal(hero().flipped, undefined);
  } finally {
    sockets.forEach(s => s.disconnect());
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});
