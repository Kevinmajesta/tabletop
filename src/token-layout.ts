import type { CSSProperties } from 'react';
import type { BoardToken } from '../server/tabletop';

// Keep the image's layout box fixed while moving it. Moving left/top makes small
// token images repaint at different pixel boundaries, amplified by map zoom.
export function tokenLayoutStyle(token: BoardToken, width: number, height: number, columns: number): CSSProperties {
  return {
    width: (token.size ?? 1) * width / columns,
    transform: `translate3d(${token.x * width / 100}px, ${token.y * height / 100}px, 0) translate(-50%, -50%)${token.prop && token.rotation ? ` rotate(${token.rotation}deg)` : ''}`,
    ...(token.prop ? { aspectRatio: String(token.aspect ?? 1), height: 'auto' } : {}),
  };
}
