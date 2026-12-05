import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronRight, Search, X } from "lucide-react";

export type PickerItem = { id: string; name: string; sub?: string; tag?: string };

export default function OptionPicker({
  label,
  items,
  selected,
  selectedName,
  scope,
  onSelect,
  detail,
  searchable = true,
  toolbar,
  onClear,
}: {
  label: string;
  items: PickerItem[];
  selected: string;
  selectedName?: string;
  scope?: string;
  onSelect: (id: string) => void;
  detail: (id: string) => ReactNode;
  searchable?: boolean;
  toolbar?: ReactNode;
  onClear?: () => void;
}) {
  const id = useId();
  const [previewId, setPreviewId] = useState(selected);
  const [filter, setFilter] = useState({ scope, query: "" });
  const query = filter.scope === scope ? filter.query : "";
  const setQuery = (value: string) => setFilter({ scope, query: value });
  const [showPreview, setShowPreview] = useState(false);
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const search = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const shown = items.filter((item) => {
    const text = [item.name, item.sub, item.tag].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const current = shown.find((item) => item.id === previewId)
    ?? shown.find((item) => item.id === selected)
    ?? shown[0];
  const chosen = items.find((item) => item.id === selected)?.name ?? selectedName;

  function preview(item: PickerItem) {
    setPreviewId(item.id);
    setShowPreview(true);
    requestAnimationFrame(() => {
      if (back.current?.offsetParent) back.current.focus();
    });
  }

  function returnToList() {
    setShowPreview(false);
    requestAnimationFrame(() => {
      if (current) rows.current.get(current.id)?.focus();
    });
  }

  function navigateRows(event: KeyboardEvent<HTMLUListElement>) {
    const index = shown.findIndex((item) => rows.current.get(item.id) === event.target);
    if (index < 0) return;
    const offsets: Record<string, number> = {
      ArrowDown: Math.min(index + 1, shown.length - 1),
      ArrowUp: Math.max(index - 1, 0),
      Home: 0,
      End: shown.length - 1,
    };
    const next = Object.hasOwn(offsets, event.key) ? offsets[event.key] : undefined;
    if (next === undefined) return;
    event.preventDefault();
    const item = shown[next];
    setPreviewId(item.id);
    rows.current.get(item.id)?.focus();
  }

  return (
    <div className="option-picker" data-category={label.toLowerCase()}>
      <div className="option-picker-layout" role="group" aria-label={label} data-preview={showPreview}>
        <div className="option-picker-list">
          <div className="option-picker-controls">
            <div className="option-picker-list-title">
              <h3>{label}</h3>
              <span>{shown.length} pilihan</span>
            </div>
            {toolbar}
            {searchable && (
              <div className="option-picker-search">
                <Search size={16} aria-hidden="true" />
                <input ref={search} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                  placeholder={"Cari " + label.toLowerCase()} aria-label={"Cari " + label} />
                {query && (
                  <button type="button" className="option-picker-icon-button" aria-label="Hapus pencarian"
                    onClick={() => { setQuery(""); search.current?.focus(); }}>
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>
          <ul aria-label={"Daftar " + label} onKeyDown={navigateRows}>
            {shown.map((item) => (
              <li key={item.id}>
                <button type="button" ref={(node) => { if (node) rows.current.set(item.id, node); else rows.current.delete(item.id); }}
                  aria-pressed={item.id === current?.id}
                  aria-controls={id + "-detail"} tabIndex={item.id === current?.id ? 0 : -1}
                  onClick={() => preview(item)}>
                  <span>
                    <strong>{item.name}</strong>
                    {item.sub && <small>{item.sub}</small>}
                    {item.tag && <small>{item.tag}</small>}
                  </span>
                  {item.id === selected ? (
                    <span className="option-picker-row-check"><Check size={16} aria-label="Terpilih" /></span>
                  ) : <ChevronRight size={16} aria-hidden="true" />}
                </button>
              </li>
            ))}
            {!shown.length && (
              <li className="option-picker-empty" role="status">
                {query.trim() ? "Tidak ada hasil. Coba kata kunci lain." : "Belum ada pilihan."}
              </li>
            )}
          </ul>
        </div>
        <div className="option-picker-detail" id={id + "-detail"}>
          {current ? (
            <>
              <header>
                <button ref={back} type="button" className="option-picker-back" onClick={returnToList}>
                  <ArrowLeft size={16} aria-hidden="true" /> Daftar {label}
                </button>
                <h3>{current.name}</h3>
              </header>
              <div key={current.id} className="option-picker-body" tabIndex={0} aria-label={"Detail " + current.name} role="region">
                {detail(current.id)}
              </div>
            </>
          ) : <p className="option-picker-empty">Detail pilihan akan tampil di sini.</p>}
        </div>
        <footer className="option-picker-footer">
          <div ref={status} className="option-picker-status" aria-live="polite" tabIndex={-1}>
            {chosen ? <><Check size={15} aria-hidden="true" /> <span>Terpilih <strong>{chosen}</strong></span></> : <span>Belum dipilih</span>}
          </div>
          <div className="option-picker-actions">
            {current && current.id !== selected && (
              <button type="button" className="option-picker-select" onClick={() => { onSelect(current.id); status.current?.focus(); }}>
                {selected ? "Ganti ke " + current.name : "Pilih " + current.name}
              </button>
            )}
            {current && current.id === selected && onClear && (
              <button type="button" className="option-picker-clear" onClick={() => { onClear(); status.current?.focus(); }}>Batalkan pilihan</button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
