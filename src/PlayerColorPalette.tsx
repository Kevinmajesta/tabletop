import { useEffect, useRef } from "react";
import { isPlayerColor, type PlayerColor } from "../server/tabletop";

type ColorControlProps = {
  label: string;
  value?: PlayerColor;
  disabled: boolean;
  onChange: (color: PlayerColor | null) => void;
};

export function PlayerColorPicker({ label, value, disabled, onChange, fallback = "#ffd66b" }:
  ColorControlProps & { fallback?: PlayerColor }) {
  const picker = useRef<HTMLInputElement>(null);
  const commit = useRef(onChange);
  commit.current = onChange;
  useEffect(() => {
    const input = picker.current;
    if (!input) return;
    // Tangani change bawaan agar gerakan di dalam spektrum tidak mengirim pesan ke server untuk setiap piksel.
    const saveColor = () => {
      if (isPlayerColor(input.value)) commit.current(input.value);
    };
    input.addEventListener("change", saveColor);
    return () => input.removeEventListener("change", saveColor);
  }, []);
  useEffect(() => {
    if (picker.current) picker.current.value = value ?? fallback;
  }, [value, fallback]);
  return <input ref={picker} type="color" aria-label={label} disabled={disabled} defaultValue={value ?? fallback} />;
}

export default function PlayerColorPalette({ label, value, disabled, onChange }: ColorControlProps) {
  return <fieldset className="player-color-palette" disabled={disabled}>
    <legend>{label}</legend>
    <label className="player-color-spectrum">
      <PlayerColorPicker label={label} value={value} disabled={disabled} onChange={onChange} />
      Spektrum warna
    </label>
  </fieldset>;
}
