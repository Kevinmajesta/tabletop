import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { io } from 'socket.io-client';
import { dedupeMembers, mergeMembers } from '../dist-server/members.js';
import { newScene } from '../dist-server/tabletop.js';

test('menggabung identitas lama: kepemilikan, peserta minigame, skor, lalu anggota lama dihapus', () => {
  const room = {
    members: { a1: { name: 'Miko', secret: 'x' }, a2: { name: 'miko ', secret: 'y' }, b: { name: 'Han', secret: 'z' } },
    characters: [{ ownerId: 'a1' }, { ownerId: 'b' }],
    scenes: [{ tokens: [{ ownerId: 'a1' }, { ownerId: 'b' }] }],
    minigames: [{ players: ['a1', 'b', 'a2'], scores: { a1: 2, a2: 1, b: 5 }, choices: { a1: 'batu' } }],
  };
  mergeMembers(room, 'a2', ['a1']);
  assert.deepEqual(Object.keys(room.members).sort(), ['a2', 'b']);
  assert.equal(room.characters[0].ownerId, 'a2');
  assert.equal(room.scenes[0].tokens[0].ownerId, 'a2');
  assert.deepEqual(room.minigames[0].players, ['a2', 'b']);
  assert.deepEqual(room.minigames[0].scores, { a2: 3, b: 5 });
  assert.deepEqual(room.minigames[0].choices, { a2: 'batu' });
});

test('server: DM menghapus anggota beserta datanya di semua map, termasuk pemain yang sedang online', { timeout: 20000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'party-remove-'));
  const file = join(data, 'rooms.json');
  const map1 = newScene('Map 1', 's1'), map2 = newScene('Map 2', 's2');
  const token = (id, ownerId, extra = {}) => ({ id, ownerId, name: id, image: '/uploads/shared.png', x: 50, y: 50, ...extra });
  const mark = (id, ownerId) => ({ id, ownerId, kind: 'line', a: { x: 10, y: 10 }, b: { x: 20, y: 20 }, text: '' });
  map1.tokens = [token('keep1', 'keep'), token('gone1', 'gone', { characterId: 'char-gone' }), token('shared-game', 'dm', { minigame: 'connectfour' })];
  map1.marks = [mark('gone-mark', 'gone'), mark('keep-mark', 'dm')];
  map1.thread = { tokenId: 'gone1', points: [] };
  map1.walked = { gone1: 15, keep1: 20 };
  map1.combat = { active: true, round: 2, turn: 1, ids: ['keep1', 'gone1'] };
  map2.tokens = [token('gone2', 'gone'), token('keep2', 'keep'), token('offline2', 'offline')];
  const member = name => ({ name, secret: `secret-${name}` });
  const item = (id, ownerId) => ({ id, ownerId, image: '/uploads/shared.png', name: id, size: 1, createdAt: 0 });
  const character = (id, ownerId, name) => ({ id, ownerId, revision: 1, build: { classId: 'fighter' }, sheet: { name, level: 1, features: [] }, currency: {} });
  const msg = (id, name, authorId) => ({ id, name, authorId, text: 'Pesan', kind: 'chat', time: 0 });
  const room = {
    id: 'PARTY', title: 'Cleanup', dmKey: 'party-key', map: null, tokens: map1.tokens,
    members: { dm: member('Admin'), gm2: { ...member('GM kedua'), dm: true }, gone: member('Miko'), keep: member('Han'), offline: member('UI') },
    characters: [character('char-gone', 'gone', 'Zen'), character('char-keep', 'keep', 'Han')],
    library: [item('lib-gone', 'gone'), item('lib-keep', 'keep'), item('lib-offline', 'offline')],
    messages: [msg('old-miko', 'Miko'), msg('old-zen', 'Zen'), msg('keep-miko-label', 'Miko', 'keep')],
    minigames: [{ tokenId: 'shared-game', kind: 'connectfour', round: 4, phase: 'open', players: ['gone', 'keep'], scores: { gone: 2, keep: 3 }, choices: { gone: 'play' }, result: '', board: ['red'], turn: 1 }],
    scenes: [map1, map2], activeSceneId: 's1', preparedSceneId: 's1', playerScenes: { gone: 's2', keep: 's1' },
  };
  writeFileSync(file, JSON.stringify({ PARTY: room }));
  const probe = createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: 'ignore' });
  const sockets = [];
  const pause = () => new Promise(resolve => setTimeout(resolve, 100));
  async function waitFor(get) {
    for (let i = 0; i < 60; i++) { const value = await get(); if (value) return value; await pause(); }
    assert.fail('Server state did not settle');
  }
  async function connect(playerId, name, dmKey) {
    const client = io(base, { autoConnect: false, reconnection: false, transports: ['websocket'] });
    sockets.push(client);
    let state;
    client.on('room:state', v => { state = v; });
    client.connect();
    await once(client, 'connect');
    const joined = await client.timeout(3000).emitWithAck('room:join', { roomId: 'PARTY', playerId, name, playerSecret: `secret-${name}`, dmKey });
    if (joined.ok) await waitFor(() => state);
    return { client, joined, state: () => state };
  }
  try {
    await waitFor(async () => { try { await fetch(base); return true; } catch { return false; } });
    const dm = await connect('dm', 'Admin', 'party-key'), gone = await connect('gone', 'Miko'), keep = await connect('keep', 'Han');
    const remove = (client, id) => client.timeout(3000).emitWithAck('member:remove', id);
    assert.match((await remove(keep.client, 'gone')).error, /Hanya DM/);
    assert.match((await remove(dm.client, 'dm')).error, /Dungeon Master/);
    assert.match((await remove(dm.client, 'gm2')).error, /Dungeon Master/);
    gone.client.emit('chat:send', 'Pesan dari Miko');
    await waitFor(() => dm.state().messages.some(message => message.text === 'Pesan dari Miko'));
    const notified = once(gone.client, 'member:removed');
    const disconnected = once(gone.client, 'disconnect');
    assert.equal((await remove(dm.client, 'gone')).ok, true);
    await notified;
    await disconnected;
    assert.equal((await remove(dm.client, 'offline')).ok, true);
    await waitFor(() => !keep.state().members.some(member => ['gone', 'offline'].includes(member.id)));
    assert.deepEqual(keep.state().messages.map(message => message.id), ['keep-miko-label']);
    assert.deepEqual(keep.state().tokens.map(token => token.id), ['keep1', 'shared-game']);
    assert.equal(keep.state().scenes[0].combat.round, 3);
    assert.deepEqual(keep.state().scenes[0].combat.ids, ['keep1']);
    assert.equal(keep.state().minigames[0].phase, 'waiting');
    assert.deepEqual(keep.state().minigames[0].players, ['keep']);
    assert.deepEqual(keep.state().minigames[0].scores, { keep: 3 });
    assert.equal(dm.state().removedMemberIds, undefined);
    assert.equal((await connect('gone', 'Miko')).joined.removed, true);
    assert.equal((await connect('offline', 'UI')).joined.removed, true);
    const saved = await waitFor(() => {
      const campaign = JSON.parse(readFileSync(file, 'utf8')).PARTY;
      return campaign.removedMemberIds?.length === 2 && campaign;
    });
    assert.deepEqual(saved.scenes[1].tokens.map(token => token.id), ['keep2']);
    assert.deepEqual(saved.scenes[0].marks.map(mark => mark.id), ['keep-mark']);
    assert.equal(saved.scenes[0].thread, undefined);
    assert.deepEqual(saved.scenes[0].walked, { keep1: 20 });
    assert.deepEqual(saved.characters.map(character => character.id), ['char-keep']);
    assert.deepEqual(saved.library.map(item => item.id), ['lib-keep']);
    assert.deepEqual(saved.playerScenes, { keep: 's1' });
    assert.equal((await connect('miko-new', 'Miko')).joined.ok, true);
  } finally {
    sockets.forEach(socket => socket.disconnect());
    if (server.exitCode === null) { server.kill(); await once(server, 'exit'); }
    rmSync(data, { recursive: true, force: true });
  }
});

test('merapikan data lama: satu nama satu anggota, pemilik karakter yang dipertahankan, yang online tidak dihapus', () => {
  const members = {};
  const names = ['DM', 'Miko', 'Han', 'Mariadi', 'DM', 'DM', 'Miko', 'Mariadi', 'han', 'DM', 'DM', 'TESDT', 'Miko', 'han', 'Mariadi'];
  names.forEach((n, i) => { members['id' + i] = { name: n, secret: 's' }; });
  const room = { members, characters: [{ ownerId: 'id1' }], scenes: [{ tokens: [{ ownerId: 'id6' }, { ownerId: 'id1' }] }], minigames: [] };
  const removed = dedupeMembers(room, id => id === 'id9');
  assert.equal(Object.keys(room.members).length, 5);
  assert.equal(removed, names.length - 5);
  assert.ok(room.members.id1, 'Miko yang memiliki karakter dipertahankan');
  assert.ok(room.members.id9, 'DM yang sedang online dipertahankan');
  assert.equal(room.scenes[0].tokens[0].ownerId, 'id1');
  // Tanpa kepemilikan, yang paling baru terdaftar dipertahankan.
  assert.ok(room.members.id14 && !room.members.id3, 'Mariadi terbaru dipertahankan');
});

test('server: masuk lagi dengan nama sama tidak menambah anggota, karakter ikut pindah, data lama dirapikan saat start', async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'members-'));
  // Data lama yang sudah menumpuk: tiga "Miko" offline.
  writeFileSync(join(data, 'rooms.json'), JSON.stringify({
    OLD1: { id: 'OLD1', title: 'Lama', dmKey: 'k', map: null, tokens: [], messages: [], members: { m1: { name: 'Miko', secret: 'a' }, m2: { name: 'Miko', secret: 'b' }, m3: { name: 'miko', secret: 'c' } } },
  }));
  const port = 47000 + Math.floor(Math.random() * 1000), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: 'ignore' });
  const sockets = [];
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const room = await (await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
    async function connect(name, id, roomId = room.id) {
      const s = io(base); sockets.push(s);
      let state;
      s.on('room:state', r => { state = r; });
      await new Promise(r => s.once('connect', r));
      const res = await new Promise(r => s.emit('room:join', { roomId, name, playerId: id, playerSecret: 'secret-' + id }, r));
      assert.equal(res.ok, true, JSON.stringify(res));
      await new Promise(r => setTimeout(r, 250));
      return { s, get state() { return state; } };
    }
    // Data lama: tiga Miko sudah jadi satu.
    const old = await connect('Han', 'h-old', 'OLD1');
    assert.equal(old.state.members.filter(m => m.name.toLowerCase() === 'miko').length, 1);
    old.s.disconnect();

    const first = await connect('Miko', 'miko-1');
    first.s.disconnect();
    await new Promise(r => setTimeout(r, 200));
    // Masuk lagi dari "browser lain" (identitas baru) dengan nama sama, beda huruf besar kecil.
    const second = await connect('miko', 'miko-2');
    const watcher = await connect('Han', 'han-1');
    const mikos = watcher.state.members.filter(m => m.name.toLowerCase() === 'miko');
    assert.equal(mikos.length, 1, 'tidak ada anggota ganda');
    assert.equal(mikos[0].id, 'miko-2');
    // Dua perangkat online bersamaan dengan nama sama tidak saling menghapus.
    const third = await connect('Miko', 'miko-3');
    const both = third.state.members.filter(m => m.name.toLowerCase() === 'miko');
    assert.equal(both.length, 2);
    assert.ok(both.every(m => m.online));
    // Salah satu perangkat keluar: identitasnya digabung ke yang masih online, tidak tertinggal sebagai ganda.
    second.s.disconnect();
    await new Promise(r => setTimeout(r, 400));
    const after = watcher.state.members.filter(m => m.name.toLowerCase() === 'miko');
    assert.equal(after.length, 1, JSON.stringify(after));
    assert.equal(after[0].id, 'miko-3');
    assert.equal(after[0].online, true);
  } finally {
    sockets.forEach(s => s.disconnect());
    server.kill();
    await new Promise(r => server.once('exit', r));
    rmSync(data, { recursive: true, force: true });
  }
});
