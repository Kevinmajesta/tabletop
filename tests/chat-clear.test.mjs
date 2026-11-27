import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';

test('GM mengosongkan obrolan; token bisa dicerminkan dan diberi nama; pemain membuka pintu dekat', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'chat-clear-'));
  const scene = newScene('Utama', 'main');
  scene.marks = [{ id: 'near', ownerId: 'dm', kind: 'door', a: { x: 50, y: 52 }, b: { x: 53, y: 52 }, text: '', open: false }, { id: 'far', ownerId: 'dm', kind: 'window', a: { x: 90, y: 90 }, b: { x: 93, y: 90 }, text: '', open: false }];
  scene.tokens = [{ id: 'hero', ownerId: 'player', name: 'Hero', image: '', x: 50, y: 50 }, { id: 'orc', ownerId: 'dm', name: 'Orc', image: '', x: 40, y: 40 }];
  const messages = Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, name: 'A', text: `pesan ${i}`, time: i, kind: 'chat' }));
  const chars = [{ id: 'c-player', ownerId: 'player', revision: 1, hp: 10, conditions: [], build: {}, sheet: { name: 'Aria', hp: 10, features: [] } }, { id: 'c-other', ownerId: 'other', revision: 1, hp: 10, conditions: [], build: {}, sheet: { name: 'Bram', hp: 10, features: [] } }];
  scene.tokens[0].characterId = 'c-player';
  const rooms = { CHT: { characters: chars, id: 'CHT', title: 'CHT', dmKey: 'dm-key', map: null, members: {}, messages, tokens: scene.tokens, scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {} } };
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
    // Nama token boleh dikosongkan (NPC tanpa nama).
    assert.deepEqual(await act(dm, { id: 'orc', name: '   ' }), { ok: true });
    await pause(200);
    assert.equal(dm.last().scenes[0].tokens.find(t => t.id === 'orc').name, '');
    await act(player, { id: 'hero', name: 'Aria' });
    await pause(200);
    assert.equal(hero().name, 'Aria');
    // Pintu: pemain bisa membuka pintu dekat, tidak yang jauh, tidak yang terkunci.
    const door = (who, type, id) => who.socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'main', type, id });
    const mark = id => dm.last().scenes[0].marks.find(m => m.id === id);
    assert.deepEqual(await door(player, 'door:toggle', 'near'), { ok: true });
    await pause(200);
    assert.equal(mark('near').open, true);
    assert.match((await door(player, 'door:toggle', 'far')).error, /Terlalu jauh/);
    assert.match((await door(player, 'door:lock', 'near')).error, /Hanya DM/);
    assert.deepEqual(await door(dm, 'door:lock', 'near'), { ok: true });
    assert.match((await door(player, 'door:toggle', 'near')).error, /terkunci/);
    assert.deepEqual(await door(dm, 'door:toggle', 'far'), { ok: true }, 'DM tanpa batas jarak');
    await pause(200);
    assert.equal(mark('near').locked, true);
    assert.equal(mark('far').open, true);
    // Token bersama: pemain tidak bisa menggeser token DM, kecuali DM mencentang "bisa digeser semua pemain".
    const orcPos = () => dm.last().scenes[0].tokens.find(t => t.id === 'orc');
    player.socket.emit('token:move', { id: 'orc', x: 30, y: 30, final: true });
    await pause(200);
    assert.equal(orcPos().x, 40, 'token DM tidak tergeser');
    assert.match((await act(player, { id: 'hero', movable: true })).error, /Hanya DM/);
    assert.deepEqual(await act(dm, { id: 'orc', movable: true }), { ok: true });
    player.socket.emit('token:move', { id: 'orc', x: 30, y: 30, final: true });
    await pause(200);
    assert.equal(orcPos().x, 30, 'token bersama bisa digeser pemain');
    assert.match((await act(player, { id: 'orc', hp: 1 })).error, /bukan milikmu/, 'tetap tidak bisa diedit');
    // Hapus karakter: pemilik boleh hapus miliknya, tidak milik orang lain; DM boleh semua. Token tertaut lepas.
    const charAct = (who, p) => who.socket.timeout(3000).emitWithAck('character:action', p);
    assert.match((await charAct(player, { type: 'delete', id: 'c-other' })).error, /tidak tersedia/);
    assert.equal((await charAct(player, { type: 'delete', id: 'c-player' })).ok, true);
    await pause(200);
    assert.equal(hero().characterId, undefined, 'token lepas dari sheet');
    assert.equal((await charAct(dm, { type: 'delete', id: 'c-other' })).ok, true);
    await pause(200);
    assert.deepEqual(dm.last().characters, []);
  } finally {
    sockets.forEach(s => s.disconnect());
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});
