import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const runtime = {};
const compiled = ts.transpileModule(
  readFileSync(new URL('../src/deferred-minigame.tsx', import.meta.url), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
).outputText;
runInNewContext(compiled, { exports: runtime, require });
const { deferredMinigame } = runtime;

test('a registered game stays unloaded until prefetch or open, and repeated instances share the import', async () => {
  let imports = 0, finish;
  const module = new Promise(resolve => { finish = resolve; });
  const Game = deferredMinigame(() => { imports++; return module; });
  const Other = deferredMinigame(() => { throw new Error('Unused game downloaded'); });
  assert.equal(imports, 0);
  const one = Game.preload(), two = Game.preload();
  assert.equal(one, two);
  assert.equal(imports, 1);
  finish({ default: ({ label }) => createElement('strong', null, label) });
  await one;
  assert.match(renderToStaticMarkup(createElement(Game, { label: 'UNO ready' })), /UNO ready/);
  await Game.preload();
  assert.equal(imports, 1);
  assert.equal(typeof Other, 'function');
});

test('a failed prefetch can be retried when the player opens the game', async () => {
  let attempts = 0;
  const Game = deferredMinigame(async () => {
    if (++attempts === 1) throw new Error('Offline');
    return { default: () => createElement('strong', null, 'Recovered') };
  });
  await assert.rejects(Game.preload(), /Offline/);
  assert.match(renderToStaticMarkup(createElement(Game)), /Memuat minigame/);
  await Game.preload();
  assert.equal(attempts, 2);
  assert.match(renderToStaticMarkup(createElement(Game)), /Recovered/);
});
