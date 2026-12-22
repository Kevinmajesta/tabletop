export const boardSize = 13;
export const rackSize = 8;
export const startCell = Math.floor(boardSize * boardSize / 2);

export const letterValues = {
  A: 1, B: 3, C: 4, D: 2, E: 1, F: 5, G: 2, H: 3, I: 1, J: 4, K: 2, L: 2, M: 2,
  N: 1, O: 1, P: 2, Q: 8, R: 1, S: 1, T: 1, U: 1, V: 5, W: 4, X: 8, Y: 3, Z: 7,
} as const;

export type Letter = keyof typeof letterValues;
export type Tile = { id: number; letter: Letter };
export type Placement = { cell: number; tileId: number };
export type Board = (Letter | null)[];
export type WordScore = { word: string; cells: number[]; letters: number; letterBonus: number; wordBonus: number; points: number };
type Evaluation = { error: string } | { words: WordScore[]; points: number };

const toCell = (row: number, col: number) => row * boardSize + col;
const wordBonuses = new Set([
  toCell(0, 2), toCell(0, 10), toCell(2, 0), toCell(2, 12), toCell(4, 4), toCell(4, 8),
  toCell(8, 2), toCell(8, 8), toCell(9, 10), toCell(10, 0), toCell(10, 12), toCell(12, 2), toCell(12, 10),
]);
const letterBonuses = new Set([
  toCell(1, 5), toCell(1, 7), toCell(2, 3), toCell(2, 9), toCell(3, 2), toCell(3, 10), toCell(5, 1),
  toCell(5, 11), toCell(6, 3), toCell(6, 9), toCell(7, 1), toCell(7, 11), toCell(9, 2),
  toCell(10, 3), toCell(10, 9), toCell(11, 5), toCell(11, 7),
]);

export function cellBonus(cell: number): 'letter' | 'word' | null {
  if (wordBonuses.has(cell)) return 'word';
  return letterBonuses.has(cell) ? 'letter' : null;
}

function neighbor(cell: number, offset: number) {
  const next = cell + offset;
  if (next < 0 || next >= boardSize ** 2) return -1;
  if (Math.abs(offset) === 1 && Math.floor(cell / boardSize) !== Math.floor(next / boardSize)) return -1;
  return next;
}

export function evaluateMove(board: Board, rack: Tile[], placements: Placement[]): Evaluation {
  if (!placements.length) return { error: 'Taruh huruf dari rak untuk menyusun kata.' };
  if (placements.length > rack.length) return { error: 'Jumlah huruf melebihi isi rakmu.' };

  const next = [...board];
  const available = new Map(rack.map(tile => [tile.id, tile.letter]));
  const fresh = new Set<number>();
  for (const { cell, tileId } of placements) {
    const letter = available.get(tileId);
    if (!Number.isInteger(cell) || cell < 0 || cell >= boardSize ** 2 || next[cell] || !letter)
      return { error: 'Petak atau huruf yang dipilih tidak tersedia.' };
    available.delete(tileId);
    fresh.add(cell);
    next[cell] = letter;
  }

  const cells = [...fresh].sort((a, b) => a - b);
  const first = cells[0];
  const horizontal = cells.every(cell => Math.floor(cell / boardSize) === Math.floor(first / boardSize));
  const vertical = cells.every(cell => cell % boardSize === first % boardSize);
  if (!horizontal && !vertical) return { error: 'Susun huruf dalam satu baris atau kolom.' };

  const direction = horizontal ? 1 : boardSize;
  for (let cell = first; cell <= cells[cells.length - 1]; cell += direction) {
    if (!next[cell]) return { error: 'Isi celah di antara huruf yang kamu taruh.' };
  }

  if (board.some(Boolean)) {
    const adjacent = cells.some(cell => [-1, 1, -boardSize, boardSize].some(offset => board[neighbor(cell, offset)]));
    if (!adjacent) return { error: 'Sambungkan kata ke huruf yang sudah ada.' };
  } else if (!fresh.has(startCell)) return { error: 'Kata pertama harus melewati petak tengah.' };

  const words = new Map<string, WordScore>();
  for (const cell of cells) {
    for (const offset of [direction, direction === 1 ? boardSize : 1]) {
      let start = cell;
      for (let prev = neighbor(start, -offset); next[prev]; prev = neighbor(start, -offset)) start = prev;
      const key = `${start}:${offset}`;
      if (words.has(key)) continue;
      const wordCells: number[] = [];
      for (let at = start; next[at]; at = neighbor(at, offset)) wordCells.push(at);
      if (wordCells.length < 2) continue;
      const word = wordCells.map(at => next[at]).join('');
      let letters = 0;
      let letterBonus = 0;
      let wordBonus = 0;
      for (const at of wordCells) {
        letters += letterValues[next[at]!];
        if (fresh.has(at)) {
          if (cellBonus(at) === 'letter') letterBonus += 2;
          if (cellBonus(at) === 'word') wordBonus += 3;
        }
      }
      words.set(key, { word, cells: wordCells, letters, letterBonus, wordBonus, points: letters + letterBonus + wordBonus });
    }
  }
  if (!words.size) return { error: 'Kata harus terdiri dari minimal dua huruf.' };
  const scored = [...words.values()];
  return { words: scored, points: scored.reduce((sum, word) => sum + word.points, 0) };
}
