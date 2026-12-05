import { wordSearchPath } from './word-search-grid.js';

const gridSize = 18;
const cluesPerRound = 12;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const wordBank = [
  ['INISIATIF', 'Lemparan yang menentukan urutan giliran saat pertarungan dimulai.'],
  ['KONSENTRASI', 'Yang harus dijaga perapal untuk mempertahankan sebagian mantra ketika menerima damage.'],
  ['PROFISIENSI', 'Bonus yang ditambahkan saat karakter mahir memakai skill, alat, atau senjata tertentu.'],
  ['NEKROMANSI', 'Aliran sihir yang berurusan dengan energi kehidupan, kematian, dan makhluk undead.'],
  ['ILUSI', 'Aliran sihir yang memperdaya indra lewat bayangan, suara, atau gambaran semu.'],
  ['TELEPORTASI', 'Perpindahan seketika dari satu tempat ke tempat lain tanpa menempuh ruang di antaranya.'],
  ['FAMILIAR', 'Roh pendamping penyihir yang kerap muncul sebagai burung, kucing, atau hewan kecil.'],
  ['GRIMOIRE', 'Buku kumpulan mantra penyihir, dengan nama yang berasal dari bahasa Prancis.'],
  ['ALKEMI', 'Seni mengolah materi yang dalam legenda mengejar batu filsuf.'],
  ['HOMUNKULUS', 'Makhluk kecil buatan alkemis yang menyerupai manusia.'],
  ['MANTIKORA', 'Makhluk berkepala manusia, bertubuh singa, dan berekor mirip kalajengking.'],
  ['BASILISK', 'Reptil fantasi yang tatapannya bisa membuat korban membatu.'],
  ['KIMERA', 'Monster gabungan yang dalam mitologi memiliki bagian tubuh singa, kambing, dan ular.'],
  ['OBSIDIAN', 'Kaca vulkanik gelap dari lava yang mendingin cepat.'],
  ['PALADIN', 'Class pendekar yang memperoleh kekuatan suci dari sumpahnya.'],
  ['TRANSFIGURASI', 'Perubahan bentuk atau rupa suatu benda atau makhluk melalui sihir.'],
  ['DRUID', 'Class penjaga alam yang memakai Wild Shape untuk berubah wujud.'],
  ['KARISMA', 'Ability yang dipakai untuk Persuasion, Intimidation, dan kemampuan merapal Bard.'],
] as const;

type Direction = readonly [row: number, col: number];
const directions: Direction[] = [
  [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1],
];
type Segment = { start: number; end: number };
type Solution = Segment & { id: number; word: string };
type Clue = { id: number; text: string; length: number };
export type WordSearchView = { size: number; letters: string[]; clues: Clue[]; found: Solution[] };
export type WordSearchState = WordSearchView & { solutions: Solution[] };

function shuffle<T>(values: readonly T[], randomInt: (limit: number) => number): T[] {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function placements(board: string[], word: string, allowed: Direction[]): Segment[] {
  const best: Segment[] = [];
  let mostShared = 0;
  for (let start = 0; start < board.length; start++) {
    for (const [dy, dx] of allowed) {
      const y = Math.floor(start / gridSize) + dy * (word.length - 1);
      const x = start % gridSize + dx * (word.length - 1);
      if (y < 0 || y >= gridSize || x < 0 || x >= gridSize) continue;
      const step = dy * gridSize + dx;
      let shared = 0;
      let offset = 0;
      for (; offset < word.length; offset++) {
        const letter = board[start + offset * step];
        if (letter && letter !== word[offset]) break;
        if (letter) shared++;
      }
      if (offset !== word.length || shared < mostShared) continue;
      if (shared > mostShared) {
        mostShared = shared;
        best.length = 0;
      }
      best.push({ start, end: y * gridSize + x });
    }
  }
  return best;
}

export function newWordSearch(randomInt: (limit: number) => number): WordSearchState | undefined {
  for (let attempt = 0; attempt < 6; attempt++) {
    const targets = shuffle(wordBank, randomInt).slice(0, cluesPerRound);
    const board = Array<string>(gridSize * gridSize).fill('');
    const clues = targets.map(([word, text], id) => ({ id, text, length: word.length }));
    const longestFirst = targets.map(([word], id) => ({ id, word })).sort((a, b) => b.word.length - a.word.length);
    const solutions: Solution[] = [];
    for (const [index, { id, word }] of longestFirst.entries()) {
      // Beberapa kata wajib diagonal atau terbalik di setiap ronde.
      const allowed = directions.filter(([dy, dx]) =>
        (index % 3 !== 0 || (dy !== 0 && dx !== 0))
        && (index % 4 !== 0 || dx < 0 || (dx === 0 && dy < 0)));
      const options = placements(board, word, allowed);
      if (!options.length) break;
      const segment = options[randomInt(options.length)];
      wordSearchPath(gridSize, segment.start, segment.end).forEach((cell, offset) => { board[cell] = word[offset]; });
      solutions.push({ id, word, ...segment });
    }
    if (solutions.length !== clues.length) continue;
    // Pengisi juga memakai huruf yang sering muncul pada jawaban.
    const pool = alphabet + targets.map(([word]) => word).join('');
    const letters = board.map((letter) => letter || pool[randomInt(pool.length)]);
    if (solutions.some(({ word }) => placements(letters, word, directions).length !== 1)) continue;
    return { size: gridSize, letters, clues, found: [], solutions };
  }
  return undefined;
}

export function wordSearchView({ size, letters, clues, found }: WordSearchView): WordSearchView {
  return { size, letters, clues, found };
}

export function findWord(state: WordSearchState, start: unknown, end: unknown): string | null {
  if (typeof start !== 'number' || typeof end !== 'number' || wordSearchPath(state.size, start, end).length < 2) {
    return 'Pilih dua huruf pada satu garis lurus.';
  }
  const solution = state.solutions.find((word) =>
    (word.start === start && word.end === end) || (word.start === end && word.end === start));
  if (!solution) return 'Rangkaian itu belum cocok dengan petunjuk.';
  if (!state.found.some(({ id }) => id === solution.id)) state.found.push(solution);
  return null;
}
