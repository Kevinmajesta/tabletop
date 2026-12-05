import type { BoardToken } from "../server/tabletop";

type VisionPatch = Partial<Pick<BoardToken, "hidden" | "visionSource" | "visionRange" | "lightRange">>;

type Props = {
  token: BoardToken;
  unit: string;
  disabled: boolean;
  onChange: (patch: VisionPatch) => void;
};

const ranges = [
  { key: "visionRange", label: "Jarak pandang", fallback: 60 },
  { key: "lightRange", label: "Jarak cahaya", fallback: 0 },
] as const;

export default function TokenVisionSettings({ token, unit, disabled, onChange }: Props) {
  return (
    <>
      <label className="board-checkbox">
        <input type="checkbox" checked={!!token.hidden} disabled={disabled} onChange={(e) => onChange({ hidden: e.currentTarget.checked })} />
        Sembunyikan dari pemain
      </label>
      <label className="board-checkbox">
        <input type="checkbox" checked={!!token.visionSource} disabled={disabled} onChange={(e) => onChange({ visionSource: e.currentTarget.checked })} />
        Jadi sumber pandangan pemain
      </label>
      <div className="dm-grid-2">
        {ranges.map(({ key, label, fallback }) => {
          const value = token[key] ?? fallback;
          return (
            <label key={key}>
              {label} ({unit})
              <input
                key={token.id + "|" + value}
                type="number"
                min={0}
                max={1000}
                step="any"
                defaultValue={value}
                disabled={disabled}
                onKeyDown={(e) => {
                  if (e.key === "Escape") e.currentTarget.value = String(value);
                  if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const input = e.currentTarget;
                  const next = input.valueAsNumber;
                  if (!input.validity.valid || !Number.isFinite(next)) input.value = String(value);
                  else if (next !== value) onChange({ [key]: next });
                }}
              />
            </label>
          );
        })}
      </div>
    </>
  );
}
