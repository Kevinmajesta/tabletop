// Generator "Labirin Minotaur" (oneshot Ariadne): maze besar + ruangan penanda + arena di tengah.
// Hasil: public/maps/labirin-minotaur.layout.js (dipakai renderer HTML) dan public/maps/labirin-minotaur-dinding.json
// (format "meja-dinding", diimpor lewat menu DM → Impor dinding).
// Jalankan: node scripts/generate-labyrinth.mjs [seed]
import { writeFileSync } from 'node:fs';

const seed = Number(process.argv[2] || 7341);
const C = 72, R = 54; // sel maze; tiap sel = 3 kotak grid (lorong 15 ft)
let s = seed >>> 0;
const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(rnd() * list.length)];

// H[r][c]: dinding di tepi atas sel (r,c), r = 0..R. V[r][c]: dinding di tepi kiri sel (r,c), c = 0..C.
const H = Array.from({ length: R + 1 }, () => Array(C).fill(true));
const V = Array.from({ length: R }, () => Array(C + 1).fill(true));
const room = Array.from({ length: R }, () => Array(C).fill(-1));

// Ruangan penanda (koordinat sel). openings: jumlah celah ke maze.
const rooms = [
  { id: 'arena', name: 'Arena Minotaur', x: 31, y: 22, w: 10, h: 10, gates: true },
  { id: 'gerbang', name: 'Aula Gerbang Ariadne', x: 33, y: 49, w: 6, h: 5, openings: 2 },
  { id: 'poseidon', name: 'Kolam Poseidon', x: 7, y: 6, w: 7, h: 5, openings: 3 },
  { id: 'patung', name: 'Aula Patung', x: 55, y: 7, w: 8, h: 4, openings: 3 },
  { id: 'daedalus', name: 'Bengkel Daedalus', x: 8, y: 40, w: 6, h: 5, openings: 2 },
  { id: 'harta', name: 'Ruang Harta', x: 61, y: 43, w: 4, h: 4, openings: 1 },
  { id: 'tulang', name: 'Lubang Tulang', x: 18, y: 23, w: 5, h: 5, openings: 3 },
  { id: 'kuil', name: 'Kuil Banteng', x: 51, y: 26, w: 5, h: 4, openings: 2 },
];
rooms.forEach((rm, i) => {
  for (let y = rm.y; y < rm.y + rm.h; y++) for (let x = rm.x; x < rm.x + rm.w; x++) {
    room[y][x] = i;
    if (x > rm.x) V[y][x] = false;
    if (y > rm.y) H[y][x] = false;
  }
});
const free = (x, y) => x >= 0 && y >= 0 && x < C && y < R && room[y][x] === -1;
const open = (x, y, dir) => { if (dir === 'n') H[y][x] = false; if (dir === 's') H[y + 1][x] = false; if (dir === 'w') V[y][x] = false; if (dir === 'e') V[y][x + 1] = false; };
const step = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };

// Maze: recursive backtracker (iteratif) di semua sel bukan ruangan.
const seen = Array.from({ length: R }, () => Array(C).fill(false));
const stack = [[0, 0]];
seen[0][0] = true;
while (stack.length) {
  const [x, y] = stack.at(-1);
  const next = Object.entries(step).filter(([, [dx, dy]]) => free(x + dx, y + dy) && !seen[y + dy][x + dx]);
  if (!next.length) { stack.pop(); continue; }
  const [dir, [dx, dy]] = pick(next);
  open(x, y, dir);
  seen[y + dy][x + dx] = true;
  stack.push([x + dx, y + dy]);
}

// Celah ruangan ke maze (disebar ke sisi yang berbeda), gerbang arena = pintu di tengah tiap sisi.
const doors = [];
const edgesOf = (rm) => {
  const list = [];
  for (let x = rm.x; x < rm.x + rm.w; x++) {
    if (free(x, rm.y - 1)) list.push({ side: 'n', x, y: rm.y });
    if (free(x, rm.y + rm.h)) list.push({ side: 's', x, y: rm.y + rm.h - 1 });
  }
  for (let y = rm.y; y < rm.y + rm.h; y++) {
    if (free(rm.x - 1, y)) list.push({ side: 'w', x: rm.x, y });
    if (free(rm.x + rm.w, y)) list.push({ side: 'e', x: rm.x + rm.w - 1, y });
  }
  return list;
};
const doorMark = (x, y, side) => {
  const pt = (cx, cy) => ({ x: (cx / C) * 100, y: (cy / R) * 100 });
  if (side === 'n') return { kind: 'door', a: pt(x, y), b: pt(x + 1, y) };
  if (side === 's') return { kind: 'door', a: pt(x, y + 1), b: pt(x + 1, y + 1) };
  if (side === 'w') return { kind: 'door', a: pt(x, y), b: pt(x, y + 1) };
  return { kind: 'door', a: pt(x + 1, y), b: pt(x + 1, y + 1) };
};
for (const rm of rooms) {
  if (rm.gates) {
    const mx = rm.x + Math.floor(rm.w / 2), my = rm.y + Math.floor(rm.h / 2);
    for (const [side, x, y] of [['n', mx, rm.y], ['s', mx, rm.y + rm.h - 1], ['w', rm.x, my], ['e', rm.x + rm.w - 1, my]]) {
      open(x, y, side);
      doors.push(doorMark(x, y, side));
    }
    continue;
  }
  const bySide = {};
  for (const e of edgesOf(rm)) (bySide[e.side] ||= []).push(e);
  const sides = Object.keys(bySide).sort(() => rnd() - 0.5);
  if (rm.id === 'gerbang') { for (const e of [bySide.n[1], bySide.n[bySide.n.length - 2]]) open(e.x, e.y, 'n'); continue; }
  for (let k = 0; k < rm.openings; k++) {
    const list = bySide[sides[k % sides.length]];
    const e = list[Math.floor(list.length * (0.25 + 0.5 * rnd()))];
    open(e.x, e.y, e.side);
  }
}
// Pintu masuk labirin di tepi selatan (pintu tertutup di dinding luar, tengah Aula Gerbang).
const gate = rooms.find((r) => r.id === 'gerbang');
const gx = gate.x + Math.floor(gate.w / 2) - 1;
for (const x of [gx, gx + 1]) { H[R][x] = false; }
doors.push({ kind: 'door', a: { x: (gx / C) * 100, y: 100 }, b: { x: ((gx + 2) / C) * 100, y: 100 } });

// Braid: sebagian jalan buntu dibuka supaya ada putaran (kejar-kejaran dengan Minotaur).
const wallsAround = (x, y) => ['n', 's', 'w', 'e'].filter((d) => (d === 'n' ? H[y][x] : d === 's' ? H[y + 1][x] : d === 'w' ? V[y][x] : V[y][x + 1]));
let braided = 0;
for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
  if (!free(x, y) || wallsAround(x, y).length !== 3 || rnd() > 0.32) continue;
  const opts = wallsAround(x, y).filter((d) => free(x + step[d][0], y + step[d][1]));
  if (opts.length) { open(x, y, pick(opts)); braided++; }
}

// Zona lantai: empat kuadran dengan batas bergelombang; arena punya zona sendiri.
const zone = [];
for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
  const rm = room[y][x] >= 0 ? rooms[room[y][x]] : null;
  if (rm?.id === 'arena') { zone.push('arena'); continue; }
  const bx = C / 2 + 3 * Math.sin(y * 0.31) + 2 * Math.sin(y * 0.09 + 1.3);
  const by = R / 2 + 3 * Math.sin(x * 0.27 + 0.7) + 2 * Math.sin(x * 0.07);
  zone.push(y < by ? (x < bx ? 'marmer' : 'pasir') : (x < bx ? 'basal' : 'lumut'));
}

// Dinding: gabungkan tepi berurutan jadi segmen panjang (persen peta). Celah pintu sudah tidak ada di H/V.
const walls = [];
const P = (cx, cy) => ({ x: +((cx / C) * 100).toFixed(4), y: +((cy / R) * 100).toFixed(4) });
for (let y = 0; y <= R; y++) for (let x = 0; x < C;) {
  if (!H[y][x]) { x++; continue; }
  let e = x; while (e < C && H[y][e]) e++;
  walls.push({ a: P(x, y), b: P(e, y) }); x = e;
}
for (let x = 0; x <= C; x++) for (let y = 0; y < R;) {
  if (!V[y][x]) { y++; continue; }
  let e = y; while (e < R && V[e][x]) e++;
  walls.push({ a: P(x, y), b: P(x, e) }); y = e;
}

const layout = { seed, C, R, H, V, rooms, room, zone, doors };
writeFileSync(new URL('../public/maps/labirin-minotaur.layout.js', import.meta.url), `window.LAYOUT = ${JSON.stringify(layout)};\n`);
writeFileSync(new URL('../public/maps/labirin-minotaur-dinding.json', import.meta.url), JSON.stringify({ format: 'meja-dinding', name: 'Labirin Minotaur', columns: C * 3, walls: [...walls.map((w) => ({ kind: 'wall', ...w })), ...doors] }));
console.log(`seed ${seed}: ${C}×${R} sel, ${walls.length} dinding, ${doors.length} pintu, ${braided} jalan buntu dibuka`);
