import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { adjacentCameraGeometry, frameCanvasPoint, type CanvasInput } from './map-layout';

export type AdjacentMapHandle = { paint: (pan: { x: number; y: number }, zoom: number) => void };
type Props = {
  roomId: string; scene: { id: string; name: string }; left: number; width: number; height: number; worldWidth: number;
  viewport: { width: number; height: number }; pan: { x: number; y: number }; zoom: number; onInput: (input: CanvasInput) => void;
};

export default forwardRef<AdjacentMapHandle, Props>(function AdjacentMap(props, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  const current = useRef(props);
  current.current = props;
  const latestCamera = useRef({ pan: props.pan, zoom: props.zoom });
  function paint(pan: { x: number; y: number }, zoom: number) {
    latestCamera.current = { pan, zoom };
    const el = frame.current, p = current.current;
    if (!el || !p.viewport.width || !p.viewport.height) return;
    const geometry = adjacentCameraGeometry(p, p.viewport, pan, zoom);
    el.style.clipPath = geometry.clipPath;
    el.style.pointerEvents = geometry.visible ? 'auto' : 'none';
    // Paint both maps in the same frame; never scale the input viewport.
    if (el.contentDocument) el.contentWindow?.dispatchEvent(new CustomEvent('tabletop:canvas-camera', { detail: geometry.camera }));
    else el.contentWindow?.postMessage({ type: 'tabletop:canvas-camera', ...geometry.camera }, location.origin);
  }
  useImperativeHandle(ref, () => ({ paint }), []);
  useLayoutEffect(() => { paint(props.pan, props.zoom); }, [props.scene.id, props.pan, props.zoom, props.left, props.width, props.height, props.worldWidth, props.viewport.width, props.viewport.height]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const el = frame.current, value = event.data;
      if (!el || event.source !== el.contentWindow || event.origin !== location.origin) return;
      if (value?.type === 'tabletop:canvas-ready') { paint(latestCamera.current.pan, latestCamera.current.zoom); return; }
      if (value?.type !== 'tabletop:canvas-input' || !['wheel', 'focus', 'pan-start', 'pan-move', 'pan-end'].includes(value.phase) ||
        !Number.isFinite(value.x) || !Number.isFinite(value.y) ||
        (value.phase === 'wheel' && !Number.isFinite(value.deltaY)) ||
        (value.phase.startsWith('pan-') && !Number.isFinite(value.pointerId)) || !el.clientWidth || !el.clientHeight) return;
      const point = frameCanvasPoint(el.getBoundingClientRect(), { width: el.clientWidth, height: el.clientHeight }, value);
      current.current.onInput({ phase: value.phase, ...point, pointerId: value.pointerId, deltaY: value.deltaY });
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  return <iframe ref={frame} className="adjacent-map" key={props.scene.id} title={props.scene.name}
    style={{ clipPath: 'inset(50%)', pointerEvents: 'none' }}
    onLoad={() => paint(latestCamera.current.pan, latestCamera.current.zoom)}
    src={`?room=${encodeURIComponent(props.roomId)}&view=${encodeURIComponent(props.scene.id)}&embed=1&surface=1`} />;
});
