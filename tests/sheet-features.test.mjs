import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';
import { spellRoll, castSpell, slotLeft } from '../dist-server/spell-cast.js';
import { rollEffects, itemTotals } from '../dist-server/effects.js';
import { applyRest } from '../dist-server/rest.js';

const mods = { str: 0, dex: 2, con: 1, int: 3, wis: 4, cha: 0 };
const make = (classId, level, extra = {}) => ({
  id: `c-${classId}`, ownerId: 'player', revision: 1, ruleset: 'srd-2024', hp: 20, tempHp: 0, slotsUsed: 0, deathSuccess: 0, deathFailure: 0, conditions: [],
  build: { ruleset: 'srd-2024', classId, level, race: 'human', choices: {}, cantrips: [], spells: [] },
  sheet: { name: classId, level, modifiers: mods, hp: 20, ac: 13, initiative: 2, proficiency: 3, features: [], attacks: [{ id: 'mace', name: 'Mace', bonus: 2, damage: '1d6' }], skills: [{ id: 'perception', bonus: 4, proficient: true }], saves: [], spellAbility: 'wis', spellDC: 14, spellAttack: 6, cantrips: ['sacred-flame', 'fire-bolt'], spells: [], prepared: ['cure-wounds', 'fireball', 'hold-person', 'detect-magic', 'heal'], slotsByLevel: { 1: 4, 2: 3, 3: 3, 4: 1, 5: 1, 6: 1, 7: 1 } },
  ...extra,
});

test('rumus spell: upcast, modifier, cantrip naik level, heal tetap', () => {
  const c = make('cleric', 13);
  assert.equal(spellRoll(c, 'fireball', 3).text, '8d6');
  assert.equal(spellRoll(c, 'fireball', 5).text, '10d6', 'Fireball +1d6 per slot (bukan 8d6)');
  assert.equal(spellRoll(c, 'cure-wounds', 2).text, '4d8+4', 'Cure Wounds 2d8/slot + WIS');
  assert.equal(spellRoll(c, 'cure-wounds', 1).kind, 'heal');
  assert.equal(spellRoll(c, 'sacred-flame', 0).text, '3d8', 'cantrip level 13 = 3 dadu');
  assert.equal(spellRoll(c, 'heal', 7).text, '80', 'Heal 70 + 10 per slot');
  assert.equal(spellRoll(c, 'hold-person', 2), null, 'tanpa damage');
});

test('cast: memakai slot, upcast, ritual tanpa slot, konsentrasi, slot habis, Rage menolak', () => {
  const c = make('cleric', 13);
  assert.match(castSpell(c, 'fireball', 4, false).note, /Cast Fireball · slot level 4 \(upcast\) · sisa 0 · DC 14 Dexterity save · damage 9d6 Fire/);
  assert.equal(slotLeft(c, 4), 0);
  assert.match(castSpell(c, 'fireball', 4, false).error, /habis/);
  assert.match(castSpell(c, 'fireball', 2, false).error, /slot level 3 atau lebih/);
  assert.match(castSpell(c, 'detect-magic', 0, true).note, /ritual/);
  assert.match(castSpell(c, 'hold-person', 2, false).note, /konsentrasi/);
  assert.equal(c.concentration, 'hold-person');
  assert.match(castSpell(c, 'shield', 1, false).error, /belum prepared/);
  c.active = ['rage'];
  assert.match(castSpell(c, 'cure-wounds', 1, false).error, /Rage/);
});

test('item sihir: bonus senjata tertentu, AC, save, check, spell; attunement dihitung', () => {
  const c = make('cleric', 5, { items: [
    { id: 'a', name: 'Mace +1', active: true, weapon: 'mace', attack: 1, damage: 1 },
    { id: 'b', name: 'Ring of Protection', active: true, attune: true, ac: 1, save: 1 },
    { id: 'c', name: 'Mati', active: false, check: 5 },
  ] });
  assert.equal(rollEffects(c, 'attack', 'mace').toHit, 1);
  assert.equal(rollEffects(c, 'attack', 'dagger').toHit, 0, 'senjata lain tidak');
  assert.equal(rollEffects(c, 'damage', 'mace').damageFlat, 1);
  assert.equal(rollEffects(c, 'save', 'wis').bonus, 1);
  assert.equal(rollEffects(c, 'death', 'death').bonus, 1, 'death save juga saving throw');
  assert.equal(rollEffects(c, 'skill', 'perception').bonus, 0, 'item mati tidak dihitung');
  assert.equal(itemTotals(c).ac, 1);
});

test('Human dapat Heroic Inspiration saat Long Rest', () => {
  const c = make('fighter', 1);
  applyRest(c, 'short');
  assert.equal(c.heroicInspiration, undefined);
  applyRest(c, 'long');
  assert.equal(c.heroicInspiration, true);
});

test('lewat server: cast, roll damage spell, item, Death Save, lempar ulang dengan Heroic Inspiration', { timeout: 90000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'sheetfeat-'));
  const scene = newScene('Utama', 'main');
  const cleric = make('cleric', 5);
  const down = make('fighter', 3, { id: 'c-down', hp: 0 });
  const rooms = { SF: { id: 'SF', title: 'SF', dmKey: 'k', map: null, members: {}, messages: [], tokens: [], scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {}, characters: [cleric, down] } };
  writeFileSync(join(data, 'rooms.json'), JSON.stringify(rooms));
  const port = 50500 + Math.floor(Math.random() * 200), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  const pause = ms => new Promise(r => setTimeout(r, ms));
  let socket;
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await pause(100); } }
    socket = io(base, { transports: ['websocket'], reconnection: false, timeout: 3000 });
    await once(socket, 'connect');
    let state;
    socket.on('room:state', s => { state = s; });
    socket.on('room:patch', ({ patch }) => { state = { ...state, ...patch }; });
    assert.equal((await socket.timeout(3000).emitWithAck('room:join', { roomId: 'SF', playerId: 'player', name: 'P', playerSecret: 's' })).ok, true);
    const act = (id, p) => socket.timeout(5000).emitWithAck('character:action', { id, ...p });
    const roll = async p => { const res = await socket.timeout(30000).emitWithAck('dice:roll', p); await pause(250); return res; };
    const last = () => state.messages.at(-1);
    const char = id => state.characters.find(c => c.id === id);
    // Cast Fireball dengan slot 3.
    assert.equal((await act(cleric.id, { type: 'cast', spell: 'fireball', slot: 3 })).ok, true);
    await pause(200);
    assert.match(last().text, /Cast Fireball · slot level 3 · sisa 2 · DC 14 Dexterity save/);
    assert.equal(char(cleric.id).spellSlotsUsed['3'], 1);
    // Roll damage Fireball slot 4 = 9d6.
    assert.equal((await roll({ characterId: cleric.id, kind: 'spell-roll', key: 'fireball', slot: 4, mode: 'normal' })).ok, true);
    assert.match(last().text, /^9d6 → \[(\d+, ){8}\d+\] = \d+ Fire$/);
    assert.equal(last().label, 'Fireball · damage (slot 4)');
    // Item: Mace +1 menambah attack.
    assert.equal((await act(cleric.id, { type: 'item', op: 'save', item: { name: 'Mace +1', weapon: 'mace', attack: 1, damage: 1 } })).ok, true);
    await roll({ characterId: cleric.id, kind: 'attack', key: 'mace', mode: 'normal' });
    assert.match(last().text, /^1d20\+3 → .*item \+1/);
    // Attunement maksimal 3.
    for (let i = 0; i < 3; i++) assert.equal((await act(cleric.id, { type: 'item', op: 'save', item: { name: `Ring ${i}`, attune: true, ac: 1 } })).ok, true);
    assert.match((await act(cleric.id, { type: 'item', op: 'save', item: { name: 'Ring 4', attune: true, ac: 1 } })).error, /Attunement maksimal 3/);
    // Death Save hanya saat HP 0; mengubah hitungan.
    assert.match((await roll({ characterId: cleric.id, kind: 'death', key: 'death', mode: 'normal' })).error, /HP 0/);
    assert.equal((await roll({ characterId: 'c-down', kind: 'death', key: 'death', mode: 'normal' })).ok, true);
    assert.equal(last().label, 'Death Save');
    assert.match(last().text, /→ (Nat 20|Nat 1|Sukses|Gagal)/);
    const d = char('c-down');
    assert.ok(d.hp === 1 || d.deathSuccess + d.deathFailure >= 1);
    // Heroic Inspiration: lempar ulang roll terakhir, lalu habis.
    assert.match((await roll({ characterId: cleric.id, reroll: true })).error, /Tidak punya Heroic Inspiration/);
    assert.equal((await act(cleric.id, { type: 'inspiration', on: true })).ok, true);
    await roll({ characterId: cleric.id, kind: 'save', key: 'wis', mode: 'normal' }).catch(() => {});
    await roll({ characterId: cleric.id, kind: 'attack', key: 'mace', mode: 'normal' });
    assert.equal((await roll({ characterId: cleric.id, reroll: true })).ok, true);
    assert.match(last().text, /lempar ulang · Heroic Inspiration/);
    assert.match(last().text, /^1d20\+3/, 'roll yang sama (attack mace)');
    assert.equal(char(cleric.id).heroicInspiration, undefined);
  } finally {
    socket?.disconnect();
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});

test('tas & potion: DM memberi 4 Potion of Healing, minum memulihkan HP & mengurangi jumlah, meminumkan ke teman yang pingsan, beri barang', { timeout: 90000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'bag-'));
  const scene = newScene('Utama', 'main');
  const a = make('fighter', 3, { id: 'c-a', hp: 5 });
  a.sheet.hp = 30;
  const b = make('rogue', 3, { id: 'c-b', ownerId: 'other', hp: 0, deathFailure: 2, conditions: ['Unconscious'] });
  b.sheet.hp = 20;
  scene.tokens = [{ id: 'tb', ownerId: 'other', name: 'Bram', image: '', x: 50, y: 50, characterId: 'c-b', hp: 0 }];
  const rooms = { BAG: { id: 'BAG', title: 'BAG', dmKey: 'k', map: null, members: { dm: { name: 'DM', secret: 's' } }, messages: [], tokens: scene.tokens, scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {}, characters: [a, b] } };
  writeFileSync(join(data, 'rooms.json'), JSON.stringify(rooms));
  const port = 50700 + Math.floor(Math.random() * 200), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  const pause = ms => new Promise(r => setTimeout(r, ms));
  let socket;
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await pause(100); } }
    socket = io(base, { transports: ['websocket'], reconnection: false, timeout: 3000 });
    await once(socket, 'connect');
    let state;
    socket.on('room:state', s => { state = s; });
    socket.on('room:patch', ({ patch }) => { state = { ...state, ...patch }; });
    assert.equal((await socket.timeout(3000).emitWithAck('room:join', { roomId: 'BAG', playerId: 'player', name: 'P', playerSecret: 's' })).ok, true);
    const act = (id, p) => socket.timeout(5000).emitWithAck('character:action', { id, ...p });
    const roll = async p => { const res = await socket.timeout(30000).emitWithAck('dice:roll', p); await pause(250); return res; };
    const mine = () => state.characters.find(c => c.id === 'c-a');
    assert.equal((await act('c-a', { type: 'bag', op: 'add', item: { ref: 'potion-of-healing', count: 4 } })).ok, true);
    await pause(200);
    assert.match(state.messages.at(-1).text, /Mendapat 4× Potion of Healing/);
    const potion = mine().bag[0];
    assert.deepEqual([potion.name, potion.count, potion.heal], ['Potion of Healing', 4, '2d4+2']);
    // Minum sendiri: HP naik 4..10.
    assert.equal((await roll({ characterId: 'c-a', kind: 'potion', key: potion.id, mode: 'normal' })).ok, true);
    assert.match(state.messages.at(-1).text, /^2d4\+2 → \[\d, \d\] \+ 2 = \d+ → fighter HP 5 → \d+\/30 · sisa 3$/);
    assert.ok(mine().hp >= 9 && mine().hp <= 15);
    // Minumkan ke teman yang pingsan: bangun, death save & Unconscious hilang.
    assert.equal((await roll({ characterId: 'c-a', kind: 'potion', key: potion.id, target: 'c-b', mode: 'normal' })).ok, true);
    assert.equal(state.messages.at(-1).label, 'Potion of Healing → rogue');
    assert.equal(mine().bag[0].count, 2);
    const token = state.scenes[0].tokens.find(t => t.id === 'tb');
    assert.ok(token.hp >= 4, 'HP token teman ikut naik');
    // Beri 1 ke teman; barang kustom; hapus.
    assert.equal((await act('c-a', { type: 'bag', op: 'give', itemId: potion.id, to: 'c-b', count: 1 })).ok, true);
    await pause(150);
    assert.equal(mine().bag[0].count, 1);
    assert.equal((await act('c-a', { type: 'bag', op: 'add', item: { name: 'Kunci Perak', desc: 'Membuka gudang bawah tanah', count: 1 } })).ok, true);
    await pause(150);
    assert.equal(mine().bag.length, 2);
    const key = mine().bag.find(i => i.name === 'Kunci Perak');
    assert.match((await roll({ characterId: 'c-a', kind: 'potion', key: key.id, mode: 'normal' })).error, /tidak bisa diminum/);
    assert.equal((await act('c-a', { type: 'bag', op: 'remove', itemId: key.id })).ok, true);
    // Minum potion terakhir: hilang dari tas.
    await roll({ characterId: 'c-a', kind: 'potion', key: potion.id, mode: 'normal' });
    assert.match(state.messages.at(-1).text, /habis$/);
    assert.equal(mine().bag, undefined);
  } finally {
    socket?.disconnect();
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});
