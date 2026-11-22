import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';
import { newMinefield, armMinefield, solvable, walkField, pokeCell, cellCenter, cellOf, pathCells, key, minefieldView, normalizeMinefield } from '../dist-server/minefield.js';

function seeded(seed) { let s = seed >>> 0; return max => { s = (s * 1664525 + 1013904223) >>> 0; return s % max; }; }
const grid = newScene('x', 'x').grid; // 20 kolom, 1200x800 -> 14 baris

test('ladang selalu bisa dipecahkan tanpa menebak dari kotak masuk', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const f = newMinefield({ c0: 2, r0: 1, c1: 15, r1: 11 });
    f.entry = { c: 2, r: 6 }; f.exit = { c: 15, r: 6 }; f.density = 0.2;
    const placed = armMinefield(f, seeded(seed));
    assert.ok(placed >= 15, `seed ${seed}: cukup banyak ranjau (${placed})`);
    assert.ok(solvable(f.area, new Set(Object.keys(f.mines)), f.entry, f.exit));
    assert.ok(key(f.entry) in f.open, 'kotak masuk terbuka');
    assert.equal(f.open[key(f.entry)], 0, 'kotak masuk bernilai 0');
    assert.ok(!f.mines[key(f.exit)]);
  }
});

test('berjalan: kotak aman terbuka dengan angka, ranjau api menghentikan langkah di kawah', () => {
  const f = newMinefield({ c0: 0, r0: 0, c1: 9, r1: 9 });
  f.armed = true;
  f.mines = { '5,2': 'fire', '7,2': 'fire' };
  const from = cellCenter({ c: 0, r: 2 }, grid);
  const walk = walkField(f, grid, from, cellCenter({ c: 9, r: 2 }, grid));
  assert.equal(walk.blasts.length, 1);
  assert.equal(walk.blasts[0].kind, 'fire');
  assert.deepEqual(cellOf(walk.stop, grid), { c: 5, r: 2 }, 'berhenti di kawah');
  assert.equal(f.open['4,2'], 1, 'kotak sebelum ranjau menunjukkan 1');
  assert.equal(f.craters['5,2'], 'fire');
  assert.ok(!f.mines['5,2']);
  const second = walkField(f, grid, cellCenter({ c: 5, r: 2 }, grid), cellCenter({ c: 8, r: 2 }, grid));
  assert.equal(second.blasts.length, 1, 'kawah lama aman dilewati, ranjau berikutnya meledak');
  assert.deepEqual(cellOf(second.stop, grid), { c: 7, r: 2 });
  assert.equal(pathCells(cellCenter({ c: 0, r: 0 }, grid), cellCenter({ c: 3, r: 3 }, grid), grid).length, 3, 'diagonal 3 kotak');
});

test('tongkat meledakkan ranjau atau membuka kotak aman; data lama jadi ranjau api; pemain tidak melihat ranjau', () => {
  const f = newMinefield({ c0: 0, r0: 0, c1: 9, r1: 9 });
  f.armed = true;
  f.mines = { '3,3': 'chain', '4,4': 'blast', '6,6': 'poison' };
  normalizeMinefield(f);
  assert.deepEqual(Object.values(f.mines), ['fire', 'fire', 'fire'], 'jenis lama jadi api');
  const { blasts } = pokeCell(f, { c: 3, r: 3 });
  assert.equal(blasts.length, 1, 'tidak ada ledakan berantai');
  assert.deepEqual(Object.keys(f.mines).sort(), ['4,4', '6,6']);
  delete f.mines['4,4'];
  const safe = pokeCell(f, { c: 0, r: 9 });
  assert.equal(safe.blasts.length, 0);
  assert.equal(safe.opened, true);
  assert.deepEqual(minefieldView(f, false).mines, {});
  assert.deepEqual(minefieldView(f, true).mines, { '6,6': 'fire' });
  f.revealAll = true;
  assert.deepEqual(minefieldView(f, false).mines, { '6,6': 'fire' });
});

test('lewat server: GM memasang ladang, pemain menginjak ranjau, meledak dan berhenti (tanpa damage otomatis); ranjau tetap rahasia', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'minefield-'));
  const scene = newScene('Ladang', 'scene');
  scene.tokens = [{ id: 'hero', ownerId: 'player', name: 'Hero', image: '', x: cellCenter({ c: 0, r: 5 }, grid).x, y: cellCenter({ c: 0, r: 5 }, grid).y, hp: 20, maxHp: 20 }];
  const rooms = { MINE: { id: 'MINE', title: 'MINE', dmKey: 'dm-key', map: null, members: {}, messages: [], tokens: scene.tokens, scenes: [scene], activeSceneId: scene.id, preparedSceneId: scene.id } };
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
      const states = [], blasts = [];
      socket.on('room:state', s => states.push(s));
      socket.on('mine:blast', b => blasts.push(b));
      const result = await socket.timeout(3000).emitWithAck('room:join', { roomId: 'MINE', playerId, name: playerId, playerSecret: `secret-${playerId}` });
      assert.equal(result.ok, true);
      return { socket, states, blasts, last: () => states.at(-1) };
    };
    const dm = await join('dm');
    const player = await join('player');
    await pause(300);
    const act = (who, payload) => who.socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'scene', ...payload });
    assert.deepEqual(await act(player, { type: 'mine:setup' }), { error: 'Hanya DM bisa memasang lantai jebakan.' });
    await act(dm, { type: 'mine:setup', area: { a: { c: 1, r: 2 }, b: { c: 10, r: 8 } }, entry: { c: 1, r: 5 }, exit: { c: 10, r: 5 }, density: 0.3, kinds: ['fire'] });
    await pause(200);
    assert.equal(player.last().scenes[0].minefield, undefined, 'belum aktif: pemain tidak melihat');
    await act(dm, { type: 'mine:arm' });
    await pause(300);
    const dmField = dm.last().scenes[0].minefield;
    const playerField = player.last().scenes[0].minefield;
    assert.ok(Object.keys(dmField.mines).length > 5, 'GM melihat ranjau');
    assert.deepEqual(playerField.mines, {}, 'pemain tidak melihat ranjau');
    assert.ok('1,5' in playerField.open, 'kotak masuk terbuka');
    // Seret token lurus ke arah sebuah ranjau.
    const [mineKey] = Object.keys(dmField.mines);
    const [mc, mr] = mineKey.split(',').map(Number);
    const at = cellCenter({ c: mc, r: mr }, grid);
    player.socket.emit('token:move', { id: 'hero', x: cellCenter({ c: 0, r: mr }, grid).x, y: at.y });
    await pause(300);
    player.socket.emit('token:move', { id: 'hero', x: at.x, y: at.y });
    await pause(500);
    const hero = player.last().tokens.find(t => t.id === 'hero');
    const firstMine = Object.keys(dmField.mines).map(k => k.split(',').map(Number)).filter(([, r]) => r === mr).map(([c]) => c).sort((a, b) => a - b)[0];
    assert.equal(cellOf(hero, grid).c, firstMine, 'berhenti di ranjau pertama di jalurnya');
    assert.equal(hero.hp, 20, 'HP tidak berubah otomatis; GM memerankan damage');
    assert.equal(player.blasts.length, 1);
    assert.ok(!player.last().messages.some(m => /menginjak/.test(m.text)), 'tidak ada pesan chat');
    // Terkunci sebentar setelah meledak.
    player.socket.emit('token:move', { id: 'hero', x: 99, y: hero.y });
    await pause(300);
    assert.equal(cellOf(player.last().tokens.find(t => t.id === 'hero'), grid).c, firstMine);
  } finally {
    sockets.forEach(s => s.disconnect());
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});

test('langkah diagonal satu kotak hanya menginjak kotak tujuan, tidak menyentuh kotak samping (keempat arah)', () => {
  for (const columns of [20, 30, 40]) {
    const g = { ...grid, columns, width: 2800, height: 1470 };
    for (const [dc, dr] of [[1, -1], [1, 1], [-1, -1], [-1, 1]]) {
      const f = newMinefield({ c0: 0, r0: 0, c1: 12, r1: 12 });
      f.armed = true;
      // Ranjau di kedua kotak samping jalur diagonal.
      f.mines = { [`${5 + dc},5`]: 'fire', [`5,${5 + dr}`]: 'fire' };
      const walk = walkField(f, g, cellCenter({ c: 5, r: 5 }, g), cellCenter({ c: 5 + dc, r: 5 + dr }, g));
      assert.equal(walk.blasts.length, 0, `kolom ${columns}, arah ${dc},${dr}: tidak boleh meledak`);
      assert.ok(`${5 + dc},${5 + dr}` in f.open, 'kotak tujuan terbuka');
    }
  }
});

test('koordinat yang sedikit melenceng (pembulatan dari browser) tetap dihitung sebagai langkah diagonal bersih', () => {
  const g = { ...grid, columns: 20, width: 2048, height: 1536 };
  for (const [dc, dr] of [[1, -1], [1, 1], [-1, -1], [-1, 1]]) for (const jitter of [-0.004, 0.003, 0.01]) {
    const f = newMinefield({ c0: 0, r0: 0, c1: 12, r1: 12 });
    f.armed = true;
    f.mines = { [`${5 + dc},5`]: 'fire', [`5,${5 + dr}`]: 'fire' };
    const from = cellCenter({ c: 5, r: 5 }, g), to = cellCenter({ c: 5 + dc, r: 5 + dr }, g);
    const walk = walkField(f, g, { x: from.x + jitter, y: from.y - jitter }, { x: Math.round(to.x * 100) / 100, y: Math.round(to.y * 100) / 100 + jitter });
    assert.equal(walk.blasts.length, 0, `arah ${dc},${dr} melenceng ${jitter}`);
  }
});
