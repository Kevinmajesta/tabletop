import { useState, type CSSProperties } from "react";
import { conditions } from "../server/tabletop";
import "./token-conditions.css";

// Game Icons by Lorc, Delapouite and contributors, CC BY 3.0.
// Source and attribution are included in assets/conditions/LICENSE.md.
const assets = import.meta.glob<string>("./assets/conditions/*.svg", { eager: true, query: "?url", import: "default" });
const markers: Record<string, { icon: string; color: string }> = {
  Prone: { icon: "half-body-crawling", color: "#efbc74" },
  Poisoned: { icon: "poison-bottle", color: "#a6df79" },
  Stunned: { icon: "knocked-out-stars", color: "#f4dc7a" },
  Blinded: { icon: "blindfold", color: "#bdadf6" },
  Restrained: { icon: "crossed-chains", color: "#8fc8ed" },
  Unconscious: { icon: "coma", color: "#c4b9ee" },
  Defeated: { icon: "dead-head", color: "#f48f89" },
  Charmed: { icon: "chained-heart", color: "#f3a4c7" },
  Deafened: { icon: "hearing-disabled", color: "#b4c4ce" },
  Exhaustion: { icon: "tired-eye", color: "#dfad7e" },
  Frightened: { icon: "screaming", color: "#d7b1ef" },
  Grappled: { icon: "grab", color: "#d2b086" },
  Incapacitated: { icon: "knockout", color: "#eda3a5" },
  Invisible: { icon: "invisible", color: "#9cdbd7" },
  Paralyzed: { icon: "frozen-body", color: "#eed47d" },
  Petrified: { icon: "stone-bust", color: "#b9c0c3" },
};
const descriptions: Record<string, string> = {
  Prone: "Prone: hanya crawl; serangan melee dari dekat mendapat advantage.",
  Poisoned: "Poisoned: disadvantage pada attack roll dan ability check.",
  Stunned: "Stunned: tidak bisa bergerak atau bertindak; serangan terhadapmu advantage.",
  Blinded: "Blinded: tidak bisa melihat; attack-mu disadvantage, serangan terhadapmu advantage.",
  Restrained: "Restrained: speed 0; attack-mu disadvantage, serangan terhadapmu advantage.",
  Unconscious: "Unconscious: incapacitated dan prone; serangan dari dekat critical jika mengenai.",
  Defeated: "Defeated: keluar dari combat.",
  Charmed: "Charmed: tidak bisa menyerang atau menargetkan sumber charm dengan efek berbahaya.",
  Deafened: "Deafened: tidak bisa mendengar.",
  Exhaustion: "Exhaustion: kelelahan bertingkat. Catat level dan efeknya sesuai aturan campaign.",
  Frightened: "Frightened: disadvantage pada attack dan ability check saat sumber ketakutan terlihat; tidak bisa mendekatinya dengan sengaja.",
  Grappled: "Grappled: speed menjadi 0 selama masih dipegang.",
  Incapacitated: "Incapacitated: tidak bisa menggunakan action, bonus action, atau reaction.",
  Invisible: "Invisible: tidak terlihat tanpa sihir atau indra khusus.",
  Paralyzed: "Paralyzed: incapacitated, tidak bisa bergerak atau berbicara.",
  Petrified: "Petrified: berubah menjadi batu, tidak bisa bergerak atau bertindak.",
};
function markerStyle(condition: string): CSSProperties {
  return { "--condition-color": markers[condition]?.color ?? "#e0cba4" } as CSSProperties;
}
function ConditionIcon({ condition, size }: { condition: string; size: number }) {
  const marker = markers[condition];
  const url = assets[`./assets/conditions/${marker?.icon ?? "knockout"}.svg`];
  return <i className="condition-art" aria-hidden="true" style={{ width: size, height: size, maskImage: `url("${url}")`, WebkitMaskImage: `url("${url}")` }} />;
}
export function TokenConditionBadge({ condition }: { condition: string }) {
  return <i className="token-condition-badge" style={markerStyle(condition)} role="img" aria-label={condition} title={descriptions[condition] ?? condition}>
    <ConditionIcon condition={condition} size={17} />
  </i>;
}
export default function TokenConditionPicker({ value, disabled, onChange }: {
  value: string[]; disabled: boolean; onChange: (next: string[]) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function toggle(condition: string) {
    if (saving || disabled) return;
    setSaving(true);
    setError("");
    try {
      await onChange(value.includes(condition) ? value.filter(item => item !== condition) : [...value, condition]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update conditions.");
    } finally { setSaving(false); }
  }
  return <details className="token-condition-picker">
    <summary>Conditions{value.length > 0 && <small>{value.length} active</small>}</summary>
    <div className="token-condition-options" role="group" aria-label="Token conditions">
      {conditions.map(condition => <button type="button" key={condition} style={markerStyle(condition)}
        disabled={disabled || saving} aria-pressed={value.includes(condition)} title={descriptions[condition]}
        onClick={() => void toggle(condition)}>
        <ConditionIcon condition={condition} size={19} />{condition}
      </button>)}
    </div>
    <p className="token-condition-credit"><a href="https://game-icons.net/" target="_blank" rel="noreferrer">Art by Lorc, Delapouite & contributors</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">CC BY 3.0</a></p>
    {error && <p className="token-condition-error" role="alert">{error}</p>}
  </details>;
}
