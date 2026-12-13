// Fitur aktif karakter ala sheet Roll20, diterapkan otomatis saat roll lewat sheet.
// - "toggle": saklar nyala/mati (Rage, Reckless Attack, Sneak Attack, Bless, ...). Bisa memberi advantage, bonus to-hit,
//   damage tetap, dadu damage tambahan, atau dadu tambahan pada d20 (Bless +1d4). "once" = mati sendiri setelah dipakai.
// - "use": tombol sekali klik yang memakai resource dan dicatat di chat (Second Wind, Action Surge, Turn Undead, ...).
// - Ketersediaan buff sekutu mengikuti spell yang dimiliki karakter dalam room.
// - Fitur pasif ditampilkan sebagai penanda; sebagian diterapkan otomatis (Danger Sense).
import { catalogFor, ITEM_BONUSES, type Character, type MagicItem } from './characters.js';
import { resources } from './resources.js';

type C = Pick<Character, 'build' | 'sheet'> & Partial<Pick<Character, 'active' | 'equipped' | 'items' | 'concentration'>>;
type Applies = 'str' | 'weapon' | 'melee-weapon' | 'finesse-ranged' | 'spell' | 'any';
type Dice = { count: number; sides: number; type: string; flat?: number };
export type EffectDef = {
  id: string;
  name: string;
  note: string;
  instructions?: string;
  kind?: 'toggle' | 'use'; // bawaan toggle
  group?: 'class' | 'ally'; // ally = buff dari sekutu
  resource?: string; // dipakai 1 saat dinyalakan/dipakai
  cost?: number; // jumlah resource (bawaan 1)
  slot?: number; // memakai spell slot terendah mulai level ini
  concentration?: boolean;
  spell?: string; // index spell di katalog (konsentrasi dicatat dengan index ini, sama seperti spellbook)
  needs?: string; // hanya bisa menyala saat efek ini aktif (mis. Frenzy butuh Rage)
  applies?: Applies;
  advantage?: boolean; // advantage pada attack roll
  toHit?: number;
  damageFlat?: number;
  damageDice?: Dice;
  d20?: { dice: Dice; on: ('attack' | 'save' | 'check')[] }; // dadu tambahan pada d20 test (Bless, Guidance)
  once?: 'attack' | 'damage' | 'd20';
  heal?: Dice; // untuk "use": pulihkan HP sendiri
};
export type PassiveDef = { id: string; name: string; note: string };

// Spell yang dimiliki karakter (prepared, dikenal, atau cantrip).
const knows = (c: C, id: string) => !!(c.sheet.prepared?.includes(id) || c.sheet.spells?.includes(id) || c.sheet.cantrips?.includes(id) || c.build.spells?.includes(id) || c.build.cantrips?.includes(id) || c.build.prepared?.includes(id));
const mod = (c: C, a: keyof Character['sheet']['modifiers']) => c.sheet.modifiers[a];
const atLeast1 = (n: number) => Math.max(1, n);
// XPHB Barbarian: Rage Damage +2 (lv 1–8), +3 (9–15), +4 (16+).
export const rageBonus = (level: number) => (level >= 16 ? 4 : level >= 9 ? 3 : 2);
const martialDie = (level: number) => (level >= 17 ? 12 : level >= 11 ? 10 : level >= 5 ? 8 : 6);
const shieldOfFaithId = 'shield-of-faith';
const shieldOfFaithAc = 2;
const inspirationDie = (level: number) => (level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6);

export function effectsFor(c: C): EffectDef[] {
  const level = c.sheet.level, cls = c.build.classId, sub = c.build.subclassId || '';
  const L: EffectDef[] = [];
  const add = (e: EffectDef) => L.push(e);
  // ---------- Barbarian ----------
  if (cls === 'barbarian') {
    add({ id: 'rage', name: 'Rage', resource: 'rage', applies: 'str', damageFlat: rageBonus(level),
      note: `+${rageBonus(level)} damage serangan STR · Resistance Bludgeoning/Piercing/Slashing · Advantage cek & save STR · tidak bisa cast spell atau konsentrasi` });
    if (level >= 2) add({ id: 'reckless', name: 'Reckless Attack', applies: 'str', advantage: true,
      note: 'Advantage pada attack roll STR sampai giliranmu berikutnya · serangan ke kamu juga dapat Advantage' });
    if (sub === 'path-of-the-berserker' && level >= 3) add({ id: 'frenzy', name: `Frenzy ${rageBonus(level)}d6`, needs: 'rage', applies: 'str', once: 'damage',
      damageDice: { count: rageBonus(level), sides: 6, type: 'Frenzy' },
      note: `Saat Rage + Reckless Attack: +${rageBonus(level)}d6 damage pada target pertama yang kena di giliranmu. Mati sendiri setelah roll damage.` });
    if (sub === 'path-of-the-zealot' && level >= 3) add({ id: 'divine-fury', name: 'Divine Fury', needs: 'rage', applies: 'weapon', once: 'damage',
      damageDice: { count: 1, sides: 6, type: 'Radiant/Necrotic', flat: Math.floor(level / 2) },
      note: `Saat Rage: +1d6+${Math.floor(level / 2)} Radiant/Necrotic pada serangan pertama yang kena tiap giliran. Mati sendiri setelah roll damage.` });
  }
  // ---------- Bard ----------
  if (cls === 'bard') {
    add({ id: 'bardic-inspiration', name: `Beri Bardic Inspiration d${inspirationDie(level)}`, kind: 'use', resource: 'bardic-inspiration',
      note: `Aksi Bonus: beri sekutu dalam 60 ft satu d${inspirationDie(level)} untuk ditambahkan ke d20 test yang gagal dalam 1 jam.` });
    if (sub === 'college-of-valor' && level >= 3) add({ id: 'combat-inspiration', name: 'Combat Inspiration', kind: 'use', resource: 'bardic-inspiration',
      note: 'Sekutu memakai Bardic Inspiration untuk menambah damage serangan yang kena, atau AC terhadap satu serangan.' });
  }
  // ---------- Cleric ----------
  if (cls === 'cleric' && level >= 2) {
    add({ id: 'turn-undead', name: 'Turn Undead', kind: 'use', resource: 'channel-divinity',
      note: `Channel Divinity: Undead dalam 30 ft WIS save DC ${c.sheet.spellDC ?? ''} atau Frightened & Incapacitated 1 menit.` });
    add({ id: 'divine-spark', name: 'Divine Spark', kind: 'use', resource: 'channel-divinity',
      note: `Channel Divinity: pulihkan atau beri ${level >= 18 ? 4 : level >= 13 ? 3 : level >= 7 ? 2 : 1}d8 + WIS Radiant/Necrotic (CON save setengah) ke satu makhluk dalam 30 ft.` });
    if (sub === 'life-domain' && level >= 3) add({ id: 'preserve-life', name: 'Preserve Life', kind: 'use', resource: 'channel-divinity',
      note: `Channel Divinity: bagikan ${5 * level} HP ke makhluk Bloodied dalam 30 ft (maks. setengah HP max masing-masing).` });
    if (sub === 'light-domain' && level >= 3) add({ id: 'radiance-of-the-dawn', name: 'Radiance of the Dawn', kind: 'use', resource: 'channel-divinity',
      note: `Channel Divinity: hilangkan kegelapan magis 30 ft; musuh CON save atau 2d10+${level} Radiant (setengah bila berhasil).` });
    if (sub === 'trickery-domain' && level >= 3) add({ id: 'invoke-duplicity', name: 'Invoke Duplicity', kind: 'use', resource: 'channel-divinity',
      note: 'Channel Divinity: buat ilusi dirimu 1 menit; Advantage serangan bila kamu dan ilusi sama-sama dalam 5 ft target.' });
    if (sub === 'war-domain' && level >= 3) add({ id: 'guided-strike', name: 'Guided Strike +10', resource: 'channel-divinity', applies: 'any', toHit: 10, once: 'attack',
      note: 'Channel Divinity: +10 pada satu attack roll (diri atau sekutu dalam 30 ft). Mati sendiri setelah roll attack.' });
  }
  // ---------- Druid ----------
  if (cls === 'druid' && level >= 2) {
    add({ id: 'wild-shape', name: 'Wild Shape', resource: 'wild-shape',
      note: `Berubah wujud beast (CR maks. ${level >= 8 ? 1 : level >= 4 ? '1/2' : '1/4'}) selama ${Math.floor(level / 2)} jam; dapat ${level} Temp HP.` });
    if (sub === 'circle-of-the-stars' && level >= 3) add({ id: 'starry-form', name: 'Starry Form', resource: 'wild-shape',
      note: 'Pakai Wild Shape untuk wujud bintang 10 menit: Archer (Aksi Bonus serangan 1d8+WIS Radiant), Chalice (spell penyembuh +1d8+WIS ke sekutu), atau Dragon (cek INT/WIS & save konsentrasi minimal 10).' });
    if (sub === 'circle-of-the-sea' && level >= 3) add({ id: 'wrath-of-the-sea', name: 'Wrath of the Sea', resource: 'wild-shape',
      note: `Pakai Wild Shape: aura 5 ft 10 menit; Aksi Bonus paksa CON save atau ${atLeast1(mod(c, 'wis'))}d6 Cold dan terdorong 15 ft.` });
    if (sub === 'circle-of-the-moon' && level >= 3) add({ id: 'moon-wild-shape', name: 'Circle Forms', resource: 'wild-shape',
      note: `Wild Shape Moon: beast CR maks. ${Math.max(1, Math.floor(level / 3))}, AC minimal 13 + WIS, Temp HP ${level * 3}.` });
  }
  // ---------- Fighter ----------
  if (cls === 'fighter') {
    add({ id: 'second-wind', name: 'Second Wind', kind: 'use', resource: 'second-wind', heal: { count: 1, sides: 10, type: 'HP', flat: level },
      note: `Aksi Bonus: pulihkan 1d10+${level} HP (otomatis ditambahkan).` });
    if (level >= 2) add({ id: 'action-surge', name: 'Action Surge', kind: 'use', resource: 'action-surge',
      note: 'Dapat satu aksi tambahan di giliran ini (bukan Magic action).' });
    if (sub === 'battle-master' && level >= 3) {
      const die = level >= 18 ? 12 : level >= 10 ? 10 : 8;
      add({ id: 'maneuver', name: `Maneuver d${die}`, resource: 'superiority-dice', applies: 'weapon', once: 'damage',
        damageDice: { count: 1, sides: die, type: 'Superiority' },
        note: `Pakai 1 Superiority Die: +1d${die} damage serangan senjata berikutnya (Trip, Pushing, Menacing, dll.). Mati sendiri setelah roll damage.` });
    }
    if (sub === 'psi-warrior' && level >= 3) {
      const die = level >= 17 ? 12 : level >= 11 ? 10 : level >= 5 ? 8 : 6;
      add({ id: 'psionic-strike', name: `Psionic Strike d${die}`, resource: 'psionic-dice', applies: 'weapon', once: 'damage',
        damageDice: { count: 1, sides: die, type: 'Force', flat: mod(c, 'int') },
        note: `Pakai 1 Psionic Energy Die: +1d${die}+INT Force damage pada serangan yang kena. Mati sendiri setelah roll damage.` });
    }
  }
  // ---------- Monk ----------
  if (cls === 'monk' && level >= 2) {
    add({ id: 'flurry', name: 'Flurry of Blows', kind: 'use', resource: 'focus-points',
      note: `Pada giliranmu, habiskan 1 Focus Point untuk melakukan ${level >= 10 ? 'tiga' : 'dua'} Unarmed Strike (serangan tanpa senjata) sebagai Aksi Bonus.`,
      instructions: 'Klik Pakai untuk mencatat pemakaian Focus Point. Di bagian Serangan, roll Attack untuk setiap Unarmed Strike secara terpisah. Roll Damage untuk setiap serangan yang kena.' });
    add({ id: 'patient-defense', name: 'Patient Defense', kind: 'use', resource: 'focus-points',
      note: `Gunakan Disengage sebagai Aksi Bonus agar gerakanmu tidak memicu Opportunity Attack selama sisa giliran ini. Dengan 1 Focus Point, kamu bisa mengambil Disengage dan Dodge sekaligus sebagai Aksi Bonus. Saat Dodge, serangan dari lawan yang bisa kamu lihat mendapat Disadvantage dan kamu mendapat Advantage pada Dexterity saving throw sampai awal giliran berikutnya.${level >= 10 ? ` Pada level ini, versi berbayar juga memberi 2d${martialDie(level)} Temporary HP.` : ''}`,
      instructions: `Pilih Disengage gratis langsung di meja. Klik Pakai saat memilih Disengage + Dodge untuk mencatat 1 Focus Point.${level >= 10 ? ' Roll dan catat Temporary HP secara manual.' : ''}` });
    add({ id: 'step-of-the-wind', name: 'Step of the Wind', kind: 'use', resource: 'focus-points',
      note: `Gunakan Dash sebagai Aksi Bonus untuk menambah jatah gerakmu. Dengan 1 Focus Point, kamu bisa mengambil Dash dan Disengage sekaligus sebagai Aksi Bonus, dan jarak lompatanmu menjadi dua kali lipat selama giliran ini.${level >= 10 ? ' Versi berbayar juga bisa membawa satu makhluk Large atau lebih kecil yang bersedia dalam 5 ft. Gerakan makhluk itu bersamamu tidak memicu Opportunity Attack selama giliran ini.' : ''}`,
      instructions: 'Pilih Dash gratis langsung di meja. Klik Pakai saat memilih Dash + Disengage untuk mencatat 1 Focus Point.' });
    if (level >= 5) add({ id: 'stunning-strike', name: 'Stunning Strike', kind: 'use', resource: 'focus-points',
      note: `1 Focus saat kena: target CON save DC ${8 + c.sheet.proficiency + mod(c, 'wis')} atau Stunned sampai awal giliranmu berikutnya (berhasil: Speed setengah & serangan ke dia Advantage).` });
    if (sub === 'warrior-of-shadow' && level >= 3) add({ id: 'shadow-arts', name: 'Darkness (Shadow Arts)', kind: 'use', resource: 'focus-points',
      note: '1 Focus: cast Darkness tanpa komponen; kamu bisa melihat di dalamnya.' });
    if (sub === 'warrior-of-mercy' && level >= 3) add({ id: 'hand-of-healing', name: 'Hand of Healing', kind: 'use', resource: 'focus-points',
      note: `1 Focus: pulihkan 1d${martialDie(level)}+WIS HP ke makhluk yang kamu sentuh.` });
    if (sub === 'warrior-of-the-elements' && level >= 3) add({ id: 'elemental-attunement', name: 'Elemental Attunement', resource: 'focus-points',
      note: '1 Focus: 10 menit, jangkauan Unarmed Strike +10 ft dan damage bisa Acid/Cold/Fire/Lightning/Thunder.' });
  }
  // ---------- Paladin ----------
  if (cls === 'paladin') {
    if (level >= 2) add({ id: 'divine-smite', name: 'Divine Smite', spell: 'divine-smite', slot: 1, applies: 'melee-weapon', once: 'damage',
      damageDice: { count: 2, sides: 8, type: 'Radiant' },
      note: 'Spell slot level 1: +2d8 Radiant pada serangan melee yang kena (+1d8 vs Fiend/Undead, +1d8 per level slot di atas 1, tambahkan manual). Mati sendiri setelah roll damage.' });
    if (knows(c, 'divine-favor')) add({ id: 'divine-favor', name: 'Divine Favor', spell: 'divine-favor', slot: 1, applies: 'weapon', damageDice: { count: 1, sides: 4, type: 'Radiant' },
      note: 'Spell slot level 1, 1 menit: +1d4 Radiant pada setiap serangan senjata yang kena.' });
    if (level >= 3) add({ id: 'divine-sense', name: 'Divine Sense', kind: 'use', resource: 'channel-divinity',
      note: 'Channel Divinity: 10 menit, tahu lokasi Celestial/Fiend/Undead dalam 60 ft.' });
    if (level >= 3) {
      if (sub === 'oath-of-vengeance') add({ id: 'vow-of-enmity', name: 'Vow of Enmity', resource: 'channel-divinity', applies: 'any', advantage: true,
        note: 'Channel Divinity: Advantage pada attack roll ke satu makhluk selama 1 menit.' });
      if (sub === 'oath-of-devotion') add({ id: 'sacred-weapon', name: 'Sacred Weapon', resource: 'channel-divinity', applies: 'melee-weapon', toHit: atLeast1(mod(c, 'cha')),
        note: `Channel Divinity: +${atLeast1(mod(c, 'cha'))} attack roll senjata melee selama 10 menit, senjata memancarkan cahaya.` });
      if (sub === 'oath-of-glory') add({ id: 'peerless-athlete', name: 'Peerless Athlete', resource: 'channel-divinity',
        note: 'Channel Divinity: 1 jam, Advantage cek Athletics & Acrobatics, lompat +10 ft.' });
      if (sub === 'oath-of-the-ancients') add({ id: 'natures-wrath', name: "Nature's Wrath", kind: 'use', resource: 'channel-divinity',
        note: 'Channel Divinity: musuh dalam 15 ft STR save atau Restrained 1 menit.' });
    }
  }
  // ---------- Ranger ----------
  if (cls === 'ranger' || knows(c, 'hunters-mark')) add({ id: 'hunters-mark', name: "Hunter's Mark", spell: 'hunters-mark', concentration: true, applies: 'weapon', damageDice: { count: 1, sides: level >= 20 ? 10 : 6, type: 'Force' },
      note: "Spell (konsentrasi): +1d6 Force damage setiap serangan senjata yang kena ke target yang ditandai. Pakai slot atau Favored Enemy (catat sendiri)." });
  if (cls === 'ranger') {
    if (sub === 'hunter' && level >= 3) add({ id: 'colossus-slayer', name: 'Colossus Slayer', applies: 'weapon', once: 'damage', damageDice: { count: 1, sides: 8, type: 'Hunter' },
      note: "Hunter's Prey: +1d8 damage sekali per giliran ke target yang HP-nya tidak penuh. Mati sendiri setelah roll damage." });
    if (sub === 'gloom-stalker' && level >= 3) add({ id: 'dreadful-strike', name: 'Dreadful Strike', resource: 'dread-ambusher', applies: 'weapon', damageDice: { count: 2, sides: 6, type: 'Psychic' }, once: 'damage',
      note: '+2d6 Psychic damage pada serangan senjata yang kena, sekali per giliran. Mati sendiri setelah roll damage.' });
    if (sub === 'fey-wanderer' && level >= 3) add({ id: 'dreadful-strikes', name: 'Dreadful Strikes', applies: 'weapon', once: 'damage', damageDice: { count: 1, sides: level >= 11 ? 6 : 4, type: 'Psychic' },
      note: `+1d${level >= 11 ? 6 : 4} Psychic pada serangan senjata yang kena (sekali per giliran per target). Mati sendiri setelah roll damage.` });
  }
  // ---------- Rogue ----------
  if (cls === 'rogue') {
    const dice = Math.ceil(level / 2);
    add({ id: 'sneak-attack', name: `Sneak Attack ${dice}d6`, applies: 'finesse-ranged', damageDice: { count: dice, sides: 6, type: 'Sneak Attack' }, once: 'damage',
      note: `+${dice}d6 damage untuk serangan finesse/ranged yang kena, sekali per giliran (butuh Advantage atau sekutu di dekat target). Mati sendiri setelah roll damage.` });
    if (level >= 3) add({ id: 'steady-aim', name: 'Steady Aim', applies: 'weapon', advantage: true, once: 'attack',
      note: 'Aksi Bonus (tidak bergerak di giliran ini): Advantage pada serangan berikutnya. Mati sendiri setelah roll attack.' });
    if (sub === 'assassin' && level >= 3) add({ id: 'assassinate', name: 'Assassinate', applies: 'weapon', advantage: true, damageFlat: level, once: 'damage',
      note: `Ronde pertama: Advantage ke makhluk yang belum bergiliran, dan +${level} damage pada Sneak Attack yang kena. Mati sendiri setelah roll damage.` });
  }
  // ---------- Sorcerer ----------
  if (cls === 'sorcerer') add({ id: 'innate-sorcery', name: 'Innate Sorcery', resource: 'innate-sorcery', applies: 'spell', advantage: true,
    note: `Aksi Bonus, 1 menit: Advantage pada spell attack dan spell save DC Sorcerer +1 (${(c.sheet.spellDC ?? 0) + 1}).` });
  // ---------- Warlock ----------
  if (knows(c, 'hex')) add({ id: 'hex', name: 'Hex', spell: 'hex', concentration: true, applies: 'any', damageDice: { count: 1, sides: 6, type: 'Necrotic' },
    note: 'Spell (konsentrasi): +1d6 Necrotic damage setiap serangan yang kena ke target. Pakai slot (catat sendiri).' });
  if (cls === 'warlock' && level >= 2) add({ id: 'magical-cunning', name: 'Magical Cunning', kind: 'use', resource: 'magical-cunning',
    note: 'Ritual 1 menit: pulihkan Pact Magic slot sebanyak setengah maksimum (bulatkan ke atas). Kurangi pemakaian slot di tracker.' });
  // ---------- Wizard ----------
  if (cls === 'wizard') add({ id: 'arcane-recovery', name: 'Arcane Recovery', kind: 'use', resource: 'arcane-recovery',
    note: `Setelah Short Rest: pulihkan spell slot dengan total level maks. ${Math.ceil(level / 2)} (bukan level 6+). Kurangi pemakaian slot di tracker.` });
  // ---------- Buff dari sekutu (semua class) ----------
  add({ id: 'bless', name: 'Bless', group: 'ally', d20: { dice: { count: 1, sides: 4, type: 'Bless' }, on: ['attack', 'save'] },
    note: '+1d4 pada attack roll dan saving throw (dari spell sekutu, 1 menit).' });
  add({ id: 'guidance', name: 'Guidance', group: 'ally', d20: { dice: { count: 1, sides: 4, type: 'Guidance' }, on: ['check'] },
    note: '+1d4 pada ability check (dari spell sekutu, 1 menit).' });
  add({ id: shieldOfFaithId, name: 'Shield of Faith', group: 'ally',
    note: `+${shieldOfFaithAc} AC selama 10 menit (dari spell sekutu). Bonus dihitung otomatis saat aktif.` });
  return L;
}

export function availableAllyBuffIds(party: readonly C[]): string[] {
  const first = party[0];
  if (!first) return [];
  return effectsFor(first)
    .filter(effect => effect.group === 'ally' && party.some(character => knows(character, effect.spell ?? effect.id)))
    .map(effect => effect.id);
}

// Fitur pasif yang selalu berlaku (penanda; Danger Sense diterapkan otomatis saat roll).
export function passivesFor(c: C): PassiveDef[] {
  const level = c.sheet.level, cls = c.build.classId, sub = c.build.subclassId || '';
  const L: PassiveDef[] = [];
  if (cls === 'barbarian') L.push({ id: 'unarmored-defense', name: 'Unarmored Defense', note: 'Tanpa armor: AC = 10 + DEX + CON (shield boleh). Sudah dihitung di AC.' });
  if (cls === 'monk') L.push({ id: 'unarmored-defense', name: 'Unarmored Defense', note: 'Tanpa armor & shield: AC = 10 + DEX + WIS. Sudah dihitung di AC.' });
  if (cls === 'monk') L.push({ id: 'martial-arts', name: `Martial Arts d${martialDie(level)}`, note: 'Unarmed Strike & senjata Monk pakai DEX, damage die Martial Arts, Unarmed Strike sebagai Aksi Bonus.' });
  if (cls === 'barbarian' && level >= 2) L.push({ id: 'danger-sense', name: 'Danger Sense', note: 'Advantage save DEX (otomatis saat roll dari sheet), kecuali Incapacitated.' });
  if (cls === 'fighter' && sub === 'champion' && level >= 3) L.push({ id: 'improved-critical', name: `Improved Critical ${level >= 15 ? '18' : '19'}–20`, note: `Serangan senjata critical pada d20 ${level >= 15 ? '18' : '19'}–20. Centang Critical damage saat itu.` });
  if (cls === 'rogue' && level >= 2) L.push({ id: 'cunning-action', name: 'Cunning Action', note: 'Dash, Disengage, atau Hide sebagai Aksi Bonus.' });
  if ((cls === 'rogue' || cls === 'monk') && level >= 7) L.push({ id: 'evasion', name: 'Evasion', note: 'Save DEX untuk setengah damage: berhasil = 0 damage, gagal = setengah.' });
  if (cls === 'paladin' && level >= 6) L.push({ id: 'aura-of-protection', name: `Aura of Protection +${atLeast1(mod(c, 'cha'))}`, note: `Kamu dan sekutu dalam 10 ft menambah +${atLeast1(mod(c, 'cha'))} ke saving throw.` });
  if (cls === 'cleric' && sub === 'life-domain' && level >= 3) L.push({ id: 'disciple-of-life', name: 'Disciple of Life', note: 'Spell penyembuh level 1+ memulihkan tambahan 2 + level slot.' });
  return L;
}

export const isActive = (c: Pick<Character, 'active'>, id: string) => !!c.active?.includes(id);
export const shieldOfFaithAcBonus = (c: Pick<Character, 'active'>) => isActive(c, shieldOfFaithId) ? shieldOfFaithAc : 0;
// Efek menyala? Efek konsentrasi mengikuti konsentrasi di sheet (mis. dipilih lewat spellbook, putus saat HP 0).
export function isOn(c: C & Partial<Pick<Character, 'concentration'>>, e: EffectDef) {
  if (e.concentration) return !!e.spell && c.concentration === e.spell;
  return !!c.active?.includes(e.id);
}

function weaponOf(c: C, attackId: string) {
  if (attackId.startsWith('spell:')) return null;
  return catalogFor(c.build).equipment.find((w) => w.index === attackId && w.damage) || null;
}
// Serangan yang memakai Strength: senjata melee non-finesse, finesse bila STR ≥ DEX, unarmed/natural tanpa Martial Arts DEX.
export function usesStrength(c: C, attackId: string) {
  const { str, dex } = c.sheet.modifiers;
  if (attackId === 'unarmed-strike' || attackId === 'motm-natural') return c.build.classId !== 'monk' || str >= dex;
  const weapon = weaponOf(c, attackId);
  if (!weapon || weapon.weapon_range === 'Ranged') return false;
  return !weapon.properties?.some((p) => p.index === 'finesse') || str >= dex;
}
function applies(c: C, attackId: string, what: Applies = 'any') {
  const spell = attackId === '' || attackId.startsWith('spell:');
  const unarmed = attackId === 'unarmed-strike' || attackId === 'motm-natural';
  const weapon = weaponOf(c, attackId);
  if (what === 'any') return true;
  if (what === 'spell') return spell;
  if (what === 'str') return usesStrength(c, attackId);
  if (what === 'weapon') return !!weapon || unarmed;
  if (what === 'melee-weapon') return (!!weapon && weapon.weapon_range !== 'Ranged') || unarmed;
  return !!weapon && (weapon.weapon_range === 'Ranged' || !!weapon.properties?.some((p) => p.index === 'finesse'));
}

// Total bonus item sihir yang aktif. attackId: bonus attack/damage khusus senjata itu (item tanpa senjata = semua senjata).
export function itemTotals(c: Pick<Character, 'items'> & Partial<Pick<Character, 'build'>>, attackId?: string) {
  const total = Object.fromEntries(ITEM_BONUSES.map((k) => [k, 0])) as Record<(typeof ITEM_BONUSES)[number], number>;
  for (const item of c.items || []) {
    if (!item.active) continue;
    for (const k of ITEM_BONUSES) {
      const v = item[k];
      if (typeof v !== 'number' || !v) continue;
      if ((k === 'attack' || k === 'damage') && (attackId === undefined || attackId.startsWith('spell:') || attackId === '' || (item.weapon && item.weapon !== attackId))) continue;
      total[k] += v;
    }
  }
  return total;
}
export const MAX_ATTUNED = 3;
export const attunedCount = (items: MagicItem[] = []) => items.filter((i) => i.attune && i.active).length;

export type ExtraDie = { count: number; sides: number; type: string; name: string; flat?: number };
export type RollEffects = { advantage: boolean; toHit: number; bonus: number; damageFlat: number; dice: ExtraDie[]; notes: string[]; consumed: string[] };
// Efek yang berlaku untuk satu roll dari sheet. kind: attack/spell (d20 serangan), damage, save, ability, skill.
export function rollEffects(c: C & Partial<Pick<Character, 'concentration'>>, kind: string, key: string): RollEffects {
  const out: RollEffects = { advantage: false, toHit: 0, bonus: 0, damageFlat: 0, dice: [], notes: [], consumed: [] };
  const attackKey = kind === 'spell' ? '' : key;
  const d20Kind = kind === 'attack' || kind === 'spell' ? 'attack' : kind === 'save' || kind === 'death' ? 'save' : kind === 'ability' || kind === 'skill' ? 'check' : null;
  // Item sihir: bonus tetap ke attack, damage senjata, save, check, initiative, spell attack.
  const items = itemTotals(c, kind === 'spell' ? '' : key);
  if (kind === 'attack' && items.attack) { out.toHit += items.attack; out.notes.push(`item +${items.attack}`); }
  if (kind === 'spell' && items.spellAttack) { out.toHit += items.spellAttack; out.notes.push(`item +${items.spellAttack}`); }
  if (kind === 'damage' && items.damage) { out.damageFlat += items.damage; out.notes.push(`item +${items.damage}`); }
  if ((kind === 'save' || kind === 'death') && items.save) { out.bonus += items.save; out.notes.push(`item +${items.save}`); }
  if ((kind === 'ability' || kind === 'skill') && items.check) { out.bonus += items.check; out.notes.push(`item +${items.check}`); }
  if (kind === 'initiative' && items.initiative) { out.bonus += items.initiative; out.notes.push(`item +${items.initiative}`); }
  for (const e of effectsFor(c)) {
    if (e.kind === 'use' || !isOn(c, e)) continue;
    if (e.needs && !c.active?.includes(e.needs)) continue;
    let used = false;
    if ((kind === 'attack' || kind === 'spell') && applies(c, attackKey, e.applies)) {
      if (e.advantage) { out.advantage = true; out.notes.push(e.name); used = true; }
      if (e.toHit) { out.toHit += e.toHit; out.notes.push(`${e.name}`); used = true; }
    }
    if (kind === 'damage' && applies(c, key, e.applies)) {
      if (e.damageFlat) { out.damageFlat += e.damageFlat; out.notes.push(`${e.name} +${e.damageFlat}`); used = true; }
      if (e.damageDice) { out.dice.push({ ...e.damageDice, name: e.name }); used = true; }
    }
    if (d20Kind && e.d20?.on.includes(d20Kind)) { out.dice.push({ ...e.d20.dice, name: e.name }); used = true; }
    if (used && e.once && (e.once === 'd20' ? !!d20Kind : e.once === (kind === 'spell' ? 'attack' : kind))) out.consumed.push(e.id);
    // Rage: advantage cek & save STR (termasuk Athletics).
    if (e.id === 'rage' && (((kind === 'save' || kind === 'ability') && key === 'str') || (kind === 'skill' && key === 'athletics'))) {
      out.advantage = true;
      out.notes.push('Rage');
    }
    // Peerless Athlete: advantage Athletics & Acrobatics.
    if (e.id === 'peerless-athlete' && kind === 'skill' && (key === 'athletics' || key === 'acrobatics')) {
      out.advantage = true;
      out.notes.push(e.name);
    }
  }
  if (kind === 'save' && key === 'dex' && passivesFor(c).some((p) => p.id === 'danger-sense')) {
    out.advantage = true;
    out.notes.push('Danger Sense');
  }
  return out;
}

const spellName = (c: C, id: string) => catalogFor(c.build).spells.find((s) => s.index === id)?.name || id;
// Spell slot terendah yang masih ada mulai level tertentu.
function freeSlot(c: Character, from: number) {
  for (const [lvl, count] of Object.entries(c.sheet.slotsByLevel || {}).sort((a, b) => Number(a[0]) - Number(b[0])))
    if (Number(lvl) >= from && (c.spellSlotsUsed?.[lvl] || 0) < count) return lvl;
  return null;
}

// Nyalakan/matikan atau pakai fitur. Mengembalikan pesan galat, atau catatan untuk chat saat berhasil.
export function toggleEffect(c: Character, id: string, on: boolean, roll: (sides: number) => number = (s) => 1 + Math.floor(Math.random() * s), party?: readonly C[]): { error: string } | { note: string } {
  const info = effectsFor(c).find((e) => e.id === id);
  if (!info) return { error: 'Fitur ini tidak tersedia untuk karakter ini.' };
  if (on && !isOn(c, info) && info.group === 'ally' && party && !availableAllyBuffIds(party).includes(id)) {
    return { error: 'Tidak ada karakter dalam party yang memiliki spell buff ini.' };
  }
  const use = info.kind === 'use';
  const active = new Set(c.active || []);
  if (!use && on === isOn(c, info)) return { note: '' };
  const save = () => { c.active = [...active]; if (!c.active.length) delete c.active; };
  if (!use && !on) {
    active.delete(info.id);
    if (info.concentration && c.concentration === info.spell) { delete c.concentration; delete c.concentrationSaveDC; }
    // Efek yang butuh efek ini ikut mati (mis. Frenzy saat Rage berakhir).
    for (const other of effectsFor(c)) if (other.needs === info.id) active.delete(other.id);
    save();
    return { note: `${info.name} berakhir.` };
  }
  if (info.needs && !active.has(info.needs)) return { error: `${info.name} hanya bisa saat ${effectsFor(c).find((e) => e.id === info.needs)?.name || info.needs} aktif.` };
  if (info.concentration && active.has('rage')) return { error: 'Tidak bisa konsentrasi saat Rage.' };
  const extra: string[] = [];
  if (info.resource) {
    const res = resources(c.build, c.sheet).find((r) => r.id === info.resource);
    const max = res?.max ?? 0, used = c.resourcesUsed?.[info.resource] || 0, cost = info.cost ?? 1;
    if (used + cost > max) return { error: `${res?.name || info.name} habis. Pulihkan lewat istirahat.` };
    c.resourcesUsed = { ...(c.resourcesUsed || {}), [info.resource]: used + cost };
    extra.push(`${res!.name} ${max - used - cost}/${max} tersisa`);
  }
  if (info.slot) {
    const lvl = freeSlot(c, info.slot);
    if (!lvl) return { error: `Spell slot level ${info.slot}+ habis.` };
    c.spellSlotsUsed = { ...(c.spellSlotsUsed || {}), [lvl]: (c.spellSlotsUsed?.[lvl] || 0) + 1 };
    extra.push(`slot level ${lvl} terpakai`);
  }
  if (use) {
    if (info.heal) {
      const r = Array.from({ length: info.heal.count }, () => roll(info.heal!.sides));
      const amount = r.reduce((a, b) => a + b, 0) + (info.heal.flat || 0);
      const before = c.hp;
      c.hp = Math.min(c.sheet.hp, c.hp + amount);
      extra.unshift(`${info.heal.count}d${info.heal.sides}${info.heal.flat ? `+${info.heal.flat}` : ''} [${r.join(', ')}] = ${amount} · HP ${before} → ${c.hp}`);
    }
    return { note: `${info.name} dipakai${extra.length ? ` (${extra.join(' · ')})` : ''}. ${info.note}` };
  }
  if (info.damageFlat) extra.unshift(`+${info.damageFlat} damage`);
  if (info.damageDice) extra.unshift(`+${info.damageDice.count}d${info.damageDice.sides}${info.damageDice.flat ? `+${info.damageDice.flat}` : ''} damage`);
  if (info.d20) extra.unshift(`+${info.d20.dice.count}d${info.d20.dice.sides} ${info.d20.on.map((k) => (k === 'attack' ? 'attack' : k === 'save' ? 'save' : 'check')).join(' & ')}`);
  if (info.toHit) extra.unshift(`+${info.toHit} attack`);
  if (info.advantage) extra.unshift(info.applies === 'spell' ? 'Advantage spell attack' : 'Advantage serangan');
  if (info.concentration) {
    // Konsentrasi baru menggantikan yang lama (termasuk efek konsentrasi lain).
    if (c.concentration && c.concentration !== info.spell) extra.push(`konsentrasi ${spellName(c, c.concentration)} berakhir`);
    c.concentration = info.spell!;
    delete c.concentrationSaveDC;
    // Konsentrasi dicatat di sheet, bukan di daftar efek aktif.
    active.delete(info.id);
    save();
    return { note: `${info.name} aktif${extra.length ? ` (${extra.join(' · ')})` : ''}.` };
  }
  if (info.id === 'rage') {
    // Rage memutus konsentrasi.
    if (c.concentration) {
      extra.push(`konsentrasi ${spellName(c, c.concentration)} berakhir`);
      delete c.concentration;
      delete c.concentrationSaveDC;
    }
    // Path of the World Tree · Vitality of the Tree: Temp HP sebesar level Barbarian saat Rage.
    if (c.build.subclassId === 'path-of-the-world-tree' && c.sheet.level >= 3) {
      c.tempHp = Math.max(c.tempHp || 0, c.sheet.level);
      extra.push(`Vitality of the Tree: ${c.sheet.level} Temp HP`);
    }
  }
  if (info.id === 'wild-shape' || info.id === 'moon-wild-shape') {
    const temp = info.id === 'moon-wild-shape' ? c.sheet.level * 3 : c.sheet.level;
    c.tempHp = Math.max(c.tempHp || 0, temp);
    extra.push(`${temp} Temp HP`);
  }
  active.add(info.id);
  save();
  return { note: `${info.name} aktif${extra.length ? ` (${extra.join(' · ')})` : ''}.` };
}

// Efek "sekali pakai" yang sudah terpakai oleh roll dimatikan.
export function consumeEffects(c: Character, ids: string[]) {
  if (!ids.length || !c.active) return;
  c.active = c.active.filter((id) => !ids.includes(id));
  if (!c.active.length) delete c.active;
}
