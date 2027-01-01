import { randomUUID } from "node:crypto";
import {
  bridgeAngle, bridgeBoards, bridgeConnections, bridgeGateFor, bridgeGatePairs, bridgeStations, bridgeTurnsLeft, previewBridgeTurn,
  type BridgeDirection, type BridgeGates, type BridgePreview, type BridgeRatchet, type BridgeStation, type BridgeVector, type BridgeView,
} from "./bridge-board.js";

type Links = readonly [BridgeRatchet, BridgeRatchet, BridgeRatchet, BridgeRatchet];
const legacyLinks: readonly Links[] = [
  [[[1, 1], [3, -1]], [[2, 1], [3, 1]], [[3, 1], [1, 1]], [[0, 1], [2, -1]]],
  [[[3, 1], [1, -1]], [[0, 1], [2, -1]], [[0, -1], [1, 1]], [[1, 1], [0, 1]]],
  [[[2, 1], [1, 1]], [[2, -1], [3, -1]], [[0, 1], [1, 1]], [[2, 1], [1, 1]]],
];
const puzzles: readonly { start: BridgeVector; targets: BridgeVector; links: Links }[] = [
  { start: [4, 2, 7, 1], targets: [5, 7, 6, 3], links: [[[2, -1], [1, 1]], [[0, 1], [2, 1]], [[1, 1], [3, -1]], [[2, -1], [1, 1]]] },
  { start: [2, 2, 5, 3], targets: [6, 6, 3, 5], links: [[[2, -1], [3, 1]], [[2, 1], [3, -1]], [[0, -1], [1, 1]], [[2, 1], [0, 1]]] },
  { start: [7, 3, 6, 0], targets: [2, 5, 2, 4], links: [[[1, -1], [3, 1]], [[0, -1], [2, 1]], [[1, 1], [3, -1]], [[1, 1], [2, -1]]] },
];

export type ShiftingBridge = Omit<BridgeView, "crank" | "gates" | "turnLimit" | "stationLimit"> & {
  // Ronde yang tersimpan sebelum ada pasak lanjut dengan aturan lama sampai DM memulai ronde baru.
  gatesState?: { engaged: number; confirmations: number };
};

function bridgeLimits(bridge: ShiftingBridge) {
  return bridge.gatesState ? { turnLimit: bridgeBoards[bridge.board].turnLimit, stationLimit: 4 }
    : { turnLimit: 8, stationLimit: 2 };
}

export function newBridge(board = 0): ShiftingBridge {
  return { board, phase: "lobby", seats: [null, null, null, null], turns: [...puzzles[board].start],
    used: [0, 0, 0, 0], revision: randomUUID(), gatesState: { engaged: 0, confirmations: 0 } };
}

export function bridgePreview(bridge: Pick<ShiftingBridge, "board" | "turns" | "gatesState">, station: BridgeStation, direction: BridgeDirection): BridgePreview {
  const localGate = bridgeGateFor(station);
  const engaged = bridge.gatesState?.engaged ?? 0;
  const oppositeGateEngaged = (engaged >> (1 - localGate)) & 1;
  const links = bridge.gatesState ? puzzles[bridge.board].links : legacyLinks[bridge.board];
  const [linked, multiplier] = links[station][(bridgeAngle(bridge.turns[station]) % 2) ^ oppositeGateEngaged];
  const sameWay = direction === multiplier;
  return { direction, linked, linkedTurn: sameWay !== !!(engaged & (1 << localGate)) ? 1 : -1 };
}

export function bridgeView(bridge: ShiftingBridge, playerId: string): BridgeView {
  const station = bridgeStations.find(i => bridge.seats[i] === playerId);
  const { gatesState, ...publicState } = bridge;
  const gates = gatesState ? bridgeGatePairs.map(([first, second], gate) => ({
    locked: !!(gatesState.engaged & (1 << gate)),
    confirmations: [first, second].filter(i => gatesState.confirmations & (1 << i)),
  })) as BridgeGates : null;
  return { ...publicState, ...bridgeLimits(bridge), gates, seats: [...bridge.seats], turns: [...bridge.turns], used: [...bridge.used],
    crank: bridge.phase === "playing" && station !== undefined
    ? { station, options: ([-1, 1] as const).map(direction => bridgePreview(bridge, station, direction)),
        ...(gatesState ? { latch: { target: puzzles[bridge.board].targets[station], ratchet: puzzles[bridge.board].links[station] } } : {}) }
    : null };
}

function allBridgesConnected(bridge: ShiftingBridge) {
  return (!bridge.gatesState || bridge.gatesState.engaged === 3) && bridgeConnections(bridge.turns).every(Boolean);
}

export function updateBridge(
  bridge: ShiftingBridge,
  payload: Record<string, unknown>,
  actor: { id: string; dm: boolean; canSeat: (id: string) => boolean; online: (id: string) => boolean },
): string | undefined {
  // Klaim tuas yang berbeda boleh bersamaan. Kursi dan pemiliknya tetap dicek di bawah.
  const claimingLobbySeat = payload.type === "bridge:seat" && !actor.dm && bridge.phase === "lobby";
  if (!claimingLobbySeat && payload.revision !== bridge.revision) return "Jembatan sudah berubah. Cek papan terbaru.";
  const seat = bridgeStations.find(i => i === payload.station);
  switch (payload.type) {
    case "bridge:seat": {
      if (seat === undefined) return "Tuas tidak dikenal.";
      if (!actor.dm && bridge.phase !== "lobby") return "Minta DM mengganti pemain saat ronde berjalan.";
      const leaving = payload.playerId === null;
      if (!actor.dm && (leaving ? bridge.seats[seat] !== actor.id : bridge.seats[seat] !== null)) return "Tuas sudah ditempati.";
      const id = leaving ? null : actor.dm ? payload.playerId : actor.id;
      if (id !== null && (typeof id !== "string" || !actor.canSeat(id))) return "Pilih anggota party.";
      if (id && bridge.seats.some((current, i) => i !== seat && current === id)) return "Satu pemain hanya boleh memegang satu tuas.";
      bridge.seats[seat] = id;
      if (bridge.gatesState) bridge.gatesState.confirmations &= ~(1 << seat);
      break;
    }
    case "bridge:start":
    case "bridge:reset": {
      if (!actor.dm) return "Hanya DM bisa mengatur ronde.";
      const board = bridgeBoards.findIndex((_, i) => i === payload.board);
      if (board < 0) return "Papan jembatan tidak dikenal.";
      if (payload.type === "bridge:start" && (bridge.phase !== "lobby" || bridge.seats.some(id => !id || !actor.canSeat(id) || !actor.online(id))))
        return "Isi keempat tuas dengan pemain yang online sebelum mulai.";
      const seats = [...bridge.seats] as ShiftingBridge["seats"];
      Object.assign(bridge, newBridge(board), { seats });
      delete bridge.lastTurn;
      if (payload.type === "bridge:start") bridge.phase = "playing";
      break;
    }
    case "bridge:latch":
    case "bridge:turn": {
      if (bridge.phase !== "playing") return "Ronde belum berjalan.";
      if (actor.dm || seat === undefined || bridge.seats[seat] !== actor.id) return "Hanya pemilik tuas yang bisa mengaturnya.";
      if (bridge.seats.some(id => !id || !actor.online(id))) return "Tunggu semua pemain kembali atau minta DM mengisi tuas yang kosong.";
      const gates = bridge.gatesState;
      const limits = bridgeLimits(bridge);
      if (payload.type === "bridge:latch") {
        const gate = bridgeGateFor(seat);
        if (!gates || (gates.engaged & (1 << gate))) return "Pasak ini sudah aktif atau tidak tersedia.";
        if (gates.confirmations & (1 << seat)) return "Tuasmu sudah menahan pasak.";
        if (bridgeAngle(bridge.turns[seat]) !== puzzles[bridge.board].targets[seat]) return "Sejajarkan jarum dengan tanda pasakmu dulu.";
        gates.confirmations |= 1 << seat;
        const [first, second] = bridgeGatePairs[gate];
        const pair = (1 << first) | (1 << second);
        if ((gates.confirmations & pair) === pair) {
          gates.engaged |= 1 << gate;
          gates.confirmations &= ~pair;
        }
      } else {
        const direction = payload.direction;
        if (direction !== -1 && direction !== 1) return "Pilih arah putaran.";
        if (bridge.used[seat] >= limits.stationLimit) return "Jatah putaran tuas ini sudah habis.";
        const turn = bridgePreview(bridge, seat, direction);
        bridge.turns = previewBridgeTurn(bridge.turns, seat, turn);
        bridge.used[seat]++;
        bridge.lastTurn = { station: seat, ...turn };
        if (gates) gates.confirmations &= ~((1 << seat) | (1 << turn.linked));
      }
      if (allBridgesConnected(bridge)) bridge.phase = "solved";
      else if (bridgeTurnsLeft({ ...limits, used: bridge.used }) === 0) bridge.phase = "failed";
      break;
    }
    default:
      return "Aksi jembatan tidak dikenal.";
  }
  bridge.revision = randomUUID();
}

export function reclaimBridgeSeats(bridge: ShiftingBridge, playerId: string, previousIds: Set<string>) {
  let found = bridge.seats.includes(playerId);
  for (const seat of bridgeStations) {
    const id = bridge.seats[seat];
    if (!id || !previousIds.has(id)) continue;
    bridge.seats[seat] = found ? null : playerId;
    if (found && bridge.gatesState) bridge.gatesState.confirmations &= ~(1 << seat);
    bridge.revision = randomUUID();
    found = true;
  }
}

export function removeBridgeSeat(bridge: ShiftingBridge, playerId: string) {
  const seat = bridgeStations.find(i => bridge.seats[i] === playerId);
  if (seat === undefined) return;
  bridge.seats[seat] = null;
  if (bridge.gatesState) bridge.gatesState.confirmations &= ~(1 << seat);
  bridge.revision = randomUUID();
}
