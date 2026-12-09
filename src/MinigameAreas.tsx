import { useEffect, useRef, useState, type PointerEvent } from "react";
import { gameCatalog, type GameKind } from "../server/game-catalog";
import { areaBounds, MAX_MINIGAME_AREA_POINTS, type BoardToken, type MinigameArea, type Point } from "../server/tabletop";

function outline({ shape, points }: MinigameArea) {
  const { left, top, width, height } = areaBounds(points);
  if (shape === "polygon") return <polygon points={points.map(({ x, y }) => `${x},${y}`).join(" ")} />;
  if (shape === "ellipse") return <ellipse cx={left + width / 2} cy={top + height / 2} rx={width / 2} ry={height / 2} />;
  return <rect x={left} y={top} width={width} height={height} />;
}

function position(event: PointerEvent<SVGSVGElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect();
  const percent = (offset: number, size: number) => Math.max(0, Math.min(100, offset * 100 / size));
  return { x: percent(event.clientX - bounds.left, bounds.width), y: percent(event.clientY - bounds.top, bounds.height) };
}

export type AreaDrawing = { kind: GameKind; shape: MinigameArea["shape"]; sceneId: string; tokenId?: string };

export function MinigameAreas({ tokens, drawing, onFinish, onCancel }: {
  tokens: BoardToken[];
  drawing: AreaDrawing | null;
  onFinish: (area: MinigameArea) => void;
  onCancel: () => void;
}) {
  const [preview, setPreview] = useState<Point[]>([]);
  const drag = useRef<{ pointerId: number; points: Point[] } | null>(null);

  useEffect(() => {
    drag.current = null;
    setPreview([]);
  }, [drawing]);

  useEffect(() => {
    if (!drawing) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [drawing, onCancel]);

  function move(event: PointerEvent<SVGSVGElement>, finish = false) {
    const current = drag.current;
    if (!drawing || !current || current.pointerId !== event.pointerId) return;
    const point = position(event);
    if (drawing.shape === "polygon") {
      const last = current.points[current.points.length - 1];
      if (finish || Math.hypot(point.x - last.x, point.y - last.y) >= 0.45) {
        const points = current.points.length >= MAX_MINIGAME_AREA_POINTS
          ? current.points.filter((_, i) => i % 2 === 0)
          : current.points;
        current.points = [...points, point];
      }
    } else {
      current.points = [current.points[0], point];
    }
    if (finish) {
      drag.current = null;
      setPreview([]);
      onFinish({ shape: drawing.shape, points: current.points });
    } else {
      setPreview(current.points);
    }
  }

  return <>
    <svg className="minigame-area-outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {tokens.map(token => <g key={token.id}>{token.minigameArea && outline(token.minigameArea)}</g>)}
    </svg>
    {tokens.map(token => token.minigame && <span key={token.id} className="minigame-area-label" style={{ left: `${token.x}%`, top: `${token.y}%` }}>{gameCatalog[token.minigame].name}</span>)}
    {drawing && <svg className="minigame-area-outline is-drawing" viewBox="0 0 100 100" preserveAspectRatio="none"
      aria-label="Gambar area minigame"
      onPointerDown={event => {
        if (event.button !== 0 || drag.current) return;
        event.stopPropagation();
        const points = [position(event)];
        drag.current = { pointerId: event.pointerId, points };
        setPreview(points);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => move(event)}
      onPointerUp={event => move(event, true)}
      onLostPointerCapture={() => { drag.current = null; setPreview([]); }}>
      {preview.length > 1 && outline({ shape: drawing.shape, points: preview })}
    </svg>}
  </>;
}
