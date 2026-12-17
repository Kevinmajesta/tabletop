import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {newGame,gameView} from '../dist-server/minigames.js';
const require=createRequire(import.meta.url),out={};
const compiled=ts.transpileModule(readFileSync(new URL('../src/UnoMercy.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
runInNewContext(compiled,{exports:out,require:path=>path.endsWith('.css')?{}:require(path)});
const members=[{id:'host',name:'Host',dm:true,online:true},...['a','b','c','d','e'].map(id=>({id,name:`Player ${id}`,dm:false,online:true}))];
const c=(id,color='red',kind='number',number=5)=>({id,color,kind,...(kind==='number'?{number}:{})});
function table(){const g=newGame('normal','unoclassic');g.phase='open';g.round=1;g.players=['a','b','c','d','e'];Object.assign(g.uno,{stage:'playing',current:'a',color:'red',discard:[c('top')],drawPile:[c('future','blue')],hands:Object.fromEntries(g.players.map(id=>[id,[c(`${id}-0`),c(`${id}-1`,'blue')]]))});return g;}
const props=(g,id='a',dm=false)=>({game:gameView(g,id,dm),playerId:id,dm,members,disabled:false,send:()=>{}});
const render=(g,id='a',dm=false)=>renderToStaticMarkup(createElement(out.default,props(g,id,dm)));
const buttons=html=>(html.match(/<button\b[\s\S]*?<\/button>/g)||[]).join('');

test('classic lobby uses classic cards and explains only 7–0 plus ascending +2/+4 stacking',()=>{
  const g=newGame('normal','unoclassic'),html=render(g,'host',true);
  assert.match(html,/CLASSIC · 7–0/);assert.match(html,/Shuffle &amp; deal/);assert.match(html,/5 selected/);assert.match(html,/\+2 → \+4/);assert.match(html,/Setelah \+4, hanya \+4/);
  assert.doesNotMatch(html,/SHOW ’EM NO MERCY|out at 25|COLOR ROULETTE|DRAW TEN|>MERCY</);
  assert.doesNotMatch(buttons(render(g)),/Shuffle &amp; deal/);
});

test('classic shows Draw one card and Pass turn after drawing, with no repeated-draw action',()=>{
  const g=table();assert.match(buttons(render(g)),/Draw one card/);assert.doesNotMatch(buttons(render(g)),/Pass turn|Draw to match|Draw until playable/);
  g.uno.forcedCard=g.uno.hands.a[0].id;assert.match(buttons(render(g)),/Pass turn/);assert.match(buttons(render(g)),/aria-label="Draw one card" disabled=""/);assert.match(render(g),/Play the card you just drew or pass/);
});

test('stacking hint only offers +4 after a +4 and unplayable +2 is disabled',()=>{
  const g=table();g.uno.drawDebt=6;g.uno.stackMin=4;g.uno.hands.a=[c('plus2','red','draw2'),c('plus4',null,'wild4')];
  const html=render(g);assert.match(html,/Stack another \+4/);assert.match(buttons(html),/Take \+6/);
  assert.match(html,/disabled="" aria-label="Play red draw two"/);assert.doesNotMatch(html,/disabled="" aria-label="Play wild draw four"/);
  g.uno.stackMin=2;assert.match(render(g),/Stack \+2 or \+4/);
});

test('initial Wild asks the first player for the starting color without roulette UI',()=>{
  const g=table();g.uno.pendingColor='a';g.uno.color=null;
  assert.match(render(g),/Choose the starting color/);assert.match(render(g),/OPENING WILD/);assert.doesNotMatch(render(g),/COLOR ROULETTE/);
  assert.doesNotMatch(render(g,'b'),/OPENING WILD/);assert.doesNotMatch(render(g,'host',true),/OPENING WILD/);
});

test('7 offers a private-hand-safe opponent picker and 0 remains a direct card action',()=>{
  const g=table();g.uno.hands.a=[c('seven','red','number',7),c('zero','red','number',0)];
  let stateIndex=0;const runtime={},react={...require('react'),useState:initial=>[stateIndex++===1?'seven':typeof initial==='function'?initial():initial,()=>{}]};
  runInNewContext(compiled,{exports:runtime,require:path=>path==='react'?react:path.endsWith('.css')?{}:require(path)});
  const html=renderToStaticMarkup(createElement(runtime.default,props(g)));
  assert.match(html,/Choose a hand to swap/);for(const id of ['b','c','d','e'])assert.match(html,new RegExp(`Player ${id}`));
  assert.doesNotMatch(html,/b-0|c-0|d-0|e-0/);assert.match(html,/Play red 0/);
});
