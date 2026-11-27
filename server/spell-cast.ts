// Cast spell dari sheet: memakai spell slot (bisa upcast), ritual tanpa slot, konsentrasi, dan rumus damage/heal per level slot.
// Data mekanik dari scripts/generate-spell-mechanics.mjs (tag asli 5etools XPHB).
import mechanics from './catalog/spell-mechanics.json' with { type: 'json' };
import { catalogFor, type Character } from './characters.js';
import { itemTotals } from './effects.js';

export type SpellMech = {
  save?: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
  attack?: 'melee' | 'ranged';
  damage?: { dice: string; type: string; mod: boolean };
  heal?: { dice: string; mod: boolean };
  upcast?: { from: number; dice: string };
  cantrip?: Record<string, string>;
  darts?: number;
};
const table = mechanics as Record<string, SpellMech>;
export const spellMech = (id: string): SpellMech | undefined => table[id];

type C = Pick<Character, 'build' | 'sheet'> & Partial<Pick<Character, 'items' | 'spellSlotsUsed' | 'slotsUsed'>>;
export type DiceTerm = { count: number; sides: number };
export type SpellRoll = { kind: 'damage' | 'heal'; dice: DiceTerm[]; flat: number; type: string; text: string };

function parse(expr: string): { dice: DiceTerm[]; flat: number } {
  const dice: DiceTerm[] = [];
  let flat = 0;
  for (const part of expr.replace(/\s+/g, '').match(/[+-]?[^+-]+/g) || []) {
    const m = part.match(/^([+-]?)(\d*)d(\d+)$/);
    if (m) dice.push({ count: Number(m[2] || 1), sides: Number(m[3]) });
    else if (/^[+-]?\d+$/.test(part)) flat += Number(part);
  }
  return { dice, flat };
}
function merge(list: DiceTerm[]) {
  const by = new Map<number, number>();
  for (const d of list) by.set(d.sides, (by.get(d.sides) || 0) + d.count);
  return [...by].map(([sides, count]) => ({ count, sides })).sort((a, b) => b.count - a.count);
}
export const spellAbilityMod = (c: C) => (c.sheet.spellAbility ? c.sheet.modifiers[c.sheet.spellAbility] : 0);
export const spellDC = (c: C) => (c.sheet.spellDC ?? 0) + itemTotals(c).spellDC;

// Rumus damage/heal spell untuk level slot tertentu (cantrip naik menurut level karakter).
export function spellRoll(c: C, id: string, slot: number): SpellRoll | null {
  const m = table[id];
  const spell = catalogFor(c.build).spells.find((s) => s.index === id);
  if (!m || !spell) return null;
  const base = m.heal || m.damage;
  if (!base) return null;
  let expr = base.dice;
  if (spell.level === 0 && m.cantrip) {
    const lv = Object.keys(m.cantrip).map(Number).filter((l) => l <= c.sheet.level).sort((a, b) => b - a)[0];
    if (lv) expr = m.cantrip[String(lv)];
  }
  const { dice, flat: baseFlat } = parse(expr);
  let flat = baseFlat;
  if (m.upcast && slot > m.upcast.from) {
    const inc = parse(m.upcast.dice), k = slot - m.upcast.from;
    for (const d of inc.dice) dice.push({ count: d.count * k, sides: d.sides });
    flat += inc.flat * k;
  }
  if (base.mod) flat += spellAbilityMod(c);
  const merged = merge(dice);
  const text = [...merged.map((d) => `${d.count}d${d.sides}`), ...(flat ? [String(flat)] : [])].join('+').replace('+-', '-') || '0';
  return { kind: m.heal ? 'heal' : 'damage', dice: merged, flat, type: m.damage?.type || '', text };
}

// Slot terpakai per level (data lama menyimpan slot level 1 di slotsUsed).
export const slotUsed = (c: C, level: number) => c.spellSlotsUsed?.[String(level)] ?? (level === 1 ? c.slotsUsed || 0 : 0);
export const slotLeft = (c: C, level: number) => (c.sheet.slotsByLevel?.[String(level)] || 0) - slotUsed(c, level);

// Spell yang boleh di-cast: prepared, cantrip, atau spell bawaan species/feat (innate).
export function castable(c: C, id: string) {
  return !!(c.sheet.prepared?.includes(id) || c.sheet.cantrips?.includes(id) || c.sheet.innateSpells?.some((s) => s.id === id));
}

export const ABILITY_NAME: Record<string, string> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

// Cast: slot 0 = cantrip, ritual, atau spell bawaan (innate) tanpa slot.
export function castSpell(c: Character, id: string, slot: number, ritual: boolean): { error: string } | { note: string } {
  const found = catalogFor(c.build).spells.find((s) => s.index === id);
  if (!found) return { error: 'Spell tidak dikenal.' };
  const spell = { ...found, level: found.level ?? 0, ritual: !!(found as { ritual?: boolean }).ritual };
  if (c.active?.includes('rage')) return { error: 'Tidak bisa cast spell saat Rage.' };
  const wizardRitual = ritual && c.build.classId === 'wizard' && c.build.spells?.includes(id);
  if (!castable(c, id) && !wizardRitual) return { error: `${spell.name} belum prepared.` };
  const innate = c.sheet.innateSpells?.find((s) => s.id === id);
  const extra: string[] = [];
  let used = 0;
  if (spell.level === 0) used = 0;
  else if (ritual) {
    if (!spell.ritual) return { error: `${spell.name} bukan ritual.` };
    extra.push('ritual, +10 menit, tanpa slot');
  } else if (!slot && innate) {
    extra.push(`dari trait (${innate.uses})`);
  } else {
    if (!Number.isInteger(slot) || slot < spell.level || slot > 9) return { error: `Pilih slot level ${spell.level} atau lebih.` };
    if (slotLeft(c, slot) <= 0) return { error: `Slot level ${slot} habis.` };
    c.spellSlotsUsed = { ...(c.spellSlotsUsed || {}), [String(slot)]: slotUsed(c, slot) + 1 };
    used = slot;
    extra.push(`slot level ${slot}${slot > spell.level ? ' (upcast)' : ''} · sisa ${slotLeft(c, slot)}`);
  }
  const m = table[id];
  const dc = innate && !used && spell.level > 0 ? innate.dc : spellDC(c);
  if (m?.save) extra.push(`DC ${dc} ${ABILITY_NAME[m.save]} save`);
  if (m?.attack) extra.push(`spell attack ${m.attack === 'melee' ? 'melee' : 'ranged'}`);
  const roll = spellRoll(c, id, used || spell.level);
  if (roll) extra.push(`${roll.kind === 'heal' ? 'heal' : 'damage'} ${roll.text}${roll.type ? ` ${roll.type}` : ''}`);
  if (m?.darts) extra.push(`${m.darts + Math.max(0, (used || spell.level) - spell.level)} dart`);
  if ((spell as { concentration?: boolean }).concentration) {
    const old = c.concentration;
    if (old && old !== id) extra.push(`konsentrasi ${catalogFor(c.build).spells.find((s) => s.index === old)?.name || old} berakhir`);
    c.concentration = id;
    c.concentrationSaveDC = undefined;
    extra.push('konsentrasi');
  }
  return { note: `🔮 Cast ${spell.name}${extra.length ? ` · ${extra.join(' · ')}` : ''}` };
}
