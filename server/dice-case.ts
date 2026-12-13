import { diceSkins, isDiceSkin, type DiceSkin } from "./tabletop.js";

export type DiceCase = {
  spins: number;
  inventory: Partial<Record<DiceSkin, number>>;
  results: { id: string; skin: DiceSkin; duplicate: boolean }[];
  grants: string[];
};
export type DiceCaseMember = { diceCase?: DiceCase; diceSkin?: DiceSkin };
export const caseTiers = [
  { label: "Common", chance: 60, color: "#82a9df" },
  { label: "Rare", chance: 28, color: "#b78aff" },
  { label: "Epic", chance: 10, color: "#ef89cd" },
  { label: "Legendary", chance: 2, color: "#edc56b" },
] as const;
export const caseSkins = diceSkins.filter(skin => skin.id !== "classic");
export function skinTier(skin: DiceSkin) {
  const option = diceSkins.find(option => option.id === skin);
  return caseTiers[option && "rarity" in option ? option.rarity : 0];
}
export function diceCase(member: DiceCaseMember): DiceCase {
  return member.diceCase ??= { spins: 0, inventory: {}, results: [], grants: [] };
}
export function equippedDiceSkin(member?: DiceCaseMember): DiceSkin {
  const skin = member?.diceSkin;
  return skin && isDiceSkin(skin) && (skin === "classic" || (member?.diceCase?.inventory[skin] ?? 0) > 0) ? skin : "classic";
}
export function spinDiceCase(member: DiceCaseMember, id: string, randomInt: (max: number) => number) {
  const state = diceCase(member);
  const existing = state.results.find(result => result.id === id);
  if (existing) return existing;
  if (state.spins < 1) throw new Error("No spins left. Ask your DM for more.");
  const ticket = randomInt(100);
  let total = 0;
  const tier = caseTiers.find(option => ticket < (total += option.chance))!;
  const pool = caseSkins.filter(skin => skinTier(skin.id) === tier);
  const skin = pool[randomInt(pool.length)].id;
  const duplicate = (state.inventory[skin] ?? 0) > 0;
  state.inventory[skin] = (state.inventory[skin] ?? 0) + 1;
  state.spins--;
  const result = { id, skin, duplicate };
  state.results = [...state.results, result].slice(-64);
  return result;
}
export function grantDiceSpins(issuer: DiceCaseMember, target: DiceCaseMember, id: string, amount: unknown = 5) {
  const source = diceCase(issuer);
  if (source.grants.includes(id)) return;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 1) {
    throw new Error("Enter a positive whole number of spins.");
  }
  const state = diceCase(target);
  if (!Number.isSafeInteger(state.spins + amount)) throw new Error("This amount exceeds the supported spin balance.");
  state.spins += amount;
  source.grants = [...source.grants, id].slice(-64);
}
export function mergeDiceCases(keep: DiceCaseMember, source: DiceCaseMember) {
  if (!source.diceCase || keep.diceCase === source.diceCase) return;
  const target = diceCase(keep);
  target.spins += source.diceCase.spins;
  for (const skin of caseSkins) {
    const count = source.diceCase.inventory[skin.id] ?? 0;
    if (count) target.inventory[skin.id] = (target.inventory[skin.id] ?? 0) + count;
  }
  target.results = [...new Map([...target.results, ...source.diceCase.results].map(result => [result.id, result])).values()].slice(-64);
  target.grants = [...new Set([...target.grants, ...source.diceCase.grants])].slice(-64);
}
