import { Lightbulb, LightbulbOff } from "lucide-react";
import type { Mark, Point } from "../server/tabletop";

// Pegangan cahaya di peta, hanya untuk DM: klik memilih, seret memindahkan.
export function LampHandles({ lamps, selectedId, width, height, cell, radiusPx, toPoint, onSelect, onMove, onDrop }: {
  lamps: Mark[]; selectedId: string | null; width: number; height: number; cell: number; radiusPx: (m: Mark) => number;
  toPoint: (e: React.PointerEvent) => Point | null; onSelect: (id: string) => void; onMove: (id: string, at: Point | null) => void; onDrop: (id: string, at: Point) => void;
}) {
  return <>{lamps.map((m) => {
    const x = (m.a.x / 100) * width, y = (m.a.y / 100) * height, on = selectedId === m.id;
    return (
      <g key={m.id} transform={`translate(${x} ${y})`}>
        {on && <circle r={radiusPx(m)} fill="none" stroke="#fff2d7" strokeDasharray="6 4" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
        <circle
          className="lamp-handle"
          r={cell * 0.36}
          fill="#171d1b"
          fillOpacity={0.85}
          stroke={on ? "#fff" : m.off ? "#8b8b8b" : "#ffd27a"}
          strokeOpacity={on ? 1 : 0.55}
          strokeWidth={on ? 2.5 : 1.5}
          vectorEffect="non-scaling-stroke"
          style={{ pointerEvents: "all", cursor: "grab" }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.dataset.from = `${e.clientX},${e.clientY}`;
          }}
          onPointerMove={(e) => {
            const from = e.currentTarget.dataset.from;
            if (!from) return;
            e.stopPropagation();
            const [fx, fy] = from.split(",").map(Number);
            if (!e.currentTarget.dataset.moved && Math.hypot(e.clientX - fx, e.clientY - fy) < 5) return;
            e.currentTarget.dataset.moved = "1";
            onMove(m.id, toPoint(e));
          }}
          onPointerUp={(e) => {
            if (!e.currentTarget.dataset.from) return;
            e.stopPropagation();
            const moved = !!e.currentTarget.dataset.moved, at = toPoint(e);
            delete e.currentTarget.dataset.from;
            delete e.currentTarget.dataset.moved;
            if (moved && at) onDrop(m.id, at); else onSelect(m.id);
          }}
          onPointerCancel={(e) => { delete e.currentTarget.dataset.from; delete e.currentTarget.dataset.moved; onMove(m.id, null); }}
        >
          <title>Cahaya · klik untuk mengatur, seret untuk memindahkan</title>
        </circle>
        {(() => { const Icon = m.off ? LightbulbOff : Lightbulb, size = cell * 0.42; return <Icon x={-size / 2} y={-size / 2} width={size} height={size} color={m.off ? "#8b8b8b" : "#ffd27a"} pointerEvents="none" />; })()}
      </g>
    );
  })}</>;
}

// Jangkauan cahaya (disimpan saat Enter atau keluar dari kolom).
export function LampRange({ value, unit, onChange }: { value: number; unit: string; onChange: (radius: number) => void }) {
  return (
    <label className="lamp-range">Jangkauan
      <input key={value} type="number" min={5} max={500} step={5} defaultValue={value}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        onBlur={(e) => { const r = e.currentTarget.valueAsNumber; if (Number.isFinite(r) && r >= 1 && r <= 500 && r !== value) onChange(r); }} />
      {unit}
    </label>
  );
}
