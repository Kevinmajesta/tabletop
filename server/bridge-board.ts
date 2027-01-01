export const bridgeStations = [0, 1, 2, 3] as const;
export type BridgeStation = typeof bridgeStations[number];
export const bridgeLabels = ["A", "B", "C", "D"] as const;
export const bridgeMap = "/maps/jembatan-bergeser.webp";
export type BridgeDirection = -1 | 1;
export type BridgeLink = readonly [station: BridgeStation, multiplier: BridgeDirection];
export type BridgeRatchet = readonly [even: BridgeLink, odd: BridgeLink];
export type BridgeVector = [number, number, number, number];
export const bridgeBoards = [
  { name: "Pintu Air Tua", hint: "Rumit", turnLimit: 15 },
  { name: "Bendungan Kabut", hint: "Sulit", turnLimit: 15 },
  { name: "Arus Balik", hint: "Ekstrem", turnLimit: 16 },
] as const;

export const bridgeGatePairs = [[0, 1], [2, 3]] as const;
export const bridgeGateNames = ["Barat", "Timur"] as const;
export type BridgeGateId = 0 | 1;
export const bridgeGateFor = (station: BridgeStation): BridgeGateId => station < 2 ? 0 : 1;
export type BridgeGateView = { locked: boolean; confirmations: BridgeStation[] };
export type BridgeGates = [BridgeGateView, BridgeGateView];

// Port menghadap utara, timur, selatan, barat pada posisi 0, 2, 4, 6.
export const bridgePorts = [[6, 4], [0, 2], [6, 0], [4, 2]] as const;
export const bridgeAngle = (turns: number) => ((turns % 8) + 8) % 8;

export function bridgeConnections(positions: BridgeVector) {
  const reaches = (station: BridgeStation, port: number) =>
    bridgePorts[station].some(end => bridgeAngle(end + positions[station]) === port);
  return [reaches(0, 6), reaches(0, 4) && reaches(1, 0), reaches(1, 2) && reaches(2, 6),
    reaches(2, 0) && reaches(3, 4), reaches(3, 2)];
}

export type BridgePreview = { direction: BridgeDirection; linked: BridgeStation; linkedTurn: BridgeDirection };
export function previewBridgeTurn(positions: BridgeVector, station: BridgeStation, turn: BridgePreview): BridgeVector {
  const next = [...positions] as BridgeVector;
  next[station] += turn.direction;
  next[turn.linked] += turn.linkedTurn;
  return next;
}

export type BridgeSeats = [string | null, string | null, string | null, string | null];
export type BridgeView = {
  board: number;
  phase: "lobby" | "playing" | "solved" | "failed";
  seats: BridgeSeats;
  turns: BridgeVector;
  used: BridgeVector;
  revision: string;
  turnLimit: number;
  stationLimit: number;
  gates: BridgeGates | null;
  crank: {
    station: BridgeStation;
    options: BridgePreview[];
    latch?: { target: number; ratchet: BridgeRatchet };
  } | null;
  lastTurn?: { station: BridgeStation; direction: BridgeDirection; linked: BridgeStation; linkedTurn: BridgeDirection };
};

export function bridgeTurnsLeft({ turnLimit, used }: Pick<BridgeView, "turnLimit" | "used">) {
  return turnLimit - used.reduce((total, turns) => total + turns, 0);
}
