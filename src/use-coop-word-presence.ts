import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { CoopWordPeerPointer, WordSearchPointer } from '../server/word-search-grid';

type PeerPointer = Omit<CoopWordPeerPointer, 'pointer'> & { pointer: WordSearchPointer; seenAt: number };

export default function useCoopWordPresence(socket: Socket | null, tokenId: string, round: number, active: boolean, sessionTokenId = tokenId) {
  const pointer = useRef<WordSearchPointer | null>(null);
  const [peers, setPeers] = useState<PeerPointer[]>([]);

  useEffect(() => {
    if (!socket || !active) return;
    let sent: WordSearchPointer | null = null;
    let lastSent = 0;
    const receive = (message: CoopWordPeerPointer) => {
      if (message.tokenId !== sessionTokenId || message.round !== round) return;
      const next = message.pointer;
      setPeers(current => {
        const others = current.filter(peer => peer.playerId !== message.playerId);
        return next ? [...others, { ...message, pointer: next, seenAt: Date.now() }] : others;
      });
    };
    const clearPeers = () => setPeers([]);
    socket.on('coop:word-pointer', receive);
    socket.on('disconnect', clearPeers);
    const tick = window.setInterval(() => {
      const now = Date.now();
      const next = pointer.current;
      if (socket.connected && (next !== sent || (next && now - lastSent >= 800))) {
        if (next) socket.volatile.emit('coop:word-pointer', { tokenId, round, pointer: next });
        else socket.emit('coop:word-pointer', { tokenId, round, pointer: null });
        sent = next;
        lastSent = now;
      }
      setPeers(current => {
        if (!current.some(peer => now - peer.seenAt > 2400)) return current;
        return current.filter(peer => now - peer.seenAt <= 2400);
      });
    }, 55);
    return () => {
      pointer.current = null;
      window.clearInterval(tick);
      socket.off('coop:word-pointer', receive);
      socket.off('disconnect', clearPeers);
      if (sent && socket.connected) socket.emit('coop:word-pointer', { tokenId, round, pointer: null });
      setPeers([]);
    };
  }, [socket, tokenId, sessionTokenId, round, active]);

  function updatePointer(next: WordSearchPointer | null) {
    const previous = pointer.current;
    if (previous?.anchor === next?.anchor && previous?.cell === next?.cell) return;
    pointer.current = next;
  }

  return { peers: active ? peers : [], updatePointer };
}
