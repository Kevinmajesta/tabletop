import { useState } from "react";
import { Heart, Minus, Plus, X } from "lucide-react";
import type { BoardToken } from "../server/tabletop";
import StatBlock, { useMonsterStats, type RollMode } from "./StatBlock";
import "./monster-sheet.css";

// Kontrol HP token monster (GM): ±1, isi langsung, atau damage/pulihkan sejumlah angka.
// HP dibatasi 0 sampai HP maksimal.
function HpControl({ hp, maxHp, onChange }: { hp: number; maxHp: number; onChange: (patch: { hp?: number; maxHp?: number }) => void }) {
  const [amount, setAmount] = useState("");
  const clamp = (v: number) => Math.max(0, Math.min(maxHp, Math.round(v)));
  const n = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(n) && n > 0;
  const apply = (sign: 1 | -1) => { if (!valid) return; onChange({ hp: clamp(hp + sign * n) }); setAmount(""); };
  const pct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;
  return (
    <section className="ms-hp-edit" aria-label="Ubah HP">
      <div className="ms-hp-bar" aria-hidden="true"><i data-low={pct <= 25 || undefined} style={{ width: `${pct}%` }} /></div>
      <div className="ms-hp-row">
        <Heart size={15} aria-hidden="true" />
        <button type="button" aria-label="Kurangi 1 HP" disabled={hp <= 0} onClick={() => onChange({ hp: clamp(hp - 1) })}><Minus size={14} /></button>
        <input type="number" aria-label="HP sekarang" min={0} max={maxHp} value={hp} onChange={(e) => { if (Number.isFinite(e.target.valueAsNumber)) onChange({ hp: clamp(e.target.valueAsNumber) }); }} />
        <button type="button" aria-label="Tambah 1 HP" disabled={hp >= maxHp} onClick={() => onChange({ hp: clamp(hp + 1) })}><Plus size={14} /></button>
        <span>/</span>
        <input type="number" aria-label="HP maksimal" min={1} max={9999} value={maxHp} onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v) && v >= 1) onChange({ maxHp: Math.round(v), ...(hp > v ? { hp: Math.round(v) } : {}) }); }} />
      </div>
      <form className="ms-hp-row" onSubmit={(e) => { e.preventDefault(); apply(-1); }}>
        <input type="number" aria-label="Jumlah damage atau pemulihan" placeholder="Jumlah" min={1} max={9999} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button type="submit" className="ms-hp-damage" disabled={!valid}>Damage</button>
        <button type="button" className="ms-hp-heal" disabled={!valid} onClick={() => apply(1)}>Pulihkan</button>
      </form>
    </section>
  );
}

// Panel stat block untuk token monster di peta: HP/AC mengikuti token, roll memakai nama token.
export default function MonsterSheet({
  token,
  onClose,
  onRoll,
  onUpdate,
}: {
  token: BoardToken;
  onClose: () => void;
  onRoll: (expression: string, mode: RollMode, label: string) => void;
  onUpdate: (patch: { hp?: number; maxHp?: number }) => void;
}) {
  const stats = useMonsterStats(token.monster || "");
  if (!stats) return null;
  const maxHp = token.maxHp ?? stats.hp;
  const hp = token.hp ?? maxHp;
  return (
    <aside className="monster-sheet" aria-label={`Stat block ${token.name}`}>
      <header className="ms-head">
        {token.image && <img src={token.image} alt="" />}
        <div>
          <h2>{token.name}</h2>
          <span>{stats.meta}</span>
          <small>CR {stats.cr} · {stats.xp.toLocaleString("id-ID")} XP · Proficiency +{stats.prof}</small>
        </div>
        <button type="button" className="ms-close" onClick={onClose} aria-label="Tutup stat block"><X size={16} /></button>
      </header>
      <div className="ms-body">
        <HpControl hp={hp} maxHp={maxHp} onChange={onUpdate} />
        <StatBlock stats={stats} label={token.name} ac={token.ac} hp={hp} maxHp={maxHp} onRoll={onRoll} />
      </div>
    </aside>
  );
}
