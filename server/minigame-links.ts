import { gameView, newGame, type Game } from './minigames.js';

export type CoopLinkTarget = { tokenId: string; sessionTokenId: string; name: string; sceneName: string };

// Physical tokens keep their own identity; only the canonical game holds puzzle state.
export function resolveMinigame(games: readonly Game[], tokenId: string): Game | undefined {
  const visited = new Set<string>();
  let game = games.find(item => item.tokenId === tokenId);
  while (game?.linkedTokenId) {
    if (game.kind !== 'cooprooms' || visited.has(game.tokenId)) return;
    visited.add(game.tokenId);
    game = games.find(item => item.tokenId === game!.linkedTokenId && item.kind === 'cooprooms');
  }
  return game;
}

export function linkedGameView(games: readonly Game[], entry: Game, playerId: string, dm: boolean): Game | undefined {
  const game = resolveMinigame(games, entry.tokenId);
  if (!game) return;
  const view = gameView(game, playerId, dm);
  if (game.kind !== 'cooprooms') return view;
  return { ...view, tokenId: entry.tokenId, sessionTokenId: game.tokenId,
    linkedTokenCount: games.filter(item => resolveMinigame(games, item.tokenId) === game).length };
}

// If the original token is deleted, another entrance inherits the live session.
export function removeMinigameTokens(games: readonly Game[], removed: ReadonlySet<string>): Game[] {
  const replacements = new Map<string, string>();
  for (const game of games) {
    if (game.kind !== 'cooprooms' || game.linkedTokenId || !removed.has(game.tokenId)) continue;
    const survivor = games.find(item => !removed.has(item.tokenId) && resolveMinigame(games, item.tokenId) === game);
    if (survivor) replacements.set(game.tokenId, survivor.tokenId);
  }
  return games.filter(game => !removed.has(game.tokenId)).map(entry => {
    const root = resolveMinigame(games, entry.tokenId), replacement = root && replacements.get(root.tokenId);
    if (!root || !replacement) return entry;
    if (entry.tokenId === replacement) {
      const promoted = { ...root, tokenId: replacement };
      delete promoted.linkedTokenId;
      return promoted;
    }
    return { ...entry, linkedTokenId: replacement };
  });
}

export function setCoopLink(games: readonly Game[], tokenId: string, targetId: unknown): { games?: Game[]; error?: string } {
  const entry = games.find(game => game.tokenId === tokenId), source = resolveMinigame(games, tokenId);
  if (entry?.kind !== 'cooprooms' || !source) return { error: 'Token Dua Ruangan tidak tersedia.' };
  if (source.phase !== 'waiting') return { error: 'Reset sesi ini dulu sebelum mengubah hubungan token.' };
  const group = games.filter(game => resolveMinigame(games, game.tokenId) === source);
  if (targetId === null) {
    if (group.length < 2) return { games: [...games] };
    return { games: [...removeMinigameTokens(games, new Set([tokenId])), newGame(tokenId, 'cooprooms')] };
  }
  const target = typeof targetId === 'string' ? resolveMinigame(games, targetId) : undefined;
  if (!target || target.kind !== 'cooprooms' || target === source) return { error: 'Pilih sesi Dua Ruangan lain yang valid.' };
  if (group.length > 1) return { error: 'Pisahkan token ini dari sesi sebelumnya terlebih dahulu.' };
  return { games: games.map(game => game === entry ? { ...newGame(tokenId, 'cooprooms'), linkedTokenId: target.tokenId } : game) };
}
