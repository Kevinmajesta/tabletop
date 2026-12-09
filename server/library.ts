// Gudang Token: tempat menyimpan gambar token yang pernah diunggah, supaya bisa diseret lagi ke peta mana pun
// tanpa unggah ulang. Player hanya melihat token miliknya sendiri; DM melihat semuanya.
import { randomUUID } from 'node:crypto';

export type LibraryItem = { id: string; name: string; image: string; ownerId: string; size: number; createdAt: number; characterId?: string };
type TokenLike = { name: string; image: string; ownerId: string; size?: number; minigame?: unknown; characterId?: string };
export type LibraryRoom = { library?: LibraryItem[]; scenes?: { tokens: TokenLike[] }[] };
type OwnedCharacter = { id: string; ownerId: string };

export const LIBRARY_LIMIT = 300;
const isUpload = (image: unknown): image is string => typeof image === 'string' && /^\/(uploads|monsters)\//.test(image);

export function findLibraryItem(room: LibraryRoom, token: Pick<TokenLike, 'image' | 'ownerId'>) {
  return room.library?.find(item => item.ownerId === token.ownerId && item.image === token.image);
}

export function libraryCharacter<T extends OwnedCharacter>(room: LibraryRoom & { characters?: T[] }, item: LibraryItem): T | undefined {
  const ownCharacters = room.characters?.filter(character => character.ownerId === item.ownerId) ?? [];
  const saved = ownCharacters.find(character => character.id === item.characterId);
  if (saved) return saved;
  if (!ownCharacters.length) return;

  // Gudang lama menyimpan gambar saja. Pulihkan tautan hanya jika token dengan gambar ini menunjuk ke satu karakter.
  const validIds = new Set(ownCharacters.map(character => character.id));
  const matches = new Set<string>();
  for (const scene of room.scenes ?? []) for (const token of scene.tokens) {
    if (!token.minigame && token.ownerId === item.ownerId && token.image === item.image && token.characterId && validIds.has(token.characterId)) {
      matches.add(token.characterId);
      if (matches.size > 1) return;
    }
  }
  return ownCharacters.find(character => matches.has(character.id));
}

// Simpan gambar ke gudang pemiliknya. Gambar yang sama milik orang yang sama tidak disimpan dua kali.
export function addToLibrary(room: LibraryRoom, entry: Omit<TokenLike, 'minigame'>, now = Date.now()): LibraryItem | null {
  if (!isUpload(entry.image) || !entry.ownerId) return null;
  const library = (room.library ??= []);
  const existing = findLibraryItem(room, entry);
  if (existing) {
    if (entry.characterId) existing.characterId = entry.characterId;
    return existing;
  }
  if (library.length >= LIBRARY_LIMIT) return null;
  const item = { id: randomUUID(), name: (entry.name || 'Token').slice(0, 32), image: entry.image, ownerId: entry.ownerId, size: entry.size ?? 1, createdAt: now, characterId: entry.characterId };
  library.push(item);
  return item;
}

// Data lama: isi gudang dari token-token yang sudah ada di semua scene (bukan token minigame).
export function seedLibrary(room: LibraryRoom) {
  if (room.library) return 0;
  room.library = [];
  let added = 0;
  for (const scene of room.scenes || []) for (const token of scene.tokens) {
    if (token.minigame) continue;
    const before = room.library.length;
    const { name, image, ownerId, size } = token;
    addToLibrary(room, { name, image, ownerId, size }, 0);
    added += room.library.length - before;
  }
  return added;
}

export function libraryView(room: LibraryRoom, playerId: string, dm: boolean) {
  return (room.library || []).filter(item => dm || item.ownerId === playerId);
}

export function canUse(item: LibraryItem | undefined, playerId: string, dm: boolean): item is LibraryItem {
  return !!item && (dm || item.ownerId === playerId);
}
