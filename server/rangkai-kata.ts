import { randomInt as secureRandom } from 'node:crypto';
import { boardSize, evaluateMove, expandLegacyCell, legacyBoardSize, letterValues, rackSize, type Board, type Letter, type Placement, type Tile } from './rangkai-kata-board.js';

const seats = 4;
const scorelessLimit = 8;
const distribution: Record<Letter, number> = {
  A: 20, B: 4, C: 2, D: 4, E: 9, F: 1, G: 4, H: 5, I: 10, J: 2, K: 6, L: 4, M: 4,
  N: 9, O: 4, P: 4, Q: 1, R: 6, S: 5, T: 5, U: 6, V: 1, W: 2, X: 1, Y: 2, Z: 1,
};

type Turn = { seat: number; kind: 'play' | 'pass' | 'exchange'; points: number; words: string[]; cells: number[] };
type Review = { placements: Placement[]; words: string[]; points: number };
type Standing = { seat: number; score: number; deduction: number; total: number };
type Result = { reason: 'empty' | 'stalled'; standings: Standing[]; winners: number[] };

export type RangkaiState = {
  board: Board;
  bag: Tile[];
  racks: Tile[][];
  version: number;
  scoreless: number;
  history: Turn[];
  review?: Review;
  rejected?: Placement[];
  result?: Result;
};
export type RangkaiView = {
  board: Board;
  ownRack: Tile[];
  bagCount: number;
  turn: number;
  version: number;
  scoreless: number;
  history: Turn[];
  review?: { words: string[]; points: number; letters: { cell: number; letter: Letter }[] };
  rejectedDraft?: Placement[];
  result?: Result;
};
type Table = {
  players: string[];
  scores: Record<string, number>;
  turn: number;
  round: number;
  phase: 'waiting' | 'open' | 'finished';
  result: string;
  declaration?: number;
  rangkaiKata?: RangkaiState | RangkaiView;
};

function stateFor(game: Table): RangkaiState | undefined {
  if (game.rangkaiKata && 'bag' in game.rangkaiKata) return game.rangkaiKata;
}

export function expandRangkaiKataBoard(game: Table): boolean {
  const state = stateFor(game);
  if (state?.board.length !== legacyBoardSize ** 2) return false;
  const board = Array<Letter | null>(boardSize ** 2).fill(null);
  state.board.forEach((letter, cell) => { board[expandLegacyCell(cell)] = letter; });
  state.board = board;
  const expandPlacements = (placements: Placement[]) =>
    placements.map(({ cell, tileId }) => ({ cell: expandLegacyCell(cell), tileId }));
  if (state.review) state.review.placements = expandPlacements(state.review.placements);
  if (state.rejected) state.rejected = expandPlacements(state.rejected);
  for (const turn of state.history) turn.cells = turn.cells.map(expandLegacyCell);
  state.version++;
  return true;
}

export function rangkaiKataView(game: Table, playerId: string): RangkaiView | undefined {
  const state = stateFor(game);
  if (!state) return;
  const seat = game.players.indexOf(playerId);
  const rack = state.racks[game.turn];
  return {
    board: state.board,
    ownRack: state.racks[seat] ?? [],
    bagCount: state.bag.length,
    turn: game.turn,
    version: state.version,
    scoreless: state.scoreless,
    history: state.history,
    review: state.review && {
      words: state.review.words,
      points: state.review.points,
      letters: state.review.placements.map(({ cell, tileId }) => ({
        cell, letter: rack.find(tile => tile.id === tileId)!.letter,
      })),
    },
    rejectedDraft: game.turn === seat ? state.rejected : undefined,
    result: state.result,
  };
}

function shuffle(tiles: Tile[], random: (max: number) => number) {
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
}

function refill(state: RangkaiState, seat: number) {
  const rack = state.racks[seat];
  while (rack.length < rackSize && state.bag.length) rack.push(state.bag.pop()!);
}

export function resetRangkaiKata(game: Table) {
  delete game.rangkaiKata;
  delete game.declaration;
  game.phase = 'waiting';
  game.players = [];
  game.scores = {};
  game.turn = 0;
  game.result = '';
}

function endGame(game: Table, state: RangkaiState, reason: Result['reason']) {
  const standings = game.players.map((id, seat) => {
    const score = game.scores[id];
    const deduction = state.racks[seat].reduce((sum, tile) => sum + letterValues[tile.letter], 0);
    return { seat, score, deduction, total: score - deduction };
  }).sort((a, b) => b.total - a.total);
  const winners = standings.filter(entry => entry.total === standings[0].total).map(entry => entry.seat);
  state.result = { reason, standings, winners };
  game.phase = 'finished';
  game.result = winners.length > 1 ? 'Seri.' : game.players[winners[0]];
}

function finishTurn(game: Table, state: RangkaiState, turn: Turn) {
  delete state.rejected;
  state.history = [turn, ...state.history].slice(0, 8);
  state.scoreless = turn.kind === 'play' ? 0 : state.scoreless + 1;
  state.version++;
  if (!state.bag.length && !state.racks[turn.seat].length) endGame(game, state, 'empty');
  else if (state.scoreless >= scorelessLimit) endGame(game, state, 'stalled');
  else game.turn = (turn.seat + 1) % seats;
}

function readPlacements(raw: unknown): Placement[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > rackSize) return null;
  const placements: Placement[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || !Number.isSafeInteger(item.cell) || !Number.isSafeInteger(item.tileId)) return null;
    placements.push({ cell: item.cell, tileId: item.tileId });
  }
  return placements;
}

export function rangkaiKataAction(
  game: Table,
  playerId: string,
  dm: boolean,
  action: Record<string, unknown>,
  random: (max: number) => number = secureRandom,
): string | null {
  if (action.round !== game.round) return 'Pertandingan sudah berganti.';
  const state = stateFor(game);
  if (action.type === 'rangkai:reset') {
    if (!dm) return 'Hanya DM yang bisa kembali ke lobby.';
    resetRangkaiKata(game);
    return null;
  }

  if (action.type === 'rangkai:start') {
    if (!dm || state) return 'DM bisa memulai dari lobby.';
    const players = action.players;
    if (!Array.isArray(players) || players.length !== seats || players.some(id => typeof id !== 'string' || !id) ||
      new Set(players).size !== seats) return 'Pilih tepat empat pemain yang berbeda.';
    const bag = (Object.keys(distribution) as Letter[])
      .flatMap(letter => Array.from({ length: distribution[letter] }, () => letter))
      .map((letter, id) => ({ letter, id }));
    shuffle(bag, random);
    const next: RangkaiState = {
      board: Array<null>(boardSize ** 2).fill(null),
      bag,
      racks: players.map(() => []),
      version: 0,
      scoreless: 0,
      history: [],
    };
    for (let seat = 0; seat < seats; seat++) refill(next, seat);
    game.rangkaiKata = next;
    game.players = [...players];
    game.scores = Object.fromEntries(players.map(id => [id, 0]));
    game.turn = random(seats);
    game.round++;
    game.declaration = (game.declaration ?? 0) + 1;
    game.phase = 'open';
    game.result = '';
    return null;
  }

  if (!state || game.phase !== 'open' || action.version !== state.version) return 'Giliran sudah berubah.';
  const seat = game.turn;
  const rack = state.racks[seat];
  if (action.type === 'rangkai:judge') {
    if (!dm) return 'Hanya DM yang bisa menilai kata.';
    const review = state.review;
    if (!review || typeof action.accepted !== 'boolean') return 'Tidak ada kata yang siap dinilai.';
    delete state.review;
    if (!action.accepted) {
      state.rejected = review.placements;
      state.version++;
      return null;
    }
    const used = new Set(review.placements.map(({ tileId }) => tileId));
    const letters = new Map(rack.map(tile => [tile.id, tile.letter]));
    for (const { cell, tileId } of review.placements) state.board[cell] = letters.get(tileId)!;
    state.racks[seat] = rack.filter(tile => !used.has(tile.id));
    refill(state, seat);
    game.scores[game.players[seat]] += review.points;
    finishTurn(game, state, {
      seat, kind: 'play', points: review.points, words: review.words,
      cells: review.placements.map(({ cell }) => cell),
    });
    return null;
  }
  if (state.review) return 'Menunggu DM menilai kata yang diajukan.';
  if (game.players[seat] !== playerId) return 'Belum giliranmu.';
  let turn: Turn = { seat, kind: 'pass', points: 0, words: [], cells: [] };
  if (action.type === 'rangkai:play') {
    if (action.boardSize !== boardSize) return 'Papan sudah diperbesar. Muat ulang halaman untuk mengajukan kata.';
    const placements = readPlacements(action.placements);
    if (!placements) return 'Penempatan huruf tidak valid.';
    const scored = evaluateMove(state.board, rack, placements);
    if ('error' in scored) return scored.error;
    state.review = { placements, words: scored.words.map(word => word.word), points: scored.points };
    delete state.rejected;
    state.version++;
    return null;
  } else if (action.type === 'rangkai:exchange') {
    const ids = action.tileIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > rack.length || !ids.every(id => Number.isSafeInteger(id)))
      return 'Pilih huruf yang ingin ditukar.';
    const selected = new Set(ids);
    const returned = rack.filter(tile => selected.has(tile.id));
    if (returned.length !== ids.length) return 'Huruf yang dipilih tidak ada di rak.';
    if (state.bag.length < returned.length) return 'Huruf di kantong tidak cukup untuk ditukar.';
    const incoming = state.bag.splice(state.bag.length - returned.length, returned.length);
    state.racks[seat] = [...rack.filter(tile => !selected.has(tile.id)), ...incoming];
    state.bag.push(...returned);
    shuffle(state.bag, random);
    turn.kind = 'exchange';
  } else if (action.type !== 'rangkai:pass') {
    return 'Aksi Rangkai Kata tidak tersedia.';
  }

  finishTurn(game, state, turn);
  return null;
}
