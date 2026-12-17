import type { Character, Currency } from './characters.js';
import type { Game } from './minigames.js';

export const rouletteOrder = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
export const ROULETTE_SPIN_MS = 10000;
export const BLACKJACK_FLIP_MS = 650;
export type CasinoCardCue = { seat: number; hand: number; index: number; at: number; flipAt?: number };
export type CasinoCardMotion = { kind: 'deal' | 'draw' | 'split' | 'reveal'; startedAt: number; endsAt: number; cards: CasinoCardCue[]; complete?: boolean };
const reds = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
export const rouletteColor = (n: number) => n === 0 ? 'green' : reds.has(n) ? 'red' : 'black';
export type CasinoCard = { rank: number; suit: number };
export type CasinoHand = { cards: CasinoCard[]; bet: number; done: boolean; split?: boolean; result?: string; payout?: number };
export type CasinoSeat = { playerId: string; characterId: string; characterName: string; bets: { key: string; amount: number }[]; hands: CasinoHand[]; wager: number; escrow: number; payout: number };
export type CasinoState = {
  seats: (CasinoSeat | null)[];
  status: 'lobby' | 'betting' | 'spinning' | 'dealing' | 'players' | 'dealer' | 'revealing' | 'settled';
  round: number; turn: number; hand: number; turnVersion: number;
  dealer: CasinoCard[]; shoe: CasinoCard[]; seen: string[];
  spin?: { number: number; startedAt: number; endsAt: number };
  cardMotion?: CasinoCardMotion; dealerNextAt?: number;
  history: number[]; note: string;
};
export type CasinoView = Omit<CasinoState, 'shoe' | 'seen' | 'dealer'> & { dealer: (CasinoCard | null)[]; serverNow: number };
export type CasinoRoom = { characters?: Character[]; members: Record<string, { name: string; dm?: boolean }> };
export const isCasino = (kind: string | undefined) => kind === 'roulette' || kind === 'blackjack';
export const newCasino = (): CasinoState => ({ seats: [null,null,null,null], status: 'lobby', round: 0, turn: -1, hand: 0, turnVersion: 0, dealer: [], shoe: [], seen: [], history: [], note: '' });
const stateOf = (g: Game) => g.casino as CasinoState;
const emptyWallet = (): Currency => ({ cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 });
const owner = (room: CasinoRoom, s: CasinoSeat) => room.characters?.find(c => c.id === s.characterId);
const safe = (n: number) => Number.isSafeInteger(n) && n >= 0;
const amountOK = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && n <= 1000000;

// Only GP is staked. A half-GP blackjack return is paid as 5 SP, without
// exchanging the character's other coins or maintaining a separate casino wallet.
function money(c: Character, gp: number, sp = 0) {
  const wallet = c.currency ?? emptyWallet();
  const next = { ...wallet, gp: wallet.gp + gp, sp: wallet.sp + sp };
  if (!safe(next.gp) || !safe(next.sp)) throw new Error('Gold tidak cukup atau kantong melewati batas angka aman.');
  c.currency = next;
  c.revision++;
}
function credit(c: Character, gp: number) { money(c, Math.floor(gp), gp % 1 ? 5 : 0); }
function available(room: CasinoRoom, s: CasinoSeat, amount: number) {
  const c = owner(room, s);
  if (!c || (c.currency?.gp ?? 0) < amount) return false;
  // Leave room for the largest possible return. Edits to an escrowed wallet
  // are also blocked by the character endpoint until settlement or refund.
  return c.currency!.gp < Number.MAX_SAFE_INTEGER - 2000000000 && c.currency!.sp < Number.MAX_SAFE_INTEGER - 1000;
}
export function casinoHasStake(game: Game, characterId?: string) {
  return isCasino(game.kind) && !!stateOf(game)?.seats.some(s => s && s.escrow > 0 && (!characterId || s.characterId === characterId));
}
export function cancelCasino(game: Game, characters: Character[]) {
  const t = stateOf(game);
  if (!t) return;
  for (const s of t.seats) if (s?.escrow) {
    const c = characters.find(c => c.id === s.characterId);
    if (c) credit(c, s.escrow);
    s.escrow = 0; s.payout = s.wager; s.bets = []; s.hands = [];
  }
  t.status = 'settled'; t.note = 'Round cancelled · wagers returned'; t.turn = -1;
  delete t.spin; delete t.cardMotion; delete t.dealerNextAt; t.shoe = []; t.dealer = []; t.turnVersion++;
  game.phase = 'finished';
}
export function casinoView(game: Game, now = Date.now()): CasinoView {
  const t = stateOf(game) ?? newCasino();
  const { shoe: _shoe, seen: _seen, dealer, ...view } = t;
  const revealed = t.status === 'revealing' || t.status === 'settled';
  return { ...view, dealer: dealer.map((c, i) => i === 1 && !revealed ? null : c), serverNow: now };
}
export function rouletteReturn(key: string, n: number): number {
  if (/^n:(?:[0-9]|[12][0-9]|3[0-6])$/.test(key)) return Number(key.slice(2)) === n ? 36 : 0;
  if (n === 0) return 0;
  if (key === 'red' || key === 'black') return rouletteColor(n) === key ? 2 : 0;
  if (key === 'even') return n % 2 === 0 ? 2 : 0;
  if (key === 'odd') return n % 2 === 1 ? 2 : 0;
  if (key === 'low') return n <= 18 ? 2 : 0;
  if (key === 'high') return n >= 19 ? 2 : 0;
  if (/^d:[123]$/.test(key)) return Math.ceil(n / 12) === Number(key.slice(2)) ? 3 : 0;
  if (/^c:[123]$/.test(key)) return (n - 1) % 3 + 1 === Number(key.slice(2)) ? 3 : 0;
  return 0;
}
const validBet = (key: unknown): key is string => typeof key === 'string' && (/^n:(?:[0-9]|[12][0-9]|3[0-6])$/.test(key) || /^(red|black|even|odd|low|high|[dc]:[123])$/.test(key));
export function handValue(cards: CasinoCard[]) {
  let total = cards.reduce((sum, c) => sum + (c.rank === 1 ? 11 : Math.min(c.rank, 10)), 0);
  let aces = cards.filter(c => c.rank === 1).length;
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}
const natural = (h: CasinoHand) => !h.split && h.cards.length === 2 && handValue(h.cards).total === 21;
function shoe(random: (max: number) => number) {
  const cards: CasinoCard[] = [];
  for (let deck = 0; deck < 6; deck++) for (let suit = 0; suit < 4; suit++) for (let rank = 1; rank <= 13; rank++) cards.push({ rank, suit });
  for (let i = cards.length - 1; i > 0; i--) { const j = random(i + 1); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return cards;
}
const draw = (t: CasinoState) => t.shoe.pop()!;
function nextHand(t: CasinoState) {
  for (let i = 0; i < 4; i++) for (let h = 0; h < (t.seats[i]?.hands.length ?? 0); h++) {
    if (!t.seats[i]!.hands[h].done) { t.turn = i; t.hand = h; t.turnVersion++; return; }
  }
  t.status = 'dealer'; t.turn = -1; t.turnVersion++;
}
function cardMotion(t: CasinoState, kind: CasinoCardMotion['kind'], cards: CasinoCardCue[], now: number) {
  t.cardMotion = { kind, cards, startedAt: now, endsAt: now + Math.max(...cards.map(c => (c.flipAt ?? c.at) + BLACKJACK_FLIP_MS)) + 150 };
}
function revealDealer(t: CasinoState, now: number) {
  t.status = 'revealing'; t.turn = -1;
  cardMotion(t, 'reveal', [{ seat: -1, hand: 0, index: 1, at: 0, flipAt: 650 }], now);
  t.dealerNextAt = t.cardMotion!.endsAt + 350;
}
function settleBlackjack(game: Game, room: CasinoRoom) {
  const t = stateOf(game), dealer = handValue(t.dealer).total;
  const dealerNatural = t.dealer.length === 2 && dealer === 21;
  for (const s of t.seats) if (s && s.escrow > 0) {
    let payout = 0;
    for (const h of s.hands) {
      const value = handValue(h.cards).total;
      if (value > 21) { h.result = 'Bust'; h.payout = 0; }
      else if (natural(h) && !dealerNatural) { h.result = 'Blackjack'; h.payout = h.bet * 2.5; }
      else if (dealerNatural && !natural(h)) { h.result = 'Dealer blackjack'; h.payout = 0; }
      else if (dealer > 21 || value > dealer) { h.result = 'Win'; h.payout = h.bet * 2; }
      else if (value === dealer) { h.result = 'Push'; h.payout = h.bet; }
      else { h.result = 'Lose'; h.payout = 0; }
      payout += h.payout;
    }
    const c = owner(room, s); if (c && payout > 0) credit(c, payout);
    s.payout = payout; s.escrow = 0;
  }
  t.shoe = []; t.status = 'settled'; t.note = 'Round complete'; delete t.dealerNextAt; game.phase = 'finished';
}
export function tickCasino(game: Game, room: CasinoRoom, now = Date.now()) {
  const t = stateOf(game);
  if (game.kind === 'blackjack' && t) {
    let changed = false;
    if (t.cardMotion && !t.cardMotion.complete && now >= t.cardMotion.endsAt) { t.cardMotion.complete = true; changed = true; }
    if (t.status === 'dealing' && t.cardMotion?.complete) {
      if (handValue(t.dealer).total === 21) revealDealer(t, now);
      else { t.status = 'players'; nextHand(t); }
      return true;
    }
    if (t.status === 'revealing' && t.dealerNextAt !== undefined && now >= t.dealerNextAt) {
      const needsDraw = t.seats.some(s => s?.hands.some(h => handValue(h.cards).total <= 21 && !natural(h)));
      if (needsDraw && handValue(t.dealer).total < 17) {
        t.dealer.push(draw(t));
        cardMotion(t, 'draw', [{ seat: -1, hand: 0, index: t.dealer.length - 1, at: 0, flipAt: 350 }], now);
        t.dealerNextAt = t.cardMotion!.endsAt + 350;
      } else settleBlackjack(game, room);
      return true;
    }
    return changed;
  }
  if (game.kind !== 'roulette' || !t || t.status !== 'spinning' || !t.spin || now < t.spin.endsAt) return false;
  for (const s of t.seats) if (s && s.escrow > 0) {
    const payout = s.bets.reduce((sum, bet) => sum + bet.amount * rouletteReturn(bet.key, t.spin!.number), 0);
    const c = owner(room, s); if (c && payout > 0) credit(c, payout);
    s.payout = payout; s.escrow = 0;
  }
  t.history = [t.spin.number, ...t.history].slice(0, 12);
  t.status = 'settled'; t.note = `${t.spin.number} · ${rouletteColor(t.spin.number)}`; game.phase = 'finished';
  return true;
}

export function casinoAction(game: Game, room: CasinoRoom, playerId: string, dm: boolean, action: Record<string, unknown>, random: (max: number) => number, now = Date.now()): string | null {
  if (!isCasino(game.kind)) return 'Meja kasino tidak tersedia.';
  const t = (game.casino ??= newCasino()) as CasinoState;
  const { type, requestId } = action;
  if (typeof requestId !== 'string' || requestId.length < 8 || requestId.length > 100) return 'Permintaan meja tidak valid.';
  const receipt = JSON.stringify([playerId, requestId]);
  if (t.seen.includes(receipt)) return null;
  if (action.round !== t.round) return 'Ronde sudah berganti. Gunakan data meja terbaru.';
  const seatIndex = t.seats.findIndex(s => s?.playerId === playerId);
  const s = t.seats[seatIndex];
  const editable = ['lobby','betting','settled'].includes(t.status);
  if (type === 'casino:seat') {
    if (dm) return 'DM bertugas sebagai dealer.';
    if (!editable) return 'Tunggu ronde selesai sebelum duduk.';
    const index = action.seat;
    if (!Number.isInteger(index) || (index as number) < 0 || (index as number) > 3 || t.seats[index as number] || seatIndex !== -1) return 'Kursi sudah terisi atau kamu sudah duduk.';
    const c = room.characters?.find(c => c.id === action.characterId && c.ownerId === playerId);
    if (!c) return 'Pilih karakter milikmu untuk memakai gold di kantongnya.';
    if (t.seats.some(s => s?.characterId === c.id)) return 'Karakter ini sudah duduk di meja.';
    const member = room.members[c.ownerId];
    if (member?.dm || /^dm\d*$/i.test(member?.name.trim() ?? '')) return 'Karakter DM tidak bisa duduk sebagai pemain.';
    t.seats[index as number] = { playerId, characterId: c.id, characterName: c.build.name || 'Character', bets: [], hands: [], wager: 0, escrow: 0, payout: 0 };
  } else if (type === 'casino:leave' || type === 'casino:kick') {
    const index = type === 'casino:kick' && dm ? action.seat : seatIndex;
    if (type === 'casino:kick' && !dm) return 'Hanya DM boleh mengosongkan kursi.';
    if (!editable || !Number.isInteger(index) || !t.seats[index as number]) return 'Tunggu ronde selesai sebelum mengosongkan kursi.';
    const leaving = t.seats[index as number]!;
    const c = owner(room, leaving); if (c && leaving.escrow > 0) credit(c, leaving.escrow);
    t.seats[index as number] = null;
  } else if (type === 'casino:open') {
    if (!dm) return 'Hanya DM boleh membuka taruhan.';
    if (!['lobby','settled'].includes(t.status)) return 'Selesaikan atau batalkan ronde sebelumnya.';
    t.round++; game.round = t.round; t.status = 'betting'; t.dealer = []; t.shoe = []; t.turn = -1; t.hand = 0; t.note = ''; delete t.spin; delete t.cardMotion; delete t.dealerNextAt;
    for (const seat of t.seats) if (seat) { seat.bets = []; seat.hands = []; seat.wager = 0; seat.escrow = 0; seat.payout = 0; }
    game.phase = 'open';
  } else if (type === 'casino:bet') {
    if (dm || !s || t.status !== 'betting') return 'Taruhan hanya terbuka untuk pemain yang duduk.';
    if (!amountOK(action.amount)) return 'Taruhan harus 1–1.000.000 GP dalam bilangan bulat.';
    if (game.kind === 'roulette' && !validBet(action.key)) return 'Pilih kotak taruhan yang valid.';
    if (owner(room, s)?.ownerId !== playerId || !available(room, s, action.amount) || s.wager + action.amount > 1000000) return 'Gold di kantong tidak cukup atau batas taruhan tercapai.';
    money(owner(room, s)!, -action.amount);
    if (game.kind === 'roulette') {
      const key = action.key as string, existing = s.bets.find(b => b.key === key);
      if (existing) existing.amount += action.amount; else s.bets.push({ key, amount: action.amount });
    }
    s.wager += action.amount; s.escrow += action.amount;
  } else if (type === 'casino:clear') {
    if (dm || !s || t.status !== 'betting') return 'Taruhan sudah ditutup.';
    const c = owner(room, s); if (c && s.escrow > 0) credit(c, s.escrow);
    s.bets = []; s.wager = 0; s.escrow = 0;
  } else if (type === 'casino:spin') {
    if (!dm || game.kind !== 'roulette' || t.status !== 'betting') return 'Hanya dealer boleh memutar roda saat taruhan dibuka.';
    if (!t.seats.some(s => s && s.escrow > 0)) return 'Belum ada taruhan di meja.';
    t.status = 'spinning'; t.spin = { number: random(37), startedAt: now, endsAt: now + ROULETTE_SPIN_MS };
  } else if (type === 'casino:deal') {
    if (!dm || game.kind !== 'blackjack' || t.status !== 'betting') return 'Hanya dealer boleh membagikan kartu saat taruhan dibuka.';
    if (!t.seats.some(s => s && s.escrow > 0)) return 'Belum ada taruhan di meja.';
    t.shoe = shoe(random); t.dealer = [];
    for (const seat of t.seats) if (seat?.escrow) seat.hands = [{ cards: [], bet: seat.wager, done: false }];
    const cues: CasinoCardCue[] = [];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < t.seats.length; i++) if (t.seats[i]?.hands.length) {
        t.seats[i]!.hands[0].cards.push(draw(t));
        const at = cues.length * 180;
        cues.push({ seat: i, hand: 0, index: pass, at, flipAt: at + 320 });
      }
      t.dealer.push(draw(t));
      const at = cues.length * 180;
      cues.push({ seat: -1, hand: 0, index: pass, at, ...(pass === 0 ? { flipAt: at + 320 } : {}) });
    }
    for (const seat of t.seats) if (seat?.hands.length && natural(seat.hands[0])) seat.hands[0].done = true;
    t.status = 'dealing'; t.turn = -1; cardMotion(t, 'deal', cues, now);
  } else if (['casino:hit','casino:stand','casino:double','casino:split'].includes(String(type))) {
    if (game.kind !== 'blackjack' || t.status !== 'players' || t.turn !== seatIndex || !s || owner(room, s)?.ownerId !== playerId || dm) return 'Belum giliranmu.';
    if (action.turnVersion !== t.turnVersion) return 'Giliran berubah. Gunakan kartu terbaru.';
    if (t.cardMotion && !t.cardMotion.complete) return 'Tunggu kartu selesai dibuka.';
    const h = s.hands[t.hand];
    if (!h || h.done) return 'Tangan ini sudah selesai.';
    if (type === 'casino:stand') h.done = true;
    if (type === 'casino:hit') {
      h.cards.push(draw(t)); if (handValue(h.cards).total >= 21) h.done = true;
      cardMotion(t, 'draw', [{ seat: seatIndex, hand: t.hand, index: h.cards.length - 1, at: 0, flipAt: 350 }], now);
    }
    if (type === 'casino:double' || type === 'casino:split') {
      if (h.cards.length !== 2 || !available(room, s, h.bet) || s.wager + h.bet > 1000000) return 'Gold tidak cukup atau aksi hanya untuk dua kartu pertama.';
      if (type === 'casino:split' && (s.hands.length >= 4 || h.cards[0].rank !== h.cards[1].rank)) return 'Split perlu sepasang kartu yang sama; maksimal empat tangan.';
      money(owner(room, s)!, -h.bet); s.wager += h.bet; s.escrow += h.bet;
      if (type === 'casino:double') {
        h.bet *= 2; h.cards.push(draw(t)); h.done = true;
        cardMotion(t, 'draw', [{ seat: seatIndex, hand: t.hand, index: h.cards.length - 1, at: 0, flipAt: 350 }], now);
      }
      else {
        const second: CasinoHand = { cards: [h.cards.pop()!, draw(t)], bet: h.bet, done: false, split: true };
        h.cards.push(draw(t)); h.split = true;
        h.done = h.cards[0].rank === 1 || handValue(h.cards).total === 21;
        second.done = second.cards[0].rank === 1 || handValue(second.cards).total === 21;
        s.hands.splice(t.hand + 1, 0, second);
        cardMotion(t, 'split', [{ seat: seatIndex, hand: t.hand, index: 1, at: 0, flipAt: 350 }, { seat: seatIndex, hand: t.hand + 1, index: 1, at: 180, flipAt: 530 }], now);
      }
    }
    nextHand(t);
  } else if (type === 'casino:force-stand') {
    if (!dm || t.status !== 'players' || action.turnVersion !== t.turnVersion || (t.cardMotion && !t.cardMotion.complete)) return 'Tidak ada giliran aktif yang bisa dilewati.';
    t.seats[t.turn]!.hands[t.hand].done = true; nextHand(t);
  } else if (type === 'casino:dealer') {
    if (!dm || game.kind !== 'blackjack' || t.status !== 'dealer') return 'Tunggu semua pemain menyelesaikan gilirannya.';
    if (t.cardMotion && !t.cardMotion.complete) return 'Tunggu kartu selesai dibuka.';
    revealDealer(t, now);
  } else if (type === 'casino:cancel') {
    if (!dm || !['betting','spinning','dealing','players','dealer','revealing'].includes(t.status)) return 'Tidak ada ronde aktif untuk dibatalkan.';
    cancelCasino(game, room.characters ?? []);
  } else return 'Aksi kasino tidak tersedia.';
  t.seen = [...t.seen.slice(-199), receipt];
  game.players = t.seats.flatMap(s => s ? [s.playerId] : []);
  return null;
}
