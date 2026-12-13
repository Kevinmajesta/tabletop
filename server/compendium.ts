// Compendium item yang bisa diberikan DM ke tas karakter: potion (PHB/DMG 2024, teks ringkas) dan barang biasa dari katalog.
// Potion penyembuh memakai dadu heal; minum = Aksi Bonus (2024), bisa juga diminumkan ke makhluk lain.
import { catalog, type BagItem } from './characters.js';
import importedItems from './catalog/items-5etools.json' with { type: 'json' };

export type CompendiumItem = {
  ref: string; name: string; rarity: string; category: string; source: string;
  desc: string; heal?: string; page?: number; attunement?: boolean;
};

const presets = [
  { ref: 'potion-of-healing', name: 'Potion of Healing', rarity: 'Common', heal: '2d4+2', desc: 'Memulihkan 2d4+2 HP. Minum atau meminumkan ke makhluk lain dalam jangkauan: Aksi Bonus.' },
  { ref: 'potion-of-healing-greater', name: 'Potion of Healing (Greater)', rarity: 'Uncommon', heal: '4d4+4', desc: 'Memulihkan 4d4+4 HP. Aksi Bonus.' },
  { ref: 'potion-of-healing-superior', name: 'Potion of Healing (Superior)', rarity: 'Rare', heal: '8d4+8', desc: 'Memulihkan 8d4+8 HP. Aksi Bonus.' },
  { ref: 'potion-of-healing-supreme', name: 'Potion of Healing (Supreme)', rarity: 'Very Rare', heal: '10d4+20', desc: 'Memulihkan 10d4+20 HP. Aksi Bonus.' },
  { ref: 'antitoxin', name: 'Antitoxin', rarity: 'Barang biasa', desc: 'Aksi Bonus: Advantage pada save melawan kondisi Poisoned selama 1 jam.' },
  { ref: 'potion-of-climbing', name: 'Potion of Climbing', rarity: 'Common', desc: '1 jam: Climb Speed sama dengan Speed, dan Advantage cek Athletics untuk memanjat.' },
  { ref: 'potion-of-water-breathing', name: 'Potion of Water Breathing', rarity: 'Uncommon', desc: '24 jam: bisa bernapas di dalam air.' },
  { ref: 'potion-of-resistance', name: 'Potion of Resistance', rarity: 'Uncommon', desc: '1 jam: Resistance terhadap satu jenis damage (ditentukan potionnya).' },
  { ref: 'potion-of-fire-breath', name: 'Potion of Fire Breath', rarity: 'Uncommon', desc: '1 jam: Aksi Bonus semburkan api ke satu target dalam 30 ft, DEX save DC 13 atau 4d6 Fire (setengah bila berhasil). 3 kali.' },
  { ref: 'potion-of-invisibility', name: 'Potion of Invisibility', rarity: 'Rare', desc: '1 jam: Invisible. Berakhir bila kamu menyerang, memberi damage, atau cast spell.' },
  { ref: 'potion-of-speed', name: 'Potion of Speed', rarity: 'Very Rare', desc: '1 menit: efek spell Haste tanpa konsentrasi.' },
  { ref: 'potion-of-heroism', name: 'Potion of Heroism', rarity: 'Rare', desc: '1 jam: 10 Temp HP dan efek spell Bless tanpa konsentrasi.' },
  { ref: 'elixir-of-health', name: 'Elixir of Health', rarity: 'Rare', desc: 'Menyembuhkan penyakit dan menghilangkan Blinded, Deafened, Paralyzed, serta Poisoned.' },
];

const sourceNames = new Map(presets.map(item => [
  item.name.replace(/^Potion of Healing \((Greater|Superior|Supreme)\)$/, 'Potion of $1 Healing').toLowerCase(),
  item,
]));
export const compendiumItems: CompendiumItem[] = [];
const includedPresets = new Set<string>();
for (const item of importedItems) {
  const preset = sourceNames.get(item.name.toLowerCase());
  if (preset && ['XDMG', 'XPHB'].includes(item.source) && !includedPresets.has(preset.ref)) {
    compendiumItems.push({ ...item, ...preset });
    includedPresets.add(preset.ref);
  } else {
    compendiumItems.push({ ...item, ...(preset?.heal ? { heal: preset.heal } : {}) });
  }
}
for (const preset of presets) {
  if (!includedPresets.has(preset.ref)) compendiumItems.push({
    ...preset,
    category: preset.rarity === 'Barang biasa' ? 'Perlengkapan' : 'Potion',
    source: preset.rarity === 'Barang biasa' ? 'XPHB' : 'XDMG',
  });
}
const indexedNames = new Set(compendiumItems.map(item => item.name.toLowerCase()));
for (const gear of catalog.equipment) {
  if (!indexedNames.has(gear.name.toLowerCase())) compendiumItems.push({
    ref: gear.index, name: gear.name, category: gear.damage ? 'Senjata' : gear.armor_class ? 'Armor' : 'Perlengkapan',
    rarity: 'Barang biasa', source: 'SRD 5.2', desc: '',
  });
}
compendiumItems.sort((a, b) => a.name.localeCompare(b.name, 'en') || b.source.localeCompare(a.source, 'en'));
const itemsByRef = new Map(compendiumItems.map(item => [item.ref, item]));

// Item untuk tas: dari compendium, barang biasa di katalog, atau kustom (nama + deskripsi + dadu heal opsional).
export function bagItemFrom(src: Record<string, unknown>, id: string): BagItem | null {
  const count = Math.max(1, Math.min(99, Math.trunc(Number(src.count) || 1)));
  const ref = typeof src.ref === 'string' ? src.ref : '';
  const preset = itemsByRef.get(ref);
  if (preset && !ref.startsWith('5etools:') && preset.source === 'SRD 5.2') return { id, ref, name: preset.name, count };
  if (preset) return {
    id, ref, name: preset.name, count,
    desc: ref.startsWith('5etools:') ? [preset.source, preset.desc, preset.attunement ? 'Perlu attunement' : ''].filter(Boolean).join(' · ') : preset.desc,
    ...(preset.heal ? { heal: preset.heal } : {}),
  };
  if (ref.startsWith('5etools:')) return null;
  const gear = ref && catalog.equipment.find((e) => e.index === ref);
  if (gear) return { id, ref, name: gear.name, count };
  const name = typeof src.name === 'string' ? src.name.trim().slice(0, 60) : '';
  if (!name) return null;
  const desc = typeof src.desc === 'string' ? src.desc.trim().slice(0, 300) : '';
  const heal = typeof src.heal === 'string' ? src.heal.replace(/\s+/g, '').toLowerCase() : '';
  return { id, name, count, ...(desc ? { desc } : {}), ...(/^\d{1,2}d(4|6|8|10|12|20)([+-]\d{1,3})?$/.test(heal) ? { heal } : {}) };
}
