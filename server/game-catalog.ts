export const gameKinds = [
  "rps",
  "tictactoe",
  "connectfour",
  "quickmath",
  "memory",
  "reliccipher",
  "chaincipher",
  "crossword",
  "ttspilihan",
  "wordsearch",
  "falsescore",
  "audiotest",
  "poster",
  "cooprooms",
  "seating",
  "ritual",
  "tavern",
  "alchemy",
  "compass",
  "runes",
  "jigsaw",
  "quiz",
  "unoclassic",
  "mahjong",
  "rangkai-kata",
  "sandi-regu",
  "lich",
] as const;
export type GameKind = (typeof gameKinds)[number];
// duel = tepat 2 pemain, solo = tepat 1 pemain dipilih GM, party = semua pemain online.
export const gameCatalog: Record<
  GameKind,
  { name: string; mark: string; mode: "duel" | "solo" | "party" }
> = {
  rps: { name: "Gunting batu kertas", mark: "GBK", mode: "duel" },
  tictactoe: { name: "Tic tac toe", mark: "X/O", mode: "duel" },
  connectfour: { name: "Connect Four", mark: "4", mode: "duel" },
  quickmath: { name: "Hitung Cepat", mark: "+×−", mode: "party" },
  memory: { name: "Memory", mark: "M", mode: "duel" },
  reliccipher: { name: "Sandi Relik", mark: "⌘", mode: "party" },
  chaincipher: { name: "Sandi Rantai", mark: "···", mode: "party" },
  crossword: { name: "Teka-teki Silang Indonesia", mark: "TTS", mode: "party" },
  ttspilihan: { name: "TTS-Pilihan", mark: "TTS-P", mode: "party" },
  wordsearch: { name: "Cari Kata", mark: "A–Z", mode: "party" },
  falsescore: { name: "Partitur Palsu", mark: "♫", mode: "party" },
  audiotest: { name: "Tes Audio", mark: "♪", mode: "party" },
  poster: { name: "Poster", mark: "▧", mode: "party" },
  cooprooms: {
    name: "Dua Ruangan · Kursi & Sandi",
    mark: "2+2",
    mode: "party",
  },
  seating: { name: "Misteri 9 Kursi", mark: "9", mode: "party" },
  ritual: { name: "Ritual Lingkaran Sihir", mark: "✦", mode: "party" },
  tavern: { name: "Tagihan", mark: "🍺", mode: "party" },
  alchemy: { name: "Segel", mark: "⚗", mode: "party" },
  compass: { name: "Jalur Sang Alkemis", mark: "🧭", mode: "party" },
  runes: { name: "Check bahasa", mark: "ᚱ", mode: "party" },
  jigsaw: { name: "Puzzle Gambar (Jigsaw)", mark: "🧩", mode: "party" },
  quiz: { name: "Ujian Sang Sphinx (Kuis)", mark: "?", mode: "duel" },
  mahjong: { name: "Mahjong Riichi", mark: "東", mode: "party" },
  "rangkai-kata": { name: "Rangkai Kata", mark: "ABC", mode: "party" },
  "sandi-regu": { name: "Sandi Regu", mark: "2v2", mode: "party" },
  unoclassic: { name: "UNO Classic · 7–0", mark: "7–0", mode: "party" },
  lich: { name: "Perjamuan Sang Lich", mark: "🍷", mode: "party" },
};
// Jumlah peserta tetap yang dipilih GM: 2 untuk duel, 1 untuk solo, 0 berarti semua pemain online (party).
export const fixedPlayers = (kind: GameKind) =>
  gameCatalog[kind].mode === "duel"
    ? 2
    : gameCatalog[kind].mode === "solo"
      ? 1
      : 0;

const openPartyKinds = new Set<GameKind>([
  "crossword", "ttspilihan", "wordsearch", "falsescore", "seating",
  "tavern", "alchemy", "compass", "runes", "jigsaw",
]);

export function isOpenParty(kind: GameKind | undefined): boolean {
  return kind !== undefined && openPartyKinds.has(kind);
}
