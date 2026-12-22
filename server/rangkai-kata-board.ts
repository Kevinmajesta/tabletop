export const boardSize = 23;
export const legacyBoardSize = 13;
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
const legacyInset = (boardSize - legacyBoardSize) / 2;

export function expandLegacyCell(cell: number) {
  return toCell(Math.floor(cell / legacyBoardSize) + legacyInset, cell % legacyBoardSize + legacyInset);
}

const formerCell = (row: number, col: number) => expandLegacyCell(row * legacyBoardSize + col);

function reflectedCells(positions: [number, number][]) {
  return positions.flatMap(([row, col]) => [
    toCell(row, col), toCell(boardSize - 1 - row, col),
    toCell(row, boardSize - 1 - col), toCell(boardSize - 1 - row, boardSize - 1 - col),
  ]);
}

const wordBonuses = new Set([
  formerCell(0, 2), formerCell(0, 10), formerCell(2, 0), formerCell(2, 12), formerCell(4, 4), formerCell(4, 8),
  formerCell(8, 2), formerCell(8, 8), formerCell(9, 10), formerCell(10, 0), formerCell(10, 12), formerCell(12, 2), formerCell(12, 10),
  ...reflectedCells([[1, 1], [2, 8], [4, 4], [8, 2]]),
]);
const letterBonuses = new Set([
  formerCell(1, 5), formerCell(1, 7), formerCell(2, 3), formerCell(2, 9), formerCell(3, 2), formerCell(3, 10),
  formerCell(5, 1), formerCell(5, 11), formerCell(6, 3), formerCell(6, 9), formerCell(7, 1), formerCell(7, 11),
  formerCell(9, 2), formerCell(10, 3), formerCell(10, 9), formerCell(11, 5), formerCell(11, 7),
  ...reflectedCells([[1, 5], [2, 3], [3, 10], [4, 7], [5, 2], [6, 4], [10, 3]]),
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
