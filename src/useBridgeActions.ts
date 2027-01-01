import { useState } from "react";
import type { Socket } from "socket.io-client";
import type { BridgeView } from "../server/bridge-board";

export type BridgeMember = { id: string; name: string; online: boolean; dm: boolean };
export type BridgeSession = { bridge: BridgeView; sceneId: string; socket: Socket | null; connected: boolean; members: BridgeMember[] };

export function useBridgeActions({ bridge, sceneId, socket, connected }: BridgeSession) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const canAct = connected && !pending && !!socket;

  function act(type: string, payload: Record<string, unknown> = {}) {
    if (!canAct || !socket) return;
    setPending(true);
    setError("");
    socket.timeout(5000).emit("tabletop:action", { ...payload, sceneId, type, revision: bridge.revision }, (timeout: Error | null, result?: { error?: string }) => {
      setPending(false);
      if (timeout || result?.error) setError(result?.error ?? "Sambungan terputus. Cek poros sebelum mencoba lagi.");
    });
  }

  return { canAct, error, act };
}
