// Membuat server/catalog/spell-mechanics.json: data ringkas untuk Cast spell di sheet
// (save, spell attack, damage/heal dasar, kenaikan per level slot, kenaikan cantrip) dari tag asli 5etools XPHB.
// Jalankan: node scripts/generate-spell-mechanics.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const raw = JSON.parse(readFileSync(new URL('../server/catalog/spells-xphb.json', import.meta.url), 'utf8')).spells;
const runtime = JSON.parse(readFileSync(new URL('../server/catalog/spells-xphb-runtime.json', import.meta.url), 'utf8')).spells;
const flat = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(flat) : v && typeof v === 'object' ? flat(v.entries || v.items || []) : []);
const ABIL = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };
const dice = (s) => s.replace(/\s+/g, '');

const out = {};
for (const spell of raw) {
  const rt = runtime.find((r) => r.name.toLowerCase() === spell.name.toLowerCase());
  const index = rt?.index;
  if (!index) continue;
  const meta = { ...spell, ...(rt.raw || {}) };
  const text = flat(spell.entries).join(' ');
  const higher = flat(spell.entriesHigherLevel || []).join(' ');
  const m = {};
  if (meta.savingThrow?.length) m.save = ABIL[meta.savingThrow[0]];
  if (meta.spellAttack?.length) m.attack = meta.spellAttack[0] === 'M' ? 'melee' : 'ranged';
  const type = meta.damageInflict?.[0];
  // Heal: "regains ... {@dice XdY} plus your spellcasting ability modifier"
  const heal = text.match(/regains?[^.]*?\{@dice ([^}|]+)\}( plus your spellcasting ability modifier)?/i);
  const healFlat = !heal && text.match(/(?:regains?|restoring) (\d+) \{@variantrule Hit Points/i);
  if (heal) m.heal = { dice: dice(heal[1]), mod: !!heal[2] };
  else if (healFlat) m.heal = { dice: healFlat[1], mod: false };
  // Damage pertama (bukan heal)
  const dmg = text.match(/\{@damage ([^}|]+)\}( [A-Z][a-z]+ damage)?( plus your spellcasting ability modifier)?/);
  const modAfter = dmg && new RegExp(`\\{@damage ${dmg[1].replace(/[+]/g, '\\+')}\\}[^.]{0,40}plus your spellcasting ability modifier`).test(text);
  if (dmg && !m.heal) m.damage = { dice: dice(dmg[1]), type: type ? type[0].toUpperCase() + type.slice(1) : '', mod: !!(dmg[3] || modAfter) };
  // Kenaikan per level slot: {@scaledamage base|range|inc} / {@scaledice base|range|inc}
  const sc = higher.match(/\{@scale(?:damage|dice) [^|]+\|(\d+)-\d+\|([^}|]+)\}/);
  if (sc) m.upcast = { from: Number(sc[1]), dice: dice(sc[2]) };
  // Cantrip: dadu menurut level karakter
  const sl = Array.isArray(meta.scalingLevelDice) ? meta.scalingLevelDice[0] : meta.scalingLevelDice;
  if (sl?.scaling) m.cantrip = Object.fromEntries(Object.entries(sl.scaling).map(([lv, d]) => [lv, dice(d)]));
  if (/dart/i.test(text) && spell.name === 'Magic Missile') m.darts = 3;
  if (Object.keys(m).length) out[index] = m;
}
writeFileSync(new URL('../server/catalog/spell-mechanics.json', import.meta.url), JSON.stringify(out));
console.log('spell dengan mekanik:', Object.keys(out).length);
