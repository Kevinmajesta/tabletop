export type CanvasInput = { phase: 'wheel' | 'focus' | 'pan-start' | 'pan-move' | 'pan-end'; x: number; y: number; pointerId?: number; deltaY?: number };
export type SurfaceCamera = { x: number; y: number; zoom: number; width: number; height: number };

export function readSurfaceCamera(value: unknown): SurfaceCamera | undefined {
  if (!value || typeof value !== 'object') return;
  const c = value as SurfaceCamera;
  if (![c.x, c.y, c.zoom, c.width, c.height].every(n => typeof n === 'number' && Number.isFinite(n)) ||
    c.zoom < 0.5 || c.zoom > 10 || c.width <= 0 || c.height <= 0 || c.width > 100000 || c.height > 100000 ||
    Math.abs(c.x) > 10000000 || Math.abs(c.y) > 10000000) return;
  return { x: c.x, y: c.y, zoom: c.zoom, width: c.width, height: c.height };
}

export function boundMapPan(pan: { x: number; y: number }, viewport: { width: number; height: number }, world: { width: number; height: number; primaryWidth?: number; secondaryLeft?: number }, zoom: number) {
  const width = viewport.width || 1200, height = viewport.height || 800;
  const visible = Math.min(128, width / 4, height / 4);
  const limitX = Math.max(0, (world.width * zoom + width) / 2 - visible);
  const limitY = Math.max(0, (world.height * zoom + height) / 2 - visible);
  let x = Math.max(-limitX, Math.min(limitX, pan.x));
  if (world.primaryWidth !== undefined && world.secondaryLeft !== undefined && world.secondaryLeft > world.primaryWidth) {
    const leftEnd = width / 2 + x + (world.primaryWidth - world.width / 2) * zoom;
    const rightStart = width / 2 + x + (world.secondaryLeft - world.width / 2) * zoom;
    if (leftEnd < visible && rightStart > width - visible) {
      const towardLeft = visible - leftEnd, towardRight = width - visible - rightStart;
      x += Math.abs(towardLeft) <= Math.abs(towardRight) ? towardLeft : towardRight;
    }
  }
  return { x, y: Math.max(-limitY, Math.min(limitY, pan.y)) };
}

export function adjacentCameraGeometry(layout: { left: number; width: number; height: number; worldWidth: number }, viewport: { width: number; height: number }, pan: { x: number; y: number }, zoom: number) {
  const x = viewport.width / 2 + pan.x + (layout.left - layout.worldWidth / 2) * zoom;
  const y = viewport.height / 2 + pan.y - layout.height / 2 * zoom;
  const clamp = (n: number, hi: number) => Math.max(0, Math.min(hi, n));
  const left = clamp(x, viewport.width), right = clamp(x + layout.width * zoom, viewport.width);
  const top = clamp(y, viewport.height), bottom = clamp(y + layout.height * zoom, viewport.height);
  return {
    camera: { x: pan.x + (layout.left + layout.width / 2 - layout.worldWidth / 2) * zoom, y: pan.y, zoom, width: layout.width, height: layout.height },
    clipPath: `inset(${top}px ${viewport.width - right}px ${viewport.height - bottom}px ${left}px)`,
    visible: right > left && bottom > top,
    bounds: { left: x, top: y, right: x + layout.width * zoom, bottom: y + layout.height * zoom },
  };
}

export function adjacentMapLayout(viewport: { width: number; height: number }, primaryAspect: number, secondaryAspect = 0, scale = 1) {
  const gapAspect = secondaryAspect > 0 ? 0.08 : 0;
  const aspect = primaryAspect + secondaryAspect + gapAspect;
  const width = Math.min((viewport.width || 1200) * 0.92, (viewport.height || 800) * 0.92 * aspect) * scale;
  const height = width / aspect;
  const primaryWidth = height * primaryAspect;
  const gap = height * gapAspect;
  return { width, height, primaryWidth, secondaryWidth: height * secondaryAspect, gap, secondaryLeft: primaryWidth + gap };
}

export const cameraTransform = (pan: { x: number; y: number }, zoom: number) =>
  `translate3d(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px), 0) scale(${zoom})`;

// Translate viewport coordinates into the parent document. The input frame stays unscaled.
export function frameCanvasPoint(rect: { left: number; top: number; width: number; height: number }, size: { width: number; height: number }, point: { x: number; y: number }) {
  return { x: rect.left + point.x * rect.width / size.width, y: rect.top + point.y * rect.height / size.height };
}
