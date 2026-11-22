// Altar Rune: lapisan Sudoku 9x9 di atas peta dan panel kontrol (pemain & GM).
import { useEffect, useState } from "react";
import type { Point } from "../server/tabletop";
import { cellBox, conflicts, DEFAULT_RECT, givensFor, indexAt, runeInfo, runes, SIZE, type Rune, type RuneAltar } from "../server/rune-altar";

type Member = { id: string; name: string; online: boolean; dm: boolean };

// Rune ditampilkan sebagai angka 1–9 (huruf serif), supaya mudah dibaca seperti Sudoku biasa.
export const runeNumber = (rune: Rune) => runes.indexOf(rune) + 1;
export function RuneGlyph({ rune, className }: { rune: Rune; className?: string }) {
  return <span className={`rune-num${className ? ` ${className}` : ""}`} aria-label={runeInfo[rune].name}>{runeNumber(rune)}</span>;
}

// Pilihan GM "Tampilkan jawaban" (hanya di browser GM, NYALA secara bawaan), dipakai bersama panel dan lapisan peta.
const ANSWER_KEY = "meja-dm-altar-answer";
const readAnswer = () => { try { return localStorage.getItem(ANSWER_KEY) !== "off"; } catch { return true; } };
function useShowAnswer(): [boolean, (on: boolean) => void] {
  const [show, setShow] = useState(readAnswer);
  useEffect(() => {
    const sync = () => setShow(readAnswer());
    window.addEventListener("altar-answer", sync);
    return () => window.removeEventListener("altar-answer", sync);
  }, []);
  return [show, (on) => { try { localStorage.setItem(ANSWER_KEY, on ? "on" : "off"); } catch { /* abaikan */ } setShow(on); window.dispatchEvent(new Event("altar-answer")); }];
}

// Titik pointer dalam persen kanvas peta.
const pointAt = (e: { clientX: number; clientY: number }, el: HTMLElement): Point => {
  const r = el.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
};
const pct = (b: { x: number; y: number; w: number; h: number }) => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });

export function RuneAltarLayer({ altar, dm, picking, onPick, standing }: {
  altar: RuneAltar;
  dm: boolean;
  picking: boolean;
  onPick: (a: Point, b: Point) => void; // dua pojok area altar (persen peta)
  standing: Point[]; // posisi token milik penonton ini
}) {
  const rect = altar.rect ?? DEFAULT_RECT;
  const [showAnswer] = useShowAnswer();
  const [corner, setCorner] = useState<Point | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  useEffect(() => { if (!picking) { setCorner(null); setHover(null); } }, [picking]);
  const bad = altar.armed && altar.showConflicts ? conflicts(altar) : new Set<number>();
  const here = new Set(standing.map((p) => indexAt(rect, p)).filter((i) => i >= 0));
  const ghost = corner && hover ? { x: Math.min(corner.x, hover.x), y: Math.min(corner.y, hover.y), w: Math.abs(hover.x - corner.x), h: Math.abs(hover.y - corner.y) } : null;
  return (
    <div
      className={`altar-layer${picking ? " picking" : ""}`}
      aria-hidden={!picking}
      onPointerDown={(e) => { if (picking) e.stopPropagation(); }}
      onPointerMove={(e) => { if (picking) setHover(pointAt(e, e.currentTarget)); }}
      onClick={(e) => {
        if (!picking) return;
        e.stopPropagation();
        const p = pointAt(e, e.currentTarget);
        if (!corner) { setCorner(p); return; }
        onPick(corner, p);
        setCorner(null);
      }}
    >
      <div className={`altar-frame${altar.armed ? "" : " draft"}${altar.solved ? " solved" : ""}${altar.wrong ? " wrong" : ""}`} style={pct({ x: rect.x0, y: rect.y0, w: rect.x1 - rect.x0, h: rect.y1 - rect.y0 })}>
        {/* Garis blok 3x3 */}
        <i className="altar-block-h" style={{ top: `${100 / 3}%` }} /><i className="altar-block-h" style={{ top: `${200 / 3}%` }} />
        <i className="altar-block-v" style={{ left: `${100 / 3}%` }} /><i className="altar-block-v" style={{ left: `${200 / 3}%` }} />
      </div>
      {altar.armed && Array.from({ length: SIZE * SIZE }, (_, i) => {
        const given = altar.givens[i];
        const placed = altar.placed[i]?.rune;
        const answer = dm && showAnswer && !given && altar.solution[i] !== placed ? altar.solution[i] : null;
        const rune = given || placed;
        return (
          <div key={i} className={`altar-cell${given ? " given" : placed ? " placed" : ""}${bad.has(i) ? " conflict" : ""}${here.has(i) ? " here" : ""}`}
            style={pct(cellBox(rect, i))}>
            {rune && <RuneGlyph rune={rune} />}
            {answer && <RuneGlyph rune={answer} className="answer" />}
          </div>
        );
      })}
      {picking && corner && <div className="altar-corner" style={{ left: `${corner.x}%`, top: `${corner.y}%` }} />}
      {picking && ghost && <div className="altar-ghost" style={pct(ghost)} />}
    </div>
  );
}

export function RuneAltarPanel({ altar, dm, connected, playerId, members, standing, picking, setPicking, act, gridColumns }: {
  altar: RuneAltar;
  gridColumns: number; // kolom grid scene; peta Altar Rune bawaan memakai 17
  dm: boolean;
  connected: boolean;
  playerId: string;
  members: Member[];
  standing: Point[];
  picking: boolean;
  setPicking: (on: boolean) => void;
  act: (payload: Record<string, unknown>) => void;
}) {
  const [open, setOpen] = useState(true);
  const [showAnswer, setShowAnswer] = useShowAnswer();
  const filled = altar.givens.filter(Boolean).length + Object.keys(altar.placed).length;
  const index = standing.map((p) => indexAt(altar.rect ?? DEFAULT_RECT, p)).find((i) => i >= 0) ?? -1;
  const mine = (r: Rune) => !altar.holders[r] || altar.holders[r] === playerId;
  const nameOf = (id?: string) => members.find((m) => m.id === id)?.name || "—";
  const current = index >= 0 ? altar.givens[index] || altar.placed[index]?.rune : null;
  const status = altar.solved ? "Altar menyala. Segel terbuka."
    : altar.wrong ? `Altar bergetar… ${altar.wrong} angka belum tepat.`
    : `${filled}/${SIZE * SIZE} kotak terisi`;
  return (
    <section className={`altar-panel${open ? "" : " closed"}`} aria-label="Altar Rune">
      <header>
        <button type="button" className="altar-title" aria-expanded={open} onClick={() => setOpen(!open)}>Altar Rune</button>
        {altar.armed && <span className={`altar-status${altar.solved ? " ok" : altar.wrong ? " bad" : ""}`}>{altar.solved ? "Terbuka" : `${filled}/${SIZE * SIZE}`}</span>}
      </header>
      {open && <>
        {altar.armed && <p className={`altar-note${altar.solved ? " ok" : altar.wrong ? " bad" : ""}`}>{status}</p>}
        {altar.armed && !dm && !altar.solved && (
          <>
            <p className="altar-hint altar-carry">Angka yang kamu bawa: {runes.filter((r) => mine(r)).length ? runes.filter((r) => mine(r)).map((r) => <RuneGlyph key={r} rune={r} />) : "tidak ada"}</p>
            {index < 0 ? <p className="altar-hint">Berdirilah di salah satu kotak altar untuk menaruh rune.</p>
              : altar.givens[index] ? <p className="altar-hint">Kotak ini berisi angka terukir {runeNumber(altar.givens[index]!)}, tidak bisa diubah.</p>
              : <>
                <p className="altar-hint">Kamu berdiri di baris {Math.floor(index / SIZE) + 1}, kolom {(index % SIZE) + 1}. Pilih angka:</p>
                <div className="altar-runes">
                  {runes.map((r) => (
                    <button key={r} type="button" disabled={!connected || !mine(r)} aria-pressed={current === r} title={mine(r) ? runeInfo[r].name : `Dibawa ${nameOf(altar.holders[r])}`} onClick={() => act({ type: "altar:place", rune: r })}>
                      <RuneGlyph rune={r} />
                    </button>
                  ))}
                </div>
                {current && <button type="button" className="altar-remove" disabled={!connected} onClick={() => act({ type: "altar:place", rune: null })}>Cabut angka</button>}
              </>}
          </>
        )}
        {dm && (
          <div className="altar-dm">
            {!altar.armed && <p className="altar-note">Draf · belum terlihat pemain</p>}
            {gridColumns !== 17 && (
              <div className="altar-grid-tip">
                <p className="altar-hint">Grid scene {gridColumns} kolom. Peta Altar Rune bawaan memakai 17 kolom supaya token pas di petak.</p>
                <button type="button" disabled={!connected} onClick={() => act({ type: "grid", columns: 17 })}>Samakan grid (17 kolom)</button>
              </div>
            )}
            {!altar.armed && (
              <div className="altar-row">
                <button type="button" aria-pressed={picking} title="Klik pojok kiri-atas altar di peta, lalu pojok kanan-bawahnya" onClick={() => setPicking(!picking)}>{picking ? "Klik 2 pojok altar…" : "Atur area"}</button>
                <button type="button" title="Pas dengan petak altar di peta Altar Rune bawaan" onClick={() => { setPicking(false); act({ type: "altar:setup", rect: "default" }); }}>Pas peta bawaan</button>
                <select aria-label="Kesulitan" value={altar.difficulty} onChange={(e) => act({ type: "altar:setup", difficulty: e.target.value })}>
                  <option value="mudah">Mudah ({givensFor.mudah} angka awal)</option>
                  <option value="sedang">Sedang ({givensFor.sedang} angka awal)</option>
                  <option value="sulit">Sulit ({givensFor.sulit} angka awal)</option>
                </select>
              </div>
            )}
            <fieldset>
              <legend>Pembawa angka</legend>
              {runes.map((r) => (
                <label key={r}>
                  <span className="altar-holder-name">{runeInfo[r].name}</span>
                  <select aria-label={`Pembawa ${runeInfo[r].name}`} value={altar.holders[r] || ""} onChange={(e) => act({ type: "altar:holders", holders: { ...altar.holders, [r]: e.target.value || undefined } })}>
                    <option value="">Siapa saja</option>
                    {members.filter((m) => !m.dm).map((m) => <option key={m.id} value={m.id}>{m.name}{m.online ? "" : " (offline)"}</option>)}
                  </select>
                </label>
              ))}
            </fieldset>
            <label className="board-checkbox"><input type="checkbox" checked={altar.showConflicts} onChange={(e) => act({ type: "altar:setup", showConflicts: e.target.checked })} />Tandai angka kembar (merah)</label>
            {altar.armed && <label className="board-checkbox"><input type="checkbox" checked={showAnswer} onChange={(e) => setShowAnswer(e.target.checked)} />Tampilkan jawaban (hanya GM)</label>}
            <div className="altar-row">
              {altar.armed
                ? <button type="button" onClick={() => { if (confirm("Kosongkan semua rune yang ditaruh pemain?")) act({ type: "altar:reset" }); }}>Kosongkan isian</button>
                : <button type="button" className="altar-arm" disabled={!connected} onClick={() => { setPicking(false); act({ type: "altar:arm" }); }}>Acak &amp; aktifkan</button>}
              {altar.armed && <button type="button" onClick={() => { if (confirm("Buat soal baru? Semua isian hilang.")) act({ type: "altar:arm" }); }}>Soal baru</button>}
              <button type="button" className="altar-delete" onClick={() => { if (confirm("Hapus altar rune dari scene ini?")) { setPicking(false); act({ type: "altar:clear" }); } }}>Hapus</button>
            </div>
            <p className="altar-hint">Aturan: setiap baris, kolom, dan blok 3×3 berisi angka 1–9 tanpa kembar. Pemain menaruh angka dengan berdiri di kotaknya.</p>
          </div>
        )}
      </>}
    </section>
  );
}
