// Lantai Jebakan: lapisan kotak di atas peta (angka, kawah, bendera) dan panel kontrol.
import { useEffect, useRef, useState } from "react";
import type { Grid } from "../server/tabletop";
import { geometry, key, type Cell, type MineKind, type Minefield } from "../server/minefield";

export type MineMode = "flag" | "poke" | "area" | "entry" | "exit" | null;
export type MineBurst = { id: string; x: number; y: number; kind: MineKind };
export const mineIcon: Record<MineKind, string> = { fire: "🔥" };
// Pengganti angka untuk pemain: bunga mekar berwarna (urutan warna angka Minesweeper klasik).
export const blooms: { name: string; color: string }[] = [
  { name: "", color: "" },
  { name: "biru", color: "#4a8dff" },
  { name: "hijau", color: "#3fbf5a" },
  { name: "merah", color: "#ff4d4d" },
  { name: "ungu", color: "#a066ff" },
  { name: "oranye", color: "#ff9a2e" },
  { name: "toska", color: "#2fd0c0" },
  { name: "hitam", color: "#1b1b1b" },
  { name: "putih", color: "#f7f7f2" },
];
// Jumlah bunga di kotak = jumlah bunga ledak di 8 kotak sekitarnya; warnanya ikut angka (1 biru, 2 hijau, 3 merah, ...).
const bloomLayout: [number, [number, number][]][] = [
  [0, []],
  [1, [[0, 0]]],
  [0.62, [[-5, 0], [5, 0]]],
  [0.56, [[0, -5], [-5.2, 4], [5.2, 4]]],
  [0.52, [[-5, -5], [5, -5], [-5, 5], [5, 5]]],
  [0.46, [[-6, -6], [6, -6], [0, 0], [-6, 6], [6, 6]]],
  [0.44, [[-6.5, -5.5], [0, -5.5], [6.5, -5.5], [-6.5, 5.5], [0, 5.5], [6.5, 5.5]]],
  [0.42, [[0, 0], [0, -7.5], [6.5, -3.7], [6.5, 3.7], [0, 7.5], [-6.5, 3.7], [-6.5, -3.7]]],
  [0.4, [[0, -8], [5.7, -5.7], [8, 0], [5.7, 5.7], [0, 8], [-5.7, 5.7], [-8, 0], [-5.7, -5.7]]],
];
export function Bloom({ n }: { n: number }) {
  const count = Math.max(1, Math.min(8, n));
  const { color } = blooms[count];
  const [size, spots] = bloomLayout[count];
  return (
    <svg className="mf-bloom" viewBox="-12 -12 24 24" aria-hidden="true">
      {spots.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${size})`}>
          {[0, 1, 2, 3, 4].map((k) => <ellipse key={k} cx="0" cy="-5.4" rx="3.6" ry="5.4" fill={color} stroke="#000a" strokeWidth={0.7 / size} transform={`rotate(${k * 72 + i * 17})`} />)}
          <circle r="3" fill="#ffe27a" stroke="#0008" strokeWidth={0.6 / size} />
        </g>
      ))}
    </svg>
  );
}

// Kotak di bawah pointer, dalam koordinat grid scene.
export function cellAt(event: { clientX: number; clientY: number }, rect: DOMRect, grid: Grid): Cell {
  const g = geometry(grid);
  const x = ((event.clientX - rect.left) / rect.width) * 100, y = ((event.clientY - rect.top) / rect.height) * 100;
  return { c: Math.floor((x - g.ox) / g.cw), r: Math.floor((y - g.oy) / g.ch) };
}

// Gambar satu kelompok bunga (sama dengan <Bloom>) langsung ke kanvas.
function paintBloom(ctx: CanvasRenderingContext2D, cx: number, cy: number, cell: number, n: number) {
  const count = Math.max(1, Math.min(8, n));
  const { color } = blooms[count];
  const [size, spots] = bloomLayout[count];
  const unit = (cell * 0.92) / 24;
  spots.forEach(([x, y], i) => {
    ctx.save();
    ctx.translate(cx + x * unit, cy + y * unit);
    ctx.scale(size * unit, size * unit);
    for (let k = 0; k < 5; k++) {
      ctx.save();
      ctx.rotate(((k * 72 + i * 17) * Math.PI) / 180);
      ctx.beginPath();
      ctx.ellipse(0, -5.4, 3.6, 5.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 0.7 / size;
      ctx.strokeStyle = "#000000aa";
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fillStyle = "#ffe27a";
    ctx.fill();
    ctx.lineWidth = 0.6 / size;
    ctx.strokeStyle = "#00000088";
    ctx.stroke();
    ctx.restore();
  });
}

// Pilihan GM "Tampilkan letak ranjau" (hanya di browser GM): dipakai bersama panel dan lapisan peta.
const SHOW_MINES_KEY = "meja-dm-show-mines";
const readShowMines = () => { try { return localStorage.getItem(SHOW_MINES_KEY) !== "off"; } catch { return true; } };
export function useShowMines(): [boolean, (on: boolean) => void] {
  const [show, setShow] = useState(readShowMines);
  useEffect(() => {
    const sync = () => setShow(readShowMines());
    window.addEventListener("mf-show-mines", sync);
    return () => window.removeEventListener("mf-show-mines", sync);
  }, []);
  const set = (on: boolean) => {
    try { localStorage.setItem(SHOW_MINES_KEY, on ? "on" : "off"); } catch { /* abaikan */ }
    setShow(on);
    window.dispatchEvent(new Event("mf-show-mines"));
  };
  return [show, set];
}

// Seluruh kotak ladang digambar ke satu kanvas: zoom/geser peta hanya memperbesar satu gambar,
// bukan ratusan elemen. Kanvas digambar ulang hanya saat isi ladang berubah.
function MinefieldCanvas({ field, grid, dm, showMines }: { field: Minefield; grid: Grid; dm: boolean; showMines: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const signature = JSON.stringify([field.area, field.open, field.craters, field.flags, field.mines, dm, showMines, grid.columns, grid.width, grid.height, grid.offsetX, grid.offsetY]);
  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const draw = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(2.5 * (window.devicePixelRatio || 1), 4096 / w, 4096 / h);
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext("2d")!;
      const g = geometry(grid);
      const cw = (g.cw / 100) * canvas.width, ch = (g.ch / 100) * canvas.height;
      const x0 = (g.ox / 100) * canvas.width, y0 = (g.oy / 100) * canvas.height;
      const { area } = field;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let r = area.r0; r <= area.r1; r++)
        for (let c = area.c0; c <= area.c1; c++) {
          const k = key({ c, r });
          const x = x0 + c * cw, y = y0 + r * ch, mx = x + cw / 2, my = y + ch / 2;
          const crater = field.craters[k], number = field.open[k], mine = field.mines[k];
          if (crater) {
            const q = ctx.createRadialGradient(mx, my, 0, mx, my, cw * 0.55);
            q.addColorStop(0, "#0b0806");
            q.addColorStop(0.45, "#0b0806");
            q.addColorStop(0.75, "#3a1d0ecc");
            q.addColorStop(1, "#1b171200");
            ctx.fillStyle = q;
            ctx.fillRect(x, y, cw, ch);
            // Warna isi terakhir ikut memudarkan emoji, jadi selalu pakai warna penuh sebelum menulis ikon.
            ctx.fillStyle = "#ffffff";
            ctx.font = `${Math.round(cw * 0.42)}px serif`;
            ctx.fillText((mineIcon[crater] ?? "🔥"), mx, my);
            continue;
          }
          if (number !== undefined) {
            ctx.fillStyle = "#fff4cf61";
            ctx.fillRect(x, y, cw, ch);
            ctx.lineWidth = Math.max(1, cw * 0.02);
            ctx.strokeStyle = "#fff4cf80";
            ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
            if (number) {
              paintBloom(ctx, mx, my, Math.min(cw, ch), number);
              if (dm) {
                const s = Math.round(cw * 0.26);
                ctx.font = `700 ${s}px system-ui, sans-serif`;
                const bw = ctx.measureText(String(number)).width + s * 0.5;
                ctx.fillStyle = "#000000bb";
                ctx.fillRect(x + cw - bw - cw * 0.05, y + ch - s * 1.2 - ch * 0.03, bw, s * 1.2);
                ctx.fillStyle = "#fff";
                ctx.fillText(String(number), x + cw - bw / 2 - cw * 0.05, y + ch - s * 0.6 - ch * 0.03);
              }
            }
            continue;
          }
          ctx.fillStyle = "#0a120826";
          ctx.fillRect(x, y, cw, ch);
          ctx.lineWidth = Math.max(1, cw * 0.02);
          ctx.strokeStyle = "#ffffff2e";
          ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
          // Letak ranjau (GM, atau semua orang kalau GM menampilkannya): kotak merah + gambar bom vektor.
          if (mine && showMines) {
            const u = cw / 100;
            ctx.fillStyle = "#e0313a47";
            ctx.fillRect(x, y, cw, ch);
            ctx.lineWidth = Math.max(1.5, 4 * u);
            ctx.strokeStyle = "#ff5a5fcc";
            ctx.strokeRect(x + 2 * u, y + 2 * u, cw - 4 * u, ch - 4 * u);
            const bx = x + 50 * u, by = y + 56 * u, br = 22 * u;
            ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
            ctx.fillStyle = "#151515"; ctx.fill();
            ctx.lineWidth = 3 * u; ctx.strokeStyle = "#ffffffaa"; ctx.stroke();
            ctx.beginPath(); ctx.arc(bx - 7 * u, by - 7 * u, 6 * u, 0, Math.PI * 2); ctx.fillStyle = "#ffffff55"; ctx.fill();
            ctx.fillStyle = "#3a3a3a"; ctx.fillRect(bx + 8 * u, by - br - 4 * u, 12 * u, 10 * u);
            ctx.beginPath(); ctx.moveTo(bx + 14 * u, by - br - 4 * u); ctx.quadraticCurveTo(bx + 26 * u, by - br - 18 * u, bx + 34 * u, by - br - 10 * u);
            ctx.lineWidth = 3 * u; ctx.strokeStyle = "#d9b26a"; ctx.stroke();
            ctx.beginPath(); ctx.arc(bx + 35 * u, by - br - 10 * u, 6 * u, 0, Math.PI * 2); ctx.fillStyle = "#ffcf4a"; ctx.fill();
            ctx.beginPath(); ctx.arc(bx + 35 * u, by - br - 10 * u, 3 * u, 0, Math.PI * 2); ctx.fillStyle = "#fff6d0"; ctx.fill();
          }
          if (field.flags[k]) {
            // Bendera vektor: tiang gelap dan kain merah bergaris tepi, terbaca di atas rumput maupun bunga.
            const u = cw / 100;
            ctx.lineCap = "round";
            ctx.lineWidth = 7 * u;
            ctx.strokeStyle = "#000000aa";
            ctx.beginPath(); ctx.moveTo(x + 30 * u, y + 88 * u); ctx.lineTo(x + 30 * u, y + 10 * u); ctx.stroke();
            ctx.lineWidth = 4.5 * u;
            ctx.strokeStyle = "#e2cfa2";
            ctx.beginPath(); ctx.moveTo(x + 30 * u, y + 88 * u); ctx.lineTo(x + 30 * u, y + 10 * u); ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x + 32 * u, y + 10 * u); ctx.lineTo(x + 86 * u, y + 30 * u); ctx.lineTo(x + 32 * u, y + 52 * u); ctx.closePath();
            ctx.fillStyle = "#e8323c";
            ctx.fill();
            ctx.lineWidth = 2.5 * u;
            ctx.strokeStyle = "#000000b0";
            ctx.stroke();
            ctx.beginPath(); ctx.ellipse(x + 30 * u, y + 89 * u, 11 * u, 4 * u, 0, 0, Math.PI * 2);
            ctx.fillStyle = "#00000066";
            ctx.fill();
          }
        }
    };
    draw();
    // Ukuran kanvas peta berubah saat jendela berubah ukuran (bukan saat zoom).
    const observer = new ResizeObserver(draw);
    observer.observe(host);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  return <canvas ref={ref} className="mf-canvas" aria-hidden="true" />;
}

export function MinefieldLayer({ field, grid, dm, mode, areaStart, bursts, onPick, preview }: {
  field: Minefield;
  grid: Grid;
  dm: boolean;
  mode: MineMode;
  areaStart: Cell | null;
  bursts: MineBurst[];
  onPick: (cell: Cell) => void;
  // Kotak yang akan diinjak kalau seretan dilepas sekarang (jalur lurus dari titik awal).
  preview?: Cell[];
}) {
  const g = geometry(grid);
  const box = (c: number, r: number, w = 1, h = 1) => ({ left: `${g.ox + c * g.cw}%`, top: `${g.oy + r * g.ch}%`, width: `${g.cw * w}%`, height: `${g.ch * h}%` });
  const { area } = field;
  const picking = !!mode;
  const [hover, setHover] = useState<Cell | null>(null);
  const [showMines] = useShowMines();
  return (
    <div
      className={`minefield-layer${picking ? " picking" : ""}`}
      aria-hidden={!picking}
      onPointerDown={(e) => { if (picking) e.stopPropagation(); }}
      onPointerMove={(e) => { if (picking) { const cell = cellAt(e, e.currentTarget.getBoundingClientRect(), grid); if (cell.c !== hover?.c || cell.r !== hover?.r) setHover(cell); } }}
      onPointerLeave={() => setHover(null)}
      onClick={(e) => { if (picking) { e.stopPropagation(); onPick(cellAt(e, e.currentTarget.getBoundingClientRect(), grid)); } }}
    >
      {field.armed && <MinefieldCanvas field={field} grid={grid} dm={dm} showMines={!dm || showMines} />}
      <div className={`mf-area${field.armed ? "" : " draft"}`} style={box(area.c0, area.r0, area.c1 - area.c0 + 1, area.r1 - area.r0 + 1)} />
      {picking && hover && <div className="mf-hover" style={box(hover.c, hover.r)} />}
      {preview?.filter((cell) => cell.c >= area.c0 && cell.c <= area.c1 && cell.r >= area.r0 && cell.r <= area.r1).map((cell, i, list) => {
        const k = key(cell);
        const state = field.craters[k] || k in field.open ? "safe" : "unknown";
        return <div key={k} className={`mf-path mf-path-${state}${i === list.length - 1 ? " last" : ""}`} style={box(cell.c, cell.r)} />;
      })}
      {field.entry && <div className="mf-gate mf-entry" style={box(field.entry.c, field.entry.r)}><small>MASUK</small></div>}
      {field.exit && <div className="mf-gate mf-exit" style={box(field.exit.c, field.exit.r)}><small>KELUAR</small></div>}
      {dm && mode === "area" && areaStart && <div className="mf-corner" style={box(areaStart.c, areaStart.r)} />}
      {bursts.map((b) => <div key={b.id} className={`mf-burst mf-burst-${b.kind}`} style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${g.cw * 2.2}%` }}><i /><span>{mineIcon[b.kind] ?? "🔥"}</span></div>)}
    </div>
  );
}

export function MinefieldPanel({ field, dm, connected, mode, setMode, act }: {
  field: Minefield;
  dm: boolean;
  connected: boolean;
  mode: MineMode;
  setMode: (mode: MineMode) => void;
  act: (payload: Record<string, unknown>) => void;
}) {
  const [open, setOpen] = useState(true);
  const [showMines, setShowMines] = useShowMines();
  const toggle = (m: MineMode) => setMode(mode === m ? null : m);
  const left = Object.keys(field.mines).length;
  const hint: Record<Exclude<MineMode, null>, string> = {
    flag: "Klik kotak untuk memasang atau melepas bendera.",
    poke: "Klik kotak tepat di samping tokenmu untuk mengetuknya.",
    area: "Klik sudut pertama area, lalu sudut seberangnya.",
    entry: "Klik kotak masuk (selalu aman).",
    exit: "Klik kotak keluar.",
  };
  return (
    <section className={`minefield-panel${open ? "" : " closed"}`} aria-label="Lantai Jebakan">
      <header>
        <button type="button" className="mf-title" aria-expanded={open} onClick={() => setOpen(!open)}>💣 Lantai Jebakan</button>
        {field.armed && <span className="mf-poles" title="Tongkat 10 kaki tersisa">🦯 {field.polesLeft}</span>}
      </header>
      {open && <>
        {field.armed && (
          <div className="mf-row">
            <button type="button" aria-pressed={mode === "flag"} disabled={!connected} onClick={() => toggle("flag")}>🚩 Bendera</button>
            <button type="button" aria-pressed={mode === "poke"} disabled={!connected || field.polesLeft <= 0} onClick={() => toggle("poke")}>🦯 Tongkat</button>
          </div>
        )}
        {dm && (
          <div className="mf-dm">
            <p className="mf-status">{field.armed ? `Aktif · ${left} ranjau tersisa · ${Object.keys(field.craters).length} meledak` : "Draf · belum terlihat pemain"}</p>
            {field.armed && (
              <label className="board-checkbox mf-show-mines" title="Hanya di layarmu. Matikan saat layar sedang dibagikan ke pemain.">
                <input type="checkbox" checked={showMines} onChange={(e) => setShowMines(e.target.checked)} />
                Tampilkan letak ranjau (hanya GM)
              </label>
            )}
            {!field.armed && <>
              <div className="mf-row">
                <button type="button" aria-pressed={mode === "area"} onClick={() => toggle("area")}>Atur area</button>
                <button type="button" aria-pressed={mode === "entry"} onClick={() => toggle("entry")}>Masuk</button>
                <button type="button" aria-pressed={mode === "exit"} onClick={() => toggle("exit")}>Keluar</button>
              </div>
              <label>Kepadatan ranjau · {Math.round(field.density * 100)}%
                <input type="range" min={5} max={35} step={1} defaultValue={Math.round(field.density * 100)} onPointerUp={(e) => act({ type: "mine:setup", density: e.currentTarget.valueAsNumber / 100 })} onKeyUp={(e) => act({ type: "mine:setup", density: e.currentTarget.valueAsNumber / 100 })} />
              </label>
              <label>Tongkat 10 kaki (jatah party)
                <input type="number" min={0} max={20} value={field.poles} onChange={(e) => act({ type: "mine:setup", poles: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0 })} />
              </label>
            </>}
            <div className="mf-row">
              {field.armed
                ? <>
                    <button type="button" title="Perlihatkan atau sembunyikan letak ranjau di layar PEMAIN" onClick={() => act({ type: "mine:reveal" })}>{field.revealAll ? "Sembunyikan dari pemain" : "Bocorkan ke pemain"}</button>
                    <button type="button" aria-pressed={!!field.legend} onClick={() => act({ type: "mine:legend" })}>{field.legend ? "Arti warna: terlihat" : "Arti warna: rahasia"}</button>
                    <button type="button" onClick={() => { if (confirm("Ladang dikembalikan ke draf. Semua angka, kawah, dan bendera hilang. Lanjut?")) act({ type: "mine:setup" }); }}>Ke draf</button>
                  </>
                : <button type="button" className="mf-arm" disabled={!connected} onClick={() => { setMode(null); act({ type: "mine:arm" }); }}>Acak &amp; aktifkan</button>}
              <button type="button" className="mf-remove" onClick={() => { if (confirm("Hapus lantai jebakan dari scene ini?")) { setMode(null); act({ type: "mine:clear" }); } }}>Hapus</button>
            </div>
          </div>
        )}
        {(dm || field.legend) && (
          // Arti warna bunga: GM selalu melihatnya; pemain hanya kalau GM membukanya.
          <div className="mf-legend" aria-label="Arti warna bunga">
            {blooms.slice(1).map((b, i) => <span key={b.name} title={`${i + 1} bunga ${b.name} = ${i + 1} bunga ledak di sekitarnya`}><Bloom n={i + 1} />{i + 1}</span>)}
          </div>
        )}
        {mode ? <p className="mf-hint">{hint[mode]}</p>
          : dm ? <p className="mf-hint">Pemain melihat bunga, bukan angka. {field.legend ? "Arti warna sedang terlihat oleh pemain." : "Arti warna masih rahasia bagi pemain; bacakan atau biarkan mereka menebak."}</p>
          : <p className="mf-hint">{field.legend ? "Jumlah bunga di kotak = jumlah bunga ledak di 8 kotak sekitarnya. Kotak terang tanpa bunga aman." : "Bunga yang tumbuh di kotak memberi tanda bahaya di sekitarnya. Kotak terang tanpa bunga aman."}</p>}
      </>}
    </section>
  );
}
