import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { X, ArrowUpRight, Check, PackageOpen } from "lucide-react";
import { caseSkins, caseTiers, skinTier, type DiceCase } from "../server/dice-case";
import { diceSkins, resolveDiceColor, type DiceSkin, type PlayerColor } from "../server/tabletop";
import { diceSkinPreview } from "./dice-skins";
import { randomId } from "./random-id";
import "./dice-case.css";

export type CaseReply = { error?: string; result?: DiceCase["results"][number] };
export type CaseRequest = (event: string, payload: unknown) => Promise<CaseReply>;
type CaseMember = { id: string; name: string; dm: boolean; diceCase?: Omit<DiceCase, "grants"> };
const DicePreview = lazy(() => import("./DiceScene").then(module => ({ default: module.DiceAppearancePreview })));

export default function DiceCasePanel({ member, members, equipped, connected, isDM, storageKey, request, color, numberColor }:
  { member?: CaseMember; members: CaseMember[]; equipped: DiceSkin; connected: boolean; isDM: boolean; storageKey: string; request: CaseRequest; color?: number; numberColor?: PlayerColor }) {
  const [tab, setTab] = useState<"case" | "inventory">("case");
  const [busy, setBusy] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [opening, setOpening] = useState(false);
  const [result, setResult] = useState<DiceCase["results"][number]>();
  const [reel, setReel] = useState<DiceSkin[]>([]);
  const [rolling, setRolling] = useState(false);
  const [error, setError] = useState("");
  const [target, setTarget] = useState("");
  const [grantAmount, setGrantAmount] = useState("5");
  const [notice, setNotice] = useState("");
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const grant = useRef<{ id: string; playerId: string; amount: number } | undefined>((() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey + ":grant") ?? "null");
      if (!saved || typeof saved.id !== "string" || typeof saved.playerId !== "string") return undefined;
      const amount = saved.amount ?? 5;
      return Number.isSafeInteger(amount) && amount > 0 ? { id: saved.id, playerId: saved.playerId, amount } : undefined;
    } catch { return undefined; }
  })());
  const [pending, setPending] = useState(() => localStorage.getItem(storageKey));
  const spins = member?.diceCase?.spins ?? 0;
  const validGrantAmount = Number.isSafeInteger(Number(grantAmount)) && Number(grantAmount) > 0;
  const inventory = member?.diceCase?.inventory ?? {};
  const latest = result ?? member?.diceCase?.results.at(-1);
  const owned = caseSkins.filter(skin => (inventory[skin.id] ?? 0) > 0);
  const revealed = !opening && latest;
  const winnerTier = latest ? skinTier(latest.skin) : undefined;

  useEffect(() => {
    if (!expanded) return;
    const previous = document.activeElement;
    dialog.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, [expanded]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearTimeout(timeout.current); };
  }, []);
  useEffect(() => {
    if (!spinning || rolling) return;
    let secondFrame = 0;
    const frame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => setRolling(true));
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(secondFrame); };
  }, [spinning, rolling]);

  async function spin() {
    if (lock.current || !connected) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setExpanded(true);
    setOpening(true);
    const id = pending ?? randomId();
    localStorage.setItem(storageKey, id);
    setPending(id);
    try {
      const response = await request("dice-case:spin", { id });
      if (response.error) {
        localStorage.removeItem(storageKey);
        if (mounted.current) setPending(null);
        throw new Error(response.error);
      }
      if (!response.result) throw new Error("No result received yet. Select Retry.");
      localStorage.removeItem(storageKey);
      if (!mounted.current) return;
      const winner = response.result;
      setPending(null);
      setRolling(false);
      setReel(Array.from({ length: 43 }, (_, index) => index === 38 ? winner.skin : caseSkins[Math.floor(Math.random() * caseSkins.length)].id));
      setSpinning(true);
      const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 100 : 5400;
      timeout.current = setTimeout(() => {
        setResult(winner);
        setSpinning(false);
        setOpening(false);
        setBusy(false);
        lock.current = false;
      }, duration);
    } catch (failure) {
      if (mounted.current) {
        setError(failure instanceof Error ? failure.message : "Connection lost. Select Retry.");
        setBusy(false);
        setOpening(false);
      }
      lock.current = false;
    }
  }

  async function equip(skin: DiceSkin) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const reply = await request("member:dice-skin", skin);
      if (reply.error) throw new Error(reply.error);
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : "Could not equip this skin.");
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function giveSpins() {
    if (lock.current || !connected || (!grant.current && (!target || !validGrantAmount))) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const payload = grant.current ?? { id: randomId(), playerId: target, amount: Number(grantAmount) };
    grant.current = payload;
    localStorage.setItem(storageKey + ":grant", JSON.stringify(payload));
    try {
      const reply = await request("dice-case:grant", payload);
      if (reply.error) {
        grant.current = undefined;
        localStorage.removeItem(storageKey + ":grant");
        throw new Error(reply.error);
      }
      grant.current = undefined;
      localStorage.removeItem(storageKey + ":grant");
      if (mounted.current) setNotice(`${payload.amount} ${payload.amount === 1 ? "spin" : "spins"} granted to ${members.find(item => item.id === payload.playerId)?.name ?? "player"}.`);
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : "Could not grant spins.");
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function card(skin: DiceSkin, index?: number) {
    const option = diceSkins.find(item => item.id === skin)!;
    return <div key={index ?? skin} className="case-card" style={{ "--rarity": skinTier(skin).color } as CSSProperties}>
      <i className="case-die" aria-hidden="true">
        <img src={diceSkinPreview(skin)} alt="" loading={spinning ? "eager" : "lazy"} />
        <b>20</b>
      </i>
      <span>{option.label}</span>
      <small>{skinTier(skin).label}</small>
    </div>;
  }

  return <section className="dice-case-panel" aria-label="Dice Cases and skin inventory">
    <div className="case-tabs" role="tablist" aria-label="Dice skins">
      <button id="dice-case-tab" role="tab" aria-controls="dice-case-content" aria-selected={tab === "case"} onClick={() => setTab("case")}>Case</button>
      <button id="dice-inventory-tab" role="tab" aria-controls="dice-case-content" aria-selected={tab === "inventory"} onClick={() => setTab("inventory")}>Inventory <span>{owned.length}/{caseSkins.length}</span></button>
    </div>
    <div id="dice-case-content" role="tabpanel" aria-labelledby={tab === "case" ? "dice-case-tab" : "dice-inventory-tab"}>
      {tab === "case" ? <>
        <div className="case-action-row">
          <span><strong>{spins} {spins === 1 ? "spin" : "spins"} available</strong><small>1 spin per case</small></span>
          <button className="case-open" disabled={!connected || busy || (!pending && spins < 1)} onClick={() => void spin()}>
            {busy ? "Opening…" : pending ? "Retry" : "Open case"}<ArrowUpRight size={14} />
          </button>
        </div>
        {latest && !busy && <button className="case-last-drop" onClick={() => setExpanded(true)}>
          <span>Last drop<strong>{diceSkins.find(skin => skin.id === latest.skin)?.label}</strong></span><ArrowUpRight size={14} />
        </button>}
        <details className="case-odds"><summary>Case contents & drop rates</summary>
          <p>Duplicates stack in your inventory. Skins within the same rarity have equal drop chances.</p>
          {caseTiers.map(tier => <div key={tier.label} style={{ "--rarity": tier.color } as CSSProperties}><strong>{tier.label} · {tier.chance}%</strong><span>{caseSkins.filter(skin => skinTier(skin.id) === tier).map(skin => skin.label).join(", ")}</span></div>)}
        </details>
      </> : <>
        <div className="case-inventory">
          <button className="case-classic" disabled={!connected || busy || equipped === "classic"} onClick={() => void equip("classic")}><strong>Classic</strong><span>{equipped === "classic" ? "Equipped" : "Unequip"}</span></button>
          {owned.map(skin => <button key={skin.id} disabled={!connected || busy || equipped === skin.id} onClick={() => void equip(skin.id)}
            aria-label={`${equipped === skin.id ? "Equipped" : "Equip"} ${skin.label}`}
            style={{ "--rarity": skinTier(skin.id).color } as CSSProperties}>
            <span className="case-inventory-thumb" aria-hidden="true"><img src={diceSkinPreview(skin.id)} alt="" loading="lazy" /></span>
            <span className="case-inventory-info"><strong>{skin.label}</strong><small>{skinTier(skin.id).label} · {inventory[skin.id]} owned</small></span>
            <span className="case-inventory-action">{equipped === skin.id ? <><Check size={12} />Equipped</> : "Equip"}</span>
          </button>)}
        </div>
        {!owned.length && <p className="case-empty">Your inventory is empty. Ask your DM for spins to open a case.</p>}
      </>}
    </div>
    {isDM && <div className="case-dm"><label htmlFor="case-recipient">Grant spins</label>
      <select id="case-recipient" value={target} disabled={busy || !!grant.current} onChange={event => setTarget(event.target.value)}>
        <option value="">Select a player</option>{members.map(item => <option key={item.id} value={item.id}>{item.name} · {item.diceCase?.spins ?? 0} spins</option>)}
      </select>
      <div className="case-grant-controls">
        <label htmlFor="case-grant-amount">Amount
          <input id="case-grant-amount" type="number" min="1" step="1" value={grant.current?.amount ?? grantAmount}
            disabled={!connected || busy || !!grant.current} onChange={event => setGrantAmount(event.target.value)} />
        </label>
        <button disabled={!connected || busy || (!grant.current && (!target || !validGrantAmount))} onClick={() => void giveSpins()}>{grant.current ? "Retry" : "Grant"}</button>
    </div>{notice && <p role="status">{notice}</p>}</div>}
    {error && <p className="case-error" role="alert">{error}</p>}
    {expanded && createPortal(<div className="case-overlay" onClick={event => { if (event.target === event.currentTarget) setExpanded(false); }}>
      <div className="case-dialog" role="dialog" aria-modal="true" aria-labelledby="case-dialog-title" tabIndex={-1} ref={dialog}
        onKeyDown={event => {
          if (event.key === "Escape") { event.stopPropagation(); setExpanded(false); }
          if (event.key === "Tab") {
            const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
            if (!buttons?.length) { event.preventDefault(); return; }
            const first = buttons[0], last = buttons[buttons.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
          }
        }}>
        <header className="case-dialog-header"><div><PackageOpen size={18} /><h2 id="case-dialog-title">Dice Case</h2><span>{spins} spins remaining</span></div>
          <button aria-label="Close case" onClick={() => setExpanded(false)}><X size={18} /></button>
        </header>
        <div className={revealed ? "case-stage is-revealed" : "case-stage"} style={{ "--rarity": winnerTier?.color ?? "#bdab8c" } as CSSProperties}>
          {spinning ? <>
            <div className="case-stage-marker" aria-hidden="true" />
            <div className={rolling ? "case-reel is-rolling" : "case-reel"} aria-hidden="true">{reel.map(card)}</div>
          </> : revealed ? <div className="case-winner-preview">
            <Suspense fallback={null}>
              <DicePreview color={color ?? resolveDiceColor(member?.id ?? "")} numberColor={numberColor} skin={latest.skin} />
            </Suspense>
            <div className="case-winner-fallback">{card(latest.skin)}</div>
          </div> : <div className="case-waiting"><PackageOpen size={28} /><span>{error ? "Case could not be opened" : "Preparing case…"}</span></div>}
        </div>
        <div className="case-drop-info" role="status">
          {revealed ? <><span className="case-drop-rarity" style={{ color: winnerTier?.color }}>{winnerTier?.label}</span>
            <h3>{diceSkins.find(skin => skin.id === latest.skin)?.label}</h3>
            <p>{latest.duplicate ? "Duplicate · added to your stack" : "Added to your inventory"}</p></>
            : <p>{spinning ? "Opening case…" : error || "Connecting…"}</p>}
        </div>
        <footer className="case-dialog-footer">
          <button className="case-dialog-secondary" onClick={() => { setTab("inventory"); setExpanded(false); }}>View inventory</button>
          {revealed && <button className="case-dialog-primary" disabled={!connected || busy || equipped === latest.skin} onClick={() => void equip(latest.skin)}>
            {equipped === latest.skin ? <><Check size={14} />Equipped</> : "Equip skin"}
          </button>}
        </footer>
      </div>
    </div>, document.body)}
  </section>;
}
