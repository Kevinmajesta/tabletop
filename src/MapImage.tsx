import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { MapImageInfo } from '../server/map-tiles';
import { visibleMapTiles, type VisibleMapTile } from './map-tile-layout';
import './map-image.css';

export type MapImageHandle = { paint: () => void };
export function useMapImage(src: string | null | undefined) {
  const [value, setValue] = useState<{ src: string; info: MapImageInfo | null } | null>(null);
  useEffect(() => {
    if (!src) return;
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => controller.abort(), 60000);
    void fetch('/api/map-image?src='+encodeURIComponent(src), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Map metadata unavailable');
        const info = await response.json() as MapImageInfo;
        if (!Number.isFinite(info.width) || !Number.isFinite(info.height) || info.width <= 0 || info.height <= 0) throw new Error('Invalid map metadata');
        if (active) setValue({ src, info });
      }).catch(() => { if (active) setValue({ src, info: null }); })
      .finally(() => window.clearTimeout(timer));
    return () => { active = false; window.clearTimeout(timer); controller.abort(); };
  }, [src]);
  return value && value.src === src ? { ready: true, info: value.info } : { ready: false, info: null };
}

type Props = {
  src: string;
  info: MapImageInfo | null;
  ready: boolean;
  viewport: RefObject<HTMLElement | null>;
};

export default forwardRef<MapImageHandle, Props>(function MapImage({ src, info, ready, viewport }, ref) {
  const element = useRef<HTMLDivElement>(null);
  const [tiles, setTiles] = useState<VisibleMapTile[]>([]);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const current = useRef({ info, ready, viewport });
  current.current = { info, ready, viewport };
  const selection = useRef('');
  function paint() {
    const node = element.current, view = current.current.viewport.current, image = current.current.info;
    if (!node || !view || !image?.tiles) return;
    const next = visibleMapTiles(image, node.getBoundingClientRect(), view.getBoundingClientRect(), window.devicePixelRatio || 1);
    const key = image.tiles.baseUrl+':'+next.map(tile => tile.key).join(',');
    if (key !== selection.current) { selection.current = key; setTiles(next); }
  }
  useImperativeHandle(ref, () => ({ paint }), []);
  useLayoutEffect(() => {
    paint();
    const node = viewport.current;
    if (!node) return;
    const observer = new ResizeObserver(paint);
    observer.observe(node);
    if (element.current) observer.observe(element.current);
    return () => observer.disconnect();
  }, [src, info, viewport]);
  const fallback = ready && (!info?.tiles || failedSource === src);
  return <div ref={element} className="map-image-layer" aria-hidden="true">
    {fallback ? <img src={src} alt="" decoding="async" className="map-image-original" /> : info?.tiles && <>
      <img src={info.tiles.baseUrl+'/'+info.tiles.preview} alt="" decoding="async" className="map-image-preview" />
      {tiles.filter(tile => tile.url.startsWith(info.tiles!.baseUrl+'/')).map(tile => (
        <img key={tile.url} src={tile.url} alt="" decoding="async" className="map-image-tile"
          onError={() => setFailedSource(src)}
          style={{ left: tile.left+'%', top: tile.top+'%', width: 'calc('+tile.width+'% + 0.35px)', height: 'calc('+tile.height+'% + 0.35px)' }} />
      ))}
    </>}
  </div>;
});
