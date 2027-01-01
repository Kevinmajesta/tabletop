import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { newGame, gameAction, gameView } from '../dist-server/minigames.js';

const require = createRequire(import.meta.url), runtime = {};
const source = readFileSync(new URL('../src/CoopPuzzle.tsx',import.meta.url),'utf8');
runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{
  exports:runtime,require:id=>id.endsWith('.css')?{}:['./Crossword','./WordSearch'].includes(id)?{default:()=>null}:id==='./use-coop-word-presence'?{default:()=>({peers:[],updatePointer:()=>{}})}:require(id),
});
const members=['dm','a','b','c','d'].map(id=>({id,name:id,dm:id==='dm',online:true}));
function render(g,id='dm',dm=true,links=[]){return renderToStaticMarkup(createElement(runtime.default,{game:gameView(g,id,dm),socket:null,disabled:false,error:'',send:()=>{},dm,members,links}));}
test('only DM can configure links, with another scene named in the target option',()=>{
  const g=newGame('one','cooprooms'),links=[{tokenId:'two',sessionTokenId:'two',name:'Dua Ruangan',sceneName:'Ruang B'}];
  assert.match(render(g,'dm',true,links),/Sesi Dua Ruangan tujuan/);assert.match(render(g,'dm',true,links),/Ruang B · Dua Ruangan/);
  assert.doesNotMatch(render(g,'a',false,links),/Sesi Dua Ruangan tujuan|Pisahkan token/);
  g.linkedTokenCount=2;g.sessionTokenId='two';assert.match(render(g),/2 token · Satu sesi/);assert.match(render(g),/Pisahkan token ini/);
});
test('Morse listeners have an adjustable local volume slider while the other room gets no audio control',()=>{
  const g=newGame('one','cooprooms');
  assert.equal(gameAction(g,'dm',true,{type:'coop:assign',teams:[['a','b'],['c','d']]}),null);
  assert.equal(gameAction(g,'dm',true,{type:'start'}),null);
  const cipher=render(g,'c',false);
  assert.match(cipher,/aria-label="Volume sandi Morse" type="range" min="0" max="100" step="1" value="70"/);
  assert.doesNotMatch(cipher,/input[^>]*disabled[^>]*aria-label="Volume sandi Morse"/);
  assert.doesNotMatch(render(g,'a',false),/Volume sandi Morse/);
});
