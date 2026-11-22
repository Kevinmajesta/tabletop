import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';
import { cellCenter } from '../dist-server/minefield.js';
import { makePuzzle, countSolutions, newAltar, armAltar, placeRune, conflicts, altarView, runes, givensFor, SIZE, DEFAULT_RECT, cellCenterOf, indexAt, altarRect } from '../dist-server/rune-altar.js';

function seeded(seed) { let s = seed >>> 0; return max => { s = (s * 1664525 + 1013904223) >>> 0; return s % max; }; }
const boxOf = i => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3);

test('soal 9x9 selalu sah dan jawabannya tunggal di ketiga tingkat', () => {
  for (const d of ['mudah', 'sedang', 'sulit']) for (let seed = 1; seed <= 12; seed++) {
    const { givens, solution } = makePuzzle(d, seeded(seed));
    assert.equal(givens.filter(Boolean).length, givensFor[d], `${d}: jumlah rune awal`);
    // Jawaban memenuhi aturan Sudoku 9x9 (blok 3x3).
    for (let k = 0; k < 9; k++) {
      assert.equal(new Set(solution.slice(k * 9, k * 9 + 9)).size, 9, 'baris');
      assert.equal(new Set(solution.filter((_, i) => i % 9 === k)).size, 9, 'kolom');
      assert.equal(new Set(solution.filter((_, i) => boxOf(i) === k)).size, 9, 'blok');
    }
    assert.ok(givens.every((g, i) => !g || g === solution[i]), 'rune awal sesuai jawaban');
    assert.equal(countSolutions(givens.map(g => (g ? runes.indexOf(g) : -1))), 1, `${d} seed ${seed}: jawaban tunggal`);
  }
});

test('menaruh rune: rune terukir terkunci, pembawa rune ditegakkan, penuh salah menyebut jumlah, penuh benar menyala', () => {
  const a = newAltar();
  a.difficulty = 'mudah';
  armAltar(a, seeded(5));
  const given = a.givens.findIndex(Boolean);
  const empty = a.givens.map((g, i) => (g ? -1 : i)).filter(i => i >= 0);
  assert.match(placeRune(a, given, 'fire', 'p1', false), /terukir/);
  a.holders = { fire: 'p1' };
  const target = empty.find(i => a.solution[i] === 'fire');
  assert.match(placeRune(a, target, 'fire', 'p2', false), /tidak membawa/);
  assert.equal(placeRune(a, target, 'fire', 'p1', false), null);
  assert.match(placeRune(a, target, null, 'p2', false), /Hanya pembawa Angka 1/);
  // Isi semua dengan jawaban, kecuali satu kotak yang sengaja salah.
  const wrongAt = empty.find(i => a.solution[i] !== 'fire' && a.solution[i] !== 'water');
  for (const i of empty) placeRune(a, i, i === wrongAt ? (a.solution[i] === 'moon' ? 'sun' : 'moon') : a.solution[i], 'dm', true);
  assert.equal(Object.keys(a.placed).length + a.givens.filter(Boolean).length, 81);
  assert.equal(a.solved, false);
  assert.equal(a.wrong, 1);
  assert.ok(conflicts(a).size >= 2, 'rune kembar ditandai');
  assert.equal(placeRune(a, wrongAt, a.solution[wrongAt], 'dm', true), null);
  assert.equal(a.solved, true);
  assert.equal(a.wrong, undefined);
  assert.equal(conflicts(a).size, 0);
  assert.match(placeRune(a, empty[0], null, 'dm', true), /sudah menyala/);
  const grid = { columns: 20, width: 2210, height: 1690, offsetX: 0, offsetY: 0 };
  assert.deepEqual(altarView(a, false, grid).solution, []);
  assert.equal(altarView(a, true, grid).solution.length, SIZE * SIZE);
});

test('lewat server: pemain harus berdiri di kotak altar, tidak melihat jawaban; GM melihat jawaban', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'altar-'));
  const scene = newScene('Kuil', 'scene');
  // Grid sengaja 20 kolom (bukan 17 seperti peta): altar harus tetap pas karena letaknya dalam persen peta.
  scene.grid = { ...scene.grid, columns: 20, width: 2210, height: 1690 };
  const start = cellCenter({ c: 1, r: 1 }, scene.grid);
  scene.tokens = [{ id: 'hero', ownerId: 'player', name: 'Hero', image: '', ...start }];
  const rooms = { ALT: { id: 'ALT', title: 'ALT', dmKey: 'dm-key', map: null, members: {}, messages: [], tokens: scene.tokens, scenes: [scene], activeSceneId: scene.id, preparedSceneId: scene.id } };
  writeFileSync(join(data, 'rooms.json'), JSON.stringify(rooms));
  const port = 45000 + Math.floor(Math.random() * 1000), base = `http://localhost:${port}`;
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
      const result = await socket.timeout(3000).emitWithAck('room:join', { roomId: 'ALT', playerId, name: playerId, playerSecret: `secret-${playerId}` });
      assert.equal(result.ok, true);
      return { socket, states, altar: () => states.at(-1).scenes[0].runeAltar };
    };
    const dm = await join('dm');
    const player = await join('player');
    await pause(300);
    const act = (who, payload) => who.socket.timeout(3000).emitWithAck('tabletop:action', { sceneId: 'scene', ...payload });
    await act(dm, { type: 'altar:setup', rect: 'default' });
    await pause(200);
    assert.equal(player.altar(), undefined, 'draf tidak terlihat pemain');
    await act(dm, { type: 'altar:arm' });
    await pause(300);
    assert.equal(dm.altar().solution.length, 81, 'GM melihat jawaban');
    assert.deepEqual(player.altar().solution, [], 'pemain tidak melihat jawaban');
    assert.deepEqual(await act(player, { type: 'altar:place', rune: 'fire' }), { error: 'Berdirilah di salah satu kotak altar dulu.' });
    // Pindahkan token ke kotak kosong altar.
    const empty = dm.altar().givens.findIndex(g => !g);
    // Token di tengah kotak altar (koordinat persen peta), tanpa snap grid.
    player.socket.emit('token:move', { id: 'hero', ...cellCenterOf(DEFAULT_RECT, empty) });
    await pause(300);
    const rune = dm.altar().solution[empty];
    assert.deepEqual(await act(player, { type: 'altar:place', rune }), { ok: true });
    await pause(200);
    assert.equal(player.altar().placed[empty].rune, rune);
    // Pembawa rune: GM memberikan rune itu ke orang lain, pemain tidak bisa mencabutnya.
    await act(dm, { type: 'altar:holders', holders: { [rune]: 'dm' } });
    assert.match((await act(player, { type: 'altar:place', rune: null })).error, /Hanya pembawa Angka/);
  } finally {
    sockets.forEach(s => s.disconnect());
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});


test('letak altar dalam persen peta: pas dengan petak peta berapa pun kolom grid-nya; altar lama dikonversi', () => {
  // Pojok kiri-atas altar di peta = 4/17 lebar, 2/13 tinggi; kotak terakhir di 13/17, 11/13.
  assert.ok(Math.abs(DEFAULT_RECT.x0 - (4 / 17) * 100) < 1e-9 && Math.abs(DEFAULT_RECT.y1 - (11 / 13) * 100) < 1e-9);
  assert.equal(indexAt(DEFAULT_RECT, cellCenterOf(DEFAULT_RECT, 0)), 0);
  assert.equal(indexAt(DEFAULT_RECT, cellCenterOf(DEFAULT_RECT, 80)), 80);
  assert.equal(indexAt(DEFAULT_RECT, { x: DEFAULT_RECT.x0 - 0.1, y: 50 }), -1, 'di luar altar');
  // Altar versi lama (kotak grid) dikonversi ke persen peta.
  const old = altarRect({ origin: { c: 4, r: 2 }, armed: true }, { columns: 17, width: 2210, height: 1690, offsetX: 0, offsetY: 0 });
  assert.deepEqual(altarRect({ origin: { c: 14, r: 4 }, armed: false }, { columns: 30, width: 2210, height: 1690, offsetX: 0, offsetY: 0 }), DEFAULT_RECT, 'draf lama pindah ke letak bawaan');
  for (const k of ['x0', 'y0', 'x1', 'y1']) assert.ok(Math.abs(old[k] - DEFAULT_RECT[k]) < 1e-6, k);
});
