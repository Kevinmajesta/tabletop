// Altar Rune: Sudoku 9x9 di atas peta scene. Blok 3x3.
// Pemain menaruh rune dengan BERDIRI di kotak altar lalu memilih rune; tiap rune bisa dibagikan ke satu pemain.
// Tidak ada batas salah: saat semua kotak terisi, altar menyala (benar) atau bergetar dan menyebut jumlah yang salah.
import type { Cell } from './minefield.js';
import type { Grid, Point } from './tabletop.js';

export const runes = ['fire', 'water', 'nature', 'storm', 'moon', 'sun', 'star', 'wind', 'earth'] as const;
export type Rune = typeof runes[number];
// Rune ditampilkan sebagai angka 1–9 (urutan di `runes`).
export const runeInfo: Record<Rune, { name: string }> = Object.fromEntries(runes.map((r, i) => [r, { name: `Angka ${i + 1}` }])) as Record<Rune, { name: string }>;
export const SIZE = 9;
const VALUES = Array.from({ length: SIZE }, (_, v) => v);
export type Difficulty = 'mudah' | 'sedang' | 'sulit';
// Jumlah rune awal (terukir) per tingkat kesulitan.
export const givensFor: Record<Difficulty, number> = { mudah: 36, sedang: 30, sulit: 26 };

// Letak altar dalam persen gambar peta (tidak bergantung pada grid): 9x9 kotak dibagi rata di dalamnya.
export type AltarRect = { x0: number; y0: number; x1: number; y1: number };
// Bawaan: pas dengan petak altar di peta "altar-rune.jpg" (17x13 kotak; altar kolom 4–12, baris 2–10).
export const DEFAULT_RECT: AltarRect = { x0: (4 / 17) * 100, y0: (2 / 13) * 100, x1: (13 / 17) * 100, y1: (11 / 13) * 100 };

export type RuneAltar = {
  rect?: AltarRect; // letak altar di peta (persen)
  origin?: Cell; // versi lama: kotak kiri-atas di grid (dikonversi lewat altarRect)
  difficulty: Difficulty;
  armed: boolean;
  givens: (Rune | null)[]; // 81 kotak, rune terukir yang tidak bisa diubah
  solution: Rune[]; // rahasia: hanya GM
  placed: Record<number, { rune: Rune; by: string }>; // isian pemain per indeks kotak
  holders: Partial<Record<Rune, string>>; // rune -> playerId pembawa (kosong = siapa saja)
  showConflicts: boolean;
  solved: boolean;
  wrong?: number; // jumlah kotak salah saat terakhir penuh
};

const boxOf = (i: number) => Math.floor(Math.floor(i / SIZE) / 3) * 3 + Math.floor((i % SIZE) / 3);
// Indeks kotak yang berbagi baris, kolom, atau blok dengan kotak i.
const peers: number[][] = Array.from({ length: SIZE * SIZE }, (_, i) =>
  Array.from({ length: SIZE * SIZE }, (_, j) => j).filter(j => j !== i && (Math.floor(j / SIZE) === Math.floor(i / SIZE) || j % SIZE === i % SIZE || boxOf(j) === boxOf(i))),
);

// Letak altar dalam persen peta; altar versi lama (origin di grid) dikonversi memakai grid scene.
export function altarRect(a: Pick<RuneAltar, 'rect' | 'origin'> & { armed?: boolean }, grid: Grid): AltarRect {
  if (a.rect) return a.rect;
  // Altar lama yang belum aktif langsung dipindah ke letak bawaan (pas dengan peta Altar Rune);
  // yang sudah aktif dikonversi apa adanya supaya isian tidak berpindah kotak.
  if (!a.origin || !a.armed) return DEFAULT_RECT;
  const cw = 100 / grid.columns, ch = cw * grid.width / grid.height;
  const ox = ((grid.offsetX ?? 0) / 100) * cw, oy = ((grid.offsetY ?? 0) / 100) * ch;
  return { x0: ox + a.origin.c * cw, y0: oy + a.origin.r * ch, x1: ox + (a.origin.c + SIZE) * cw, y1: oy + (a.origin.r + SIZE) * ch };
}
// Indeks kotak altar di titik peta (mis. posisi token), atau -1 di luar altar.
export function indexAt(rect: AltarRect, p: Point): number {
  const u = Math.floor(((p.x - rect.x0) / (rect.x1 - rect.x0)) * SIZE);
  const v = Math.floor(((p.y - rect.y0) / (rect.y1 - rect.y0)) * SIZE);
  return u >= 0 && u < SIZE && v >= 0 && v < SIZE ? v * SIZE + u : -1;
}
// Kotak i dalam persen peta: kiri, atas, lebar, tinggi.
export function cellBox(rect: AltarRect, i: number) {
  const w = (rect.x1 - rect.x0) / SIZE, h = (rect.y1 - rect.y0) / SIZE;
  return { x: rect.x0 + (i % SIZE) * w, y: rect.y0 + Math.floor(i / SIZE) * h, w, h };
}
// Pusat kotak i (untuk menaruh token di tengah kotak).
export function cellCenterOf(rect: AltarRect, i: number): Point {
  const b = cellBox(rect, i);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}
// Persegi dari dua titik sudut, dirapikan dan dibatasi ke dalam peta.
export function normalizeRect(a: Point, b: Point): AltarRect | null {
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  const r = { x0: clamp(Math.min(a.x, b.x)), y0: clamp(Math.min(a.y, b.y)), x1: clamp(Math.max(a.x, b.x)), y1: clamp(Math.max(a.y, b.y)) };
  return r.x1 - r.x0 >= 5 && r.y1 - r.y0 >= 5 ? r : null;
}

// Jumlah solusi (berhenti di batas): papan berisi angka 0-8 atau -1 untuk kosong.
export function countSolutions(board: number[], limit = 2): number {
  const b = [...board];
  let count = 0;
  const solve = (): void => {
    if (count >= limit) return;
    // Pilih kotak kosong dengan kandidat paling sedikit.
    let best = -1, bestCands: number[] = [];
    for (let i = 0; i < b.length; i++) {
      if (b[i] !== -1) continue;
      const used = new Set(peers[i].map(j => b[j]));
      const cands = VALUES.filter(v => !used.has(v));
      if (!cands.length) return;
      if (best === -1 || cands.length < bestCands.length) { best = i; bestCands = cands; }
    }
    if (best === -1) { count++; return; }
    for (const v of bestCands) { b[best] = v; solve(); if (count >= limit) break; }
    b[best] = -1;
  };
  solve();
  return count;
}

function fullBoard(random: (max: number) => number): number[] {
  const b = Array(SIZE * SIZE).fill(-1);
  const fill = (i: number): boolean => {
    if (i === b.length) return true;
    const used = new Set(peers[i].map(j => b[j]));
    const cands = VALUES.filter(v => !used.has(v));
    for (let k = cands.length - 1; k > 0; k--) { const j = random(k + 1); [cands[k], cands[j]] = [cands[j], cands[k]]; }
    for (const v of cands) { b[i] = v; if (fill(i + 1)) return true; }
    b[i] = -1;
    return false;
  };
  fill(0);
  return b;
}

// Buat soal: papan penuh acak, lalu kosongkan kotak selama jawabannya tetap tunggal sampai jumlah rune awal tercapai.
export function makePuzzle(difficulty: Difficulty, random: (max: number) => number): { givens: (Rune | null)[]; solution: Rune[] } {
  const target = givensFor[difficulty];
  let best: { board: number[]; solution: number[] } | null = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    const solution = fullBoard(random);
    const board = [...solution];
    const order = Array.from({ length: board.length }, (_, i) => i);
    for (let k = order.length - 1; k > 0; k--) { const j = random(k + 1); [order[k], order[j]] = [order[j], order[k]]; }
    let filled = board.length;
    for (const i of order) {
      if (filled <= target) break;
      const keep = board[i];
      board[i] = -1;
      if (countSolutions(board) === 1) filled--;
      else board[i] = keep;
    }
    if (!best || board.filter(v => v !== -1).length < best.board.filter(v => v !== -1).length) best = { board, solution };
    if (filled <= target) break;
  }
  const { board, solution } = best!;
  return { givens: board.map(v => (v === -1 ? null : runes[v])), solution: solution.map(v => runes[v]) };
}

export function newAltar(rect: AltarRect = DEFAULT_RECT): RuneAltar {
  return { rect, difficulty: 'sedang', armed: false, givens: Array(SIZE * SIZE).fill(null), solution: [], placed: {}, holders: {}, showConflicts: true, solved: false };
}

export function armAltar(a: RuneAltar, random: (max: number) => number) {
  const { givens, solution } = makePuzzle(a.difficulty, random);
  a.givens = givens;
  a.solution = solution;
  a.placed = {};
  a.solved = false;
  delete a.wrong;
  a.armed = true;
}

// Taruh atau cabut rune di kotak i. Mengembalikan pesan galat atau null.
export function placeRune(a: RuneAltar, i: number, rune: Rune | null, playerId: string, dm: boolean): string | null {
  if (!a.armed) return 'Altar belum aktif.';
  if (a.solved) return 'Altar sudah menyala.';
  if (i < 0 || i >= SIZE * SIZE) return 'Kotak di luar altar.';
  if (a.givens[i]) return 'Angka terukir tidak bisa diubah.';
  if (rune === null) {
    const cur = a.placed[i];
    if (!cur) return 'Kotak ini masih kosong.';
    if (!dm && a.holders[cur.rune] && a.holders[cur.rune] !== playerId) return `Hanya pembawa ${runeInfo[cur.rune].name} yang bisa mencabutnya.`;
    delete a.placed[i];
  } else {
    if (!runes.includes(rune)) return 'Angka tidak dikenal.';
    if (!dm && a.holders[rune] && a.holders[rune] !== playerId) return `Kamu tidak membawa ${runeInfo[rune].name}.`;
    const cur = a.placed[i];
    if (cur && !dm && a.holders[cur.rune] && a.holders[cur.rune] !== playerId) return `Cabut dulu ${runeInfo[cur.rune].name} lewat pembawanya.`;
    a.placed[i] = { rune, by: playerId };
  }
  // Penuh: periksa.
  const filled = a.givens.every((g, k) => g || a.placed[k]);
  if (filled) {
    const wrong = a.solution.filter((r, k) => !a.givens[k] && a.placed[k]?.rune !== r).length;
    if (wrong === 0) { a.solved = true; delete a.wrong; }
    else a.wrong = wrong;
  } else delete a.wrong;
  return null;
}

// Kotak yang melanggar aturan (rune kembar di baris/kolom/blok). Tidak membocorkan jawaban.
export function conflicts(a: Pick<RuneAltar, 'givens' | 'placed'>): Set<number> {
  const at = (i: number) => a.givens[i] || a.placed[i]?.rune || null;
  const bad = new Set<number>();
  for (let i = 0; i < SIZE * SIZE; i++) {
    const r = at(i);
    if (r && peers[i].some(j => at(j) === r)) bad.add(i);
  }
  return bad;
}

// Tampilan: jawaban hanya untuk GM.
export function altarView(a: RuneAltar, dm: boolean, grid: Grid): RuneAltar {
  const { origin: _origin, ...rest } = a;
  return { ...rest, rect: altarRect(a, grid), solution: dm ? [...a.solution] : [] };
}
