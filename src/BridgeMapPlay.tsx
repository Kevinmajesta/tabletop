import { useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Check, LockKeyhole, RotateCcw, RotateCw } from "lucide-react";
import {
  bridgeAngle, bridgeConnections, bridgeGateFor, bridgeGateNames, bridgeGatePairs, bridgeLabels, bridgeStations,
  bridgeTurnsLeft, previewBridgeTurn,
  type BridgeDirection, type BridgeStation,
} from "../server/bridge-board";
import { bridgeCenters, BridgeMapDecks } from "./BridgeArtwork";
import { useBridgeActions, type BridgeSession } from "./useBridgeActions";

const directionName = (direction: BridgeDirection) => direction === -1 ? "kiri" : "kanan";
const detents = ["utara", "timur laut", "timur", "tenggara", "selatan", "barat daya", "barat", "barat laut"];

export default function BridgeMapPlay(props: BridgeSession & {
  dm: boolean; playerId: string; hud: HTMLElement | null; zoom: number;
}) {
  const { bridge, dm, playerId, members, hud, zoom } = props;
  const { act, canAct, error } = useBridgeActions(props);
  const [opened, setOpened] = useState(false);
  const [preview, setPreview] = useState<{ direction: BridgeDirection; revision: string } | null>(null);
  const own = bridgeStations.find(station => bridge.seats[station] === playerId);
  const privateCrank = dm ? null : bridge.crank;
  const crank = opened ? privateCrank : null;
  const latch = privateCrank?.latch;
  const ownGateIndex = own === undefined ? null : bridgeGateFor(own);
  const ownGate = ownGateIndex === null ? undefined : bridge.gates?.[ownGateIndex];
  const gateName = ownGateIndex === null ? "" : bridgeGateNames[ownGateIndex];
  const alreadyHolding = own !== undefined && ownGate?.confirmations.includes(own);
  const onMark = latch && own !== undefined && bridgeAngle(bridge.turns[own]) === latch.target;
  const choice = preview?.revision === bridge.revision ? crank?.options.find(option => option.direction === preview.direction) : undefined;
  const turns = choice && crank ? previewBridgeTurn(bridge.turns, crank.station, choice) : bridge.turns;
  const total = bridgeTurnsLeft(bridge);
  const people = new Map(members.map(member => [member.id, member]));
  const ready = bridge.seats.every(id => !!id && people.get(id)?.online);
  const controlScale = 1 / Math.max(.55, zoom);
  const playing = bridge.phase === "playing";
  const lobby = bridge.phase === "lobby";
  const solved = bridge.phase === "solved";

  function clickStation(station: BridgeStation) {
    if (lobby && own === undefined) act("bridge:seat", { station });
    else { setOpened(value => !value); setPreview(null); }
  }

  return <>
    <BridgeMapDecks turns={turns} solved={solved} gates={bridge.gates}
      mark={latch && own !== undefined && !ownGate?.locked ? { station: own, target: latch.target } : undefined} />
    {!dm && bridgeStations.map(station => {
      const id = bridge.seats[station];
      const player = id ? people.get(id) : undefined;
      const mine = station === own;
      const claimable = lobby && !id && own === undefined;
      const interactive = claimable || (mine && playing);
      const [x, y] = bridgeCenters[station];
      const style = { left: `${x / 11}%`, top: `${y / 7.15}%`, "--sb-scale": controlScale } as CSSProperties;
      const label = bridgeLabels[station];
      const badge = `sb-map-pin${mine ? " mine" : ""}${choice?.linked === station ? " linked" : ""}`;
      const remaining = bridge.stationLimit - bridge.used[station];
      return <div className="sb-map-station" style={style} key={station}
        onPointerDown={event => { if (event.button === 0) event.stopPropagation(); }}
        onPointerUp={event => { if (event.button === 0) event.stopPropagation(); }}>
        {interactive ? <button className={badge} type="button" disabled={claimable && !canAct}
          aria-label={claimable ? `Ambil tuas ${label}` : `Tuas ${label} · ${remaining} putaran tersisa`}
          aria-expanded={mine ? opened : undefined} onClick={() => clickStation(station)}>{label}</button>
          : <span className={badge} title={player?.name ?? `Tuas ${label} kosong`}>{label}</span>}
        {crank?.station === station && <div className={`sb-map-crank${ownGate && !ownGate.locked ? " with-latch" : ""}`} aria-label={`Putar tuas ${label}`}>
          {crank.options.map(turn => <button key={turn.direction} type="button" aria-pressed={choice?.direction === turn.direction}
            title={`${bridgeLabels[turn.linked]} ikut ke ${directionName(turn.linkedTurn)}`}
            aria-label={`Pratinjau putar ${directionName(turn.direction)}`} onClick={() => {
              setPreview(choice?.direction === turn.direction ? null : { direction: turn.direction, revision: bridge.revision });
            }}>{turn.direction === -1 ? <RotateCcw size={16} /> : <RotateCw size={16} />}</button>)}
          <button className="sb-map-commit" type="button" aria-label="Pakai putaran" title="Pakai putaran"
            disabled={!choice || !remaining || !canAct || !ready}
            onClick={() => choice && act("bridge:turn", { station, direction: choice.direction })}><Check size={16} /></button>
          {ownGate && !ownGate.locked && <button className="sb-map-latch" type="button"
            aria-label={`Tahan pasak ${gateName}`}
            title={alreadyHolding ? "Menunggu pasangan tuas" : onMark ? `Tahan pasak ${gateName}` : "Sejajarkan jarum dengan tanda emas"}
            disabled={!onMark || !!choice || alreadyHolding || !canAct || !ready}
            onClick={() => act("bridge:latch", { station })}><LockKeyhole size={16} /></button>}
          <div className="sb-map-gear-note" role="status">{choice
            ? `${bridgeLabels[choice.linked]} ikut ke ${directionName(choice.linkedTurn)} · pratinjau`
            : alreadyHolding ? `Pasak ${gateName} · menunggu pasangan`
              : onMark && ownGate && !ownGate.locked ? `Jarum sejajar · tahan pasak ${gateName}`
                : `Tuas ${label} · ${remaining} putaran`}</div>
          {error && <div className="sb-map-gear-note error" role="alert">{error}</div>}
        </div>}
      </div>;
    })}
    {!dm && hud && createPortal(<section className="sb-map-hud" aria-label="Jembatan Bergeser">
      <strong>Jembatan Bergeser</strong>
      {lobby ? <>
        <p>{own === undefined ? "Klik poros kosong di map untuk mengambil tuas." : `Kamu memegang tuas ${bridgeLabels[own]}. Menunggu DM mulai.`}</p>
        <div className="sb-hud-seats"><span>{bridge.seats.filter(Boolean).length}/4 tuas terisi</span>
          {own !== undefined && <button type="button" disabled={!canAct} onClick={() => act("bridge:seat", { station: own, playerId: null })}>Lepas tuas</button>}
        </div>
      </> : solved ? <p role="status">Jembatan tersambung. Party bisa menyeberang.</p>
        : bridge.phase === "failed" ? <p role="status">Jatah habis. Menunggu DM membuka ronde baru.</p>
          : <>
            <p>{own === undefined ? "Kamu sedang menonton." : "Klik poros milikmu untuk memutar platform."}</p>
            <p role="status">{total}/{bridge.turnLimit} putaran tersisa · {bridgeConnections(turns).filter(Boolean).length}/5 sambungan{choice ? " (pratinjau)" : ""}</p>
            {bridge.gates && <div className="sb-gate-status" aria-label="Status pasak">
              {bridge.gates.map((gate, i) => <span key={i} className={gate.locked ? "locked" : undefined}>
                <b>{bridgeGateNames[i]}</b> {bridgeGatePairs[i].map(seat => bridgeLabels[seat]).join("–")} · {gate.locked ? "aktif" : `${gate.confirmations.length}/2 siap`}
              </span>)}
            </div>}
            {latch && ownGate && !ownGate.locked && <p>Tanda emasmu di {detents[latch.target]}. {alreadyHolding ? "Jaga poros tetap diam." : onMark ? "Jarum sejajar. Kamu bisa tahan pasak." : "Putar sampai jarumnya sejajar."}</p>}
            {!ready && <p>Menunggu pemain kembali atau DM mengisi tuas kosong.</p>}
          </>}
      {!crank && error && <p role="alert">{error}</p>}
      {playing && latch && <details><summary>Catatan gigi tuasmu</summary>
        {latch.ratchet.map(([station, multiplier], index) => <p key={index}>{index === 0 ? "Genap" : "Ganjil"}: {bridgeLabels[station]} {multiplier === 1 ? "searah" : "berlawanan"}</p>)}
        <p>Hitung takik dari utara sebagai takik 0. Pasak seberang menukar jalur genap dan ganjil. Pasak di sisimu membalik arah gigi pengikut.</p>
      </details>}
      <details><summary>Cara main</summary>
        {bridge.gates && <p>Aktifkan dua pasak sebelum menyeberang. Setiap pasangan harus menahan pasaknya saat kedua jarum sejajar dengan tanda masing-masing. Jika poros yang sudah menahan bergeser sebelum pasak aktif, tahan lagi.</p>}
        <p>Sambungkan lima titik untuk membuka jalur. Setiap tuas punya paling banyak {bridge.stationLimit} putaran. Pratinjau arah di porosmu sebelum menekan centang.</p>
      </details>
    </section>, hud)}
  </>;
}
