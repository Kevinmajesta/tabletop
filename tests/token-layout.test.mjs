import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/token-layout.ts', import.meta.url), 'utf8');
const exports = {};
runInNewContext(ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
} }).outputText, { exports });
const { tokenLayoutStyle } = exports;
const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/tabletop.css', import.meta.url), 'utf8');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`);
const translation = style => {
  const match = /^translate3d\(([-\d.e+]+)px, ([-\d.e+]+)px, 0\) translate\(-50%, -50%\)/.exec(style.transform);
  assert.ok(match, 'move the existing image box with translation');
  return { x: Number(match[1]), y: Number(match[2]) };
};

test('100-column movement keeps a fixed image box and follows the grid at every map zoom', () => {
  // Fractional base sizes are the troublesome case: a pixel of layout rounding
  // is very noticeable when an otherwise tiny token is magnified ten times.
  for (const [width, height] of [[987.31, 657.89], [443.27, 791.13]]) {
    const cell = width / 100;
    const start = tokenLayoutStyle({ x: 0.5, y: cell / 2 / height * 100 }, width, height, 100);
    for (let i = 0; i < 100; i++) {
      const x = i + 0.5, y = (i + 0.5) * cell / height * 100;
      const style = tokenLayoutStyle({ x, y }, width, height, 100);
      const { transform, ...layout } = style;
      const { transform: unused, ...initialLayout } = start;
      assert.deepEqual(layout, initialLayout, 'movement must not resize or reposition the layout box');
      const at = translation(style);
      for (const zoom of [0.5, 1, 2.35, 5, 10]) {
        near(at.x * zoom, (i + 0.5) * cell * zoom);
        near(at.y * zoom, (i + 0.5) * cell * zoom);
        near(style.width * zoom, cell * zoom);
      }
    }
  }
});

test('only transform is animated, with no interpolation while locally dragging', () => {
  const rule = css.match(/\.map-canvas \.map-token\{([^}]+)\}/)?.[1];
  assert.match(rule, /(?:^|;)left:0(?:;|$)/);
  assert.match(rule, /(?:^|;)top:0(?:;|$)/);
  assert.match(rule, /transition:transform 80ms linear/);
  assert.doesNotMatch(rule, /transition:(?:all|left|top|width|height)/);
  assert.match(css, /\.map-canvas \.map-token\.dragging\{transition:none\}/);
  assert.match(main, /style=\{tokenLayoutStyle\(token, canvasWidth, canvasHeight, columns\)\}/);
});

test('image proportions and prop rotation stay independent of movement', () => {
  const normal = tokenLayoutStyle({ x: 30, y: 40, size: 2, rotation: 90, flipped: true }, 900, 600, 100);
  assert.equal(normal.height, undefined, 'normal images retain their natural aspect ratio');
  assert.equal(normal.aspectRatio, undefined);
  assert.doesNotMatch(normal.transform, /rotate|scale/, 'normal rotation and mirroring remain on the image');
  const prop = tokenLayoutStyle({ x: -20, y: 140, size: 30, prop: true, aspect: 2.5, rotation: 45 }, 900, 600, 100);
  near(prop.width, 270);
  assert.equal(prop.aspectRatio, '2.5');
  assert.equal(prop.height, 'auto');
  assert.match(prop.transform, /translate\(-50%, -50%\) rotate\(45deg\)$/);
  const at = translation(prop);
  near(at.x, -180);
  near(at.y, 840);
});

test('token size follows its own scene grid and viewport resizing', () => {
  for (const columns of [13, 20, 100]) for (const width of [450.37, 1100.93]) for (const size of [0.25, 1, 2, 6]) {
    const style = tokenLayoutStyle({ x: 50, y: 50, size }, width, 736, columns);
    near(style.width, size * width / columns);
    const at = translation(style);
    near(at.x, width / 2);
    near(at.y, 368);
  }
});
