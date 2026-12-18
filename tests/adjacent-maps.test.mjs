import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const layoutSource = readFileSync(new URL('../src/map-layout.ts', import.meta.url), 'utf8');
const exports = {};
runInNewContext(ts.transpileModule(layoutSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { exports });
const { adjacentMapLayout, frameCanvasPoint, cameraTransform, boundMapPan, adjacentCameraGeometry, readSurfaceCamera } = exports;
const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`);

test('two maps have a small positive gap, keep both aspect ratios and fit a single shared viewport', () => {
  for (const primary of [0.5, 1, 1.5, 3]) for (const secondary of [0.4, 1, 2, 4]) {
    const result = adjacentMapLayout({ width: 1400, height: 800 }, primary, secondary);
    near(result.primaryWidth + result.gap + result.secondaryWidth, result.width);
    near(result.secondaryLeft, result.primaryWidth + result.gap);
    assert.ok(result.gap > 0 && result.gap < result.height * 0.1);
    near(result.primaryWidth / result.height, primary);
    near(result.secondaryWidth / result.height, secondary);
    assert.ok(result.width <= 1400 * 0.92 + 1e-7);
    assert.ok(result.height <= 800 * 0.92 + 1e-7);
  }
});

test('single map keeps its original fitting behavior', () => {
  const result = adjacentMapLayout({ width: 1200, height: 800 }, 1.5);
  near(result.secondaryWidth, 0);
  near(result.gap, 0);
  near(result.primaryWidth, result.width);
  near(result.width, 1104);
  near(result.height, 736);
});

test('the fixed right-map input viewport has identical sensitivity at every zoom', () => {
  for (const zoom of [0.5, 1, 2, 5, 10]) {
    const frame = { left: 48, top: 0, width: 1200, height: 800 }, size = { width: 1200, height: 800 };
    const start = frameCanvasPoint(frame, size, { x: 140, y: 70 });
    const end = frameCanvasPoint(frame, size, { x: 200, y: 110 });
    near(end.x - start.x, 60); near(end.y - start.y, 40);
    const camera = adjacentCameraGeometry({ left: 510, width: 450, height: 600, worldWidth: 960 }, size, { x: 0, y: 0 }, zoom);
    near(camera.camera.zoom, zoom);
  }
});

test('the right drawing aligns with the shared camera while its viewport remains unscaled', () => {
  const viewport = { width: 1200, height: 800 };
  const layout = { left: 510, width: 450, height: 600, worldWidth: 960 };
  for (const zoom of [0.5, 1, 2, 5, 10]) for (const pan of [{ x: 0, y: 0 }, { x: -900, y: 400 }, { x: 1200, y: -500 }]) {
    const result = adjacentCameraGeometry(layout, viewport, pan, zoom);
    near(viewport.width / 2 + result.camera.x - result.camera.width * zoom / 2, result.bounds.left);
    near(viewport.height / 2 + result.camera.y - result.camera.height * zoom / 2, result.bounds.top);
    near(result.camera.width, layout.width); near(result.camera.height, layout.height);
    assert.ok(!result.clipPath.includes('NaN'));
  }
});

test('aggressive drags retain visible map content at 50–1000 percent zoom', () => {
  const viewport = { width: 1200, height: 800 }, world = { width: 1000, height: 600 };
  for (const zoom of [0.5, 1, 2, 5, 10]) for (const x of [-1e9, 1e9]) for (const y of [-1e9, 1e9]) {
    const pan = boundMapPan({ x, y }, viewport, world, zoom);
    assert.ok(viewport.width / 2 + pan.x + world.width * zoom / 2 >= 63.999);
    assert.ok(viewport.width / 2 + pan.x - world.width * zoom / 2 <= viewport.width - 63.999);
    assert.ok(viewport.height / 2 + pan.y + world.height * zoom / 2 >= 63.999);
    assert.ok(viewport.height / 2 + pan.y - world.height * zoom / 2 <= viewport.height - 63.999);
  }
});

test('invalid camera snapshots cannot poison the map transform', () => {
  const valid = { x: 40, y: -90, zoom: 5, width: 450, height: 600 };
  assert.ok(readSurfaceCamera(valid));
  for (const key of ['x', 'y', 'zoom', 'width', 'height']) for (const value of [NaN, Infinity, undefined, '5'])
    assert.equal(readSurfaceCamera({ ...valid, [key]: value }), undefined);
  assert.equal(readSurfaceCamera({ ...valid, zoom: 100 }), undefined);
  assert.equal(readSurfaceCamera({ ...valid, width: 0 }), undefined);
});

test('zoom cannot leave only the enlarged gap visible between two maps', () => {
  const viewport = { width: 1200, height: 800 };
  const world = { width: 450, height: 2500, primaryWidth: 100, secondaryLeft: 350 };
  const pan = boundMapPan({ x: 0, y: 0 }, viewport, world, 10);
  const leftEnd = viewport.width / 2 + pan.x + (world.primaryWidth - world.width / 2) * 10;
  const rightStart = viewport.width / 2 + pan.x + (world.secondaryLeft - world.width / 2) * 10;
  assert.ok(leftEnd >= 127.999 || rightStart <= viewport.width - 127.999);
});

test('hitting a camera bound does not require dragging through the overshoot before reversing', () => {
  for (const zoom of [0.5, 1, 5, 10]) {
    const panRef = { current: { x: 0, y: 0 } };
    const ctx = { panRef, panning: { current: null }, zoomRef: { current: zoom },
      setPan(value) { const next = typeof value === 'function' ? value(panRef.current) : value; panRef.current = boundMapPan(next, { width: 1200, height: 800 }, { width: 1000, height: 600 }, zoom); } };
    runInNewContext(ts.transpileModule(cameraFunction + '\nthis.input = sharedCanvasInput;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
    ctx.input({ phase: 'pan-start', pointerId: 1, x: 0, y: 0 });
    ctx.input({ phase: 'pan-move', pointerId: 1, x: 1e7, y: 0 });
    const limit = panRef.current.x;
    ctx.input({ phase: 'pan-move', pointerId: 1, x: 1e7 - 10, y: 0 });
    near(panRef.current.x, limit - 10);
  }
});

const cameraFunction = main.slice(main.indexOf('  function sharedCanvasInput('), main.indexOf('  function openMinigameArea('));

function surfaceHarness() {
  const frames = new Map(); let frameId = 0;
  const sent = [], ctx = {
    surfaceMode: true, surfacePanDistance: { current: 0 }, surfacePanOrigin: { current: { x: 0, y: 0 } }, surfacePanLast: { current: { x: 0, y: 0 } },
    surfaceInputFrame: { current: null }, pendingSurfaceInput: { current: null }, location: { origin: 'http://localhost' },
    window: { parent: { postMessage: message => sent.push(message) } },
    requestAnimationFrame: fn => { frames.set(++frameId, fn); return frameId; }, cancelAnimationFrame: id => frames.delete(id),
  };
  const source = main.slice(main.indexOf('  function sendSurfacePan('), main.indexOf('  function sharedCanvasInput('));
  runInNewContext(ts.transpileModule(source + '\nthis.send = sendSurfacePan;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
  return { ctx, sent, frames, flush() { const queued = [...frames.values()]; frames.clear(); queued.forEach(fn => fn()); } };
}
test('right-map pan uses the fixed viewport and ignores screen DPI coordinates', () => {
  const h = surfaceHarness(), { ctx, sent } = h;
  ctx.send('pan-start', { pointerId: 1, clientX: 100, clientY: 100, screenX: 600, screenY: 400 });
  ctx.send('pan-move', { pointerId: 1, clientX: 120, clientY: 100, screenX: 620, screenY: 400 });
  h.flush();
  ctx.send('pan-move', { pointerId: 1, clientX: 120, clientY: 100, screenX: 1240, screenY: 800 });
  h.flush();
  assert.equal(sent[1].x, sent[2].x, 'frame movement must not create a second camera movement');
  assert.equal(ctx.surfacePanDistance.current, 20, 'dragging is not mistaken for a minigame click');
});

test('right-map input is ordered without waiting for a second animation-frame queue', () => {
  const h = surfaceHarness();
  h.ctx.send('pan-start', { pointerId: 1, clientX: 0, clientY: 0 });
  for (let x = 1; x <= 100; x++) h.ctx.send('pan-move', { pointerId: 1, clientX: x, clientY: 0 });
  assert.equal(h.sent.length, 101);
  assert.equal(h.sent.at(-1).x, 100);
  h.ctx.send('pan-end', { pointerId: 1, clientX: 120, clientY: 0 });
  assert.equal(h.frames.size, 0);
  assert.equal(h.sent.at(-1).phase, 'pan-end');
  assert.equal(h.sent.at(-1).x, 120);
  h.flush();
  assert.equal(h.sent.at(-1).phase, 'pan-end', 'a delayed move must not arrive after release');
});

test('pointer cancellation retains the last map position instead of jumping to screen zero', () => {
  const h = surfaceHarness();
  h.ctx.send('pan-start', { pointerId: 1, clientX: 500, clientY: 300 });
  h.ctx.send('pan-move', { pointerId: 1, clientX: 550, clientY: 350 });
  h.ctx.send('pan-end', { type: 'pointercancel', pointerId: 1, clientX: 0, clientY: 0 });
  assert.equal(h.sent.at(-1).x, 550);
  assert.equal(h.sent.at(-1).y, 350);
});

test('camera paints once for an input burst, keeps the latest zoom and never rerenders the app', () => {
  const frames = new Map(), mirrored = []; let writes = 0, tilePaints = 0;
  const style = {};
  Object.defineProperty(style, 'transform', { set(value) { writes++; this.last = value; } });
  const ctx = { panRef: { current: { x: 0, y: 0 } }, cameraFrame: { current: null }, surfaceMode: false,
    mapImageRef: { current: { paint: () => tilePaints++ } }, worldRef: { current: { style } }, zoomRef: { current: 1 }, cameraTransform, boundMapPan,
    cameraBounds: { current: { viewport: { width: 1200, height: 800 }, world: { width: 1000, height: 600 } } }, adjacentMapRef: { current: { paint: (pan, zoom) => mirrored.push({ ...pan, zoom }) } },
    requestAnimationFrame: fn => { frames.set(1, fn); return 1; },
  };
  const source = main.slice(main.indexOf('  function setPan('), main.indexOf('  const [viewportSize'));
  runInNewContext(ts.transpileModule(source + '\nthis.pan = setPan;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
  for (let x = 1; x <= 100; x++) ctx.pan({ x, y: -x });
  assert.equal(writes, 0);
  assert.equal(frames.size, 1);
  ctx.zoomRef.current = 2;
  frames.get(1)(); frames.clear();
  assert.equal(writes, 1);
  assert.deepEqual(mirrored, [{ x: 100, y: -100, zoom: 2 }]);
  assert.equal(style.last, cameraTransform({ x: 100, y: -100 }, 2));
  ctx.pan(current => ({ x: current.x + 25, y: current.y }));
  frames.get(1)();
  assert.equal(writes, 2);
  assert.equal(tilePaints, 2);
  assert.equal(style.last, cameraTransform({ x: 125, y: -100 }, 2));
});

test('incoming camera changes paint immediately without a React rerender on every drag', () => {
  const listeners = new Map(), sizes = [], zooms = [], parent = {}, style = {};
  const ctx = { surfaceMode: true, readSurfaceCamera, cameraTransform,
    panRef: { current: { x: 0, y: 0 } }, zoomRef: { current: 1 }, mapImageRef: { current: null }, worldRef: { current: { style } },
    surfaceSizeRef: { current: null }, sharedZoomRef: { current: 1 },
    setSurfaceSize: value => sizes.push(value), setSharedZoom: value => zooms.push(value),
    location: { origin: 'http://localhost' }, useEffect: setup => setup(),
    window: { parent: { ...parent, postMessage() {} }, addEventListener: (name, cb) => listeners.set(name, cb), removeEventListener() {} } };
  const start = main.indexOf('  useEffect(() => {', main.indexOf('  function pairScene('));
  const source = main.slice(start, main.indexOf('  const columns', start));
  runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
  const receive = listeners.get('tabletop:canvas-camera');
  for (let x = 0; x < 100; x++) receive({ detail: { x, y: -x, zoom: 5, width: 450, height: 600 } });
  assert.equal(style.transform, cameraTransform({ x: 99, y: -99 }, 5));
  assert.equal(sizes.length, 1);
  assert.equal(zooms.length, 1);
  const last = style.transform;
  receive({ detail: { x: NaN, y: 0, zoom: 5, width: 450, height: 600 } });
  listeners.get('message')({ origin: 'https://invalid.example', source: ctx.window.parent, data: { type: 'tabletop:canvas-camera', x: 0, y: 0, zoom: 1, width: 450, height: 600 } });
  assert.equal(style.transform, last);
});

test('right-map room updates cannot reset a camera controlled by the parent', () => {
  const ctx = { surfaceMode: true, panRef: { current: { x: -1300, y: 400 } }, cameraFrame: { current: null },
    requestAnimationFrame: () => { throw Error('Child must not schedule its own camera'); } };
  const source = main.slice(main.indexOf('  function setPan('), main.indexOf('  const [viewportSize'));
  runInNewContext(ts.transpileModule(source + '\nthis.pan = setPan;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
  ctx.pan({ x: 0, y: 0 });
  assert.deepEqual(ctx.panRef.current, { x: -1300, y: 400 });
});

test('zoom while dragging rebases the drag origin instead of snapping the map back', () => {
  const ctx = { MAP_MIN_ZOOM: 0.5, MAP_MAX_ZOOM: 10, zoomRef: { current: 1 },
    panRef: { current: { x: 100, y: 50 } }, panning: { current: { pointerId: 1, x: 400, y: 300, startX: 0, startY: 0 } },
    boardRef: { current: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }) } },
    setZoom() {}, setPan(next) { ctx.panRef.current = typeof next === 'function' ? next(ctx.panRef.current) : next; } };
  const source = main.slice(main.indexOf('  function changeZoom('), main.indexOf('  function startPan('));
  runInNewContext(ts.transpileModule(source + '\nthis.zoom = changeZoom;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
  ctx.zoom(2, 800, 500);
  near(ctx.panRef.current.x, 0); near(ctx.panRef.current.y, 0);
  near(ctx.panning.current.startX, -100); near(ctx.panning.current.startY, -50);
  const after = { ...ctx.panRef.current };
  ctx.zoom(NaN, 0, 0);
  near(ctx.panRef.current.x, after.x); near(ctx.panRef.current.y, after.y);
});

test('the right map paints in the same frame and never scales or moves its input viewport', () => {
  const source = readFileSync(new URL('../src/AdjacentMap.tsx', import.meta.url), 'utf8');
  const cameras = [], inputs = [], listeners = new Map(), ref = { current: null };
  const frame = { style: {}, clientWidth: 1200, clientHeight: 800, contentDocument: {},
    contentWindow: { dispatchEvent: event => { cameras.push(event.detail); } },
    getBoundingClientRect: () => ({ left: 48, top: 0, width: 1200, height: 800 }) };
  let refs = 0;
  const react = { forwardRef: fn => fn, useRef: value => ({ current: refs++ === 0 ? frame : value }), useImperativeHandle: (r, setup) => { r.current = setup(); }, useLayoutEffect: setup => setup(), useEffect: setup => setup() };
  const out = {};
  const context = { exports: out, require: name => name === 'react' ? react : name === 'react/jsx-runtime' ? { jsx: (type, props) => ({ type, props }) } : exports,
    location: { origin: 'http://localhost' }, window: { addEventListener: (name, cb) => listeners.set(name, cb), removeEventListener() {} },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } } };
  runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
  const element = out.default({ roomId: 'demo', scene: { id: 'tavern', name: 'Tavern' }, left: 510, width: 450, height: 600, worldWidth: 960,
    viewport: { width: 1200, height: 800 }, pan: { x: 0, y: 0 }, zoom: 1, onInput: input => inputs.push(input) }, ref);
  assert.equal(element.type, 'iframe');
  for (const zoom of [0.5, 1, 2, 5, 10]) {
    ref.current.paint({ x: -200, y: 50 }, zoom);
    near(cameras.at(-1).zoom, zoom);
    near(cameras.at(-1).width, 450);
    assert.equal(frame.style.transform, undefined);
    assert.equal(frame.style.width, undefined);
    assert.equal(frame.style.left, undefined);
    const receive = listeners.get('message');
    const before = inputs.length;
    receive({ origin: 'http://localhost', source: frame.contentWindow, data: { type: 'tabletop:canvas-input', phase: 'pan-start', pointerId: 1, x: 600, y: 400 } });
    receive({ origin: 'http://localhost', source: frame.contentWindow, data: { type: 'tabletop:canvas-input', phase: 'pan-move', pointerId: 1, x: 660, y: 440 } });
    near(inputs[before + 1].x - inputs[before].x, 60);
    near(inputs[before + 1].y - inputs[before].y, 40);
    receive({ origin: 'https://invalid.example', source: frame.contentWindow, data: { type: 'tabletop:canvas-input', phase: 'pan-move', pointerId: 1, x: 999, y: 999 } });
    assert.equal(inputs.length, before + 2);
  }
});

test('development effect cleanup can replay without permanently locking the camera', () => {
  const frames = new Map(); let frameId = 0, cleanup;
  const ctx = {
    panRef: { current: { x: 0, y: 0 } }, cameraFrame: { current: null }, surfaceMode: false,
    mapImageRef: { current: null }, worldRef: { current: null }, zoomRef: { current: 1 }, cameraTransform, boundMapPan,
    cameraBounds: { current: { viewport: { width: 1200, height: 800 }, world: { width: 1000, height: 600 } } }, adjacentMapRef: { current: null },
    surfaceInputFrame: { current: null }, pendingSurfaceInput: { current: null },
    requestAnimationFrame: fn => { frames.set(++frameId, fn); return frameId; }, cancelAnimationFrame: id => frames.delete(id),
    useEffect: setup => { cleanup = setup(); },
  };
  const start = main.indexOf('  useEffect(() => {', main.indexOf('  const cameraFrame'));
  const source = main.slice(start, main.indexOf('  const [viewportSize', start));
  runInNewContext(ts.transpileModule(source + '\nthis.pan = setPan;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
  ctx.pan({ x: 0, y: 0 });
  cleanup();
  assert.equal(frames.size, 0);
  const style = {};
  ctx.worldRef.current = { style };
  ctx.pan({ x: 90, y: -25 });
  assert.equal(frames.size, 1, 'Strict Mode replay must allow a fresh camera frame');
  [...frames.values()][0]();
  assert.equal(style.transform, cameraTransform({ x: 90, y: -25 }, 1));
});
test('dragging the right map moves the same camera, ignores stale pointers and stops on release', () => {
  let pan = { x: 25, y: -10 };
  const panning = { current: null }, wheel = [];
  const ctx = { panning, panRef: { current: pan }, zoomRef: { current: 2 }, changeZoom: (...args) => wheel.push(args), boardRef: { current: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 600 }) } }, setPan: value => { pan = typeof value === 'function' ? value(pan) : value; ctx.panRef.current = pan; } };
  runInNewContext(ts.transpileModule(cameraFunction + '\nthis.input = sharedCanvasInput;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, ctx);
  ctx.input({ phase: 'pan-start', pointerId: 5, x: 500, y: 300 });
  ctx.input({ phase: 'pan-move', pointerId: 6, x: 600, y: 350 });
  assert.deepEqual(pan, { x: 25, y: -10 });
  ctx.input({ phase: 'pan-move', pointerId: 5, x: 600, y: 350 });
  near(pan.x, 125); near(pan.y, 40);
  ctx.input({ phase: 'pan-end', pointerId: 5, x: 600, y: 350 });
  assert.equal(panning.current, null);
  ctx.input({ phase: 'pan-move', pointerId: 5, x: 900, y: 500 });
  near(pan.x, 125); near(pan.y, 40);
  ctx.input({ phase: 'wheel', x: 400, y: 200, deltaY: -100 });
  assert.deepEqual(wheel, [[2.2, 400, 200]]);
  ctx.input({ phase: 'focus', x: 700, y: 400 });
  near(pan.x, -75); near(pan.y, -60);
});
