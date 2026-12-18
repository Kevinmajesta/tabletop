import type { MapImageInfo } from '../server/map-tiles';

type Rect = { left: number; top: number; width: number; height: number };
export type VisibleMapTile = { key: string; url: string; left: number; top: number; width: number; height: number };

export function visibleMapTiles(info: MapImageInfo, map: Rect, viewport: Rect, pixelRatio: number): VisibleMapTile[] {
  const tiles = info.tiles;
  if (!tiles || map.width <= 0 || map.height <= 0) return [];
  const left = Math.max(map.left, viewport.left), top = Math.max(map.top, viewport.top);
  const right = Math.min(map.left+map.width, viewport.left+viewport.width);
  const bottom = Math.min(map.top+map.height, viewport.top+viewport.height);
  if (left >= right || top >= bottom) return [];
  const required = Math.min(info.width, map.width*Math.max(1, pixelRatio));
  let index = tiles.levels.findIndex(level => level.width >= required);
  if (index < 0) index = tiles.levels.length-1;
  const level = tiles.levels[index], size = tiles.size;
  const x0 = Math.max(0, Math.floor((left-map.left)/map.width*level.width/size)-1);
  const y0 = Math.max(0, Math.floor((top-map.top)/map.height*level.height/size)-1);
  const x1 = Math.min(level.columns-1, Math.floor((right-map.left)/map.width*level.width/size)+1);
  const y1 = Math.min(level.rows-1, Math.floor((bottom-map.top)/map.height*level.height/size)+1);
  const visible: VisibleMapTile[] = [];
  for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
    visible.push({
      key: index+'/'+x+'_'+y,
      url: tiles.baseUrl+'/'+index+'/'+x+'_'+y+'.webp',
      left: x*size/level.width*100, top: y*size/level.height*100,
      width: Math.min(size, level.width-x*size)/level.width*100,
      height: Math.min(size, level.height-y*size)/level.height*100,
    });
  }
  return visible;
}
