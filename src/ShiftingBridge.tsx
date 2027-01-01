import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { bridgeBoards, bridgeConnections, bridgeLabels, bridgeStations, bridgeTurnsLeft } from "../server/bridge-board";
import { BridgeArtwork } from "./BridgeArtwork";
import { useBridgeActions, type BridgeSession } from "./useBridgeActions";

export default function ShiftingBridge(props: BridgeSession & { mapReady: boolean; close: () => void }) {
  const { bridge, members, mapReady, close } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [board, setBoard] = useState(bridge.board);
  const { act, canAct, error } = useBridgeActions(props);
  useEffect(() => { dialog.current?.showModal(); }, []);

  const people = new Map(members.map(member => [member.id, member]));
  const ready = bridge.seats.every(id => !!id && people.get(id)?.online);
  const lobby = bridge.phase === "lobby";
  const playing = bridge.phase === "playing";
  const solved = bridge.phase === "solved";
  const remaining = bridgeTurnsLeft(bridge);
  return <dialog className="sb-dialog" ref={dialog} aria-label="Jembatan Bergeser" onCancel={event => { event.preventDefault(); close(); }}>
    <header className="sb-header">
      <div><h2>Jembatan Bergeser</h2><p>{playing || solved ? bridgeBoards[bridge.board].name : "Pengaturan DM"}</p></div>
      <button type="button" className="sb-close" aria-label="Tutup pengaturan jembatan" onClick={close}><X size={20} /></button>
    </header>
    <div className="sb-layout">
      <section className="sb-field" aria-label="Papan jembatan">
        <div className="sb-picture"><BridgeArtwork turns={bridge.turns} solved={solved} gates={bridge.gates} /></div>
        <div className="sb-caption" aria-live="polite">
          <span>{bridgeConnections(bridge.turns).filter(Boolean).length}/5 sambungan</span>
          {bridge.gates && <span>{bridge.gates.filter(gate => gate.locked).length}/2 pasak aktif</span>}
          <span>{remaining}/{bridge.turnLimit} putaran tersisa</span>
        </div>
      </section>
      <aside className="sb-console" aria-label="Tuas jembatan">
        <div className="sb-seats">
          {bridgeStations.map(i => {
            const id = bridge.seats[i];
            return <div className="sb-seat" key={i}>
              <b className="sb-station">{bridgeLabels[i]}</b>
              <select className="sb-seat-select" aria-label={`Pemain tuas ${bridgeLabels[i]}`} value={id ?? ""} disabled={!canAct} onChange={event => act("bridge:seat", { station: i, playerId: event.currentTarget.value || null })}>
                <option value="">Kosong</option>
                {members.filter(player => !player.dm && (!bridge.seats.includes(player.id) || id === player.id)).map(player =>
                  <option key={player.id} value={player.id}>{player.name}{player.online ? "" : " (offline)"}</option>)}
              </select>
            </div>;
          })}
        </div>
        {lobby && <p className="sb-note">{!mapReady ? "Pasang peta jembatan dari menu DM. Pemain mengambil dan memutar tuas di peta itu."
          : ready ? "Empat tuas sudah terisi." : "Pilih pemain di sini atau minta mereka klik poros kosong di map."}</p>}
        {playing && <p className="sb-note">Pemain memutar tuas langsung di battle map.</p>}
        {solved && <p className="sb-result" role="status">Jembatan tersambung. Party bisa menyeberang.</p>}
        {bridge.phase === "failed" && <p className="sb-result failed" role="status">Jatah habis. Mulai babak baru dari lobi.</p>}
        <div className="sb-admin">
          {lobby ? <>
            <label>Papan <select value={board} onChange={event => setBoard(Number(event.currentTarget.value))}>
              {bridgeBoards.map((puzzle, i) => <option key={puzzle.name} value={i}>{puzzle.name} · {puzzle.hint}</option>)}
            </select></label>
            <button className="sb-primary" type="button" disabled={!canAct || !ready || !mapReady} onClick={() => act("bridge:start", { board })}>Mulai ronde</button>
            <button type="button" disabled={!canAct} onClick={() => act("bridge:clear")}>Tutup lobi</button>
          </> : <button type="button" disabled={!canAct} onClick={() => {
            if (!playing || window.confirm("Kembalikan puzzle ke lobi dan hapus putaran ronde ini?")) act("bridge:reset", { board: bridge.board });
          }}>Kembali ke lobi</button>}
        </div>
        {error && <p className="sb-error" role="alert">{error}</p>}
      </aside>
    </div>
  </dialog>;
}
