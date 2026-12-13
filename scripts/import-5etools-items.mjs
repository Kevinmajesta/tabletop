import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] || 'D:/5etools-src';
const read = file => JSON.parse(readFileSync(join(root, 'data', file), 'utf8'));
const { item, itemGroup } = read('items.json');
const { baseitem, itemType } = read('items-base.json');
const { magicvariant } = read('magicvariants.json');
const types = new Map(itemType.map(entry => [entry.abbreviation, entry.name]));
const rarityLabel = { none: 'Barang biasa', unknown: 'Tidak diketahui', 'unknown (magic)': 'Tidak diketahui', varies: 'Bervariasi' };
const groups = {
  M: 'Senjata', R: 'Senjata', A: 'Amunisi', AF: 'Amunisi', LA: 'Armor', MA: 'Armor', HA: 'Armor', S: 'Armor',
  P: 'Potion', SC: 'Scroll', RG: 'Cincin', WD: 'Tongkat', ST: 'Tongkat', RD: 'Tongkat',
  AT: 'Alat', T: 'Alat', INS: 'Alat', GS: 'Alat', G: 'Perlengkapan', SCF: 'Perlengkapan',
  FD: 'Perlengkapan', EXP: 'Perlengkapan', MNT: 'Kendaraan & tunggangan', VEH: 'Kendaraan & tunggangan',
  AIR: 'Kendaraan & tunggangan', SHP: 'Kendaraan & tunggangan', SPC: 'Kendaraan & tunggangan', GV: 'Varian sihir',
};
const rows = new Map();
for (const raw of [...baseitem, ...item, ...itemGroup, ...magicvariant]) {
  const { name, source, type, rarity, wondrous, page, weight, value, reqAttune, ac, dmg1, bonusAc, bonusWeapon } =
    { ...raw, ...raw.inherits };
  if (!name || !source) continue;
  const code = type?.split('|')[0] || '';
  const category = groups[code] || (code.startsWith('$') || code === 'TG' ? 'Harta' : wondrous ? 'Wondrous item' : 'Lainnya');
  const ref = `5etools:${source}:${name.toLowerCase()}`;
  if (rows.has(ref)) continue;
  const displayRarity = rarityLabel[rarity] || (rarity ? rarity.replace(/\b\w/g, s => s.toUpperCase()) : 'Tidak diketahui');
  const facts = [
    types.get(code),
    typeof value === 'number' ? `${value / 100} GP` : '',
    typeof weight === 'number' ? `${weight} lb` : '',
    ac !== undefined ? `AC ${ac}` : '',
    dmg1 ? `Damage ${dmg1}` : '',
    bonusAc ? `AC ${bonusAc}` : '',
    bonusWeapon ? `Serangan dan damage ${bonusWeapon}` : '',
  ].filter(Boolean);
  rows.set(ref, { ref, name, category, rarity: displayRarity, source, page, desc: facts.join(' · '), ...(reqAttune ? { attunement: true } : {}) });
}
const output = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'en') || a.source.localeCompare(b.source, 'en'));
writeFileSync(new URL('../server/catalog/items-5etools.json', import.meta.url), JSON.stringify(output));
console.log(`Imported ${output.length} item records from 5etools.`);
