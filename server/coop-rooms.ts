import { newGame, gameAction, gameView, type Game } from './minigames.js';
import { seatSolution, seatRules, seatClue } from './seat-puzzle.js';
import { ttsPilihanEntries } from './tts-pilihan.js';
export type CoopState = { teams: string[][]; stage: number; cipherStage: number; seats: string[]; seatDone: boolean; finalDone: boolean; room?: 'chairs' | 'cipher' | 'spectator' | 'dm'; cipher?: string; fragments?: { name: string; text: string }[]; clues?: string[]; reward?: string; audio?: string; crossword?: Game; key?: { title: string; lines: string[] }[] };
const names = ['ANI', 'BUDI', 'CITRA', 'DODI', 'EKA', 'FANI', 'GALIH', 'HANA', 'IWAN'];
const first = seatRules.filter(rule => rule.room === 'morse').map(seatClue).join(' DAN ');
const fragments = ['83', '26', '59', '14', '72', '38', '95', '47', '61'];
const final = fragments.join('');
const fragmentOrder = [5, 2, 8, 0, 6, 3, 1, 7, 4];
const normalize = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '');
// Rekaman sandi Morse untuk tahap pertama (isinya = pesan `first`). Tim sandi hanya mendengar, tidak melihat titik-garis.
const morseAudio = '/morsecode_1dpf49ajve28oha6tiot5lfjup.wav';
// TTS membuka dua petunjuk kursi tambahan: yang pertama saat separuh TTS terjawab, yang kedua saat TTS selesai.
// Sebelum terbuka, pemain melihat baris terkunci beserta syaratnya.
const bonusRules = seatRules.filter(rule => rule.room === 'vigenere').map(seatClue);
function bonusClues(crossword?: Game): string[] {
  const total = crossword?.crosswordEntries?.length || 0;
  const solved = crossword?.crosswordSolved?.length || 0;
  const half = Math.ceil(total / 2);
  return bonusRules.map((clue, i) => {
    const need = i === 0 ? half : total;
    return total && solved >= need ? clue : `🔒 Petunjuk tersembunyi: terbuka setelah ${i === 0 ? `${half} jawaban TTS terisi` : 'seluruh TTS selesai'} (${Math.min(solved, need)}/${need}).`;
  });
}
// Kunci jawaban lengkap, hanya dikirim ke GM.
// Tim sandi: Morse lalu Transposisi. Petunjuk kursi yang dulu tersimpan di sandi Vigenère kini langsung dimiliki tim kursi.
function answerKey(): { title: string; lines: string[] }[] {
  return [
    { title: 'Teka-teki silang', lines: ttsPilihanEntries.map(e => `${e.id}: ${e.answer}`) },
    { title: 'Susunan kursi', lines: seatSolution.map((name, i) => `Kursi ${i + 1}: ${name}`) },
    { title: 'Petunjuk dari TTS (1: separuh TTS, 2: TTS selesai)', lines: bonusRules },
    { title: 'Sandi 1 · Morse (audio)', lines: [first] },
    { title: 'Sandi 2 · Kode pintu (transposisi)', lines: [`${final} (pasangan angka dibaca sesuai urutan kursi 1–9)`] },
  ];
}
export function coopView(game: Game, playerId: string, dm: boolean): CoopState | undefined {
  const c = game.coop;
  if (!c) return undefined;
  const room = dm ? 'dm' : c.teams[0].includes(playerId) ? 'chairs' : c.teams[1].includes(playerId) ? 'cipher' : 'spectator';
  const view: CoopState = { teams: c.teams.map(t => [...t]), stage: c.stage, cipherStage: c.cipherStage, seats: [], seatDone: c.seatDone, finalDone: c.finalDone, room };
  if (room === 'chairs' || dm) {
    view.seats = [...c.seats];
    view.crossword = c.crossword && gameView(c.crossword, playerId, dm);
    view.clues = ['Kursi 1 berada di atas meja. Nomor bertambah searah jarum jam dan berputar kembali dari 9 ke 1 (kursi 9 + 1 = kursi 1). "N kursi searah jarum jam dari X" artinya nomor kursi X ditambah N. "Terpisah N orang" artinya ada N orang di antara mereka lewat jalur terpendek, jadi jaraknya N + 1 langkah ke arah mana pun. Gabungkan petunjuk lokal dengan pesan tim sandi; satu orang tidak punya petunjuk dan mengisi kursi yang tersisa.', ...seatRules.filter(rule => rule.room === 'chairs').map(seatClue), ...bonusClues(c.crossword)];
    if (c.seatDone) view.reward = 'Bacakan NAMA LENGKAP penghuni kursi 1 sampai 9 secara berurutan kepada tim sandi. Urutan ini menyusun sembilan pasangan angka menjadi kode pintu 18 digit.';
  }
  if (room === 'cipher' || dm) {
    view.cipher = c.cipherStage === 0 ? 'Dengarkan rekaman sandi Morse internasional. Nada pendek = titik, nada panjang = garis. Jeda panjang memisahkan huruf dan kata.' : c.cipherStage === 1 ? 'Transposisi Kursi. Mintalah urutan nama penghuni kursi 1 sampai 9 kepada tim kursi. Baca keping bernama sesuai urutan itu, gabungkan pasangan angkanya menjadi kode pintu 18 digit. Jangan urutkan berdasarkan nama atau besar angka.' : 'Sandi selesai. Bacakan kode pintu 18 digit kepada tim kursi.';
    if (c.cipherStage === 0) view.audio = morseAudio;
    if (c.cipherStage === 1) view.fragments = fragmentOrder.map(i => ({ name: seatSolution[i], text: fragments[i] }));
    view.clues = [...(dm ? view.clues || [] : []), ...(c.cipherStage > 0 ? [first] : [])];
    if (c.cipherStage > 1) view.clues.push(final);
  }
  if (dm) view.key = answerKey();
  return view;
}
export function coopAction(game: Game, playerId: string, dm: boolean, action: Record<string, unknown>): string | null {
  const fail = 'Aksi ruangan tidak tersedia.';
  if (action.type === 'reset') {
    if (!dm) return fail;
    delete game.coop; game.phase = 'waiting'; game.players = []; delete game.declaration; game.result = ''; return null;
  }
  if (action.type === 'coop:assign') {
    const teams = action.teams;
    if (!dm || game.phase !== 'waiting' || !Array.isArray(teams) || teams.length !== 2 || !teams.every(t => Array.isArray(t) && t.length === 2 && t.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100)) || new Set(teams.flat()).size !== 4) return 'Pilih empat pemain berbeda, dua per ruangan.';
    game.coop = { teams: teams.map(t => [...t]), stage: 0, cipherStage: 0, seats: Array(9).fill(''), seatDone: false, finalDone: false };
    game.players = teams.flat(); game.scores = Object.fromEntries(game.players.map(id => [id, 0])); game.declaration = (game.declaration || 0) + 1; return null;
  }
  const c = game.coop;
  if (!c) return 'GM harus membagi dua tim terlebih dahulu.';
  if (action.type === 'start') {
    if (!dm || game.phase !== 'waiting') return fail;
    c.crossword = newGame(game.tokenId + ':tts', 'ttspilihan'); gameAction(c.crossword, playerId, true, { type: 'start' });
    game.phase = 'open'; game.round++; return null;
  }
  if (game.phase !== 'open') return fail;
  const chairs = dm || c.teams[0].includes(playerId), cipher = dm || c.teams[1].includes(playerId);
  if (action.type === 'coop:crossword') {
    if (!chairs || !c.crossword) return fail;
    if (typeof action.cell === 'number') {
      return gameAction(c.crossword, playerId, false, { type: 'crossword:letter', cell: action.cell, letter: action.letter });
    }
    if (c.crossword.crosswordSolved?.includes(String(action.id))) return null;
    return gameAction(c.crossword, playerId, false, { type: 'crossword:answer', id: action.id, answer: action.answer });
  }
  if (action.type === 'coop:cipher') {
    if (!cipher || typeof action.answer !== 'string' || action.answer.length > 300 || c.cipherStage >= 2) return fail;
    if (c.cipherStage === 1 && !c.seatDone) return 'Tunggu kunci susunan kursi dari tim kursi.';
    if ((c.cipherStage === 1 ? action.answer.replace(/\s/g, '') : normalize(action.answer)) !== [normalize(first), final][c.cipherStage]) return 'Jawaban belum tepat.';
    c.cipherStage++; c.stage++;
    if (c.cipherStage >= 1) c.seatDone = seatSolution.every((name, i) => c.seats[i] === name);
    return null;
  }
  if (action.type === 'coop:seat') {
    if (!chairs || c.seatDone || !Number.isInteger(action.seat) || (action.seat as number) < 0 || (action.seat as number) > 8 || typeof action.name !== 'string' || (action.name !== '' && !names.includes(action.name))) return fail;
    const seat = action.seat as number;
    if (action.name && c.seats.some((name, i) => i !== seat && name === action.name)) return 'Nama sudah duduk di kursi lain.';
    c.seats[seat] = action.name;
    c.seatDone = c.cipherStage >= 1 && seatSolution.every((name, i) => c.seats[i] === name); return null;
  }
  if (action.type === 'coop:final') {
    if (!chairs || typeof action.answer !== 'string' || action.answer.length > 50 || c.cipherStage !== 2 || !c.seatDone || c.crossword?.phase !== 'finished') return 'Selesaikan TTS, kursi, dan sandi sebelum membuka pintu.';
    if (action.answer.replace(/\s/g, '') !== final) return 'Kode pintu belum tepat.';
    c.finalDone = true; game.phase = 'finished'; game.result = playerId; return null;
  }
  return fail;
}
