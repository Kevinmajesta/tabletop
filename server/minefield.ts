// Lantai Jebakan: Minesweeper di atas peta scene. Token pemain berjalan seperti biasa;
// server mengecek setiap kotak yang dilewati. Kotak aman terbuka dan menampilkan jumlah
// ranjau di 8 kotak sekitarnya, ranjau meledak (1d4) dan menghentikan langkah.
import type { Grid, Point } from './tabletop.js';

// Hanya ranjau api yang dipakai.
export const mineKinds = ['fire'] as const;
export type MineKind = typeof mineKinds[number];
export const mineInfo: Record<MineKind, { name: string; damage: string; note: string }> = {
  fire: { name: 'Ranjau api', damage: 'fire', note: '1d4 fire.' },
};
export type Cell = { c: number; r: number };
export type Area = { c0: number; r0: number; c1: number; r1: number };
export type Minefield = {
  area: Area;
  entry: Cell | null;
  exit: Cell | null;
  density: number; // 0.05–0.35
  kinds: MineKind[];
  poles: number; // jatah tongkat 10 kaki per party
  armed: boolean;
  revealAll?: boolean;
  legend?: boolean; // pemain melihat arti warna bunga
  mines: Record<string, MineKind>; // rahasia: hanya GM
  open: Record<string, number>; // kotak aman yang sudah terbuka -> angka
  craters: Record<string, MineKind>; // ranjau yang sudah meledak
  flags: Record<string, string>; // kotak -> playerId pemasang bendera
  polesLeft: number;
};
export type Blast = { cell: Cell; kind: MineKind; primary: boolean };

export const key = ({ c, r }: Cell) => `${c},${r}`;
export const parseKey = (k: string): Cell => { const [c, r] = k.split(',').map(Number); return { c, r }; };

// Geometri grid dalam persen peta, sama dengan snap token di klien.
export function geometry(grid: Grid) {
  const cw = 100 / grid.columns;
  const ch = cw * grid.width / grid.height;
  const ox = ((grid.offsetX ?? 0) / 100) * cw;
  const oy = ((grid.offsetY ?? 0) / 100) * ch;
  const cols = Math.max(1, Math.ceil((100 - ox) / cw - 1e-9));
  const rows = Math.max(1, Math.ceil((100 - oy) / ch - 1e-9));
  return { cw, ch, ox, oy, cols, rows };
}
export function cellOf(p: Point, grid: Grid): Cell {
  const g = geometry(grid);
  return { c: Math.floor((p.x - g.ox) / g.cw + 1e-9), r: Math.floor((p.y - g.oy) / g.ch + 1e-9) };
}
export function cellCenter({ c, r }: Cell, grid: Grid): Point {
  const g = geometry(grid);
  const clip = (start: number, size: number) => (Math.max(0, start) + Math.min(100, start + size)) / 2;
  return { x: clip(g.ox + c * g.cw, g.cw), y: clip(g.oy + r * g.ch, g.ch) };
}
export const inArea = (a: Area, { c, r }: Cell) => c >= a.c0 && c <= a.c1 && r >= a.r0 && r <= a.r1;
export function clampArea(a: Area, grid: Grid): Area {
  const g = geometry(grid);
  const fix = (v: number, max: number) => Math.max(0, Math.min(max - 1, Math.round(v)));
  const c0 = fix(Math.min(a.c0, a.c1), g.cols), c1 = fix(Math.max(a.c0, a.c1), g.cols);
  const r0 = fix(Math.min(a.r0, a.r1), g.rows), r1 = fix(Math.max(a.r0, a.r1), g.rows);
  return { c0, r0, c1, r1 };
}
export function neighbors(a: Area, { c, r }: Cell): Cell[] {
  const out: Cell[] = [];
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
    if (!dc && !dr) continue;
    const n = { c: c + dc, r: r + dr };
    if (inArea(a, n)) out.push(n);
  }
  return out;
}
function areaCells(a: Area): Cell[] {
  const out: Cell[] = [];
  for (let r = a.r0; r <= a.r1; r++) for (let c = a.c0; c <= a.c1; c++) out.push({ c, r });
  return out;
}
// Jumlah ranjau di sekitar kotak (ranjau aktif maupun yang sudah meledak).
export function countAround(f: Pick<Minefield, 'area' | 'mines' | 'craters'>, cell: Cell) {
  return neighbors(f.area, cell).filter(n => f.mines[key(n)] || f.craters[key(n)]).length;
}

export function newMinefield(area: Area): Minefield {
  return { area, entry: null, exit: null, density: 0.18, kinds: [...mineKinds], poles: 3, armed: false, mines: {}, open: {}, craters: {}, flags: {}, polesLeft: 3 };
}

// Buka kotak aman; kotak bernilai 0 ikut membuka tetangganya (seperti Minesweeper).
export function openCell(f: Minefield, cell: Cell) {
  const queue = [cell];
  let changed = false;
  while (queue.length) {
    const cur = queue.pop()!;
    const k = key(cur);
    if (!inArea(f.area, cur) || k in f.open || f.mines[k] || f.craters[k]) continue;
    const n = countAround(f, cur);
    f.open[k] = n;
    delete f.flags[k];
    changed = true;
    if (n === 0) queue.push(...neighbors(f.area, cur));
  }
  return changed;
}

// Pemecah logika: apakah dari kotak masuk, pintu keluar (atau seluruh kotak aman) bisa dicapai tanpa menebak.
export function solvable(area: Area, mines: Set<string>, entry: Cell, exit: Cell | null) {
  const open = new Map<string, number>();
  const known = new Set<string>();
  const around = (cell: Cell) => neighbors(area, cell).filter(n => mines.has(key(n))).length;
  const reveal = (start: Cell) => {
    const queue = [start];
    while (queue.length) {
      const cur = queue.pop()!;
      const k = key(cur);
      if (open.has(k) || mines.has(k)) continue;
      const n = around(cur);
      open.set(k, n);
      if (n === 0) queue.push(...neighbors(area, cur));
    }
  };
  reveal(entry);
  const safeTotal = areaCells(area).length - mines.size;
  for (let guard = 0; guard < 2000; guard++) {
    if (exit ? open.has(key(exit)) : open.size >= safeTotal) return true;
    const constraints: { cells: string[]; need: number }[] = [];
    for (const [k, n] of open) {
      const ns = neighbors(area, parseKey(k)).map(key);
      const unknown = ns.filter(x => !open.has(x) && !known.has(x));
      if (!unknown.length) continue;
      constraints.push({ cells: unknown, need: n - ns.filter(x => known.has(x)).length });
    }
    const safe = new Set<string>(), mine = new Set<string>();
    for (const { cells, need } of constraints) {
      if (need === 0) cells.forEach(x => safe.add(x));
      else if (need === cells.length) cells.forEach(x => mine.add(x));
    }
    // Aturan himpunan bagian: A ⊂ B, maka B \ A berisi need(B) - need(A) ranjau.
    if (!safe.size && !mine.size)
      for (const a of constraints) for (const b of constraints) {
        if (a === b || a.cells.length >= b.cells.length) continue;
        const setB = new Set(b.cells);
        if (!a.cells.every(x => setB.has(x))) continue;
        const rest = b.cells.filter(x => !a.cells.includes(x));
        const need = b.need - a.need;
        if (need === 0) rest.forEach(x => safe.add(x));
        else if (need === rest.length) rest.forEach(x => mine.add(x));
      }
    if (!safe.size && !mine.size) return false;
    mine.forEach(x => known.add(x));
    safe.forEach(x => reveal(parseKey(x)));
  }
  return false;
}

// Acak ranjau sampai papan bisa dipecahkan dengan logika; kalau sulit, kepadatan diturunkan sedikit demi sedikit.
export function armMinefield(f: Minefield, random: (max: number) => number) {
  const entry = f.entry ?? { c: f.area.c0, r: f.area.r0 };
  f.entry = entry;
  const reserved = new Set([key(entry), ...neighbors(f.area, entry).map(key), ...(f.exit ? [key(f.exit)] : [])]);
  const pool = areaCells(f.area).filter(cell => !reserved.has(key(cell)));
  const kinds: MineKind[] = ['fire'];
  f.kinds = kinds;
  let count = Math.round(pool.length * Math.max(0.05, Math.min(0.35, f.density)));
  let chosen = new Set<string>();
  for (let attempt = 0; count > 0; attempt++) {
    const cells = [...pool];
    for (let i = cells.length - 1; i > 0; i--) { const j = random(i + 1); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    chosen = new Set(cells.slice(0, count).map(key));
    if (solvable(f.area, chosen, entry, f.exit)) break;
    if (attempt % 40 === 39) count = Math.floor(count * 0.9);
    chosen = new Set();
  }
  f.mines = Object.fromEntries([...chosen].map(k => [k, kinds[random(kinds.length)]]));
  f.open = {}; f.craters = {}; f.flags = {}; delete f.revealAll;
  f.polesLeft = f.poles;
  f.armed = true;
  openCell(f, entry);
  return chosen.size;
}

// Kotak yang dilewati garis a→b, berurutan, tanpa kotak awal (penelusuran grid DDA).
// Garis yang lewat tepat di titik sudut dihitung pindah diagonal, tanpa menyentuh dua kotak di sampingnya;
// jadi langkah diagonal satu kotak hanya menginjak kotak tujuan.
export function pathCells(a: Point, b: Point, grid: Grid): Cell[] {
  // Token di ladang selalu berpindah dari kotak ke kotak: tarik garis dari TENGAH kotak awal ke TENGAH kotak
  // tujuan (satuan kotak), supaya selisih pembulatan koordinat tidak menggeser garis diagonal dari titik sudut.
  const start = cellOf(a, grid);
  const end = cellOf(b, grid);
  const u0 = start.c + 0.5, v0 = start.r + 0.5;
  const u1 = end.c + 0.5, v1 = end.r + 0.5;
  let { c, r } = start;
  const du = u1 - u0, dv = v1 - v0;
  const stepC = Math.sign(du), stepR = Math.sign(dv);
  const tDeltaC = stepC ? Math.abs(1 / du) : Infinity, tDeltaR = stepR ? Math.abs(1 / dv) : Infinity;
  let tMaxC = stepC > 0 ? (c + 1 - u0) / du : stepC < 0 ? (c - u0) / du : Infinity;
  let tMaxR = stepR > 0 ? (r + 1 - v0) / dv : stepR < 0 ? (r - v0) / dv : Infinity;
  const out: Cell[] = [];
  const eps = 1e-9;
  for (let guard = 0; guard < 10000 && (c !== end.c || r !== end.r); guard++) {
    if (Math.abs(tMaxC - tMaxR) < eps) { c += stepC; r += stepR; tMaxC += tDeltaC; tMaxR += tDeltaR; }
    else if (tMaxC < tMaxR) { c += stepC; tMaxC += tDeltaC; }
    else { r += stepR; tMaxR += tDeltaR; }
    if (tMaxC > 1 + eps && tMaxR > 1 + eps && (c !== end.c || r !== end.r)) { out.push({ c, r }); c = end.c; r = end.r; }
    out.push({ c, r });
  }
  return out;
}

// Ledakkan ranjau; ranjau berantai ikut meledakkan ranjau tetangganya.
function detonate(f: Minefield, cell: Cell, primary: boolean, blasts: Blast[]) {
  const k = key(cell);
  const kind = f.mines[k];
  if (!kind) return;
  delete f.mines[k];
  delete f.flags[k];
  f.craters[k] = kind;
  blasts.push({ cell, kind, primary });
}

// Token berjalan dari `from` ke `to`. Mengembalikan titik berhenti (kalau ada ledakan) dan daftar ledakan.
export function walkField(f: Minefield, grid: Grid, from: Point, to: Point): { stop: Point | null; blasts: Blast[]; changed: boolean } {
  if (!f.armed) return { stop: null, blasts: [], changed: false };
  let changed = false;
  let previous = cellOf(from, grid);
  for (const cell of pathCells(from, to, grid)) {
    if (inArea(f.area, cell)) {
      const k = key(cell);
      if (f.mines[k]) {
        const blasts: Blast[] = [];
        detonate(f, cell, true, blasts);
        // Token berhenti di kawah.
        return { stop: cellCenter(cell, grid), blasts, changed: true };
      }
      if (!f.craters[k]) changed = openCell(f, cell) || changed;
    }
    previous = cell;
  }
  return { stop: null, blasts: [], changed };
}

// Tongkat 10 kaki: ketuk kotak di samping token tanpa menginjaknya.
export function pokeCell(f: Minefield, target: Cell): { blasts: Blast[]; opened: boolean } {
  const blasts: Blast[] = [];
  if (f.mines[key(target)]) { detonate(f, target, true, blasts); return { blasts, opened: false }; }
  return { blasts, opened: openCell(f, target) };
}

// Tampilan untuk pemain: ranjau yang belum meledak dirahasiakan.
export function minefieldView(f: Minefield, dm: boolean): Minefield {
  return { ...f, mines: dm || f.revealAll ? { ...f.mines } : {} };
}

// Ladang dari versi lama bisa berisi jenis ranjau lain; semuanya kini ranjau api.
export function normalizeMinefield(f: Minefield) {
  for (const bag of [f.mines, f.craters]) for (const k of Object.keys(bag)) bag[k] = 'fire';
  f.kinds = ['fire'];
  return f;
}
