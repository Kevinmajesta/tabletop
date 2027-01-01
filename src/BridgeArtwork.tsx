import { useId } from "react";
import "./shifting-bridge.css";
import {
  bridgeAngle, bridgeConnections, bridgeGateNames, bridgeLabels, bridgeMap, bridgeStations,
  type BridgeGates, type BridgeStation, type BridgeVector,
} from "../server/bridge-board";

export const bridgeCenters = [[450, 236], [450, 429], [640, 429], [640, 236]] as const;
const offsets = [0, 180, 90, -90] as const;
const sockets = [[378, 236], [450, 332], [545, 429], [640, 332], [712, 236]] as const;
const deck = "M-73 0H-44Q0 0 0 44V73";

export function BridgeDecks({ turns }: { turns: BridgeVector }) {
  const timber = useId();
  return <>
    <defs><pattern id={timber} width="38" height="27" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
      <rect width="38" height="27" fill="#927252" />
      <path d="M0 8h38v8H0zM0 23h38v4H0z" fill="#806247" />
      <path d="M0 .6H38M0 8H38M0 16H38M0 23H38M22 0v8M14 8v8M31 16v7" stroke="#463527" strokeWidth="1" />
      <path d="M3 5q8 -4 17 -2m12 3 6 -2M3 12q3 -2 8 -1m8 3 16 -2M4 21q8 -3 16 -1m13 0 5 -2m-32 8h21" fill="none" stroke="#c0a481" strokeWidth=".7" opacity=".58" />
    </pattern></defs>
    {bridgeStations.map(i => {
      const [x, y] = bridgeCenters[i];
      return <svg key={i} x={x - 80} y={y - 80} width="160" height="160" viewBox="0 0 160 160" overflow="visible">
        <g className="sb-rotor" style={{ transform: `rotate(${offsets[i] + turns[i] * 45}deg)` }}>
          <g transform="translate(80 80)">
            <path d={deck} stroke="#1b211a" strokeWidth="34" fill="none" transform="translate(2 3)" />
            <path d={deck} stroke="#584631" strokeWidth="30" fill="none" />
            <path d={deck} stroke={`url(#${timber})`} strokeWidth="24" fill="none" />
            <path d="M-71-12v24m59 59h24" stroke="#676354" strokeWidth="4" />
            <path d="M-70-8v2m0 12v2m62 62h2m12 0h2" stroke="#d0b98e" strokeWidth="2" />
            <path d="M-57 -14v5m0 18v5m42 43h6m18 0h6" stroke="#3b3328" strokeWidth="2" />
          </g>
        </g>
      </svg>;
    })}
  </>;
}

type LatchMark = { station: BridgeStation; target: number };

export function BridgeMapDecks({ turns, solved, gates, mark }: {
  turns: BridgeVector; solved: boolean; gates: BridgeGates | null; mark?: LatchMark;
}) {
  return <svg className="bridge-map-decks" viewBox="0 0 1100 715" preserveAspectRatio="none" aria-hidden="true">
    <BridgeDecks turns={turns} />
    <BridgeSockets turns={turns} />
    {gates && <BridgeLatches turns={turns} gates={gates} mark={mark} />}
    {solved && <BridgeCrossing />}
  </svg>;
}

function BridgeLatches({ turns, gates, mark }: { turns: BridgeVector; gates: BridgeGates; mark?: LatchMark }) {
  return <g aria-hidden="true">
    {bridgeStations.map(station => {
      const [x, y] = bridgeCenters[station];
      const target = mark?.station === station ? mark.target : undefined;
      const pointer = bridgeAngle(turns[station]);
      return <g key={station} transform={`translate(${x} ${y})`}>
        {target !== undefined && <path d="M-8-82H8L0-72Z" className="sb-latch-mark" transform={`rotate(${target * 45})`} />}
        <path d="M-5-63 0-73 5-63Z" className={pointer === target ? "sb-latch-pointer ready" : "sb-latch-pointer"} transform={`rotate(${pointer * 45})`} />
      </g>;
    })}
    {gates.map((gate, i) => <g key={i} className={`sb-gate-stamp${gate.locked ? " locked" : ""}`}
      transform={`translate(${i === 0 ? 450 : 640} 523)`}>
      <rect x="-61" y="-11" width="122" height="23" rx="4" />
      <text textAnchor="middle" y="4">{bridgeGateNames[i]} · {gate.locked ? "Aktif" : `${gate.confirmations.length}/2`}</text>
    </g>)}
  </g>;
}

function BridgeSockets({ turns }: { turns: BridgeVector }) {
  const connections = bridgeConnections(turns);
  return <>{sockets.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5.5" className={connections[i] ? "sb-dock ready" : "sb-dock"} />)}</>;
}

function BridgeCrossing() {
  return <g className="sb-crossing" fill="#edddaa" stroke="#312c20" strokeWidth="2" aria-hidden="true">
    {[0, 1, 2, 3].map(i => <g key={i}>
      <animateMotion path="M244 236H406Q450 236 450 280V385Q450 429 494 429H596Q640 429 640 385V280Q640 236 684 236H852" dur="4s" begin={`${i * .27}s`} fill="freeze" />
      <ellipse rx="7" ry="5" /><circle cy="-5" r="3.3" />
    </g>)}
  </g>;
}

export function BridgeArtwork({ turns, solved, gates }: { turns: BridgeVector; solved: boolean; gates: BridgeGates | null }) {
  const connections = bridgeConnections(turns);
  return <svg className="sb-board" viewBox="136 126 818 410" role="img"
    aria-label={`Jembatan dengan ${connections.filter(Boolean).length} dari 5 sambungan terhubung`}>
    <image href={bridgeMap} width="1100" height="715" />
    <BridgeDecks turns={turns} />
    <BridgeSockets turns={turns} />
    {gates && <BridgeLatches turns={turns} gates={gates} />}
    {bridgeStations.map(i => {
      const [x, y] = bridgeCenters[i];
      return <g key={i} transform={`translate(${x} ${y})`} className="sb-pivot">
        <circle r="17" /><text y="5" textAnchor="middle">{bridgeLabels[i]}</text>
      </g>;
    })}
    <g className="sb-bank-label" textAnchor="middle"><text x="232" y="187">TEPI MASUK</text><text x="857" y="187">TEPI KELUAR</text></g>
    {solved && <BridgeCrossing />}
  </svg>;
}
