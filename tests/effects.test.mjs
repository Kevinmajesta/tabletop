import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';
import { effectsFor, passivesFor, rollEffects, toggleEffect, consumeEffects, usesStrength } from '../dist-server/effects.js';

const mods = { str: 2, dex: 3, con: 1, int: 1, wis: 0, cha: -1 };
const own = c => effectsFor(c).filter(e => e.group !== 'ally').map(e => e.id);
const make = (classId, level, subclassId, extra = {}) => ({
  id: `c-${classId}`, ownerId: 'player', revision: 1, ruleset: 'srd-2024', hp: 30, tempHp: 0, slotsUsed: 0, deathSuccess: 0, deathFailure: 0, conditions: [],
  build: { ruleset: 'srd-2024', classId, subclassId, level, choices: {}, cantrips: [], spells: [] },
  sheet: { name: classId, level, modifiers: mods, hp: 30, features: [], attacks: [], skills: [], saves: [] },
  ...extra,
});

test('daftar saklar per class dan efeknya pada roll', () => {
  const zen = make('barbarian', 3, 'path-of-the-world-tree');
  assert.deepEqual(own(zen), ['rage', 'reckless']);
  assert.deepEqual(effectsFor(zen).filter(e => e.group === 'ally').map(e => e.id), ['bless', 'guidance', 'shield-of-faith']);
  assert.deepEqual(passivesFor(zen).map(p => p.id), ['unarmored-defense', 'danger-sense']);
  assert.equal(usesStrength(zen, 'greataxe'), true, 'greataxe = STR');
  assert.equal(usesStrength(zen, 'rapier'), false, 'finesse dengan DEX lebih tinggi = DEX');
  assert.equal(usesStrength(zen, 'longbow'), false);
  // Rage: pakai 1 Rage, Temp HP Vitality of the Tree, +2 damage STR, advantage save STR, tidak untuk busur.
  const note = toggleEffect(zen, 'rage', true);
  assert.match(note.note, /Rage aktif/);
  assert.equal(zen.resourcesUsed.rage, 1);
  assert.equal(zen.tempHp, 3);
  assert.equal(rollEffects(zen, 'damage', 'greataxe').damageFlat, 2);
  assert.equal(rollEffects(zen, 'damage', 'longbow').damageFlat, 0);
  assert.equal(rollEffects(zen, 'save', 'str').advantage, true);
  assert.equal(rollEffects(zen, 'save', 'dex').advantage, true, 'Danger Sense');
  assert.equal(rollEffects(zen, 'attack', 'greataxe').advantage, false, 'Reckless belum menyala');
  toggleEffect(zen, 'reckless', true);
  assert.equal(rollEffects(zen, 'attack', 'greataxe').advantage, true);
  // Rage habis setelah 3x.
  toggleEffect(zen, 'rage', false);
  toggleEffect(zen, 'rage', true); toggleEffect(zen, 'rage', false);
  toggleEffect(zen, 'rage', true); toggleEffect(zen, 'rage', false);
  assert.match(toggleEffect(zen, 'rage', true).error, /habis/);

  const rogue = make('rogue', 5);
  assert.deepEqual(own(rogue), ['sneak-attack', 'steady-aim']);
  toggleEffect(rogue, 'sneak-attack', true);
  const sneak = rollEffects(rogue, 'damage', 'rapier');
  assert.deepEqual(sneak.dice.map(d => `${d.count}d${d.sides}`), ['3d6']);
  assert.deepEqual(sneak.consumed, ['sneak-attack'], 'sekali per giliran');
  assert.equal(rollEffects(rogue, 'damage', 'greataxe').dice.length, 0, 'bukan finesse/ranged');
  consumeEffects(rogue, sneak.consumed);
  assert.equal(rogue.active, undefined);

  const ranger = make('ranger', 3, 'gloom-stalker');
  assert.deepEqual(own(ranger), ['hunters-mark', 'dreadful-strike']);
  toggleEffect(ranger, 'hunters-mark', true);
  assert.equal(ranger.concentration, 'hunters-mark', 'dicatat dengan index spell seperti spellbook');
  assert.deepEqual(rollEffects(ranger, 'damage', 'longbow').dice.map(d => d.name), ["Hunter's Mark"]);
  // Konsentrasi putus (mis. HP 0 atau ganti spell lewat spellbook) = Hunter's Mark ikut mati.
  ranger.concentration = 'bless';
  assert.equal(rollEffects(ranger, 'damage', 'longbow').dice.length, 0);
  ranger.concentration = 'hunters-mark';
  toggleEffect(ranger, 'hunters-mark', false);
  assert.equal(ranger.concentration, undefined);

  const paladin = make('paladin', 3, 'oath-of-vengeance');
  assert.deepEqual(own(paladin), ['divine-smite', 'divine-sense', 'vow-of-enmity']);
  assert.ok(!own(make('paladin', 1)).includes('divine-smite'), 'Divine Smite mulai level 2');
  // Spell (Hex, Divine Favor, Hunter's Mark untuk non-ranger) hanya muncul bila dimiliki.
  assert.ok(!own(make('warlock', 3)).includes('hex'));
  const warlock = make('warlock', 3);
  warlock.sheet.spells = ['hex'];
  assert.ok(own(warlock).includes('hex'));
  const paladinFavor = make('paladin', 3);
  paladinFavor.sheet.prepared = ['divine-favor'];
  assert.ok(own(paladinFavor).includes('divine-favor'));
  // Hex dicatat sebagai konsentrasi dengan index spell.
  toggleEffect(warlock, 'hex', true);
  assert.equal(warlock.concentration, 'hex');
  // Semua class punya sesuatu.
  for (const cls of ['barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard'])
    assert.ok(own(make(cls, 5)).length > 0, cls);
  // Fighter: Second Wind memulihkan 1d10+level; tombol Pakai tidak menyala terus.
  const fighter = make('fighter', 3, 'battle-master', { hp: 10 });
  assert.match(toggleEffect(fighter, 'second-wind', true, () => 6).note, /Second Wind dipakai \(1d10\+3 \[6\] = 9 · HP 10 → 19/);
  assert.equal(fighter.active, undefined);
  toggleEffect(fighter, 'maneuver', true);
  assert.deepEqual(rollEffects(fighter, 'damage', 'longsword').dice.map(d => d.count + 'd' + d.sides), ['1d8']);
  // Paladin: Divine Smite memakai spell slot terendah dan habis bila slot habis.
  const pal = make('paladin', 5, 'oath-of-devotion');
  pal.sheet.slotsByLevel = { 1: 1, 2: 1 };
  assert.match(toggleEffect(pal, 'divine-smite', true).note, /slot level 1 terpakai/);
  consumeEffects(pal, ['divine-smite']);
  assert.match(toggleEffect(pal, 'divine-smite', true).note, /slot level 2 terpakai/);
  consumeEffects(pal, ['divine-smite']);
  assert.match(toggleEffect(pal, 'divine-smite', true).error, /slot/);
  // Bless: +1d4 pada attack (termasuk spell attack) & save, bukan damage.
  toggleEffect(pal, 'bless', true);
  assert.deepEqual(rollEffects(pal, 'attack', 'longsword').dice.map(d => d.name), ['Bless']);
  assert.deepEqual(rollEffects(pal, 'save', 'wis').dice.map(d => d.name), ['Bless']);
  assert.deepEqual(rollEffects(pal, 'spell', '').dice.map(d => d.name), ['Bless']);
  assert.equal(rollEffects(pal, 'damage', 'longsword').dice.length, 0);
  // Berserker Frenzy butuh Rage dan ikut mati saat Rage berakhir.
  const berserk = make('barbarian', 3, 'path-of-the-berserker');
  assert.match(toggleEffect(berserk, 'frenzy', true).error, /Rage/);
  toggleEffect(berserk, 'rage', true);
  assert.match(toggleEffect(berserk, 'frenzy', true).note, /Frenzy/);
  toggleEffect(berserk, 'rage', false);
  assert.equal(berserk.active, undefined);
  // Psi Warrior: dadu + INT.
  const psi = make('fighter', 3, 'psi-warrior');
  toggleEffect(psi, 'psionic-strike', true);
  assert.equal(rollEffects(psi, 'damage', 'longsword').dice[0].flat, 1);
  // Sorcerer: Innate Sorcery advantage hanya untuk spell attack.
  const sorc = make('sorcerer', 1);
  toggleEffect(sorc, 'innate-sorcery', true);
  assert.equal(rollEffects(sorc, 'spell', '').advantage, true);
  assert.equal(rollEffects(sorc, 'attack', 'dagger').advantage, false);
});

test('lewat server: saklar Rage tercatat di chat dan damage greataxe +2', { timeout: 60000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'effects-'));
  const scene = newScene('Utama', 'main');
  const zen = make('barbarian', 3, 'path-of-the-world-tree');
  zen.sheet.attacks = [{ id: 'greataxe', name: 'Greataxe', bonus: 4, damage: '1d12+2' }, { id: 'unarmed-strike', name: 'Unarmed Strike', bonus: 4, damage: '3' }];
  const rooms = { EFF: { id: 'EFF', title: 'EFF', dmKey: 'k', map: null, members: {}, messages: [], tokens: [], scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {}, characters: [zen] } };
  writeFileSync(join(data, 'rooms.json'), JSON.stringify(rooms));
  const port = 50100 + Math.floor(Math.random() * 200), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['dist-server/index.js'], { env: { ...process.env, PORT: String(port), DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  server.stdout.on('data', c => output += c);
  server.stderr.on('data', c => output += c);
  const pause = ms => new Promise(r => setTimeout(r, ms));
  let socket;
  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) { try { await fetch(base); ready = true; } catch { if (server.exitCode !== null) break; await pause(100); } }
    assert.ok(ready, `server tidak jalan: ${output}`);
    socket = io(base, { transports: ['websocket'], reconnection: false, timeout: 3000 });
    await once(socket, 'connect');
    let state;
    socket.on('room:state', s => { state = s; });
    socket.on('room:patch', ({ patch }) => { state = { ...state, ...patch }; });
    assert.equal((await socket.timeout(3000).emitWithAck('room:join', { roomId: 'EFF', playerId: 'player', name: 'P', playerSecret: 's' })).ok, true);
    const act = p => socket.timeout(5000).emitWithAck('character:action', { id: zen.id, ...p });
    assert.equal((await act({ type: 'effect', effect: 'rage', on: true })).ok, true);
    await pause(200);
    assert.match(state.messages.at(-1).text, /Rage aktif \(\+2 damage · Rage 2\/3 tersisa · Vitality of the Tree: 3 Temp HP\)/);
    assert.deepEqual(state.characters[0].active, ['rage']);
    assert.equal((await socket.timeout(30000).emitWithAck('dice:roll', { characterId: zen.id, kind: 'damage', key: 'greataxe', mode: 'normal' })).ok, true);
    await pause(300);
    const roll = state.messages.at(-1);
    assert.match(roll.text, /^1d12\+4 → \[\d+\] \+ 4 = \d+ \(Rage \+2\)$/);
    assert.equal(roll.roll.total, roll.roll.values[0] + 4);
    assert.equal((await socket.timeout(5000).emitWithAck('dice:roll', { characterId: zen.id, kind: 'damage', key: 'unarmed-strike', mode: 'normal' })).ok, true);
    await pause(200);
    assert.match(state.messages.at(-1).text, /Unarmed Strike: 3 \+ 2 \(Rage \+2\) = 5 damage/);
    // Istirahat mengakhiri Rage.
    assert.equal((await act({ type: 'rest', rest: 'short', revision: state.characters[0].revision })).ok, true);
    await pause(200);
    assert.equal(state.characters[0].active, undefined);
  } finally {
    socket?.disconnect();
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});

test('kondisi 2024: Restrained hanya serangan & save DEX, Prone serangan, Stunned save STR/DEX gagal', { timeout: 60000 }, async () => {
  const data = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'cond-'));
  const scene = newScene('Utama', 'main');
  const a = make('fighter', 3, undefined, { id: 'c-a', conditions: ['Restrained', 'Prone'] });
  a.sheet.attacks = [{ id: 'longsword', name: 'Longsword', bonus: 5, damage: '1d8+3' }];
  a.sheet.saves = ['str', 'dex', 'con', 'int', 'wis', 'cha'].map(id => ({ id, bonus: 1, proficient: false }));
  a.sheet.skills = [{ id: 'athletics', bonus: 2, proficient: true }];
  const b = make('rogue', 3, undefined, { id: 'c-b', conditions: ['Stunned'] });
  b.sheet.saves = a.sheet.saves;
  const rooms = { CND: { id: 'CND', title: 'CND', dmKey: 'k', map: null, members: {}, messages: [], tokens: [], scenes: [scene], activeSceneId: 'main', preparedSceneId: 'main', playerScenes: {}, characters: [a, b] } };
  writeFileSync(join(data, 'rooms.json'), JSON.stringify(rooms));
  const port = 50300 + Math.floor(Math.random() * 200), base = `http://localhost:${port}`;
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
    assert.equal((await socket.timeout(3000).emitWithAck('room:join', { roomId: 'CND', playerId: 'player', name: 'P', playerSecret: 's' })).ok, true);
    const roll = async (characterId, kind, key) => {
      assert.equal((await socket.timeout(30000).emitWithAck('dice:roll', { characterId, kind, key, mode: 'normal' })).ok, true);
      await pause(250);
      return state.messages.filter(m => m.kind === 'roll').at(-1).text;
    };
    assert.match(await roll('c-a', 'attack', 'longsword'), /^disadvantage:.*kondisi: Prone, Restrained/);
    assert.match(await roll('c-a', 'save', 'dex'), /^disadvantage:.*Restrained/);
    assert.doesNotMatch(await roll('c-a', 'skill', 'athletics'), /disadvantage/, 'Restrained tidak memengaruhi ability check');
    assert.match(await roll('c-b', 'save', 'str'), /Stunned: save STR otomatis gagal/);
    assert.doesNotMatch(await roll('c-b', 'save', 'wis'), /otomatis gagal/);
  } finally {
    socket?.disconnect();
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
});
