/// <reference path="./majiang-core.d.ts" />
import { randomInt } from 'node:crypto';
import Majiang, { type Message, type Reply } from '@kobalab/majiang-core';

type MoveKind = 'discard' | 'riichi' | 'chi' | 'pon' | 'kan' | 'ron' | 'tsumo' | 'abort' | 'pass' | 'next';
type Move = { id: string; kind: MoveKind; tiles: string[]; reply: Reply };
type Prompt = { id: string; kind: MoveKind; tiles: string[] };
type Tile = { tile: string; drawn: boolean; discard: string | null; riichi: string | null };
type RiverTile = { tile: string; riichi: boolean; taken: boolean };
type Seat = {
  playerId: string;
  wind: number;
  points: number;
  count: number;
  rank?: number;
  riichi: boolean;
  discards: RiverTile[];
  melds: string[][];
};
type Result = {
  kind: 'ron' | 'tsumo' | 'draw';
  reason?: string;
  winner?: string;
  from?: string;
  tiles?: string[];
  melds?: string[][];
  han?: number;
  fu?: number;
  yakuman?: number;
  points?: number;
  yaku?: { name: string; fanshu: number | string }[];
  ura?: string[];
  adjustments: { playerId: string; points: number }[];
};
export type MahjongView = {
  stage: 'lobby' | 'turn' | 'claim' | 'result' | 'finished';
  step: number;
  seats: Seat[];
  hand: Tile[];
  moves: Prompt[];
  turn?: string;
  event?: { tile: string; playerId: string; kind: 'discard' | 'kan' };
  waiting: boolean;
  deadline: number;
  remaining: number;
  dora: string[];
  round: number;
  wind: number;
  honba: number;
  sticks: number;
  result?: Result;
};
export type MahjongState = {
  dealer: number;
  walls: string[][];
  history: Reply[][];
  pending: (Reply | null)[];
  deadline: number;
};
type Table = {
  players: string[];
  scores: Record<string, number>;
  phase: 'waiting' | 'open' | 'finished';
  result: string;
  round: number;
  declaration?: number;
  mahjong?: MahjongState | MahjongView;
};

const rules = Majiang.rule({ '場数': 1, '延長戦方式': 0 });
const claimMs = 15_000;
const winds = ['m', 'p', 's', 'z'];
const sessions = new WeakMap<MahjongState, Match>();

function drawWall() {
  const tiles = winds.flatMap(suit => Array.from({ length: suit === 'z' ? 7 : 9 }, (_, index) =>
    Array.from({ length: 4 }, (_, copy) => suit + (suit !== 'z' && index === 4 && copy === 0 ? 0 : index + 1)),
  ).flat());
  for (let index = tiles.length - 1; index > 0; index--) {
    const pick = randomInt(index + 1);
    [tiles[index], tiles[pick]] = [tiles[pick], tiles[index]];
  }
  return tiles;
}

class Wall extends Majiang.Shan {
  constructor(tiles: string[]) {
    super(rules);
    this._pai = [...tiles];
    this._baopai = [tiles[4]];
    this._fubaopai = [tiles[9]];
  }
}

function meldTiles(meld: string) {
  return (meld.match(/\d/g) ?? []).map(number => meld[0] + number);
}

function handTiles(hand: string) {
  return Array.from(hand.split(',')[0].matchAll(/([mpsz])(\d+)/g)).flatMap(([, suit, digits]) =>
    Array.from(digits, digit => suit + digit),
  );
}

function move(kind: MoveKind, value = '', tiles: string[] = [], reply: Reply = {}): Move {
  return { kind, id: value ? `${kind}:${value}` : kind, tiles, reply };
}

class Match extends Majiang.Game {
  private wallIndex = 0;
  private inbox: Message;
  private latestDiscard: Message['dapai'];
  private readonly persisted: MahjongState;
  options: Move[][] = [];

  constructor(state: MahjongState) {
    const inbox: Message = {};
    super(Array.from({ length: 4 }, () => ({
      action(message: Message) {
        for (const key of Object.keys(inbox) as (keyof Message)[]) delete inbox[key];
        Object.assign(inbox, message);
      },
    })), undefined, rules, 'Meja Petualang');
    this.inbox = inbox;
    this.persisted = state;
    this._sync = true;
    this.kaiju(state.dealer);
    this.advance([]);
    for (const replies of state.history) this.advance(replies);
    this.refresh();
  }

  override qipai() {
    this.latestDiscard = undefined;
    const index = this.wallIndex++;
    const tiles = this.persisted.walls[index] ??= drawWall();
    super.qipai(new Wall(tiles));
  }

  advance(replies: Reply[]) {
    for (let id = 0; id < 4; id++) this.reply(id, replies[id] ?? {});
    this.next();
    if (this.inbox.dapai) this.latestDiscard = this.inbox.dapai;
    if (this.inbox.fulou) this.latestDiscard = undefined;
    while (this._status === 'qipai') {
      for (let id = 0; id < 4; id++) this.reply(id, {});
      this.next();
    }
  }

  private refresh() {
    this.options = this.model.player_id.map((_, seat) => this.movesForSeat(seat));
  }

  step(replies: Reply[]) {
    this.advance(replies);
    this.refresh();
    while ((this.isClaim || this.isTurn) && this.options.every(list => !list.length)) {
      // Record automatic replies so replay preserves furiten and claim priority.
      this.persisted.history.push([]);
      this.advance([]);
      this.refresh();
    }
  }

  get isClaim() { return this._status === 'dapai' || this._status === 'gang'; }
  get isTurn() { return ['zimo', 'gangzimo', 'fulou'].includes(this._status); }
  get isResult() { return this._status === 'hule' || this._status === 'pingju'; }
  get finished() { return this._status === 'jieju'; }

  private movesForSeat(seat: number): Move[] {
    const { lunban } = this.model;
    if (this.isResult) return [move('next')];
    if (this.isTurn && seat === lunban) {
      const discards = this.get_dapai() ?? [];
      const moves = discards.map(tile => move('discard', tile, [tile.slice(0, 2)], { dapai: tile }));
      if (this._status === 'fulou') return moves;
      return [
        ...moves,
        ...discards.filter(tile => this.allow_lizhi(tile)).map(tile =>
          move('riichi', tile, [tile.slice(0, 2)], { dapai: tile + '*' }),
        ),
        ...(this.get_gang_mianzi() ?? []).map(meld => move('kan', meld, meldTiles(meld), { gang: meld })),
        ...(this.allow_hule() ? [move('tsumo', '', [], { hule: true })] : []),
        ...(this.allow_pingju() ? [move('abort', '', [], { daopai: true })] : []),
      ];
    }
    if (!this.isClaim || seat === lunban) return [];
    if (this._status === 'gang' && !this.inbox.gang?.m.match(/[+=-]\d$/)) return [];
    const win = this.allow_hule(seat) ? [move('ron', '', [], { hule: true })] : [];
    if (this._status === 'gang') return win;
    return [
      ...win,
      ...(this.get_peng_mianzi(seat) ?? []).map(meld => move('pon', meld, meldTiles(meld), { fulou: meld })),
      ...(this.get_gang_mianzi(seat) ?? []).map(meld => move('kan', meld, meldTiles(meld), { fulou: meld })),
      ...(this.get_chi_mianzi(seat) ?? []).map(meld => move('chi', meld, meldTiles(meld), { fulou: meld })),
    ];
  }

  view(players: string[], playerId: string): Omit<MahjongView, 'step' | 'deadline'> {
    const { model, options } = this;
    const seat = model.player_id.indexOf(players.indexOf(playerId));
    const pending = seat >= 0 && !!this.persisted.pending[seat];
    const available = seat < 0 || pending ? [] : options[seat];
    const hand = model.shoupai[seat];
    const ownTiles = hand ? handTiles(hand.toString()) : [];
    const tileOptions = (kind: MoveKind) => new Map(available.filter(option => option.kind === kind)
      .map(option => [option.id.slice(kind.length + 1), option.id]));
    const discard = tileOptions('discard');
    const riichi = tileOptions('riichi');
    const hule = this.inbox.hule;
    const draw = this.inbox.pingju;
    const fenpei = hule?.fenpei ?? draw?.fenpei;
    const adjustments = model.player_id.map((id, wind) => ({ playerId: players[id], points: fenpei?.[wind] ?? 0 }));
    const river = this.latestDiscard;
    const kan = this.inbox.gang;
    return {
      stage: this.finished ? 'finished' : this.isResult ? 'result' : this.isClaim ? 'claim' : 'turn',
      turn: players[model.player_id[model.lunban]],
      seats: model.player_id.map((id, wind) => {
        const concealed = model.shoupai[wind];
        return {
          playerId: players[id], wind, rank: this.inbox.jieju?.rank[id], riichi: concealed.lizhi, points: model.defen[id],
          count: handTiles(concealed.toString()).length, melds: concealed._fulou.map(meldTiles),
          discards: model.he[wind]._pai.map(tile => ({ tile: tile.slice(0, 2), riichi: tile.includes('*'), taken: /[+=-]$/.test(tile) })),
        };
      }),
      hand: ownTiles.map((tile, index) => {
        const drawn = index === ownTiles.length - 1 && hand._zimo === tile;
        const key = tile + (drawn ? '_' : '');
        return { tile, drawn, discard: discard.get(key) ?? null, riichi: riichi.get(key) ?? null };
      }),
      moves: [
        ...available.filter(option => !['discard', 'riichi'].includes(option.kind)).map(({ id, kind, tiles }) => ({ id, kind, tiles })),
        ...(this.isClaim && available.length ? [move('pass')] : []),
      ].map(({ id, kind, tiles }) => ({ id, kind, tiles })),
      ...(kan ? { event: { tile: kan.m[0] + kan.m.at(-1), playerId: players[model.player_id[kan.l]], kind: 'kan' } }
        : river ? { event: { tile: river.p.slice(0, 2), playerId: players[model.player_id[river.l]], kind: 'discard' } } : {}),
      waiting: pending,
      remaining: model.shan.paishu, dora: model.shan.baopai, round: model.jushu, wind: model.zhuangfeng,
      honba: model.changbang, sticks: model.lizhibang,
      ...(hule ? { result: {
        kind: hule.baojia === null ? 'tsumo' : 'ron',
        winner: players[model.player_id[hule.l]],
        from: hule.baojia === null ? undefined : players[model.player_id[hule.baojia]],
        tiles: handTiles(hule.shoupai), melds: hule.shoupai.split(',').slice(1).filter(Boolean).map(meldTiles),
        han: hule.fanshu, fu: hule.fu, yakuman: hule.damanguan, points: hule.defen,
        yaku: hule.hupai, ura: hule.fubaopai ?? [], adjustments,
      } } : draw ? { result: { kind: 'draw', reason: draw.name, adjustments } } : {}),
    };
  }
}

const stateFor = (game: Table) => game.mahjong && 'history' in game.mahjong ? game.mahjong : undefined;

function matchFor(state: MahjongState) {
  let match = sessions.get(state);
  if (!match) {
    match = new Match(state);
    sessions.set(state, match);
  }
  return match;
}

function advance(game: Table, state: MahjongState, replies: Reply[], now: number) {
  const match = matchFor(state);
  state.history.push(replies);
  match.step(replies);
  state.pending = [null, null, null, null];
  state.deadline = match.isClaim ? now + claimMs : 0;
  if (match.finished) {
    game.phase = 'finished';
    game.result = match.view(game.players, '').seats.find(seat => seat.rank === 1)?.playerId ?? '';
  }
  game.scores = Object.fromEntries(game.players.map((id, index) => [id, match.model.defen[index]]));
}

export function mahjongView(game: Table, playerId: string): MahjongView {
  const state = stateFor(game);
  if (!state) return {
    stage: 'lobby', step: 0, seats: [], hand: [], moves: [], waiting: false,
    deadline: 0, remaining: 0, dora: [], round: 0, wind: 0, honba: 0, sticks: 0,
  };
  return { ...matchFor(state).view(game.players, playerId), step: state.history.length, deadline: state.deadline };
}

export function mahjongDeadline(game: Table) {
  return stateFor(game)?.deadline ?? 0;
}

function claimReplies(state: MahjongState) {
  const replies: Reply[] = [];
  matchFor(state).model.player_id.forEach((id, seat) => { replies[id] = state.pending[seat] ?? {}; });
  return replies;
}

export function expireMahjongClaim(game: Table, now = Date.now()) {
  const state = stateFor(game);
  if (!state?.deadline || state.deadline > now) return false;
  advance(game, state, claimReplies(state), now);
  return true;
}

export function resetMahjong(game: Table) {
  delete game.mahjong;
  delete game.declaration;
  game.players = [];
  game.scores = {};
  game.result = '';
  game.phase = 'waiting';
}

export function mahjongAction(game: Table, playerId: string, dm: boolean, action: Record<string, unknown>, now = Date.now()): string | null {
  if (action.round !== game.round) return 'Ronde sudah berganti.';
  const state = stateFor(game);
  if (action.type === 'mahjong:reset') {
    if (!dm) return 'Hanya DM yang bisa kembali ke lobby.';
    resetMahjong(game);
    return null;
  }
  if (action.type === 'mahjong:start') {
    if (!dm || state) return 'DM bisa mulai dari lobby.';
    const players: unknown = action.players;
    if (!Array.isArray(players) || players.length !== 4 || new Set(players).size !== 4 ||
      players.some(id => typeof id !== 'string' || !id)) return 'Pilih tepat empat pemain yang berbeda.';
    const next: MahjongState = { dealer: randomInt(4), walls: [], history: [], pending: [null, null, null, null], deadline: 0 };
    const match = matchFor(next);
    game.mahjong = next;
    game.players = [...players];
    game.scores = Object.fromEntries(game.players.map((id, index) => [id, match.model.defen[index]]));
    game.round++;
    game.phase = 'open';
    game.result = '';
    game.declaration = (game.declaration ?? 0) + 1;
    return null;
  }
  if (action.type !== 'mahjong:move' || !state || action.step !== state.history.length || game.phase !== 'open')
    return 'Meja sudah berubah. Coba lagi dari tampilan terbaru.';

  const match = matchFor(state);
  const seat = match.model.player_id.indexOf(game.players.indexOf(playerId));
  if (seat < 0) {
    if (dm && match.isResult && action.move === 'next') {
      advance(game, state, [], now);
      return null;
    }
    return 'Hanya pemain yang duduk boleh bertindak.';
  }
  const choices = match.options[seat];
  if (match.isClaim && (state.deadline <= now || state.pending[seat])) return 'Kesempatan klaim sudah lewat.';
  const selected = choices.find(option => option.id === action.move);
  if (!selected && !(match.isClaim && choices.length && action.move === 'pass')) return 'Aksi ini belum tersedia.';
  if (match.isClaim) {
    state.pending[seat] = selected?.reply ?? {};
    if (match.options.some((options, index) => options.length && !state.pending[index])) return null;
    advance(game, state, claimReplies(state), now);
  } else {
    const replies: Reply[] = [];
    replies[match.model.player_id[seat]] = selected?.reply ?? {};
    advance(game, state, replies, now);
  }
  return null;
}
