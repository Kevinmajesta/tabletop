import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type MapTileLevel = { width: number; height: number; columns: number; rows: number };
export type MapImageInfo = {
  width: number;
  height: number;
  tiles?: { baseUrl: string; size: number; preview: string; levels: MapTileLevel[] };
};

const TILE_SIZE = 512;

export function mapTileStore(uploadDir: string, publicDir: string, cacheDir: string) {
  const pending = new Map<string, Promise<MapImageInfo>>();
  let queue: Promise<unknown> = Promise.resolve();

  async function sourcePath(url: string) {
    const match = /^\/(uploads|maps)\/([^/?#]+)$/.exec(url);
    if (!match) return null;
    let filename: string;
    try { filename = decodeURIComponent(match[2]); } catch { return null; }
    if (filename !== path.basename(filename) || filename.includes('\\') || filename === '.' || filename === '..') return null;
    const root = match[1] === 'uploads' ? uploadDir : path.join(publicDir, 'maps');
    const candidate = path.join(root, filename);
    try {
      const [realRoot, realFile] = await Promise.all([realpath(root), realpath(candidate)]);
      return path.dirname(realFile) === realRoot ? realFile : null;
    } catch { return null; }
  }

  async function prepare(url: string): Promise<MapImageInfo | null> {
    const source = await sourcePath(url);
    if (!source) return null;
    const file = await stat(source);
    const key = createHash('sha256').update('webp-tiles-v1:'+source+':'+file.size+':'+file.mtimeMs).digest('hex');
    const directory = path.join(cacheDir, key);
    try { return JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8')) as MapImageInfo; } catch { /* Generate missing or incomplete cache atomically. */ }
    const existing = pending.get(key);
    if (existing) return existing;
    if (pending.size >= 16) throw new Error('Map processing queue is full');

    const task = queue.then(async () => {
      const { default: sharp } = await import('sharp');
      const metadata = await sharp(source).metadata();
      const sideways = (metadata.orientation ?? 1) >= 5;
      const sourceHeight = metadata.pageHeight ?? metadata.height!;
      const width = sideways ? sourceHeight : metadata.width!, height = sideways ? metadata.width! : sourceHeight;
      if (!width || !height) throw new Error('Invalid map dimensions');
      const info: MapImageInfo = { width, height };
      if ((metadata.pages ?? 1) > 1 || Math.max(width, height) <= 2048) return info;

      const temporary = directory+'.'+randomUUID()+'.tmp';
      await mkdir(temporary, { recursive: true });
      try {
        const levels: MapTileLevel[] = [];
        let w = width, h = height;
        while (true) {
          levels.unshift({ width: w, height: h, columns: Math.ceil(w/TILE_SIZE), rows: Math.ceil(h/TILE_SIZE) });
          if (Math.max(w,h) <= 1024) break;
          w = Math.ceil(w/2); h = Math.ceil(h/2);
        }
        await sharp(source).rotate().resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).toFile(path.join(temporary, 'preview.webp'));
        for (const [level, dimensions] of levels.entries()) {
          const destination = path.join(temporary, String(level));
          await mkdir(destination);
          const { data, info: pixels } = await sharp(source).rotate().resize(dimensions.width, dimensions.height).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
          for (let y=0; y<dimensions.rows; y++) {
            // Bound encoding concurrency and keep only one decoded pyramid level in memory.
            for (let x=0; x<dimensions.columns; x+=4) {
              await Promise.all(Array.from({ length: Math.min(4, dimensions.columns-x) }, async (_, offset) => {
                const col=x+offset, left=col*TILE_SIZE, top=y*TILE_SIZE;
                await sharp(data, { raw: pixels }).extract({
                  left, top, width: Math.min(TILE_SIZE, dimensions.width-left), height: Math.min(TILE_SIZE, dimensions.height-top),
                }).webp({ quality: 84 }).toFile(path.join(destination, col+'_'+y+'.webp'));
              }));
            }
          }
        }
        info.tiles = { baseUrl: '/map-tiles/'+key, size: TILE_SIZE, preview: 'preview.webp', levels };
        await writeFile(path.join(temporary, 'manifest.json'), JSON.stringify(info));
        await mkdir(cacheDir, { recursive: true });
        await rename(temporary, directory);
        return info;
      } catch (error) {
        await rm(temporary, { recursive: true, force: true });
        throw error;
      }
    });
    pending.set(key, task);
    queue = task.catch(() => {});
    void task.finally(() => pending.delete(key)).catch(() => {});
    return task;
  }
  async function discard(url: string) {
    const source = await sourcePath(url);
    if (!source) return;
    const file = await stat(source);
    const key = createHash('sha256').update('webp-tiles-v1:'+source+':'+file.size+':'+file.mtimeMs).digest('hex');
    await pending.get(key)?.catch(() => {});
    await rm(path.join(cacheDir, key), { recursive: true, force: true });
  }
  return { prepare, discard };
}
