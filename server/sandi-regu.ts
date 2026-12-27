export type TeamColor = 'red' | 'blue';
type CardColor = TeamColor | 'neutral';
type Role = 'guide' | 'guesser';
type Card = { word: string; color: CardColor; revealed: boolean };
type Clue = { word: string; count: number; remaining: number };
type LogEntry = { playerId: string; team: TeamColor; word?: string; revealed?: CardColor };

export type SandiState = {
  cards: Card[];
  active: TeamColor;
  clue: Clue | null;
  version: number;
  history: LogEntry[];
  winner: TeamColor | null;
};

export type SandiView = {
  cards: { word: string; revealed: CardColor | null; ownTarget?: true }[];
  teams: { color: TeamColor; guide: string; guesser: string; found: number }[];
  active: TeamColor;
  goal: number;
  you: { team: TeamColor; role: Role } | null;
  clue: Clue | null;
  version: number;
  history: LogEntry[];
  winner: TeamColor | null;
};

type Table = {
  players: string[];
  scores: Record<string, number>;
  round: number;
  phase: 'waiting' | 'open' | 'finished';
  result: string;
  declaration?: number;
  sandiRegu?: SandiState | SandiView;
};

const colors = ['red', 'blue'] as const;
const targetCount = 6;
const cardCount = 24;

const words = [
  'GARAM', 'BURUNG', 'TUNAS', 'PADANG', 'AWAN', 'LENTERA', 'BAHARI', 'KENDI',
  'GUA', 'SAWAH', 'ARANG', 'BADAI', 'PETA', 'BENANG', 'JEMBATAN', 'BINTANG',
  'OMBAK', 'KEMBANG', 'JEJAK', 'NASKAH', 'PADI', 'CINCIN', 'KABUT', 'BAMBU',
  'KAPAS', 'LUMUT', 'BARA', 'KARANG', 'LILIN', 'PERAHU', 'MERCUSUAR', 'TIRAI',
  'TANDUK', 'PANCURAN', 'PINTU', 'ARCA', 'TEBING', 'LIMAU', 'CANGKIR', 'KUNCI',
  'CERMIN', 'TERAS', 'PASIR', 'RANTING', 'GENTING', 'GERABAH', 'JAMBU', 'KACA',
  'GULUNGAN', 'KANTONG', 'LAPANGAN', 'SUMUR', 'TANGGA', 'PAYUNG', 'JERAMI', 'EMBUN',
  'PANGGUNG', 'GENDANG', 'KELAPA', 'KAPUR', 'SEPATU', 'KEMUDI', 'MANGKUK', 'KOLAM',
  'SERULING', 'KAIL', 'MANGGA', 'KOBARAN', 'BULAN', 'ROTAN', 'RUSA', 'CAPUNG',
  'DANAU', 'TALI', 'BISIKAN', 'LAPISAN', 'MOSAIK', 'TEROWONGAN', 'PENDULUM', 'KELIR',
  'PERISAI', 'LENCANA', 'BATIK', 'POHON', 'TUNGKU', 'RAMBUTAN', 'KEPITING', 'TANJUNG',
  'LAYANGAN', 'CEMARA', 'TAMBANG', 'ANTENA', 'BENDERA', 'BURSA', 'KELERENG', 'KOMET',
  'MERPATI', 'KALUNG', 'SULUR', 'SURAT', 'MURAL', 'KELAS', 'KANVAS', 'LADA',
];

function shuffle<T>(items: readonly T[], random: (max: number) => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const other = random(i + 1);
    [result[i], result[other]] = [result[other], result[i]];
  }
  return result;
}

function stateFor(game: Table) {
  const state = game.sandiRegu;
  return state && !('teams' in state) ? state : undefined;
}

function found(state: SandiState, color: TeamColor) {
  return state.cards.filter(card => card.revealed && card.color === color).length;
}

function getRole(players: string[], playerId: string) {
  const seat = players.indexOf(playerId);
  if (seat < 0) return null;
  return { team: colors[seat < 2 ? 0 : 1], role: (seat % 2 === 0 ? 'guide' : 'guesser') as Role };
}

export function sandiReguView(game: Table, playerId: string): SandiView | undefined {
  const state = stateFor(game);
  if (!state) return;
  const you = getRole(game.players, playerId);
  return {
    cards: state.cards.map(card => ({
      word: card.word,
      revealed: card.revealed ? card.color : null,
      ...(you?.role === 'guide' && !card.revealed && card.color === you.team ? { ownTarget: true } : {}),
    })),
    teams: colors.map((color, index) => ({
      color, guide: game.players[index * 2], guesser: game.players[index * 2 + 1], found: found(state, color),
    })),
    active: state.active,
    goal: targetCount,
    you,
    clue: state.clue,
    version: state.version,
    history: state.history,
    winner: state.winner,
  };
}

export function resetSandiRegu(game: Table) {
  delete game.sandiRegu;
  delete game.declaration;
  game.players = [];
  game.scores = {};
  game.phase = 'waiting';
  game.result = '';
}

export function remapSandiHistory(game: Table, from: Set<string>, keepId: string) {
  const state = stateFor(game);
  if (!state) return;
  for (const entry of state.history) {
    if (from.has(entry.playerId)) entry.playerId = keepId;
  }
}

function endTurn(state: SandiState) {
  state.active = state.active === 'red' ? 'blue' : 'red';
  state.clue = null;
}

export function sandiReguAction(
  game: Table,
  playerId: string,
  dm: boolean,
  action: Record<string, unknown>,
  random?: (max: number) => number,
): string | null {
  if (action.round !== game.round) return 'Pertandingan sudah berganti.';
  const state = stateFor(game);

  if (action.type === 'sandi:reset') {
    if (!dm) return 'Hanya DM yang bisa membuka lobby kembali.';
    resetSandiRegu(game);
    return null;
  }

  if (action.type === 'sandi:start') {
    if (!dm || state) return 'DM bisa memulai dari lobby.';
    const players = action.players;
    if (!Array.isArray(players) || players.length !== 4 || players.some(id => typeof id !== 'string' || !id) ||
      new Set(players).size !== 4) return 'Pilih empat pemain berbeda.';
    if (!random) return 'Pembuat acak tidak tersedia.';
    const deck: CardColor[] = [
      ...Array<CardColor>(targetCount).fill('red'),
      ...Array<CardColor>(targetCount).fill('blue'),
      ...Array<CardColor>(cardCount - 2 * targetCount).fill('neutral'),
    ];
    const cardColors = shuffle(deck, random);
    game.sandiRegu = {
      cards: shuffle(words, random).slice(0, cardCount).map((word, index) => ({
        word, color: cardColors[index], revealed: false,
      })),
      active: colors[random(2)],
      clue: null,
      version: 0,
      history: [],
      winner: null,
    };
    game.players = [...players];
    game.scores = {};
    game.round++;
    game.declaration = (game.declaration ?? 0) + 1;
    game.phase = 'open';
    game.result = '';
    return null;
  }

  if (!state || game.phase !== 'open' || action.version !== state.version) return 'Giliran sudah berubah.';
  const you = getRole(game.players, playerId);
  if (!you || you.team !== state.active) return 'Belum giliran timmu.';

  if (action.type === 'sandi:clue') {
    if (you.role !== 'guide' || state.clue) return 'Pemandu hanya bisa memberi petunjuk di awal giliran.';
    const word = typeof action.word === 'string' ? action.word.trim().normalize('NFC') : '';
    const max = Math.min(3, targetCount - found(state, you.team));
    if (!/^\p{L}{2,24}$/u.test(word)) return 'Masukkan satu kata petunjuk, 2 sampai 24 huruf.';
    if (state.cards.some(card => !card.revealed && card.word === word.toUpperCase()))
      return 'Petunjuk tidak boleh sama dengan kata pada kartu yang belum terbuka.';
    if (typeof action.count !== 'number' || !Number.isInteger(action.count) || action.count < 1 || action.count > max)
      return `Pilih 1 sampai ${max} tebakan.`;
    state.clue = { word, count: action.count, remaining: action.count };
  } else if (action.type === 'sandi:guess' || action.type === 'sandi:end') {
    if (you.role !== 'guesser' || !state.clue) return 'Penebak baru bisa bertindak setelah menerima petunjuk.';
    if (action.type === 'sandi:end') {
      state.history.unshift({ playerId, team: you.team });
      endTurn(state);
    } else {
      const index = action.index;
      const card = typeof index === 'number' && Number.isInteger(index) ? state.cards[index] : undefined;
      if (!card || card.revealed) return 'Pilih kartu yang masih tertutup.';
      card.revealed = true;
      state.history.unshift({ playerId, team: you.team, word: card.word, revealed: card.color });
      state.clue.remaining--;
      if (card.color !== 'neutral' && found(state, card.color) === targetCount) {
        state.winner = card.color;
        game.result = card.color;
        game.phase = 'finished';
        state.clue = null;
      } else if (card.color !== you.team || !state.clue.remaining) endTurn(state);
    }
    if (state.history.length > 6) state.history.length = 6;
  } else return 'Aksi Sandi Regu tidak tersedia.';

  state.version++;
  return null;
}
