import { aasimarRace, aasimarTraits, phbSpeciesSizes } from "./catalog/phb-species.js";
import { motmExtraSpells, motmRaces, motmTraits, motmGroups, motmFor, motmSpells } from "./catalog/motm.js";
import revisedSnapshot from "./catalog/srd-2024.json" with { type: "json" };
import phbProgression from "./catalog/progression-xphb.json" with { type: "json" };
import { mergeXphbSpells } from "./catalog/spells-xphb.js";
import { applyXphbResources, xphbFeats } from "./catalog/resources-xphb.js";
import {
  phbSubclasses,
  phbFeatures,
  extraSubclassSpells,
} from "./catalog/subclasses-2024.js";
import {
  metamagic,
  invocations,
  invocationAvailable,
  maneuvers,
} from "./catalog/class-options-2024.js";
import { generalFeats } from "./catalog/feats-2024.js";
import {
  backgrounds2024,
  originFeats,
  toolSets,
} from "./catalog/backgrounds-2024.js";

export const abilities = ["str", "dex", "con", "int", "wis", "cha"] as const;
export type Ability = (typeof abilities)[number];
type Ref = { index: string; name: string; url?: string };
export type ApiOption = {
  option_type?: string;
  unit?: string;
  item?: Ref;
  of?: Ref;
  count?: number;
  choice?: ApiChoice;
  items?: ApiOption[];
  string?: string;
  ability_score?: Ref;
  bonus?: number;
};
export type ApiChoice = {
  choose: number;
  desc?: string;
  type?: string;
  from: {
    option_set_type: string;
    options?: (ApiOption | string)[];
    equipment_category?: Ref;
  };
};
export type LevelData = {
  level: number;
  features: Ref[];
  prof_bonus?: number;
  ability_score_bonuses?: number;
  spellcasting?: Record<string, number>;
  class_specific?: Record<string, unknown>;
};
type Progression = {
  levels?: LevelData[];
  description?: string;
  subspecies?: Ref[];
  ability_scores?: Ref[];
  feat?: Ref;
  equipment_options?: ApiChoice[];
  type?: string;
};
export type Entry = Ref & {
  spells?: (Ref | { spell: Ref })[];
  description?: string;
  higher_level?: string | string[];
  equipment_categories?: Ref[];
  desc?: string[];
  proficiencies?: Ref[];
  ability_bonuses?: { ability_score: Ref; bonus: number }[];
  traits?: Ref[];
  racial_traits?: Ref[];
  subraces?: Ref[];
  race?: Ref;
  speed?: number;
  languages?: Ref[];
  language_options?: ApiChoice;
  ability_bonus_options?: ApiChoice;
  proficiency_choices?: ApiChoice[] | ApiChoice;
  starting_equipment?: { equipment: Ref; quantity: number }[];
  starting_equipment_options?: ApiChoice[];
  saving_throws?: Ref[];
  hit_die?: number;
  class?: Ref;
  subclass?: Ref;
  parent?: Ref;
  level?: number;
  levelOne?: {
    features: Ref[];
    spellcasting?: {
      cantrips_known?: number;
      spells_known?: number;
      spell_slots_level_1?: number;
    };
  };
  spellcasting?: { level: number; spellcasting_ability: Ref };
  feature_specific?: {
    subfeature_options?: ApiChoice;
    enemy_type_options?: ApiChoice;
    terrain_type_options?: ApiChoice;
  };
  trait_specific?: { spell_options?: ApiChoice; subtrait_options?: ApiChoice };
  equipment?: Ref[];
  equipment_category?: Ref;
  armor_category?: string;
  armor_class?: { base: number; dex_bonus: boolean; max_bonus?: number };
  str_minimum?: number;
  weapon_category?: string;
  weapon_range?: string;
  properties?: Ref[];
  damage?: { damage_dice: string; damage_type: Ref };
  classes?: Ref[];
  casting_time?: string;
  range?: string;
  duration?: string;
  concentration?: boolean;
  components?: string[];
  feature?: { name: string; desc: string[] };
  starting_proficiencies?: Ref[];
};
export type Background = {
  id: string;
  name: string;
  source: string;
  sourceId: string;
  desc: string;
  skills: string[][];
  languageCount: number;
  fixedLanguages: string[];
  equipmentText: string;
  toolsText: string;
  feature: string;
  featureDesc: string;
  licenseUrl: string;
  available: boolean;
};
export type Catalog = {
  version: number;
  ruleset: string;
  classes: Entry[];
  races: Entry[];
  subraces: Entry[];
  skills: Entry[];
  equipment: Entry[];
  categories: Entry[];
  spells: Entry[];
  features: Entry[];
  traits: Entry[];
  subclasses: Entry[];
  languages: Entry[];
  backgrounds: Background[];
};
export type Ruleset = "srd-2014" | "srd-2024";

export type ChoiceGroup = {
  key: string;
  name: string;
  count: number;
  options: {
    id: string;
    name: string;
    equipment?: { id: string; count: number }[];
  }[];
  kind:
    | "skill"
    | "language"
    | "tool"
    | "feature"
    | "equipment"
    | "ability"
    | "spell";
};
export type BuildInput = {
  ruleset?: Ruleset;
  level?: number;
  subclassId?: string;
  levelFourFeat?: string;
  feats?: Record<string, string>;
  asi?: Record<string, Ability[]>;
  name: string;
  race: string;
  subrace: string;
  classId: string;
  background: string;
  backgroundName: string;
  method: "standard" | "point-buy" | "manual";
  scores: Record<Ability, number>;
  choices: Record<string, string[]>;
  cantrips: string[];
  spells: string[];
  prepared: string[];
  armor: string;
  shield: boolean;
  notes: string;
};
// Weapon Mastery (PHB 2024): jumlah jenis senjata per class/level dan senjata yang boleh dipilih.
export function weaponMasteryCount(classId: string, level: number) {
  if (classId === "barbarian") return level >= 10 ? 4 : level >= 4 ? 3 : 2;
  if (classId === "fighter") return level >= 16 ? 6 : level >= 10 ? 5 : level >= 4 ? 4 : 3;
  if (["paladin", "ranger", "rogue"].includes(classId)) return 2;
  return 0;
}
type MasteryWeapon = Entry & { mastery?: { index: string; name: string } };
export function masteryWeaponsFor(classId: string, equipment: Entry[]) {
  const weapons = (equipment as MasteryWeapon[]).filter((w) => w.mastery);
  const cats = (w: MasteryWeapon) => w.equipment_categories?.map((c) => c.index) || [];
  const props = (w: MasteryWeapon) => w.properties?.map((p) => p.index) || [];
  return weapons
    .filter((w) =>
      classId === "barbarian"
        ? cats(w).some((c) => c === "simple-melee-weapons" || c === "martial-melee-weapons")
        : classId === "rogue"
          ? cats(w).includes("simple-weapons") || props(w).some((p) => p === "finesse" || p === "light")
          : true,
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}
// Penjelasan umum tiap mastery (builder & sheet). Versi dengan angka ada di masteryNote.
export const masteryGlossary: Record<string, { name: string; short: string; text: string }> = {
  cleave: { name: "Cleave", short: "Serangan tambahan ke musuh di sebelah target", text: "Jika kena, kamu boleh menyerang satu makhluk lain dalam 5 ft dari target (masih dalam jangkauanmu). Damage serangan kedua tanpa modifier ability. Sekali per giliran." },
  graze: { name: "Graze", short: "Tetap memberi damage walau meleset", text: "Jika serangan meleset, target tetap menerima damage sebesar modifier ability yang kamu pakai untuk menyerang (jenis damage sama dengan senjatanya)." },
  nick: { name: "Nick", short: "Serangan senjata kedua tanpa Bonus Action", text: "Serangan tambahan dari properti Light bisa dilakukan sebagai bagian dari Attack action, jadi Bonus Action-mu tetap bebas dipakai. Sekali per giliran." },
  push: { name: "Push", short: "Dorong target 10 ft", text: "Jika kena, kamu boleh mendorong target (ukuran Large atau lebih kecil) sampai 10 ft lurus menjauh darimu." },
  sap: { name: "Sap", short: "Target disadvantage pada serangan berikutnya", text: "Jika kena, target mendapat disadvantage pada attack roll berikutnya sebelum awal giliranmu berikutnya." },
  slow: { name: "Slow", short: "Kurangi Speed target 10 ft", text: "Jika kena dan memberi damage, Speed target berkurang 10 ft sampai awal giliranmu berikutnya. Tidak menumpuk walau kena berkali-kali." },
  topple: { name: "Topple", short: "Jatuhkan target (Prone)", text: "Jika kena, target harus berhasil CON saving throw (DC 8 + modifier ability serangan + proficiency) atau jatuh Prone." },
  vex: { name: "Vex", short: "Advantage pada serangan berikutnya ke target", text: "Jika kena dan memberi damage, kamu mendapat advantage pada serangan berikutnya ke target itu sebelum akhir giliranmu berikutnya." },
};
// Teks efek mastery untuk kartu roll. mod = modifier ability serangan; dc = 8 + mod + proficiency.
export function masteryNote(id: string, mod: number, dc: number, damageType: string) {
  switch (id) {
    case "cleave": return "Jika kena: satu serangan tambahan ke makhluk lain dalam 5 ft dari target (masih dalam jangkauanmu). Damage-nya tanpa modifier ability. Sekali per giliran.";
    case "graze": return mod > 0 ? `Jika meleset: target tetap menerima ${mod} ${damageType} damage.` : "Jika meleset: tidak ada damage (modifier ability tidak positif).";
    case "nick": return "Serangan tambahan dari properti Light bisa dilakukan sebagai bagian dari Attack action, bukan Bonus Action. Sekali per giliran.";
    case "push": return "Jika kena: dorong target (ukuran Large atau lebih kecil) sampai 10 ft lurus menjauh darimu.";
    case "sap": return "Jika kena: target disadvantage pada attack roll berikutnya sebelum awal giliranmu berikutnya.";
    case "slow": return "Jika kena dan memberi damage: Speed target −10 ft sampai awal giliranmu berikutnya (tidak menumpuk).";
    case "topple": return `Jika kena: target harus CON save DC ${dc} atau jatuh Prone.`;
    case "vex": return "Jika kena dan memberi damage: kamu advantage pada serangan berikutnya ke target itu sebelum akhir giliranmu berikutnya.";
    default: return "";
  }
}
export const coinDenominations = ["cp", "sp", "ep", "gp", "pp"] as const;
export type Currency = Record<(typeof coinDenominations)[number], number>;
export function startingCurrency(sheet?: Pick<Sheet, "equipment">): Currency {
  const currency: Currency = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
  for (const coin of coinDenominations)
    currency[coin] = (sheet?.equipment || []).filter(item => item.id === coin).reduce((sum, item) => sum + item.count, 0);
  return currency;
}
export type Character = {
  id: string;
  ownerId: string;
  revision: number;
  ruleset: Ruleset;
  build: BuildInput;
  sheet: Sheet;
  hp: number;
  tempHp: number;
  slotsUsed: number;
  spellSlotsUsed?: Record<string, number>;
  resourcesUsed?: Record<string, number>;
  currency?: Currency;
  concentration?: string;
  concentrationSaveDC?: number;
  deathSuccess: number;
  deathFailure: number;
  conditions: string[];
  // Efek yang sedang menyala dari sheet (mis. rage, reckless).
  active?: string[];
  // Item sihir & modifier kustom (senjata +1, Ring of Protection, ...).
  items?: MagicItem[];
  // Heroic Inspiration (PHB 2024): bisa dipakai untuk melempar ulang satu roll.
  heroicInspiration?: boolean;
  // Tas: barang tambahan yang diberikan DM/dibeli (potion, barang biasa, kustom).
  bag?: BagItem[];
  // Senjata yang sedang dipegang/dipakai. Tidak ada = semua senjata dianggap dipakai (karakter lama).
  equipped?: string[];
};
export type BagItem = { id: string; name: string; count: number; ref?: string; desc?: string; heal?: string };
export type MagicItem = {
  id: string;
  name: string;
  active: boolean;
  attune?: boolean;
  weapon?: string; // kosong = semua serangan senjata
  attack?: number;
  damage?: number;
  ac?: number;
  save?: number;
  check?: number;
  initiative?: number;
  spellAttack?: number;
  spellDC?: number;
};
export const ITEM_BONUSES = ["attack", "damage", "ac", "save", "check", "initiative", "spellAttack", "spellDC"] as const;
export type Sheet = {
  name: string;
  className: string;
  subclassName?: string;
  raceName: string;
  backgroundName: string;
  level: number;
  scores: Record<Ability, number>;
  modifiers: Record<Ability, number>;
  hp: number;
  ac: number;
  speed: number;
  movement?: Record<string,number>;
  innateSpells?: {id:string; ability:Ability; dc:number; attack:number; uses:string}[];
  initiative: number;
  proficiency: number;
  skills: {
    id: string;
    name: string;
    bonus: number;
    proficient: boolean;
    expertise: boolean;
  }[];
  saves: { id: Ability; bonus: number; proficient: boolean }[];
  passivePerception: number;
  equipment: { id: string; name: string; count: number }[];
  attacks: { id: string; name: string; bonus: number; damage: string; mastery?: { id: string; name: string; note: string } }[];
  languages: string[];
  proficiencies: string[];
  features: { name: string; desc: string[] }[];
  cantrips: string[];
  spells: string[];
  prepared: string[];
  spellAbility?: Ability;
  spellAttack?: number;
  spellDC?: number;
  slots: number;
  slotsByLevel?: Record<string, number>;
  equipmentNotes: string;
  toolsNotes: string;
};
export const modifier = (score: number) => Math.floor((score - 10) / 2);
export function equipmentChatDescription(equipment: Entry, count: number) {
  const detail = equipment as Entry & {
    description?: string | string[];
    weight?: number;
  };
  const description = Array.isArray(detail.description)
    ? detail.description.filter(Boolean).join("\n")
    : detail.description || "";
  const stats = [
    detail.damage
      ? `Damage: ${detail.damage.damage_dice} ${detail.damage.damage_type.name}`
      : detail.armor_class
        ? `AC: ${detail.armor_class.base}${detail.armor_class.dex_bonus ? " + Dex" : ""}`
        : "",
    detail.properties?.length
      ? `Properties: ${detail.properties.map((property) => property.name).join(", ")}`
      : "",
    detail.weight
      ? `Weight: ${detail.weight} lb${count > 1 ? " each" : ""}`
      : "",
  ].filter(Boolean);
  return [`${count} × ${equipment.name}`, description, stats.join(" · ")]
    .filter(Boolean)
    .join("\n");
}
export const standardArray = [15, 14, 13, 12, 10, 8];
export const pointCost = (score: number) =>
  ({ 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 })[score] ?? 999;
const revisedRaw = revisedSnapshot as unknown as Catalog;
export const revisedCatalog: Catalog = applyXphbResources({
  ...revisedRaw,
  classes: revisedRaw.classes.map(klass => ({ ...klass, levels: (phbProgression.classes as unknown as Record<string, LevelData[]>)[klass.index].map(row => ({ ...row, features: row.level <= 5 ? (klass as Entry & Progression).levels?.find(l => l.level === row.level)?.features || row.features : row.features })) })),
  traits: [...aasimarTraits, ...motmTraits, ...revisedRaw.traits.map((trait) => ({
    ...trait,
    desc: [
      ...(trait.desc?.length
        ? trait.desc
        : trait.description
          ? [trait.description]
          : []),
      ...(trait.spells || [])
        .flatMap((ref) => {
          const index = "spell" in ref ? ref.spell.index : ref.index;
          const spell = revisedRaw.spells.find((s) => s.index === index);
          return spell
            ? [spell.description || spell.desc?.join("\n") || ""]
            : [];
        })
        .filter(Boolean),
    ],
  }))],
  spells: mergeXphbSpells([...motmExtraSpells, ...revisedRaw.spells]),
  subclasses: [...revisedRaw.subclasses, ...phbSubclasses].map(sub => ({ ...sub, levels: (phbProgression.subclasses as Record<string, LevelData[]>)[sub.index].map(row => ({ ...row, features: row.level <= 5 ? (sub as Entry & Progression).levels?.find(l => l.level === row.level)?.features || row.features : row.features })) })),
  equipment: revisedRaw.equipment.map((e) => ({
    ...e,
    equipment_category: e.equipment_categories?.[0],
    armor_category:
      e.index === "shield"
        ? "Shield"
        : e.equipment_categories?.some((c) => c.index === "heavy-armor")
          ? "Heavy"
          : e.equipment_categories?.some((c) => c.index === "medium-armor")
            ? "Medium"
            : e.equipment_categories?.some((c) => c.index === "light-armor")
              ? "Light"
              : undefined,
    weapon_category: e.equipment_categories?.some(
      (c) => c.index === "martial-weapons",
    )
      ? "Martial"
      : e.equipment_categories?.some((c) => c.index === "simple-weapons")
        ? "Simple"
        : undefined,
    weapon_range: e.equipment_categories?.some(
      (c) => c.index === "ranged-weapons",
    )
      ? "Ranged"
      : "Melee",
  })),
  races: [aasimarRace, ...motmRaces, ...revisedRaw.races.map((r) => ({
    ...r,
    ...(phbSpeciesSizes[r.index] ? {size: phbSpeciesSizes[r.index].join(' / ')} : {}),
    subraces: (r as Entry & Progression).subspecies || [],
  }))],
  subraces: revisedRaw.subraces.map((r) => ({
    ...r,
    racial_traits: r.traits || [],
  })),
  features: [
    ...phbProgression.features,
    ...revisedRaw.features.map((f) => ({
      ...f,
      desc: f.desc || [(f as Entry & Progression).description || ""],
    })),
    ...phbFeatures,
  ],
  backgrounds: backgrounds2024.map((b) => ({
    id: `srd-2024:${b.index}`,
    name: b.name,
    source: "D&D 2024",
    sourceId: "srd-2024",
    desc: b.desc.join("\n"),
    skills: b.proficiencies
      .filter((p) => p.index.startsWith("skill-"))
      .map((p) => [p.index.slice(6)]),
    languageCount: 0,
    fixedLanguages: [],
    equipmentText: b.equipment_options[0].from
      .options!.map(equipmentLabel)
      .join(" atau "),
    toolsText:
      b.proficiencies
        .filter((p) => !p.index.startsWith("skill-"))
        .map((p) => p.name)
        .join(", ") || "Pilih satu tool pada langkah Proficiency.",
    feature: b.feat.name,
    featureDesc: originFeats[b.feat.index],
    licenseUrl: "",
    available: true,
  })),
});
export function catalogFor(build: Pick<BuildInput, "ruleset">): Catalog {
  return revisedCatalog;
}
export const catalog = revisedCatalog;
export function levelFor(build: BuildInput) {
  return Number.isFinite(build.level) ? Math.max(1, Math.min(20, Math.trunc(build.level || 1))) : 1;
}
export function subclassFor(build: BuildInput) {
  return catalogFor(build).subclasses.find(
    (s) =>
      s.class?.index === build.classId &&
      levelFor(build) >= 3 &&
      s.index === build.subclassId,
  );
}
export const levelFourFeats = [
  ...revisedSnapshot.feats.filter(
    (f) => f.type === "general" && f.index !== "ability-score-improvement",
  ),
  ...generalFeats,
];
export const epicBoons = phbProgression.epicBoons;
export function featFor(build: BuildInput, level: number) {
  return (level === 4 ? build.levelFourFeat : build.feats?.[level]) || "ability-score-improvement";
}
function invocationCantripEligible(spell: Entry, invocation: string): boolean {
  const raw = (spell as Entry & {raw?: {damageInflict?: string[]; spellAttack?: string[]; range?: {distance?: {type?: string; amount?: number}}}}).raw;
  if (!(raw?.damageInflict?.length || (spell as Entry & {damage?: unknown}).damage)) return false;
  if (invocation === "repelling-blast") return !!raw?.spellAttack?.length;
  if (invocation === "eldritch-spear") return raw?.range?.distance?.type === "feet" && Number(raw.range.distance.amount) >= 10;
  return true;
}
export function featsForLevel(level: number) {
  return level < 4 ? [] : [...levelFourFeats, ...(level >= 19 ? epicBoons : [])];
}
export function progression(build: BuildInput): LevelData | undefined {
  return (
    catalogFor(build).classes.find((c) => c.index === build.classId) as Entry &
      Progression
  )?.levels?.find((l) => l.level === levelFor(build));
}
export function asiLevels(build: BuildInput) {
  return [4, 8, 12, 16, 19, ...(build.classId === "fighter" ? [6, 14] : build.classId === "rogue" ? [10] : [])].sort((a, b) => a - b).filter(
    (l) => l <= levelFor(build),
  );
}
export function emptyBuild(): BuildInput {
  return {
    ruleset: "srd-2024",
    level: 1,
    name: "",
    race: "human",
    subrace: "",
    classId: "fighter",
    background: "srd-2024:acolyte",
    backgroundName: "",
    method: "standard",
    scores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
    choices: {},
    cantrips: [],
    spells: [],
    prepared: [],
    armor: "",
    shield: false,
    notes: "",
  };
}
export function equipmentGroups(
  choice: ApiChoice,
  key: string,
  catalog: Catalog = catalogFor({}),
): ChoiceGroup[] {
  if (choice.from.option_set_type === "equipment_category") {
    const category = catalog.categories.find(
      (c) => c.index === choice.from.equipment_category?.index,
    );
    return [
      {
        key,
        name: choice.desc || category?.name || "Equipment",
        count: choice.choose,
        kind: "equipment",
        options: (category?.equipment || []).map((e) => ({
          id: e.index,
          name: e.name,
          equipment: [{ id: e.index, count: 1 }],
        })),
      },
    ];
  }
  return [
    {
      key,
      name: choice.desc || "Pilihan equipment",
      count: choice.choose,
      kind: "equipment",
      options: (choice.from.options || []).map((option, i) => ({
        id: String(i),
        name: equipmentLabel(option),
        equipment: equipmentFixed(option),
      })),
    },
  ];
}
function equipmentLabel(option: ApiOption | string): string {
  if (typeof option === "string") return option;
  if (option.option_type === "money")
    return `${option.count || 0} ${(option.unit || "gp").toUpperCase()}`;
  if (option.choice)
    return (
      option.choice.desc ||
      `${option.choice.choose} ${option.choice.from.equipment_category?.name || "pilihan"}`
    );
  if (option.items) return option.items.map(equipmentLabel).join(" + ");
  return `${option.count || 1} × ${option.of?.name || option.item?.name || "Equipment"}`;
}
function equipmentFixed(
  option: ApiOption | string,
): { id: string; count: number }[] {
  if (typeof option === "string" || option.choice) return [];
  if (option.option_type === "money")
    return [{ id: option.unit || "gp", count: option.count || 0 }];
  if (option.items) return option.items.flatMap(equipmentFixed);
  const ref = option.of || option.item;
  return ref ? [{ id: ref.index, count: option.count || 1 }] : [];
}
function selectedEquipmentGroups(
  choice: ApiChoice,
  key: string,
  build: BuildInput,
): ChoiceGroup[] {
  const result = equipmentGroups(choice, key, catalogFor(build));
  if (choice.from.option_set_type !== "options_array") return result;
  for (const selected of build.choices[key] || []) {
    const option = choice.from.options?.[Number(selected)];
    const nested = (
      value: ApiOption | string | undefined,
      path: string,
    ): void => {
      if (!value || typeof value === "string") return;
      if (value.choice)
        result.push(...selectedEquipmentGroups(value.choice, path, build));
      value.items?.forEach((item, i) => nested(item, `${path}.${i}`));
    };
    nested(option, `${key}.${selected}`);
  }
  return result;
}
function references(
  choice: ApiChoice | undefined,
): { id: string; name: string }[] {
  return (choice?.from.options || []).flatMap((o) =>
    typeof o === "string"
      ? [{ id: o, name: o }]
      : o.choice
        ? references(o.choice)
        : o.item
          ? [{ id: o.item.index, name: o.item.name }]
          : o.ability_score
            ? [{ id: o.ability_score.index, name: o.ability_score.name }]
            : [],
  );
}
export function buildGroups(build: BuildInput): ChoiceGroup[] {
  build = { ...build, ruleset: "srd-2024" };
  const catalog = catalogFor(build),
    level = levelFor(build);
  const klass = catalog.classes.find((c) => c.index === build.classId),
    race = catalog.races.find((r) => r.index === build.race),
    sub = catalog.subraces.find((r) => r.index === build.subrace),
    bg = catalog.backgrounds.find((b) => b.id === build.background);
  const groups: ChoiceGroup[] = motmGroups(build, catalog);
  const add = (
    key: string,
    name: string,
    count: number,
    options: ChoiceGroup["options"],
    kind: ChoiceGroup["kind"],
  ) => groups.push({ key, name, count, options, kind });
  if (phbSpeciesSizes[build.race]) add("race.size", `Ukuran ${race?.name || build.race}`, 1, phbSpeciesSizes[build.race].map(id=>({id,name:id})), "feature");
  if (["elf", "gnome", "tiefling"].includes(build.race))
    add("race.spell-ability", "Ability spell lineage (bukan bonus score)", 1, ["int", "wis", "cha"].map(id=>({id,name:id.toUpperCase()})), "feature");
  bg?.skills.forEach((options, i) =>
    add(
      `background.skill.${i}`,
      `Background: skill ${i + 1}`,
      1,
      (options.some(id=>motmFor(build)?.skills?.includes(id)) ? catalog.skills.map(s=>s.index).filter(id=>!motmFor(build)?.skills?.includes(id)) : options).map((id) => ({
        id,
        name: catalog.skills.find((s) => s.index === id)?.name || id,
      })),
      "skill",
    ),
  );
  if (build.background === "custom")
    for (let i = 0; i < 2; i++)
      add(
        `background.skill.${i}`,
        `Custom background: skill ${i + 1}`,
        1,
        catalog.skills.map((s) => ({ id: s.index, name: s.name })),
        "skill",
      );
  const proficiencyChoices = Array.isArray(klass?.proficiency_choices)
    ? klass.proficiency_choices
    : [];
  proficiencyChoices.forEach((c, i) => {
    const options = references(c),
      skills =
        options.length > 0 && options.every((o) => o.id.startsWith("skill-"));
    add(
      `class.proficiency.${i}`,
      c.desc || "Class proficiency",
      c.choose,
      options.map((o) => ({ ...o, id: skills ? o.id.slice(6) : o.id })),
      skills ? "skill" : "tool",
    );
  });
  const traits = [...(race?.traits || []), ...(sub?.racial_traits || [])]
    .map((ref) => catalog.traits.find((t) => t.index === ref.index))
    .filter((t): t is Entry => !!t);
  for (const trait of traits) {
    const choice = !Array.isArray(trait.proficiency_choices)
      ? trait.proficiency_choices
      : undefined;
    if (choice && !(build.race === "human" && trait.index === "skillful"))
      add(
        `trait.${trait.index}`,
        trait.name,
        choice.choose,
        references(choice).map((o) => ({
          ...o,
          id: o.id.startsWith("skill-") ? o.id.slice(6) : o.id,
        })),
        references(choice).every(o => catalog.skills.some(s => s.index === o.id.replace(/^skill-/, ""))) ? "skill" : "tool",
      );
    if (trait.index === "high-elf-cantrip-versatility")
      add(
        `trait.spell.${trait.index}`,
        "High Elf: cantrip setelah Long Rest",
        1,
        catalog.spells.filter(s => s.level === 0 && s.classes?.some(c => c.index === "wizard")).map(s => ({ id: s.index, name: s.name })),
        "spell",
      );
    if (trait.trait_specific?.spell_options)
      add(
        `trait.spell.${trait.index}`,
        trait.name,
        1,
        references(trait.trait_specific.spell_options),
        "spell",
      );
    if (trait.trait_specific?.subtrait_options)
      add(
        `trait.option.${trait.index}`,
        trait.name,
        trait.trait_specific.subtrait_options.choose,
        references(trait.trait_specific.subtrait_options),
        "feature",
      );
  }
  if (race?.ability_bonus_options)
    add(
      "race.ability",
      "Bonus ability race",
      race.ability_bonus_options.choose,
      references(race.ability_bonus_options),
      "ability",
    );
  const languageOptions = (excluded: string[]) =>
    catalog.languages
      .filter((l) => !excluded.includes(l.index))
      .map((l) => ({ id: l.index, name: l.name }));
  const fixedLanguages = [
    ...(race?.languages || []),
    ...(bg?.fixedLanguages.map((id) => ({ index: id })) || []),
  ].map((l) => l.index);
  if (race?.language_options)
    add(
      "race.languages",
      "Bahasa tambahan race",
      race.language_options.choose,
      references(race.language_options),
      "language",
    );
  if (sub?.index === "high-elf")
    add(
      "subrace.languages",
      "Bahasa tambahan High Elf",
      1,
      languageOptions(fixedLanguages),
      "language",
    );
  if (bg?.languageCount)
    add(
      "background.languages",
      "Bahasa background",
      bg.languageCount,
      languageOptions(fixedLanguages),
      "language",
    );
  if (build.background === "custom")
    add(
      "background.languages",
      "Custom background: dua bahasa",
      2,
      languageOptions(fixedLanguages),
      "language",
    );
  const subclass = subclassFor(build);
  const featureRefs = [
    ...((klass as Entry & Progression)?.levels
      ?.filter((l) => l.level <= level)
      .flatMap((l) => l.features) ||
      klass?.levelOne?.features ||
      []),
    ...((subclass as Entry & Progression)?.levels
      ?.filter((l) => l.level <= level)
      .flatMap((l) => l.features) || []),
  ];
  for (const ref of featureRefs) {
    const feature = catalog.features.find((f) => f.index === ref.index);
    const choice =
      feature?.feature_specific?.subfeature_options ||
      feature?.feature_specific?.enemy_type_options ||
      feature?.feature_specific?.terrain_type_options;
    if (choice)
      add(
        `feature.${ref.index}`,
        ref.name,
        choice.choose,
        references(choice),
        "feature",
      );
  }
  if (build.classId === "sorcerer") {
    const f = catalog.features.find((f) => f.index === "dragon-ancestor");
    if (f?.feature_specific?.subfeature_options)
      add(
        "feature.dragon-ancestor",
        "Dragon ancestor",
        1,
        references(f.feature_specific.subfeature_options),
        "feature",
      );
  }
  if (build.classId === "rogue")
    add(
      "class.expertise",
      "Expertise (pilih dua skill, atau skill + thieves tools)",
      2,
      [
        ...catalog.skills
          .filter((s) =>
            groups.some(
              (g) =>
                g.kind === "skill" && build.choices[g.key]?.includes(s.index),
            ),
          )
          .map((s) => ({ id: s.index, name: s.name })),
        ...(build.ruleset !== "srd-2024"
          ? [{ id: "thieves-tools", name: "Thieves' tools" }]
          : []),
      ],
      "feature",
    );
  if (
    (build.classId === "rogue" && level >= 6) ||
    (build.classId === "bard" &&
      level >= (build.ruleset === "srd-2024" ? 2 : 3))
  )
    add(
      "class.expertise.later",
      "Expertise tambahan (dua skill)",
      2,
      catalog.skills
        .filter(
          (s) =>
            groups.some(
              (g) =>
                g.kind === "skill" && build.choices[g.key]?.includes(s.index),
            ) && !build.choices["class.expertise"]?.includes(s.index),
        )
        .map((s) => ({ id: s.index, name: s.name })),
      "feature",
    );
  if (
    build.classId === "bard" &&
    level >= 3 &&
    (build.ruleset !== "srd-2024" || subclass?.index === "college-of-lore")
  )
    add(
      "subclass.lore.skills",
      "College of Lore: tiga skill tambahan",
      3,
      catalog.skills
        .filter(
          (s) =>
            !groups.some(
              (g) =>
                g.kind === "skill" && build.choices[g.key]?.includes(s.index),
            ),
        )
        .map((s) => ({ id: s.index, name: s.name })),
      "skill",
    );
  if (build.ruleset === "srd-2024") {
    const feat =
      level >= 4
        ? generalFeats.find((f) => f.index === build.levelFourFeat)
        : undefined;
    if (feat)
      add(
        "level4.ability",
        `${feat.name}: ability +1`,
        1,
        feat.abilities.map((id) => ({ id, name: id.toUpperCase() })),
        "ability",
      );
    const allSkills = catalog.skills.map((s) => ({
      id: s.index,
      name: s.name,
    }));
    if (feat?.index === "skill-expert") {
      add("level4.skill", "Skill Expert: proficiency", 1, allSkills, "skill");
      add(
        "level4.expertise",
        "Skill Expert: expertise",
        1,
        catalog.skills
          .filter((s) =>
            groups.some(
              (g) =>
                g.kind === "skill" && build.choices[g.key]?.includes(s.index),
            ),
          )
          .map((s) => ({ id: s.index, name: s.name })),
        "feature",
      );
    }
    if (feat?.index === "keen-mind" || feat?.index === "observant")
      add(
        "level4.knowledge",
        `${feat.name}: skill`,
        1,
        allSkills.filter((s) =>
          (feat.index === "keen-mind"
            ? ["arcana", "history", "investigation", "nature", "religion"]
            : ["insight", "investigation", "perception"]
          ).includes(s.id),
        ),
        "feature",
      );
    if (feat?.index === "elemental-adept")
      add(
        "level4.element",
        "Elemental Adept: damage type",
        1,
        ["acid", "cold", "fire", "lightning", "thunder"].map((id) => ({
          id,
          name: id,
        })),
        "feature",
      );
    if (["fey-touched", "shadow-touched"].includes(feat?.index || ""))
      add(
        "level4.spell",
        `${feat!.name}: spell level 1`,
        1,
        catalog.spells
          .filter(
            (s) =>
              s.level === 1 &&
              (feat!.index === "fey-touched"
                ? ["divination", "enchantment"]
                : ["illusion", "necromancy"]
              ).includes((s as Entry & { school?: Ref }).school?.index || ""),
          )
          .map((s) => ({ id: s.index, name: s.name })),
        "spell",
      );
    if (feat?.index === "ritual-caster")
      add(
        "level4.rituals",
        "Ritual Caster: ritual level 1",
        level >= 5 ? 3 : 2,
        catalog.spells
          .filter(
            (s) => s.level === 1 && (s as Entry & { ritual?: boolean }).ritual,
          )
          .map((s) => ({ id: s.index, name: s.name })),
        "spell",
      );
    if (build.classId === "sorcerer" && level >= 2)
      add(
        "class.metamagic",
        "Metamagic",
        level >= 17 ? 6 : level >= 10 ? 4 : 2,
        metamagic.map(([id, name]) => ({ id, name })),
        "feature",
      );
    if (build.classId === "warlock") {
      const selected = build.choices["class.invocations"] || [];
      add(
        "class.invocations",
        "Eldritch Invocations",
        Number(progression(build)?.class_specific?.invocations || 1),
        invocations
          .filter(
            ([id]) => invocationAvailable(id, level, selected),
          )
          .map(([id, name]) => ({ id, name })),
        "feature",
      );
      for (const id of ["agonizing-blast", "eldritch-spear", "repelling-blast"])
        if (selected.includes(id))
          add(
            `invocation.${id}`,
            `${invocations.find((i) => i[0] === id)![1]}: cantrip`,
            1,
            catalog.spells
              .filter(
                (s) =>
                  build.cantrips.includes(s.index) &&
                  s.level === 0 && s.classes?.some(c => c.index === "warlock") &&
                  invocationCantripEligible(s, id),
              )
              .map((s) => ({ id: s.index, name: s.name })),
            "spell",
          );
      if (selected.includes("lessons-of-the-first-ones"))
        add("invocation.lessons.feat", "Lessons of the First Ones: Origin feat (reference effects)", 1,
          xphbFeats.filter(f => f.category === "O").map(f => ({id:f.index, name:f.name})), "feature");
      if (selected.includes("pact-of-the-tome")) {
        add(
          "invocation.tome.cantrips",
          "Book of Shadows: tiga cantrip",
          3,
          catalog.spells
            .filter((s) => s.level === 0 && !build.cantrips.includes(s.index))
            .map((s) => ({ id: s.index, name: s.name })),
          "spell",
        );
        add(
          "invocation.tome.rituals",
          "Book of Shadows: dua ritual level 1",
          2,
          catalog.spells
            .filter(
              (s) =>
                s.level === 1 && (s as Entry & { ritual?: boolean }).ritual,
            )
            .map((s) => ({ id: s.index, name: s.name })),
          "spell",
        );
      }
    }
    if (subclass?.index === "battle-master") {
      add(
        "subclass.maneuvers",
        "Battle Master: maneuvers",
        level >= 15 ? 9 : level >= 10 ? 7 : level >= 7 ? 5 : 3,
        maneuvers.map((name) => ({ id: name, name })),
        "feature",
      );
      add(
        "subclass.student.tool",
        "Student of War: artisan tool",
        1,
        toolSets.artisan.map((id) => ({
          id,
          name: catalog.equipment.find((e) => e.index === id)?.name || id,
        })),
        "tool",
      );
      add(
        "subclass.student.skill",
        "Student of War: skill",
        1,
        references(
          Array.isArray(klass?.proficiency_choices)
            ? klass.proficiency_choices[0]
            : undefined,
        ).map((o) => ({ ...o, id: o.id.replace(/^skill-/, "") })),
        "skill",
      );
    }
    if (subclass?.index === "beast-master")
      add(
        "subclass.companion",
        "Primal Companion",
        1,
        ["land", "sea", "sky"].map((id) => ({ id, name: id })),
        "feature",
      );
    if (subclass?.index === "hunter")
      add(
        "subclass.hunter.prey",
        "Hunter's Prey",
        1,
        [
          { id: "colossus-slayer", name: "Colossus Slayer" },
          { id: "horde-breaker", name: "Horde Breaker" },
        ],
        "feature",
      );
    if (subclass?.index === "circle-of-the-land")
      add(
        "subclass.land",
        "Circle of the Land: medan",
        1,
        ["arid", "polar", "temperate", "tropical"].map((id) => ({
          id,
          name: id,
        })),
        "feature",
      );
    if (
      subclass &&
      ["evoker", "abjurer", "diviner", "illusionist"].includes(subclass.index)
    ) {
      const school = {
        evoker: "evocation",
        abjurer: "abjuration",
        diviner: "divination",
        illusionist: "illusion",
      }[subclass.index as "evoker"];
      const options = catalog.spells
        .filter(
          (s) =>
            s.level &&
            s.level <= 2 &&
            s.classes?.some((c) => c.index === "wizard") &&
            (s as Entry & { school?: Ref }).school?.index === school,
        )
        .map((s) => ({ id: s.index, name: s.name }));
      add(
        "subclass.savant",
        `${school[0].toUpperCase()}${school.slice(1)} Savant: dua spell bonus level 1–2`,
        2,
        // Pilihan Savant yang sudah diambil tetap sah walau spell itu juga dimasukkan ke spellbook (validasi memberi tahu dobelnya).
        options.filter((o) => !build.spells.includes(o.id) || build.choices["subclass.savant"]?.includes(o.id)),
        "spell",
      );
      if (level >= 5)
        add(
          "subclass.savant.5",
          `${school[0].toUpperCase()}${school.slice(1)} Savant: spell bonus level 3`,
          1,
          catalog.spells
            .filter(
              (s) =>
                s.level === 3 &&
                (!build.spells.includes(s.index) || !!build.choices["subclass.savant.5"]?.includes(s.index)) &&
                s.classes?.some((c) => c.index === "wizard") &&
                (s as Entry & { school?: Ref }).school?.index === school,
            )
            .map((s) => ({ id: s.index, name: s.name })),
          "spell",
        );
    }
    const skillOptions = (ids?: string[]) =>
      catalog.skills
        .filter(
          (s) =>
            (!ids || ids.includes(s.index)) &&
            groups.some(
              (g) =>
                g.kind === "skill" && build.choices[g.key]?.includes(s.index),
            ),
        )
        .map((s) => ({ id: s.index, name: s.name }));
    if (build.classId === "wizard" && level >= 2)
      add(
        "class.scholar",
        "Scholar: expertise",
        1,
        skillOptions([
          "arcana",
          "history",
          "investigation",
          "medicine",
          "nature",
          "religion",
        ]),
        "feature",
      );
    if (build.classId === "ranger" && level >= 2) {
      add(
        "class.deft.expertise",
        "Deft Explorer: expertise",
        1,
        skillOptions(),
        "feature",
      );
      add(
        "class.deft.languages",
        "Deft Explorer: dua bahasa",
        2,
        catalog.languages
          .filter(
            (l) =>
              l.index !== "common" &&
              !build.choices["character.languages"]?.includes(l.index),
          )
          .map((l) => ({ id: l.index, name: l.name })),
        "language",
      );
    }
    if (build.classId === "cleric")
      add(
        "class.order",
        "Divine Order",
        1,
        [
          {
            id: "protector",
            name: "Protector: martial weapons dan heavy armor",
          },
          {
            id: "thaumaturge",
            name: "Thaumaturge: cantrip dan bonus Arcana/Religion",
          },
        ],
        "feature",
      );
    if (build.classId === "druid")
      add(
        "class.order",
        "Primal Order",
        1,
        [
          { id: "warden", name: "Warden: martial weapons dan medium armor" },
          { id: "magician", name: "Magician: cantrip dan bonus Arcana/Nature" },
        ],
        "feature",
      );
    if (
      build.classId === "fighter" ||
      (["paladin", "ranger"].includes(build.classId) && level >= 2)
    ) {
      add(
        "class.fighting-style",
        "Fighting Style",
        1,
        [
          ...xphbFeats
            .filter((f) => f.category === "FS")
            .map((f) => ({ id: f.index, name: f.name })),
          ...(build.classId === "paladin"
            ? [{ id: "blessed-warrior", name: "Blessed Warrior" }]
            : build.classId === "ranger"
              ? [{ id: "druidic-warrior", name: "Druidic Warrior" }]
              : []),
        ],
        "feature",
      );
      if (
        ["blessed-warrior", "druidic-warrior"].includes(
          build.choices["class.fighting-style"]?.[0],
        )
      )
        add(
          "class.style.cantrips",
          "Warrior: dua cantrip",
          2,
          catalog.spells
            .filter(
              (s) =>
                s.level === 0 &&
                s.classes?.some(
                  (c) =>
                    c.index ===
                    (build.classId === "paladin" ? "cleric" : "druid"),
                ),
            )
            .map((s) => ({ id: s.index, name: s.name })),
          "spell",
        );
    }
    const masteries = weaponMasteryCount(build.classId, level);
    if (masteries)
      add(
        "class.weapon-mastery",
        "Weapon Mastery",
        masteries,
        masteryWeaponsFor(build.classId, catalog.equipment).map((w) => ({
          id: w.index,
          name: `${w.name} · ${w.mastery!.name}`,
        })),
        "feature",
      );
    if (level >= 4 && build.levelFourFeat === "grappler")
      add(
        "level4.ability",
        "Grappler: ability +1",
        1,
        ["str", "dex"].map((id) => ({ id, name: id.toUpperCase() })),
        "ability",
      );
    const origin = backgrounds2024.find(
      (b) => `srd-2024:${b.index}` === build.background,
    );
    if (origin) {
      add(
        "background.bonus.mode",
        "Bonus background",
        1,
        [
          { id: "split", name: "+2 dan +1" },
          { id: "three", name: "+1 pada tiga ability" },
        ],
        "feature",
      );
      if (build.choices["background.bonus.mode"]?.[0] === "split") {
        add(
          "background.bonus.two",
          "Ability +2",
          1,
          (origin.ability_scores || []).map((a) => ({
            id: a.index,
            name: a.name,
          })),
          "ability",
        );
        add(
          "background.bonus.one",
          "Ability +1",
          1,
          (origin.ability_scores || [])
            .filter(
              (a) => !build.choices["background.bonus.two"]?.includes(a.index),
            )
            .map((a) => ({ id: a.index, name: a.name })),
          "ability",
        );
      }
      (Array.isArray(origin.proficiency_choices)
        ? origin.proficiency_choices
        : []
      ).forEach((c, i) =>
        add(
          `background.tool.${i}`,
          c.desc || "Tool background",
          c.choose,
          references(c),
          "tool",
        ),
      );
      (origin.equipment_options || []).forEach((c, i) =>
        groups.push(
          ...selectedEquipmentGroups(c, `background.equipment.${i}`, build),
        ),
      );
      if (origin.feat?.index === "magic-initiate") {
        const spellClass = origin.spellClass;
        add(
          "origin.cantrips",
          "Magic Initiate: dua cantrip",
          2,
          catalog.spells
            .filter(
              (s) =>
                s.level === 0 && s.classes?.some((c) => c.index === spellClass),
            )
            .map((s) => ({ id: s.index, name: s.name })),
          "spell",
        );
        add(
          "origin.spell",
          "Magic Initiate: spell level 1",
          1,
          catalog.spells
            .filter(
              (s) =>
                s.level === 1 && s.classes?.some((c) => c.index === spellClass),
            )
            .map((s) => ({ id: s.index, name: s.name })),
          "spell",
        );
        add(
          "origin.ability",
          "Ability Magic Initiate",
          1,
          ["int", "wis", "cha"].map((id) => ({ id, name: id.toUpperCase() })),
          "ability",
        );
      }
      const existingSkills = groups
        .filter((g) => g.kind === "skill")
        .flatMap((g) => build.choices[g.key] || []);
      existingSkills.push(...(build.choices["human.skill"] || []));
      if (origin.feat.index === "skilled")
        add(
          "origin.skills",
          "Skilled: tiga skill atau tool",
          3,
          [
            ...catalog.skills
              .filter((s) => !existingSkills.includes(s.index))
              .map((s) => ({ id: s.index, name: s.name })),
            ...catalog.equipment
              .filter(
                (e) =>
                  catalog.categories
                    .find((c) => c.index === "tools")
                    ?.equipment?.some((t) => t.index === e.index) &&
                  !origin.proficiencies.some((p) => p.index === e.index),
              )
              .map((e) => ({ id: `tool:${e.index}`, name: e.name })),
          ],
          "feature",
        );
      if (origin.feat.index === "crafter" || origin.feat.index === "musician")
        add(
          "origin.tools",
          `${origin.feat.name}: tiga tool`,
          3,
          toolSets[
            origin.feat.index === "crafter" ? "artisan" : "instrument"
          ].map((id) => ({
            id,
            name: catalog.equipment.find((e) => e.index === id)?.name || id,
          })),
          "tool",
        );
      if (
        origin.extraGamingEquipment &&
        build.choices["background.equipment.0"]?.includes("0")
      )
        add(
          "background.gaming",
          "Gaming set dalam paket equipment",
          1,
          toolSets.gaming.map((id) => ({
            id,
            name: catalog.equipment.find((e) => e.index === id)?.name || id,
            equipment: [{ id, count: 1 }],
          })),
          "equipment",
        );
    }
    add(
      "character.languages",
      motmFor(build) ? "Satu bahasa tambahan MotM" : "Dua bahasa tambahan",
      motmFor(build) ? 1 : 2,
      catalog.languages
        .filter((l) => l.index !== "common")
        .map((l) => ({ id: l.index, name: l.name })),
      "language",
    );
    if (build.race === "human") {
      add(
        "human.feat",
        "Human: origin feat tambahan",
        1,
        Object.keys(originFeats)
          .filter(
            (id) =>
              id !== origin?.feat.index ||
              ["skilled", "magic-initiate"].includes(id),
          )
          .map((id) => ({
            id,
            name: id
              .split("-")
              .map((w) => w[0].toUpperCase() + w.slice(1))
              .join(" "),
          })),
        "feature",
      );
      const humanFeat = build.choices["human.feat"]?.[0];
      if (humanFeat === "skilled")
        add(
          "human.skilled",
          "Human Skilled: tiga skill atau tool",
          3,
          [
            ...catalog.skills
              .filter(
                (s) =>
                  !groups.some(
                    (g) =>
                      g.kind === "skill" &&
                      build.choices[g.key]?.includes(s.index),
                  ) && !build.choices["origin.skills"]?.includes(s.index),
              )
              .map((s) => ({ id: s.index, name: s.name })),
            ...(catalog.categories
              .find((c) => c.index === "tools")
              ?.equipment?.map((e) => ({
                id: `tool:${e.index}`,
                name: e.name,
              })) || []),
          ],
          "feature",
        );
      if (humanFeat === "magic-initiate") {
        add(
          "human.magic.list",
          "Human Magic Initiate: daftar spell",
          1,
          ["cleric", "druid", "wizard"]
            .filter((id) => id !== origin?.spellClass)
            .map((id) => ({ id, name: id })),
          "feature",
        );
        const spellClass = build.choices["human.magic.list"]?.[0];
        add(
          "human.magic.cantrips",
          "Human Magic Initiate: dua cantrip",
          2,
          catalog.spells
            .filter(
              (s) =>
                s.level === 0 && s.classes?.some((c) => c.index === spellClass),
            )
            .map((s) => ({ id: s.index, name: s.name })),
          "spell",
        );
        add(
          "human.magic.spell",
          "Human Magic Initiate: spell level 1",
          1,
          catalog.spells
            .filter(
              (s) =>
                s.level === 1 && s.classes?.some((c) => c.index === spellClass),
            )
            .map((s) => ({ id: s.index, name: s.name })),
          "spell",
        );
        add(
          "human.magic.ability",
          "Human Magic Initiate: ability",
          1,
          ["int", "wis", "cha"].map((id) => ({ id, name: id.toUpperCase() })),
          "ability",
        );
      }
      if (humanFeat === "crafter" || humanFeat === "musician")
        add(
          "human.tools",
          `Human ${humanFeat}: tiga tool`,
          3,
          toolSets[humanFeat === "crafter" ? "artisan" : "instrument"].map(
            (id) => ({
              id,
              name: catalog.equipment.find((e) => e.index === id)?.name || id,
            }),
          ),
          "tool",
        );
    }
    if (build.race === "human")
      add(
        "human.skill",
        "Human: satu skill",
        1,
        catalog.skills.map((s) => ({ id: s.index, name: s.name })),
        "skill",
      );
  }
  (klass?.starting_equipment_options || []).forEach((c, i) =>
    groups.push(...selectedEquipmentGroups(c, `equipment.${i}`, build)),
  );
  if (["motm:eladrin", "motm:sea-elf", "motm:shadar-kai"].includes(build.race)) {
    // Remove the species before deriving existing training: Trance must not count itself or recurse.
    const owned = deriveSheet({...build, race:"", subrace:""}).proficiencies;
    const trance = groups.find(g=>g.key==="motm.trance");
    if (trance) trance.options = trance.options.filter(o=>{
      const equipment = catalog.equipment.find(e=>e.index===o.id);
      return !owned.includes(o.id) && !owned.includes(`tool-${o.id}`) &&
        !(equipment?.weapon_category && owned.includes(`${equipment.weapon_category.toLowerCase()}-weapons`));
    });
  }
  for (const at of asiLevels(build).filter(at => at !== 4)) {
    const id = featFor(build, at);
    const boon = epicBoons.find(f => f.index === id);
    if (boon) add(`level${at}.ability`, `${boon.name}: ability +1 (max 30)`, 1, boon.abilities.map(id => ({id, name:id.toUpperCase()})), "ability");
    else if (id !== "ability-score-improvement") {
      const choices = {...build.choices};
      for (const [key, value] of Object.entries(build.choices)) if (key.startsWith(`level${at}.`)) choices[key.replace(`level${at}.`, "level4.")] = value;
      groups.push(...buildGroups({...build, level:at, feats: {}, levelFourFeat:id, choices}).filter(g => g.key.startsWith("level4.")).map(g => ({...g, key:g.key.replace("level4.", `level${at}.`)})));
    }
  }
  if (build.classId === "warlock") for (const rank of [6,7,8,9]) if (level >= rank * 2 - 1)
    add(`class.arcanum.${rank}`, `Mystic Arcanum: level ${rank}`, 1, catalog.spells.filter(s => s.level === rank && s.classes?.some(c => c.index === "warlock")).map(s => ({id:s.index,name:s.name})), "spell");
  return groups;
}
export function spellLimits(
  build: BuildInput,
  scores?: Record<Ability, number>,
) {
  build = { ...build, ruleset: "srd-2024" };
  const catalog = catalogFor(build),
    level = levelFor(build),
    data = progression(build);
  const klass = catalog.classes.find((c) => c.index === build.classId);
  const subclassCaster =
    build.ruleset === "srd-2024" &&
    !!subclassFor(build) &&
    ["eldritch-knight", "arcane-trickster"].includes(build.subclassId || "");
  const spellClass = subclassCaster ? "wizard" : build.classId;
  const ability: Ability | undefined = subclassCaster
    ? "int"
    : klass?.spellcasting && klass.spellcasting.level <= level
      ? (klass.spellcasting.spellcasting_ability.index as Ability)
      : undefined;
  const modifiers = scores || finalScores(build);
  const slotsByLevel = Object.fromEntries(
    Array.from({length: level <= 5 ? 4 : 9}, (_, i) => i + 1).map((l) => [
      l,
      (subclassCaster ? (subclassFor(build) as Entry & Progression)?.levels?.find(row => row.level === level) : data)?.spellcasting?.[`spell_slots_level_${l}`] || 0,
    ]),
  );
  const subclassData = subclassCaster ? (subclassFor(build) as Entry & Progression)?.levels?.find(row => row.level === level) : undefined;
  const maxSpellLevel = Math.max(
    0,
    ...Object.entries(slotsByLevel)
      .filter(([, slots]) => slots > 0)
      .map(([l]) => Number(l)),
  );
  return {
    ability,
    spellClass,
    cantrips:
      (subclassCaster ? subclassData?.spellcasting?.cantrips_known || 2 : data?.spellcasting?.cantrips_known || 0) +
      (build.ruleset === "srd-2024" &&
      ["thaumaturge", "magician"].includes(build.choices["class.order"]?.[0])
        ? 1
        : 0),
    spells: subclassCaster
      ? subclassData?.spellcasting?.prepared_spells || 0
      : build.classId === "wizard"
        ? 6 + (level - 1) * 2
        : build.ruleset === "srd-2024"
          ? data?.spellcasting?.prepared_spells || 0
          : ["cleric", "druid", "paladin"].includes(build.classId) && ability
            ? Math.max(
                1,
                modifier(modifiers[ability]) +
                  (build.classId === "paladin" ? Math.floor(level / 2) : level),
              )
            : data?.spellcasting?.spells_known || 0,
    prepared:
      build.classId === "wizard"
        ? build.ruleset === "srd-2024"
          ? data?.spellcasting?.prepared_spells || 0
          : Math.max(1, modifier(modifiers.int) + level)
        : 0,
    slots: slotsByLevel[1],
    slotsByLevel,
    maxSpellLevel,
  };
}
export function finalScores(build: BuildInput) {
  build = { ...build, ruleset: "srd-2024" };
  const catalog = catalogFor(build);
  const result = { ...build.scores };
  const race = catalog.races.find((r) => r.index === build.race),
    sub = catalog.subraces.find((r) => r.index === build.subrace);
  for (const bonus of [
    ...(race?.ability_bonuses || []),
    ...(sub?.ability_bonuses || []),
  ])
    result[bonus.ability_score.index as Ability] += bonus.bonus;
  for (const id of build.choices["race.ability"] || [])
    if (abilities.includes(id as Ability)) result[id as Ability]++;
  if (build.ruleset === "srd-2024") {
    const origin = backgrounds2024.find(
      (b) => `srd-2024:${b.index}` === build.background,
    );
    if (build.choices["background.bonus.mode"]?.[0] === "three")
      origin?.ability_scores.forEach((a) => result[a.index as Ability]++);
    else {
      for (const id of build.choices["background.bonus.two"] || [])
        if (abilities.includes(id as Ability)) result[id as Ability] += 2;
      for (const id of build.choices["background.bonus.one"] || [])
        if (abilities.includes(id as Ability)) result[id as Ability]++;
    }
  }
  for (const level of asiLevels(build))
    for (const id of build.ruleset === "srd-2024" &&
    featFor(build, level) !== "ability-score-improvement"
      ? []
      : build.asi?.[level] || [])
      if (abilities.includes(id)) result[id]++;
  if (
    build.ruleset === "srd-2024" &&
    levelFor(build) >= 4 &&
    build.levelFourFeat === "grappler"
  )
    for (const id of build.choices["level4.ability"] || [])
      if (id === "str" || id === "dex") result[id]++;
  if (
    levelFor(build) >= 4 &&
    generalFeats.some((f) => f.index === build.levelFourFeat)
  )
    for (const id of build.choices["level4.ability"] || [])
      if (abilities.includes(id as Ability)) result[id as Ability]++;
  // shortcut: later feats apply ability bonuses here; non-ability effects still need per-level derivation when automated.
  for (const at of asiLevels(build).filter(at => at !== 4)) {
    const id = featFor(build, at);
    if (generalFeats.some(f => f.index === id) || id === "grappler" || epicBoons.some(f => f.index === id))
      for (const ability of build.choices[`level${at}.ability`] || []) if (abilities.includes(ability as Ability)) result[ability as Ability]++;
  }
  if (levelFor(build) === 20) {
    if (build.classId === "barbarian") { result.str += 4; result.con += 4; }
    if (build.classId === "monk") { result.dex += 4; result.wis += 4; }
  }
  return result;
}
// Skill tetap yang didapat otomatis (trait species PHB/MotM, subclass seperti Warrior of Mercy).
// Dipakai builder untuk menandai opsi "sudah dimiliki" dan validasi untuk menolak skill ganda.
// speciesOnly: hanya dari species (dipakai validasi skill ganda; skill subclass datang belakangan dan boleh tumpang tindih).
export function fixedSkillsFor(build: BuildInput, speciesOnly = false): string[] {
  const catalog = catalogFor(build);
  const race = catalog.races.find((r) => r.index === build.race);
  const traitIds = [
    ...(race?.traits || []),
    ...(catalog.subraces.find((s) => s.index === build.subrace)?.racial_traits || []),
  ].map((t) => t.index);
  const skills = catalog.traits
    .filter((t) => traitIds.includes(t.index))
    .flatMap((t) => t.proficiencies || [])
    .filter((p) => p.index.startsWith("skill-"))
    .map((p) => p.index.slice(6));
  if (!speciesOnly && build.subclassId === "warrior-of-mercy" && levelFor(build) >= 3) skills.push("insight", "medicine");
  return [...new Set(skills)];
}
export type BuildIssue = {
  message: string;
  section: "identity" | "ability" | "proficiency" | "equipment" | "spell";
  groupKey?: string;
};
export function validateBuild(input: unknown): {
  build?: BuildInput;
  errors: string[];
  issues?: BuildIssue[];
  sheet?: Sheet;
} {
  const errors: string[] = [];
  const issues: BuildIssue[] = [];
  if (!input || typeof input !== "object")
    return { errors: ["Data karakter tidak valid."] };
  const p = input as Record<string, unknown>,
    clean = (v: unknown, max: number) =>
      typeof v === "string" ? v.trim().slice(0, max) : "";
  const catalog = catalogFor({
    ruleset: "srd-2024",
  });
  const list = (v: unknown) =>
    Array.isArray(v)
      ? [
          ...new Set(
            v.filter(
              (s): s is string => typeof s === "string" && s.length <= 120,
            ),
          ),
        ].slice(0, 100)
      : [];
  const scores = {} as Record<Ability, number>;
  for (const ability of abilities) {
    const value = (p.scores as Record<string, unknown>)?.[ability];
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 3 ||
      value > 18
    )
      errors.push(`Score ${ability.toUpperCase()} harus 3–18.`);
    scores[ability] =
      typeof value === "number" && Number.isFinite(value) ? value : 10;
  }
  const choices: Record<string, string[]> = Object.create(null);
  if (p.choices && typeof p.choices === "object")
    for (const [key, value] of Object.entries(p.choices).slice(0, 80))
      if (
        key.length <= 120 &&
        !["__proto__", "constructor", "prototype"].includes(key)
      )
        choices[key] = list(value);
  const build: BuildInput = {
    name: clean(p.name, 60),
    race: clean(p.race, 80),
    subrace: clean(p.subrace, 80),
    classId: clean(p.classId, 80),
    background: clean(p.background, 120),
    backgroundName: clean(p.backgroundName, 60),
    method:
      p.method === "point-buy" || p.method === "manual" ? p.method : "standard",
    scores,
    choices,
    cantrips: list(p.cantrips),
    spells: list(p.spells),
    prepared: list(p.prepared),
    armor: clean(p.armor, 80),
    shield: p.shield === true,
    notes: clean(p.notes, 4000),
  };
  build.ruleset = "srd-2024";
  if (p.ruleset !== undefined && p.ruleset !== "srd-2024")
    errors.push(
      "Ruleset harus D&D 2024. Buat ulang karakter lama dengan pilihan 2024.",
    );
  build.subclassId = clean(p.subclassId, 80);
  build.levelFourFeat =
    clean(p.levelFourFeat, 80) || "ability-score-improvement";
  if (
    p.level !== undefined &&
    (typeof p.level !== "number" ||
      !Number.isInteger(p.level) ||
      p.level < 1 ||
      p.level > 20)
  )
    errors.push(
      "Level harus 1–20.",
    );
  build.level =
    typeof p.level === "number" &&
    Number.isInteger(p.level) &&
    p.level >= 1 &&
    p.level <= 20
      ? p.level
      : 1;
  build.feats = {};
  for (const at of asiLevels(build).filter(at => at !== 4)) {
    const id = clean((p.feats as Record<string, unknown>)?.[at], 80) || "ability-score-improvement";
    build.feats[at] = id;
    if (id !== "ability-score-improvement" && !featsForLevel(at).some(f => f.index === id)) errors.push(`Feat level ${at} tidak tersedia.`);
  }
  for (const at of asiLevels(build)) {
    const feat = xphbFeats.find(f => f.index === featFor(build, at));
    if (feat?.category === "EB" && feat.prerequisite.some((p: any) => p.spellcasting2020) && !spellLimits({...build, level:at}).ability)
      errors.push(`${feat.name} memerlukan Spellcasting atau Pact Magic.`);
  }
  const selectedFeats = asiLevels(build).map(at => featFor(build, at)).filter(id => id !== "ability-score-improvement");
  if (new Set(selectedFeats).size !== selectedFeats.length) errors.push("Feat ganda tidak diperbolehkan.");
  build.asi = {};
  for (const level of asiLevels(build)) {
    if (
      build.ruleset === "srd-2024" &&
      featFor(build, level) !== "ability-score-improvement"
    )
      continue;
    const values = (p.asi as Record<string, unknown>)?.[level];
    if (
      !Array.isArray(values) ||
      values.length !== 2 ||
      values.some((v) => !abilities.includes(v))
    ) {
      const message = `ASI level ${level}: pilih dua peningkatan +1 (boleh ability sama).`;
      errors.push(message);
      issues.push({ message, section: "ability", groupKey: `asi.${level}` });
    } else build.asi[level] = values as Ability[];
  }
  if (!build.name) errors.push("Isi nama karakter.");
  const klass = catalog.classes.find((c) => c.index === build.classId),
    race = catalog.races.find((r) => r.index === build.race),
    bg = catalog.backgrounds.find((b) => b.id === build.background);
  if (!klass) errors.push("Class tidak tersedia.");
  if (build.ruleset === "srd-2024") {
    if (levelFor(build) >= 3 && !subclassFor(build))
      errors.push("Pilih subclass sesuai class pada level 3.");
    if (levelFor(build) < 3) build.subclassId = "";
    if (
      levelFor(build) >= 4 &&
      build.levelFourFeat !== "ability-score-improvement"
    ) {
      if (!levelFourFeats.some((f) => f.index === build.levelFourFeat))
        errors.push("Feat level 4 tidak tersedia.");
    }
  }
  if (!race) errors.push("Race tidak tersedia.");
  if (build.race === "motm:tortle" && build.armor) errors.push("Tortle tidak dapat memakai armor.");
  if (
    race &&
    (race.subraces?.length
      ? !race.subraces.some((s) => s.index === build.subrace)
      : !!build.subrace)
  )
    errors.push("Pilih subrace yang sesuai.");
  if (build.background !== "custom" && !bg?.available)
    errors.push("Background tidak tersedia pada ruleset karakter.");
  if (build.background === "custom" && !build.backgroundName)
    errors.push("Isi nama custom background.");
  if (
    build.method === "standard" &&
    JSON.stringify(Object.values(scores).sort((a, b) => b - a)) !==
      JSON.stringify(standardArray)
  )
    errors.push(
      "Standard array harus memakai 15, 14, 13, 12, 10, 8 masing-masing sekali.",
    );
  if (
    build.method === "point-buy" &&
    (Object.values(scores).some((v) => v < 8 || v > 15) ||
      Object.values(scores).reduce((total, v) => total + pointCost(v), 0) > 27)
  )
    errors.push("Point buy: score 8–15, maksimal 27 poin.");
  const groups = buildGroups(build);
  const activeKeys = new Set(groups.map((g) => g.key));
  for (const key of Object.keys(choices))
    if (!activeKeys.has(key)) delete choices[key];
  for (const group of groups) {
    const selected = choices[group.key] || [];
    if (
      selected.length !== group.count ||
      selected.some((id) => !group.options.some((o) => o.id === id))
    ) {
      const message = `${group.name}: pilih ${group.count} opsi yang valid.`;
      errors.push(message);
      issues.push({
        message,
        section: group.kind === "ability" ? "ability" : group.kind === "equipment" ? "equipment" : group.kind === "spell" ? "spell" : "proficiency",
        groupKey: group.key,
      });
    }
  }
  const selectedSkills = groups
    .filter((g) => g.kind === "skill")
    .flatMap((g) => choices[g.key] || []);
  if (abilities.some((a) => {
    const boonBonus = asiLevels(build).filter(at => epicBoons.some(f => f.index === featFor(build, at)) && build.choices[`level${at}.ability`]?.includes(a)).length;
    const capstone = levelFor(build) === 20 && ((build.classId === "barbarian" && ["str", "con"].includes(a)) || (build.classId === "monk" && ["dex", "wis"].includes(a))) ? 4 : 0;
    return finalScores(build)[a] > Math.min(30, 20 + boonBonus + capstone);
  })) {
    const message = "Ability setelah peningkatan maksimal 20. Pindahkan sebagian peningkatan ke ability lain.";
    errors.push(message);
    issues.push({ message, section: "ability", groupKey: `asi.${asiLevels(build).at(-1) ?? 4}` });
  }
  if (
    build.ruleset === "srd-2024" &&
    levelFor(build) >= 4 &&
    build.levelFourFeat === "grappler"
  ) {
    const values = finalScores({
      ...build,
      levelFourFeat: "ability-score-improvement",
      asi: {},
    });
    if (values.str < 13 && values.dex < 13)
      errors.push(
        "Grappler membutuhkan STR atau DEX minimal 13 sebelum bonus feat.",
      );
  }
  const generalFeat =
    levelFor(build) >= 4
      ? generalFeats.find((f) => f.index === build.levelFourFeat)
      : undefined;
  if (generalFeat) {
    const base = finalScores({
      ...build,
      levelFourFeat: "ability-score-improvement",
      asi: {},
    });
    if (
      generalFeat.minimum?.length &&
      !generalFeat.minimum.some((a) => base[a as Ability] >= 13)
    )
      errors.push(`${generalFeat.name}: ability prasyarat minimal 13.`);
    if (generalFeat.requires === "spellcasting" && !spellLimits(build).ability)
      errors.push(
        `${generalFeat.name} memerlukan Spellcasting atau Pact Magic.`,
      );
    const martial =
      klass?.proficiencies?.some((p) => p.index === "martial-weapons") ||
      ["protector", "warden"].includes(build.choices["class.order"]?.[0]) ||
      build.subclassId === "college-of-valor";
    if (generalFeat.requires === "martial" && !martial)
      errors.push(
        `${generalFeat.name} memerlukan proficiency Martial weapons.`,
      );
    const medium =
      klass?.proficiencies?.some((p) => p.index === "medium-armor") ||
      build.choices["class.order"]?.[0] === "warden" ||
      build.subclassId === "college-of-valor";
    if (
      ["medium-armor-master", "heavily-armored"].includes(generalFeat.index) &&
      !medium
    )
      errors.push(`${generalFeat.name} memerlukan Medium armor training.`);
    if (
      generalFeat.index === "heavy-armor-master" &&
      !klass?.proficiencies?.some((p) => p.index === "heavy-armor") &&
      build.choices["class.order"]?.[0] !== "protector"
    )
      errors.push("Heavy Armor Master memerlukan Heavy armor training.");
    if (
      generalFeat.index === "moderately-armored" &&
      !klass?.proficiencies?.some((p) => p.index === "light-armor")
    )
      errors.push("Moderately Armored memerlukan Light armor training.");
    if (
      generalFeat.index === "shield-master" &&
      !klass?.proficiencies?.some((p) => p.index === "shields") &&
      build.subclassId !== "college-of-valor"
    )
      errors.push("Shield Master memerlukan Shield training.");
    if (
      generalFeat.index === "resilient" &&
      klass?.saving_throws?.some(
        (s) => s.index === build.choices["level4.ability"]?.[0],
      )
    )
      errors.push("Resilient: pilih saving throw yang belum proficient.");
  }
  for (const at of asiLevels(build).filter(at => at !== 4)) {
    const id = featFor(build, at);
    if (id === "ability-score-improvement" || epicBoons.some(f => f.index === id)) continue;
    const prior = {...build, level: at - 1, feats: Object.fromEntries(Object.entries(build.feats || {}).filter(([key]) => Number(key) < at))};
    const base = finalScores(prior);
    const feat = generalFeats.find(f => f.index === id);
    if (id === "grappler" && base.str < 13 && base.dex < 13) errors.push("Grappler membutuhkan STR atau DEX minimal 13 sebelum bonus feat.");
    if (feat?.minimum?.length && !feat.minimum.some(a => base[a as Ability] >= 13)) errors.push(`${feat.name}: ability prasyarat minimal 13.`);
    const prerequisiteChoices = {...build.choices};
    for (const [key, value] of Object.entries(build.choices)) if (key.startsWith(`level${at}.`)) prerequisiteChoices[key.replace(`level${at}.`, "level4.")] = value;
    // Reuse the existing training/spellcasting prerequisites, excluding score checks handled at acquisition above.
    const check = validateBuild({...build, level: at, feats: {}, levelFourFeat: id, choices: prerequisiteChoices});
    errors.push(...check.errors.filter(message => /memerlukan|Resilient:/.test(message)));
  }
  selectedSkills.push(
    ...(choices["origin.skills"] || []).filter((id) => !id.startsWith("tool:")),
  );
  selectedSkills.push(
    ...(choices["human.skilled"] || []).filter((id) => !id.startsWith("tool:")),
  );
  const savantPicks = [...(choices["subclass.savant"] || []), ...(choices["subclass.savant.5"] || [])];
  const savantDupes = savantPicks.filter((id) => build.spells.includes(id));
  if (savantDupes.length) {
    const message = `${savantDupes.map((id) => catalog.spells.find((s) => s.index === id)?.name || id).join(", ")} sudah didapat gratis dari Savant. Ganti dengan spell lain di spellbook.`;
    errors.push(message);
    issues.push({ message, section: "spell" });
  }
  const fixedSkills = fixedSkillsFor(build, true);
  if (
    new Set([...selectedSkills, ...fixedSkills]).size !==
    selectedSkills.length + fixedSkills.length
  ) {
    const message = "Skill proficiency ganda. Pilih skill lain; proficiency tetap tidak ditumpuk.";
    errors.push(message);
    const duplicate = selectedSkills.find((id, index) => selectedSkills.indexOf(id) !== index || fixedSkills.includes(id));
    const involved = groups.filter((g) =>
      (g.kind === "skill" || g.key === "origin.skills" || g.key === "human.skilled") &&
      duplicate !== undefined && choices[g.key]?.includes(duplicate),
    );
    const group = involved.find((g) => g.options.length > g.count) || involved[0];
    issues.push({ message, section: "proficiency", groupKey: group?.key });
  }
  const languages = groups
    .filter((g) => g.kind === "language")
    .flatMap((g) => choices[g.key] || []);
  if (new Set(languages).size !== languages.length)
    errors.push("Bahasa tambahan tidak boleh sama.");
  const limits = spellLimits(build);
  if (
    build.subclassId === "arcane-trickster" &&
    build.cantrips.includes("mage-hand")
  )
    errors.push("Mage Hand diberikan otomatis; pilih dua cantrip lainnya.");
  for (const [key, level, count] of [
    ["cantrips", 0, limits.cantrips],
    ["spells", 1, limits.spells],
  ] as const) {
    if (
      build[key].length !== count ||
      build[key].some(
        (id) =>
          !catalog.spells.some(
            (s) =>
              s.index === id &&
              (level === 0
                ? s.level === 0
                : !!s.level && s.level <= limits.maxSpellLevel) &&
              s.classes?.some((c) => c.index === limits.spellClass),
          ),
      )
    ) {
      const message = `${key}: pilih ${count} spell dari daftar class dan level yang tersedia.`;
      errors.push(message);
      issues.push({ message, section: "spell", groupKey: key });
    }
  }
  // Base spells are normal level-up acquisitions; Savant bonuses are separate choices.
  const wizardRank = build.classId === "wizard" ? [2, 3, 4, 5, 6, 7, 8, 9].find(rank =>
    build.spells.filter(id => (catalog.spells.find(s => s.index === id)?.level || 0) >= rank).length > Math.max(0, 2 * (levelFor(build) - 2 * (rank - 1)))
  ) : undefined;
  if (wizardRank) {
    const allowed = Math.max(0, 2 * (levelFor(build) - 2 * (wizardRank - 1)));
    const picked = build.spells.filter(id => (catalog.spells.find(s => s.index === id)?.level || 0) >= wizardRank).length;
    // Wizard baru dapat slot level N di level karakter 2N-1, jadi hanya spell yang dipelajari sejak itu boleh level N ke atas.
    const message = `Spellbook (progresi Wizard): di level ${levelFor(build)}, spell level ${wizardRank}+ maksimal ${allowed} (kamu memilih ${picked}). Ganti sisanya dengan spell level lebih rendah. Spell bonus Savant tidak dihitung.`;
    errors.push(message);
    issues.push({ message, section: "spell", groupKey: "spells" });
  }
  const spellbook = [
    ...build.spells,
    ...(build.choices["subclass.savant"] || []),
    ...(build.choices["subclass.savant.5"] || []),
  ];
  if (
    build.prepared.length !== Math.min(limits.prepared, spellbook.length) ||
    build.prepared.some((id) => !spellbook.includes(id))
  ) {
    const message = `Prepared spells: pilih ${Math.min(limits.prepared, spellbook.length)} dari spellbook.`;
    errors.push(message);
    issues.push({ message, section: "spell", groupKey: "prepared" });
  }
  const sheet = deriveSheet(build);
  if (
    build.armor &&
    !sheet.equipment.some(
      (e) =>
        e.id === build.armor &&
        catalog.equipment.find((item) => item.index === e.id)
          ?.armor_category !== "Shield",
    )
  )
    errors.push("Armor harus berasal dari equipment karakter.");
  if (build.shield && !sheet.equipment.some((e) => e.id === "shield"))
    errors.push("Shield belum dimiliki.");
  return { build, errors, issues, sheet };
}
export function deriveSheet(build: BuildInput): Sheet {
  build = { ...build, ruleset: "srd-2024" };
  const catalog = catalogFor(build),
    level = levelFor(build),
    data = progression(build),
    proficiency = data?.prof_bonus || (level >= 5 ? 3 : 2);
  const klass = catalog.classes.find((c) => c.index === build.classId),
    race = catalog.races.find((r) => r.index === build.race),
    sub = catalog.subraces.find((s) => s.index === build.subrace),
    bg = catalog.backgrounds.find((b) => b.id === build.background);
  const scores = finalScores(build),
    modifiers = Object.fromEntries(
      abilities.map((a) => [a, modifier(scores[a])]),
    ) as Record<Ability, number>;
  const groups = buildGroups(build),
    traitIds = [...(race?.traits || []), ...(sub?.racial_traits || [])].map(
      (t) => t.index,
    );
  const traits = catalog.traits.filter(
    (t) =>
      traitIds.includes(t.index) &&
      (t.index !== "aasimar-celestial-revelation" || level >= 3) &&
      level >= (((sub?.racial_traits || []).find(ref => ref.index === t.index) as Ref & {level?:number})?.level || 1),
  );
  const skills = new Set([
    ...groups
      .filter((g) => g.kind === "skill")
      .flatMap((g) => build.choices[g.key] || []),
    ...traits
      .flatMap((t) => t.proficiencies || [])
      .filter((p) => p.index.startsWith("skill-"))
      .map((p) => p.index.slice(6)),
  ]);
  if (subclassFor(build)?.index === "warrior-of-mercy") {
    skills.add("insight");
    skills.add("medicine");
  }
  (build.choices["origin.skills"] || [])
    .filter((id) => !id.startsWith("tool:"))
    .forEach((id) => skills.add(id));
  (build.choices["human.skilled"] || [])
    .filter((id) => !id.startsWith("tool:"))
    .forEach((id) => skills.add(id));
  const knowledge = build.choices["level4.knowledge"]?.[0];
  const knowledgeExpertise =
    knowledge && skills.has(knowledge) ? knowledge : undefined;
  if (knowledge) skills.add(knowledge);
  const origin =
    build.ruleset === "srd-2024"
      ? backgrounds2024.find((b) => `srd-2024:${b.index}` === build.background)
      : undefined;
  const featureChoices = groups
    .filter((g) => g.kind === "feature")
    .flatMap((g) => build.choices[g.key] || []);
  const subclass = subclassFor(build);
  const features = [
    ...((klass as Entry & Progression)?.levels
      ?.filter((l) => l.level <= level)
      .flatMap((l) => l.features) ||
      klass?.levelOne?.features ||
      []),
    ...((subclass as Entry & Progression)?.levels
      ?.filter((l) => l.level <= level)
      .flatMap((l) => l.features) || []),
    ...catalog.features.filter((f) => featureChoices.includes(f.index)),
  ].map(
    (ref) =>
      catalog.features.find((f) => f.index === ref.index) || (ref as Entry),
  );
  const equipment: Sheet["equipment"] = [];
  const addEquipment = (id: string, count: number) => {
    const previous = equipment.find((e) => e.id === id);
    if (previous) previous.count += count;
    else
      equipment.push({
        id,
        count,
        name: catalog.equipment.find((e) => e.index === id)?.name || id,
      });
  };
  if (
    origin?.selectedToolEquipment &&
    build.choices["background.equipment.0"]?.includes("0")
  )
    (build.choices["background.tool.0"] || []).forEach((id) =>
      addEquipment(id, 1),
    );
  klass?.starting_equipment?.forEach((e) =>
    addEquipment(e.equipment.index, e.quantity),
  );
  if (build.background === "wotc-srd:acolyte") {
    addEquipment("clothes-common", 1);
    addEquipment("pouch", 1);
  }
  for (const group of groups.filter((g) => g.kind === "equipment"))
    for (const id of build.choices[group.key] || [])
      group.options
        .find((o) => o.id === id)
        ?.equipment?.forEach((e) => addEquipment(e.id, e.count));
  const armor = equipment.some((e) => e.id === build.armor)
    ? catalog.equipment.find((e) => e.index === build.armor)
    : undefined;
  const shield = build.shield && equipment.some((e) => e.id === "shield");
  let ac = 10 + modifiers.dex;
  if (build.classId === "barbarian" && !armor) ac += modifiers.con;
  if (build.classId === "monk" && !armor && !shield) ac += modifiers.wis;
  if (build.classId === "sorcerer" && !armor && build.ruleset !== "srd-2024")
    ac = 13 + modifiers.dex;
  if (!armor && subclass?.index === "draconic-sorcery")
    ac = 10 + modifiers.dex + modifiers.cha;
  if (armor?.armor_class)
    ac =
      armor.armor_class.base +
      (armor.armor_class.dex_bonus
        ? Math.min(modifiers.dex, armor.armor_class.max_bonus ?? 99)
        : 0);
  if (build.race === "motm:tortle") ac = Math.max(!armor ? ac : 0, 17);
  if (build.race === "motm:lizardfolk") ac = Math.max(ac, 13 + modifiers.dex);
  if (shield) ac += 2;
  if (armor && featureChoices.includes("fighter-fighting-style-defense")) ac++;
  const proficiencies = [
    ...(klass?.proficiencies || []),
    ...traits.flatMap((t) => t.proficiencies || []),
  ].map((p) => p.index);
  proficiencies.push(
    ...(origin?.proficiencies
      .filter((p) => !p.index.startsWith("skill-"))
      .map((p) => p.index) || []),
    ...(build.choices["origin.skills"] || [])
      .filter((id) => id.startsWith("tool:"))
      .map((id) => id.slice(5)),
  );
  proficiencies.push(
    ...groups
      .filter((g) => g.kind === "tool")
      .flatMap((g) => build.choices[g.key] || []),
  );
  if (build.classId === "rogue") proficiencies.push("thieves-tools");
  if (subclass?.index === "college-of-valor")
    proficiencies.push("martial-weapons", "medium-armor", "shields");
  if (subclass?.index === "warrior-of-mercy")
    proficiencies.push("herbalism-kit");
  if (subclass?.index === "assassin")
    proficiencies.push("disguise-kit", "poisoners-kit");
  if (build.levelFourFeat === "martial-weapon-training")
    proficiencies.push("martial-weapons");
  if (build.levelFourFeat === "lightly-armored")
    proficiencies.push("light-armor", "shields");
  if (build.levelFourFeat === "moderately-armored")
    proficiencies.push("medium-armor");
  if (build.levelFourFeat === "heavily-armored")
    proficiencies.push("heavy-armor");
  if (build.levelFourFeat === "poisoner") proficiencies.push("poisoners-kit");
  proficiencies.push(
    ...(build.choices["human.skilled"] || [])
      .filter((id) => id.startsWith("tool:"))
      .map((id) => id.slice(5)),
  );
  if (
    build.classId === "cleric" &&
    (build.ruleset !== "srd-2024" || level >= 3)
  )
    proficiencies.push("heavy-armor");
  if (
    build.ruleset === "srd-2024" &&
    ["protector", "warden"].includes(build.choices["class.order"]?.[0])
  )
    proficiencies.push(
      "martial-weapons",
      build.choices["class.order"][0] === "protector"
        ? "heavy-armor"
        : "medium-armor",
    );
  if (armor && build.choices["class.fighting-style"]?.includes("defense")) ac++;
  const masteryPicks =
    weaponMasteryCount(build.classId, level) > 0 ? build.choices["class.weapon-mastery"] || [] : [];
  const masteryFor = (weapon: Entry, ability: number) => {
    const mastery = (weapon as MasteryWeapon).mastery;
    if (!mastery || !masteryPicks.includes(weapon.index)) return {};
    return {
      mastery: {
        id: mastery.index,
        name: mastery.name,
        note: masteryNote(mastery.index, ability, 8 + ability + proficiency, weapon.damage?.damage_type.name || ""),
      },
    };
  };
  const attacks = equipment.flatMap((e) => {
    const weapon = catalog.equipment.find((w) => w.index === e.id);
    if (!weapon?.damage) return [];
    const finesse = weapon.properties?.some((p) => p.index === "finesse"),
      ranged = weapon.weapon_range === "Ranged";
    const ability =
      finesse ||
      (build.classId === "monk" &&
        (weapon.index === "shortsword" ||
          (weapon.weapon_category === "Simple" &&
            !weapon.properties?.some((p) =>
              ["heavy", "two-handed"].includes(p.index),
            ))))
        ? Math.max(modifiers.str, modifiers.dex)
        : ranged
          ? modifiers.dex
          : modifiers.str;
    const proficient =
      proficiencies.includes(weapon.index) ||
      proficiencies.includes(`${weapon.index}s`) ||
      proficiencies.includes(
        `${weapon.weapon_category?.toLowerCase()}-weapons`,
      ) ||
      (build.classId === "monk" && weapon.index === "shortsword");
    const damage =
      ability +
      (featureChoices.includes("fighter-fighting-style-dueling") &&
      !ranged &&
      !weapon.properties?.some((p) => p.index === "two-handed")
        ? 2
        : 0);
    return [
      {
        id: weapon.index,
        name: weapon.name,
        bonus:
          ability +
          (proficient ? proficiency : 0) +
          (ranged &&
          (featureChoices.includes("fighter-fighting-style-archery") ||
            build.choices["class.fighting-style"]?.includes("archery"))
            ? 2
            : 0),
        damage: `${weapon.damage.damage_dice}${damage >= 0 ? "+" : ""}${damage}`,
        ...(masteryFor(weapon, ability)),
      },
    ];
  });
  const martialArts = build.classId === "monk" && !armor && !shield;
  const unarmedAbility =
    martialArts
      ? Math.max(modifiers.str, modifiers.dex)
      : modifiers.str;
  attacks.push({
    id: "unarmed-strike",
    name: "Unarmed Strike",
    bonus: unarmedAbility + proficiency,
    damage:
      martialArts
        ? `1d${level >= 17 ? 12 : level >= 11 ? 10 : level >= 5 ? 8 : 6}${unarmedAbility >= 0 ? "+" : ""}${unarmedAbility}`
        : origin?.feat.index === "tavern-brawler" ||
            build.choices["human.feat"]?.includes("tavern-brawler")
          ? `1d4${unarmedAbility >= 0 ? "+" : ""}${unarmedAbility}`
          : String(Math.max(0, 1 + unarmedAbility)),
  });
  if (subclass?.index === "soulknife")
    attacks.push({
      id: "psychic-blade",
      name: "Psychic Blade",
      bonus: Math.max(modifiers.str, modifiers.dex) + proficiency,
      damage: `1d6${Math.max(modifiers.str, modifiers.dex) >= 0 ? "+" : ""}${Math.max(modifiers.str, modifiers.dex)}`,
    });
  const species = motmFor(build);
  if (species?.natural) attacks.push({id:"motm-natural",name:species.natural,bonus:unarmedAbility+proficiency,damage:`1d${martialArts && level>=5 ? 8 : 6}${unarmedAbility>=0?"+":""}${unarmedAbility}`});
  const skillRows = catalog.skills.map((s) => {
    const expertise = [
      ...(build.choices["class.expertise"] || []),
      ...(build.choices["class.expertise.later"] || []),
      ...(build.choices["class.scholar"] || []),
      ...(build.choices["class.deft.expertise"] || []),
      ...(build.choices["level4.expertise"] || []),
      ...(knowledgeExpertise ? [knowledgeExpertise] : []),
    ].includes(s.index);
    return {
      id: s.index,
      name: s.name,
      proficient: skills.has(s.index),
      expertise,
      bonus:
        modifiers[
          (s as Entry & { ability_score: Ref }).ability_score.index as Ability
        ] +
        (skills.has(s.index)
          ? expertise
            ? proficiency * 2
            : proficiency
          : build.classId === "bard" && level >= 2
            ? Math.floor(proficiency / 2)
            : 0) +
        (build.ruleset === "srd-2024" &&
        ((build.choices["class.order"]?.[0] === "thaumaturge" &&
          ["arcana", "religion"].includes(s.index)) ||
          (build.choices["class.order"]?.[0] === "magician" &&
            ["arcana", "nature"].includes(s.index)))
          ? Math.max(1, modifiers.wis)
          : 0),
    };
  });
  const limits = spellLimits(build, scores);
  const lineageSpellTraits = traits.filter(t => t.index !== "high-elf-cantrip-versatility" || !build.choices["trait.spell.high-elf-cantrip-versatility"]?.length);
  const lineageInnate = lineageSpellTraits.flatMap(t=>(t.spells || []).map(ref=>"spell" in ref ? ref.spell.index : ref.index));
  if (build.subrace === "elven-lineage-wood-elf") lineageInnate.push("druidcraft");
  if (build.race === "tiefling") lineageInnate.push("thaumaturgy");
  if (["elf", "gnome"].includes(build.race)) lineageInnate.push(...groups.filter(g=>g.kind==="spell"&&g.key.startsWith("trait.spell.")).flatMap(g=>build.choices[g.key]||[]));
  const innate = [...new Set([...motmSpells(build), ...lineageInnate])];
  const automatic = subclass ? (phbProgression.subclassSpells as Record<string, {level:number; spells:string[]}[]>)[subclass.index]?.filter(row => row.level <= level).flatMap(row => row.spells) || [] : [];
  const spells = [...build.spells, ...automatic, ...groups.filter(g => g.key.startsWith("class.arcanum.")).flatMap(g => build.choices[g.key] || []), ...innate.filter(id=>catalog.spells.find(s=>s.index===id)?.level !== 0)];
  const extra = subclass && extraSubclassSpells[subclass.index];
  if (extra)
    spells.push(...extra.three, ...(level >= 5 ? extra.five || [] : []));
  const subclassSpells: Record<string, string[][]> = {
    "life-domain": [
      ["aid", "bless", "cure-wounds", "lesser-restoration"],
      ["mass-healing-word", "revivify"],
    ],
    "draconic-sorcery": [
      ["alter-self", "chromatic-orb", "command", "dragons-breath"],
      ["fear", "fly"],
    ],
    "fiend-patron": [
      ["burning-hands", "command", "scorching-ray", "suggestion"],
      ["fireball", "stinking-cloud"],
    ],
    "oath-of-devotion": [
      ["protection-from-evil-and-good", "shield-of-faith"],
      ["aid", "zone-of-truth"],
    ],
  };
  if (subclass && subclassSpells[subclass.index])
    spells.push(
      ...subclassSpells[subclass.index][0],
      ...(level >= 5 ? subclassSpells[subclass.index][1] : []),
    );
  if (build.ruleset === "srd-2024" && build.classId === "ranger")
    spells.push("hunters-mark");
  if (build.ruleset === "srd-2024" && build.classId === "paladin" && level >= 2)
    spells.push("divine-smite");
  if (build.classId === "cleric" && build.ruleset !== "srd-2024")
    spells.push("bless", "cure-wounds");
  const racialCantrips = groups
    .filter(
      (g) =>
        g.kind === "spell" &&
        ![
          "origin.spell",
          "human.magic.spell",
          "invocation.tome.rituals",
          "level4.spell",
          "level4.rituals",
        ].includes(g.key) &&
        !g.key.startsWith("class.arcanum.") &&
        !g.key.startsWith("subclass.savant") &&
        !g.key.startsWith("invocation.ag") &&
        !g.key.startsWith("invocation.eldritch") &&
        !g.key.startsWith("invocation.repelling"),
    )
    .flatMap((g) => build.choices[g.key] || []);
  racialCantrips.push(...innate.filter(id=>catalog.spells.find(s=>s.index===id)?.level === 0));
  if (extra?.cantrips) racialCantrips.push(...extra.cantrips);
  for (const trait of lineageSpellTraits)
    for (const ref of trait.spells || []) {
      const id = "spell" in ref ? ref.spell.index : ref.index;
      const s = catalog.spells.find((s) => s.index === id);
      if (s?.level === 0) racialCantrips.push(id);
      else if (s) spells.push(id);
    }
  if (
    subclass?.index === "arcane-trickster" &&
    !racialCantrips.includes("mage-hand") &&
    !build.cantrips.includes("mage-hand")
  )
    racialCantrips.push("mage-hand");
  if (!armor && !shield && subclass?.index === "college-of-dance")
    ac = 10 + modifiers.dex + modifiers.cha;
  spells.push(...(build.choices["origin.spell"] || []));
  spells.push(
    ...(build.choices["human.magic.spell"] || []),
    ...(build.choices["invocation.tome.rituals"] || []),
  );
  spells.push(
    ...(build.choices["level4.spell"] || []),
    ...(build.choices["level4.rituals"] || []),
  );
  if (build.levelFourFeat === "fey-touched") spells.push("misty-step");
  if (build.levelFourFeat === "shadow-touched") spells.push("invisibility");
  if (build.levelFourFeat === "telepathic") spells.push("detect-thoughts");
  if (build.levelFourFeat === "telekinetic") racialCantrips.push("mage-hand");
  spells.push(
    ...(build.choices["subclass.savant"] || []),
    ...(build.choices["subclass.savant.5"] || []),
  );
  if (subclass?.index === "circle-of-the-land") {
    const land: Record<string, string[][]> = {
      arid: [["fire-bolt"], ["blur", "burning-hands"], ["fireball"]],
      polar: [["ray-of-frost"], ["fog-cloud", "hold-person"], ["sleet-storm"]],
      temperate: [
        ["shocking-grasp"],
        ["misty-step", "sleep"],
        ["lightning-bolt"],
      ],
      tropical: [
        ["acid-splash"],
        ["ray-of-sickness", "web"],
        ["stinking-cloud"],
      ],
    };
    const id = build.choices["subclass.land"]?.[0];
    const selected = Object.hasOwn(land, id || "") ? land[id] : undefined;
    if (selected) {
      racialCantrips.push(...selected[0]);
      spells.push(...selected[1], ...(level >= 5 ? selected[2] : []));
    }
  }
  if (build.race === "tiefling") racialCantrips.push("thaumaturgy");
  const preparedSpells =
    build.classId === "wizard"
      ? [
          ...new Set([
            ...build.prepared,
            ...innate.filter(id=>catalog.spells.find(s=>s.index===id)?.level !== 0),
            ...(build.choices["origin.spell"] || []),
            ...(build.choices["human.magic.spell"] || []),
            ...(build.choices["level4.spell"] || []),
            ...(build.choices["level4.rituals"] || []),
            ...(build.levelFourFeat === "fey-touched" ? ["misty-step"] : build.levelFourFeat === "shadow-touched" ? ["invisibility"] : build.levelFourFeat === "telepathic" ? ["detect-thoughts"] : []),
          ]),
        ]
      : [...new Set(spells)];
  const spellAttackRows = [...new Set([...build.cantrips, ...preparedSpells])].flatMap((id) => {
    const spell = revisedCatalog.spells.find((entry) => entry.index === id) as Entry & {
      damage?: { damage_at_slot_level?: Record<string, string> };
    };
    const diceByLevel = spell?.damage?.damage_at_slot_level;
    if (innate.includes(id) && !build.spells.includes(id) && !build.cantrips.includes(id)) return [];
    if (!spell || !limits.ability || !diceByLevel || !spell.desc?.some((text) => /make (?:a |an )?(?:melee|ranged )?spell attack/i.test(text))) return [];
    const dice = diceByLevel[String(spell.level)] || diceByLevel["0"];
    const upgrades = [...spell.desc.join(" ").matchAll(/levels? (\d+) \((\d+d\d+)\)/gi)];
    const upgradedDice = upgrades.filter(([, at]) => Number(at) <= level).at(-1)?.[2];
    return (upgradedDice || dice) ? [{ id: `spell:${spell.index}`, name: spell.name, bonus: proficiency + modifiers[limits.ability], damage: upgradedDice || dice! }] : [];
  });
  attacks.push(...spellAttackRows);
  const speed = Math.max(race?.speed || 30, ...traits.map(t=>t.speed || 0)) +
    (build.levelFourFeat === 'speedy' ? 10 : 0) +
    (build.classId === 'monk' && level >= 2 && !armor && !shield ? Number(data?.class_specific?.['unarmored-movement'] || 0) : 0) +
    (build.classId === 'barbarian' && level >= 5 && armor?.armor_category !== 'Heavy' ? 10 : 0);
  return {
    name: build.name,
    className: klass?.name || "",
    subclassName: subclass?.name,
    raceName: sub?.name || race?.name || "",
    backgroundName: bg?.name || build.backgroundName,
    level,
    scores,
    modifiers,
    hp: Math.max(
      1,
      (klass?.hit_die || 8) +
        modifiers.con +
        (traitIds.includes("dwarven-toughness") ? level : 0) +
        (build.ruleset !== "srd-2024" && build.classId === "sorcerer" ? 1 : 0) +
        (level - 1) *
          Math.max(
            1,
            Math.floor((klass?.hit_die || 8) / 2) + 1 + modifiers.con,
          ) +
        (subclass?.index === "draconic-sorcery" ? level : 0) +
        (asiLevels(build).some(at => featFor(build, at) === "boon-of-fortitude") ? 40 : 0) +
        (origin?.feat.index === "tough" ||
        build.choices["human.feat"]?.includes("tough")
          ? level * 2
          : 0),
    ),
    ac,
    speed,
    movement: species ? Object.fromEntries([...(species.swim ? [['swim', speed]] : []), ...(species.climb ? [['climb', speed]] : []), ...(species.fly && !['Medium','Heavy'].includes(armor?.armor_category || '') ? [['fly', speed]] : [])]) : undefined,
    innateSpells: [...new Set([...innate,...(build.choices["motm.cantrip"]||[])])].map(id=>{ const ability = ((species?.id==="aasimar"||build.race==="aasimar")?"cha":build.choices[species?"motm.ability":"race.spell-ability"]?.[0]||"int") as Ability; return {id,ability,dc:8+proficiency+modifiers[ability],attack:proficiency+modifiers[ability],uses:catalog.spells.find(s=>s.index===id)?.level===0?"At will":species?.id==="yuan-ti"&&id==="animal-friendship"?"At will; hanya ular":!species&&build.race==="gnome"?"PB/long rest; atau slot yang sesuai":"1/long rest per spell; atau slot yang sesuai" + (species?.id==="duergar"?"; hanya diri sendiri (cast dari trait)":"")}; }),
    initiative:
      modifiers.dex + (species?.id === "harengon" ? proficiency : 0) +
      (origin?.feat.index === "alert" ||
      build.choices["human.feat"]?.includes("alert")
        ? proficiency
        : 0) +
      (subclass?.index === "gloom-stalker" ? modifiers.wis : 0),
    proficiency,
    skills: skillRows,
    saves: abilities.map((id) => ({
      id,
      proficient: !!klass?.saving_throws?.some((s) => s.index === id) || build.levelFourFeat==='resilient' && build.choices['level4.ability']?.includes(id),
      bonus:
        modifiers[id] +
        (klass?.saving_throws?.some((s) => s.index === id) || build.levelFourFeat==='resilient' && build.choices['level4.ability']?.includes(id) ? proficiency : 0),
    })),
    passivePerception:
      10 + (skillRows.find((s) => s.id === "perception")?.bonus || 0),
    equipment,
    attacks,
    languages: [
      ...new Set([
        ...(build.ruleset === "srd-2024" ? ["common"] : []),
        ...(race?.languages?.map((l) => l.index) || []),
        ...(bg?.fixedLanguages || []),
        ...groups
          .filter((g) => g.kind === "language")
          .flatMap((g) => build.choices[g.key] || []),
      ]),
    ].map((id) => catalog.languages.find((l) => l.index === id)?.name || id),
    proficiencies: [
      ...new Set(
        proficiencies.map((id) => (id.startsWith("tool-") ? id.slice(5) : id)),
      ),
    ],
    features: [
      ...(build.choices["human.feat"] || []).map((id) => ({
        name: `Human: ${id}`,
        desc: [originFeats[id] || ""],
      })),
      ...metamagic
        .filter(([id]) => build.choices["class.metamagic"]?.includes(id))
        .map(([, name, desc]) => ({ name, desc: [desc] })),
      ...invocations
        .filter(([id]) => build.choices["class.invocations"]?.includes(id))
        .map(([, name, , desc]) => ({ name, desc: [desc] })),
      ...xphbFeats
        .filter(
          (f) =>
            build.ruleset === "srd-2024" &&
            (build.choices["class.fighting-style"]?.includes(f.index) ||
              build.choices["invocation.lessons.feat"]?.includes(f.index)),
        )
        .map((f) => ({ name: f.name, desc: [f.description] })),
      ...(build.ruleset === "srd-2024" && level >= 4
        ? [
            {
              name:
                levelFourFeats.find((f) => f.index === build.levelFourFeat)
                  ?.name || "Ability Score Improvement",
              desc: [
                generalFeats.find((f) => f.index === build.levelFourFeat)
                  ?.description ||
                  revisedSnapshot.feats.find(
                    (f) =>
                      f.index ===
                      (build.levelFourFeat || "ability-score-improvement"),
                  )?.description ||
                  "",
              ],
            },
          ]
        : []),
      ...(bg ? [{ name: `Background: ${bg.name}`, desc: [bg.desc] }] : []),
      ...asiLevels(build).filter(at => at !== 4).flatMap(at => { const feat = featsForLevel(at).find(f => f.index === featFor(build, at)); return feat ? [{name:`Level ${at}: ${feat.name}`, desc:[feat.description]}] : []; }),
      ...features.map((f) => ({ name: f.name, desc: f.desc || [] })),
      ...traits.map((t) => ({ name: t.name, desc: t.desc || [] })),
      ...(species ? [{name:"Pilihan MotM",desc:groups.filter(g=>g.key.startsWith("motm.")).map(g=>`${g.name}: ${(build.choices[g.key]||[]).join(", ")}`)}] : []),
      ...(bg ? [{ name: bg.feature, desc: [bg.featureDesc] }] : []),
    ],
    cantrips: [...new Set([...build.cantrips, ...racialCantrips])],
    spells: [...new Set(spells)],
    prepared:
      build.classId === "wizard"
        ? [
            ...new Set([
              ...build.prepared,
              ...innate.filter(id=>catalog.spells.find(s=>s.index===id)?.level !== 0),
              ...(build.choices["origin.spell"] || []),
              ...(build.choices["human.magic.spell"] || []),
              ...(build.choices['level4.spell'] || []),...(build.choices['level4.rituals'] || []),
              ...(build.levelFourFeat==='fey-touched'?['misty-step']:build.levelFourFeat==='shadow-touched'?['invisibility']:build.levelFourFeat==='telepathic'?['detect-thoughts']:[]),
            ]),
          ]
        : [...new Set(spells)],
    spellAbility: limits.ability,
    spellAttack: limits.ability
      ? proficiency + modifiers[limits.ability]
      : undefined,
    spellDC: limits.ability
      ? 8 + proficiency + modifiers[limits.ability]
      : undefined,
    slots: limits.slots,
    slotsByLevel: limits.slotsByLevel,
    equipmentNotes: bg?.equipmentText || "",
    toolsNotes: bg?.toolsText || "",
  };
}

// ---- Equip / lepas barang (seperti saklar di inventory VTT) ----
export function isWeapon(build: Pick<BuildInput, "ruleset">, id: string) {
  return !!catalogFor(build).equipment.find((e) => e.index === id)?.damage;
}
export function equippedWeapons(character: Pick<Character, "build" | "sheet" | "equipped">) {
  const weapons = character.sheet.equipment.filter((e) => isWeapon(character.build, e.id)).map((e) => e.id);
  return character.equipped ? character.equipped.filter((id) => weapons.includes(id)) : weapons;
}
// Serangan yang tampil: senjata yang dipakai saja; unarmed, spell, dan serangan bawaan selalu tampil.
export function visibleAttacks(character: Pick<Character, "build" | "sheet" | "equipped">) {
  const on = equippedWeapons(character);
  return character.sheet.attacks.filter((a) => !isWeapon(character.build, a.id) || on.includes(a.id));
}
export function equipItem(character: Character, item: unknown, on: unknown) {
  if (typeof item !== "string" || typeof on !== "boolean") throw new Error("Data equip tidak valid.");
  if (!character.sheet.equipment.some((e) => e.id === item)) throw new Error("Barang tidak ada di inventory.");
  const gear = catalogFor(character.build).equipment.find((e) => e.index === item);
  if (gear?.armor_class) {
    const build: BuildInput =
      gear.armor_category === "Shield"
        ? { ...character.build, shield: on }
        : { ...character.build, armor: on ? item : character.build.armor === item ? "" : character.build.armor };
    character.build = build;
    character.sheet = deriveSheet(build);
    return;
  }
  if (!gear?.damage) throw new Error("Barang ini tidak bisa dipakai atau dilepas.");
  const current = equippedWeapons(character);
  character.equipped = on ? [...new Set([...current, item])] : current.filter((id) => id !== item);
}
