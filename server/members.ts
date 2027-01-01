import { removeMinigameTokens } from './minigame-links.js';
// Menggabungkan anggota ruang yang namanya sama.
// Satu orang bisa masuk dengan identitas baru (browser lain, data browser terhapus, atau Reset Session).
// Supaya daftar party tidak menumpuk, identitas lama yang sedang offline digabung ke identitas yang dipakai,
// termasuk kepemilikan karakter/token dan keikutsertaan minigame.

import type { Character } from './characters.js';
import type { LibraryItem } from './library.js';
import { newGame, type Game } from './minigames.js';
import type { BoardToken, Scene } from './tabletop.js';
import { mergeDiceCases, type DiceCaseMember } from './dice-case.js';
import { isCasino, casinoHasStake, cancelCasino } from './casino.js';
import { removeTriviaPlayer } from './buzz-trivia.js';
import { reclaimUnoPlayer, removeUnoPlayer } from './uno-mercy.js';
import { reclaimUnoPlayer as reclaimClassicUnoPlayer, removeUnoPlayer as removeClassicUnoPlayer } from './uno-classic.js';
import { resetMahjong } from './mahjong.js';
import { resetRangkaiKata } from './rangkai-kata.js';
import { reclaimBridgeSeats, removeBridgeSeat } from './shifting-bridge.js';

type Owned = { ownerId: string };
type GameRefs = { players: string[]; scores: Record<string, number>; choices: Record<string, string>; kind?: Game['kind']; casino?: { seats: ({ playerId: string } | null)[] }; trivia?: { winner: string | null; selector: string | null; lastAnswerer: string | null; attempted: string[]; version: number } } &
  ({ uno?: undefined; mahjong?: undefined; rangkaiKata?: undefined } |
    Pick<Game, 'uno' | 'mahjong' | 'rangkaiKata' | 'phase' | 'round' | 'result' | 'declaration' | 'turn'>);
export type MemberRoom = {
  members: Record<string, { name: string; secret: string } & DiceCaseMember>;
  characters?: Owned[];
  tokens?: Owned[];
  scenes?: { tokens: Owned[]; shiftingBridge?: Scene['shiftingBridge'] }[];
  minigames?: GameRefs[];
  playerScenes?: Record<string, string>;
};

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Pindahkan kepemilikan karakter dan token saja, tanpa menghapus anggota (dipakai untuk identitas yang masih online).
export function transferOwnership(room: MemberRoom, keepId: string, fromIds: string[]) {
  const from = new Set(fromIds.filter(id => id !== keepId));
  if (!from.size) return;
  for (const character of room.characters || []) if (from.has(character.ownerId)) character.ownerId = keepId;
  for (const token of room.tokens || []) if (from.has(token.ownerId)) token.ownerId = keepId;
  for (const scene of room.scenes || []) {
    for (const token of scene.tokens) if (from.has(token.ownerId)) token.ownerId = keepId;
    if (scene.shiftingBridge) reclaimBridgeSeats(scene.shiftingBridge, keepId, from);
  }
  for (const game of room.minigames ?? []) {
    if (game.uno) {
      if (game.kind === 'unoclassic') reclaimClassicUnoPlayer(game as Parameters<typeof reclaimClassicUnoPlayer>[0], keepId, [...from]);
      else reclaimUnoPlayer(game as Parameters<typeof reclaimUnoPlayer>[0], keepId, [...from]);
    }
    if ((game.mahjong || game.rangkaiKata) && game.players.some(id => from.has(id))) {
      const players = game.players.map(id => from.has(id) ? keepId : id);
      if (new Set(players).size === 4) {
        if (game.rangkaiKata) {
          const oldId = game.players.find(id => from.has(id))!;
          Object.defineProperty(game.scores, keepId, { value: game.scores[oldId], writable: true, configurable: true, enumerable: true });
          delete game.scores[oldId];
          const fullGame = game as Game;
          if (fullGame.result === oldId) fullGame.result = keepId;
        }
        game.players = players;
      } else if (game.rangkaiKata) resetRangkaiKata(game as Game);
      else resetMahjong(game as Game);
    }
  }
  for (const game of room.minigames ?? []) if (game.casino) {
    for (const seat of game.casino.seats) if (seat && from.has(seat.playerId)) seat.playerId = keepId;
    game.players = [...new Set(game.casino.seats.flatMap(seat => seat ? [seat.playerId] : []))];
  }
  for (const game of room.minigames ?? []) if (game.trivia) {
    game.players = [...new Set(game.players.map(id => from.has(id) ? keepId : id))];
    for (const id of from) if (Object.hasOwn(game.scores,id)) { game.scores[keepId] = (game.scores[keepId] ?? 0) + game.scores[id]; delete game.scores[id]; }
    const s = game.trivia;
    for (const field of ['winner','selector','lastAnswerer'] as const) if (s[field] && from.has(s[field]!)) s[field] = keepId;
    s.attempted = [...new Set(s.attempted.map(id => from.has(id) ? keepId : id))]; s.version++;
  }
}

export function mergeMembers(room: MemberRoom, keepId: string, fromIds: string[]) {
  const from = new Set(fromIds.filter(id => id !== keepId));
  if (!from.size) return;
  transferOwnership(room, keepId, [...from]);
  for (const game of room.minigames || []) {
    game.players = [...new Set(game.players.map(id => (from.has(id) ? keepId : id)))];
    for (const id of from) {
      if (Object.hasOwn(game.scores, id)) { game.scores[keepId] = (game.scores[keepId] || 0) + game.scores[id]; delete game.scores[id]; }
      if (Object.hasOwn(game.choices, id)) { if (!Object.hasOwn(game.choices, keepId)) game.choices[keepId] = game.choices[id]; delete game.choices[id]; }
    }
  }
  // Scene tujuan (split party) ikut ke identitas yang dipakai.
  for (const id of from) {
    const sceneId = room.playerScenes?.[id];
    if (sceneId && room.playerScenes && !room.playerScenes[keepId]) room.playerScenes[keepId] = sceneId;
    if (room.playerScenes) delete room.playerScenes[id];
  }
  for (const id of from) {
    if (room.members[id] && room.members[keepId]) mergeDiceCases(room.members[keepId], room.members[id]);
    delete room.members[id];
  }
}

// Rapikan data lama: satu nama = satu anggota. Yang dipertahankan adalah identitas yang memiliki paling banyak
// karakter/token; bila seri, yang paling akhir terdaftar (paling baru).
export function dedupeMembers(room: MemberRoom, isOnline: (id: string) => boolean = () => false) {
  const owned = (id: string) =>
    (room.characters || []).filter(c => c.ownerId === id).length +
    (room.scenes || []).reduce((n, s) => n + s.tokens.filter(t => t.ownerId === id).length, 0);
  const groups = new Map<string, string[]>();
  for (const [id, member] of Object.entries(room.members)) {
    const key = member.name.trim().toLowerCase();
    groups.set(key, [...(groups.get(key) || []), id]);
  }
  let removed = 0;
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    // Urutan prioritas: sedang online, lalu paling banyak memiliki, lalu paling baru terdaftar.
    const ranked = ids.map((id, i) => ({ id, i, online: isOnline(id) ? 1 : 0, owned: owned(id) }))
      .sort((a, b) => b.online - a.online || b.owned - a.owned || b.i - a.i);
    const keep = ranked[0].id;
    const drop = ids.filter(id => id !== keep && !isOnline(id));
    removed += drop.length;
    mergeMembers(room, keep, drop);
  }
  return removed;
}

type PartyRoom = Omit<MemberRoom, 'characters' | 'tokens' | 'scenes' | 'minigames'> & {
  characters?: Character[];
  library?: LibraryItem[];
  minigames?: Game[];
  tokens: BoardToken[];
  scenes?: Scene[];
  messages: { name: string; kind: string; authorId?: string; whisperTo?: { id: string } }[];
  removedMemberIds?: string[];
};

function removeFromCombat(scene: Scene, removedTokens: Set<string>) {
  const combat = scene.combat;
  const { ids, turn } = combat;
  if (!ids.some(id => removedTokens.has(id))) return;
  combat.ids = ids.filter(id => !removedTokens.has(id));
  if (combat.ids.includes(ids[turn])) {
    combat.turn = combat.ids.indexOf(ids[turn]);
    return;
  }
  const eligible = new Set(scene.tokens.filter(token => !token.conditions?.includes('Defeated')).map(token => token.id));
  const next = [...ids.slice(turn + 1), ...ids.slice(0, turn)].find(id => eligible.has(id));
  if (combat.active && next && ids.indexOf(next) < turn) combat.round++;
  combat.active = combat.active && next !== undefined;
  combat.turn = next ? combat.ids.indexOf(next) : 0;
}

export function removePartyMember(room: PartyRoom, playerId: string): string[] {
  // Refund the whole current round before deleting any of the player's sheets.
  for (const game of room.minigames ?? []) if (isCasino(game.kind) && game.casino?.seats.some(s => s?.playerId === playerId)) {
    if (casinoHasStake(game)) cancelCasino(game, room.characters ?? []);
    game.casino!.seats = game.casino!.seats.map(s => s?.playerId === playerId ? null : s);
    game.players = game.players.filter(id => id !== playerId);
  }
  const member = room.members[playerId];
  const characters = room.characters ?? [];
  const owned = characters.filter(character => character.ownerId === playerId);
  const characterIds = new Set(owned.map(character => character.id));
  const removedTokens = new Set<string>();
  const cleanTokens = (tokens: BoardToken[]) => tokens.filter(token => {
    if (token.ownerId === playerId) {
      removedTokens.add(token.id);
      return false;
    }
    if (token.characterId && characterIds.has(token.characterId)) delete token.characterId;
    return true;
  });

  if (room.characters) room.characters = characters.filter(character => character.ownerId !== playerId);
  if (room.library) {
    room.library = room.library.filter(item => item.ownerId !== playerId);
    for (const item of room.library) if (item.characterId && characterIds.has(item.characterId)) delete item.characterId;
  }
  room.tokens = cleanTokens(room.tokens);
  for (const scene of room.scenes ?? []) {
    scene.tokens = cleanTokens(scene.tokens);
    if (scene.shiftingBridge) removeBridgeSeat(scene.shiftingBridge, playerId);
    scene.marks = scene.marks.filter(mark => mark.ownerId !== playerId);
    removeFromCombat(scene, removedTokens);
    if (scene.thread?.tokenId && removedTokens.has(scene.thread.tokenId)) delete scene.thread;
    for (const id of Object.keys(scene.walked ?? {})) if (removedTokens.has(id)) delete scene.walked![id];
    for (const [cell, owner] of Object.entries(scene.minefield?.flags ?? {})) {
      if (owner === playerId) delete scene.minefield!.flags[cell];
    }
    if (scene.runeAltar) {
      const altar = scene.runeAltar;
      for (const [rune, owner] of Object.entries(altar.holders)) {
        if (owner === playerId) delete altar.holders[rune as keyof typeof altar.holders];
      }
      for (const [cell, placement] of Object.entries(altar.placed)) {
        if (placement.by === playerId) { delete altar.placed[Number(cell)]; altar.solved = false; }
      }
    }
  }

  if (room.minigames) room.minigames = removeMinigameTokens(room.minigames, removedTokens).map(game => {
    if (game.kind === 'unoclassic') { removeClassicUnoPlayer(game as Parameters<typeof removeClassicUnoPlayer>[0], playerId); return game; }
    if (game.kind === 'unomercy') { removeUnoPlayer(game as Parameters<typeof removeUnoPlayer>[0], playerId); return game; }
    if (game.kind === 'mahjong' && game.players.includes(playerId)) { resetMahjong(game); return game; }
    if (game.kind === 'rangkai-kata' && game.players.includes(playerId)) { resetRangkaiKata(game); return game; }
    if (game.kind === 'buzztrivia') { removeTriviaPlayer(game, playerId); return game; }
    delete game.scores[playerId];
    delete game.choices[playerId];
    if (game.jigsaw) {
      delete game.jigsaw.joins[playerId];
      for (const [piece, hold] of Object.entries(game.jigsaw.held)) if (hold.by === playerId) delete game.jigsaw.held[piece];
    }
    if (!game.players.includes(playerId) && !game.coop?.teams.some(team => team.includes(playerId))) {
      if (game.result === playerId) game.result = '';
      return game;
    }
    // State ronde memakai indeks peserta, jadi reset ronde yang susunannya berubah.
    const reset = newGame(game.tokenId, game.kind);
    reset.round = game.round;
    reset.scores = game.scores;
    if (game.kind !== 'cooprooms' && game.kind !== 'lich') reset.players = game.players.filter(id => id !== playerId);
    reset.jigsawSetup = game.jigsawSetup ?? game.jigsaw?.config;
    return reset;
  });

  delete room.members[playerId];
  if (room.playerScenes) delete room.playerScenes[playerId];
  (room.removedMemberIds ??= []).push(playerId);
  const normalizeName = (name: string) => name.trim().toLowerCase();
  const oldNames = new Set([member.name, ...owned.map(character => character.sheet.name)].map(normalizeName));
  for (const other of Object.values(room.members)) oldNames.delete(normalizeName(other.name));
  for (const character of room.characters ?? []) oldNames.delete(normalizeName(character.sheet.name));
  room.messages = room.messages.filter(message => message.whisperTo?.id !== playerId && (message.authorId !== undefined
    ? message.authorId !== playerId
    : message.kind === 'system' || !oldNames.has(normalizeName(message.name))));
  return [...characterIds];
}
