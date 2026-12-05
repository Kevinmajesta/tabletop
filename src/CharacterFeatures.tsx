import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, MessageSquare, Search, SlidersHorizontal, X } from "lucide-react";
import type { Sheet } from "../server/characters";
import { featureActionCosts } from "./ActionEconomy";
import "./sheet-features.css";

type Feature = Sheet["features"][number];
const actionLabels = ["Semua", "Aksi", "Aksi Bonus", "Reaksi"] as const;

export default function CharacterFeatures({ features, shortcuts, connected, onShare }: {
  features: Feature[];
  shortcuts: ReactNode;
  connected: boolean;
  onShare: (feature: Feature) => void;
}) {
  const accordion = useId();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState<(typeof actionLabels)[number]>("Semua");
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const rows = useMemo(() => features.map((feature, index) => {
    const description = feature.desc.join("\n");
    const costs = featureActionCosts(description);
    return { feature, index, description, costs };
  }), [features]);
  const shown = rows.filter(({ feature, description, costs }) => {
    const text = [feature.name, description, ...costs].join(" ").toLowerCase();
    return (action === "Semua" || costs.includes(action)) && terms.every((term) => text.includes(term));
  });
  const filtered = terms.length > 0 || action !== "Semua";

  return (
    <div className="character-features">
      <header className="feature-heading">
        <h3>Fitur karakter</h3>
        <div className="feature-search">
          <Search size={16} aria-hidden="true" />
          <input ref={search} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari nama atau aturan" aria-label="Cari fitur" />
          {query && (
            <button type="button" aria-label="Hapus pencarian fitur" onClick={() => { setQuery(""); search.current?.focus(); }}>
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <details className="feature-shortcuts">
        <summary><SlidersHorizontal size={16} aria-hidden="true" /> <span>Kontrol fitur &amp; buff</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <div>{shortcuts}</div>
      </details>

      <div className="feature-toolbar">
        <div className="feature-filters" role="group" aria-label="Filter jenis aksi">
          {actionLabels.map((label) => (
            <button type="button" key={label} aria-pressed={label === action} onClick={() => setAction(label)}>{label}</button>
          ))}
        </div>
        <span className="feature-count" role="status">{filtered ? shown.length + " dari " : ""}{features.length} fitur</span>
      </div>

      <div className="feature-list">
        {shown.map(({ feature, index, description, costs }) => (
          <details className="feature-card" key={feature.name + "|" + index} name={accordion}>
            <summary>
              <strong>{feature.name}</strong>
              {!!costs.length && (
                <span className="feature-costs">
                  {costs.map((cost) => <span key={cost}>{cost}</span>)}
                </span>
              )}
              <ChevronDown className="feature-chevron" size={17} aria-hidden="true" />
            </summary>
            <div className="feature-content">
              {description.trim() ? <p>{description}</p> : <p className="feature-empty-description">Belum ada deskripsi.</p>}
              <button type="button" disabled={!connected} aria-label={"Kirim penjelasan " + feature.name + " ke chat"} onClick={() => onShare(feature)}>
                <MessageSquare size={15} aria-hidden="true" /> Kirim ke chat
              </button>
            </div>
          </details>
        ))}
        {!shown.length && <p className="feature-empty">{features.length ? "Tidak ada fitur yang cocok dengan pencarian atau filter." : "Karakter ini belum punya fitur."}</p>}
      </div>
    </div>
  );
}
