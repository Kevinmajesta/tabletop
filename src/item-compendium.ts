import type { CompendiumItem } from "../server/compendium";

let itemsPromise: Promise<CompendiumItem[]> | undefined;

export function loadItemCompendium() {
  itemsPromise ??= fetch("/api/item-compendium").then(async response => {
    if (!response.ok) throw new Error("Compendium gagal dimuat.");
    const items: CompendiumItem[] = await response.json();
    if (!Array.isArray(items)) throw new Error("Compendium gagal dimuat.");
    return items;
  }).catch(error => {
    itemsPromise = undefined;
    throw error;
  });
  return itemsPromise;
}
