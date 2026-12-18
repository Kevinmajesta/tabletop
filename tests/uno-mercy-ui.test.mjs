import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {newGame,gameView} from '../dist-server/minigames.js';
import {newUno} from '../dist-server/uno-mercy.js';

const require=createRequire(import.meta.url),out={};
const compiled=ts.transpileModule(readFileSync(new URL('../src/UnoMercy.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
runInNewContext(compiled,{exports:out,require:path=>path.endsWith('.css')?{}:require(path)});
const members=[{id:'host',name:'Host',dm:true,online:true},...['a','b','c','d','e'].map(id=>({id,name:`Player ${id}`,dm:false,online:true}))];
const card=(id,color,kind='number',number=5)=>({id,color,kind,...(kind==='number'?{number}:{})});
function table(){const g=newGame('uno','unomercy');g.uno=newUno();g.round=1;g.phase='open';g.players=['a','b','c','d','e'];Object.assign(g.uno,{stage:'playing',current:'a',color:'red',hands:Object.fromEntries(g.players.map(id=>[id,[card(`secret-${id}-0`,'red'),card(`secret-${id}-1`,'blue')]])),discard:[card('top','red')],drawPile:[card('future','yellow')],readyAt:0});return g;}
const render=(g,id='a',dm=false)=>renderToStaticMarkup(createElement(out.default,{game:gameView(g,id,dm),dm,playerId:id,members,disabled:false,send:()=>{}}));
const buttons=html=>(html.match(/<button\b[\s\S]*?<\/button>/g)||[]).join('');

test('lobby lets DM choose any party members including DM and supports five selected players',()=>{
  const g=newGame('uno','unomercy'),host=render(g,'host',true);
  assert.match(host,/5 selected/);assert.match(host,/Host/);assert.match(host,/Shuffle &amp; deal/);assert.equal((host.match(/type="checkbox"/g)||[]).length,6);
  assert.doesNotMatch(buttons(render(g)),/Shuffle &amp; deal/);assert.match(render(g),/Waiting for the DM/);
});

test('five-player table renders only own playable hand and hidden opponent backs, with private DM spectator view',()=>{
  const g=table(),html=render(g);assert.match(html,/Your hand/);assert.match(html,/YOUR TURN/);assert.equal((html.match(/aria-label="Play /g)||[]).length,2);
  assert.equal((html.match(/class="um-seat(?: |")/g)||[]).length,5);
  assert.match(html,/Players around the table/);assert.match(html,/Your seat/);
  assert.match(html,/Other players/);assert.doesNotMatch(html,/secret-b|secret-c|future/);
  const host=render(g,'host',true);assert.doesNotMatch(host,/aria-label="Play /);assert.match(host,/Player hands stay private/);
});

test('UNO and catch controls are enabled for the right participants during the shared catch window',()=>{
  const g=table();g.uno.hands.a=g.uno.hands.a.slice(0,1);g.uno.unoWindow={id:1,targets:['a']};g.uno.current='b';
  assert.match(buttons(render(g)),/>UNO!<\/button>/);assert.match(buttons(render(g,'b')),/Catch Player a/);assert.doesNotMatch(buttons(render(g,'host',true)),/Catch Player a/);
  g.uno.called=['a'];assert.match(buttons(render(g)),/disabled=""[^>]*>[\s\S]*?UNO!/);
});

test('draw penalties and forced drawn-card state are explained without leaking any deck cards',()=>{
  const g=table();g.uno.drawDebt=16;g.uno.stackMin=10;g.uno.hands.a=[card('own-wild',null,'draw10'),card('own-number','red')];
  assert.match(render(g),/Stack \+10 or higher/);assert.match(buttons(render(g)),/Take \+16/);
  assert.doesNotMatch(buttons(render(g)),/Draw to match/);
  g.uno.drawDebt=0;g.uno.forcedCard='own-number';assert.match(render(g),/Play the card you just drew/);
});

test('Color Roulette asks the victim for a color and spectator cannot see or use the picker',()=>{
  const g=table();g.uno.pendingRoulette='a';g.uno.color=null;
  const html=render(g);assert.match(html,/Choose your roulette color/);assert.match(html,/Pick the color/);for(const c of ['red','yellow','green','blue'])assert.match(html,new RegExp(`>${c}<`));
  assert.doesNotMatch(render(g,'b'),/Choose your roulette color/);assert.doesNotMatch(render(g,'host',true),/Choose your roulette color/);
});

test('dealing, hand transfers, roulette reveals and winner have dedicated animated UI states',()=>{
  const g=table(),now=Date.now();g.uno.readyAt=now+5000;g.uno.motion={id:1,type:'deal',by:'e',count:7,startedAt:now,endsAt:now+5000};
  assert.match(render(g),/um-motion-deal/);assert.match(render(g),/DEALING/);assert.equal((render(g).match(/class="um-flying-card"/g)||[]).length,7);
  g.uno.motion.type='swap';assert.match(render(g),/HANDS SWAPPED/);
  g.uno.motion.type='roulette';g.uno.motion.revealed=[card('public-red','red'),card('public-wild',null,'draw6')];assert.match(render(g),/Revealed roulette cards/);
  g.phase='finished';g.uno.stage='finished';g.uno.winner='a';assert.match(render(g),/Player a wins/);assert.match(render(g,'host',true),/Back to lobby/);
});

test('UNO voice is announced once per event and still works when the next hand restarts its event IDs',()=>{
  const refs=[],effects=[],spoken=[],runtime={};let refIndex=0;
  const fakeReact={...require('react'),useState:initial=>[typeof initial==='function'?initial():initial,()=>{}],useRef:initial=>refs[refIndex++]??(refs[refIndex-1]={current:initial}),useEffect:fn=>effects.push(fn),useLayoutEffect:fn=>effects.push(fn)};
  runInNewContext(compiled,{exports:runtime,require:path=>path==='react'?fakeReact:path.endsWith('.css')?{}:require(path),window:{setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>1,clearInterval:()=>{},speechSynthesis:{speak:voice=>spoken.push(voice.text)}},SpeechSynthesisUtterance:class{constructor(text){this.text=text;}}});
  const g=table();g.uno.announcement={id:1,kind:'uno',by:'a',at:Date.now()};
  const draw=()=>{refIndex=0;effects.length=0;runtime.default({game:gameView(g,'a',false),dm:false,playerId:'a',members,disabled:false,send:()=>{}});effects.forEach(fn=>fn());};
  draw();draw();assert.deepEqual(spoken,['UNO!']);g.round++;draw();assert.deepEqual(spoken,['UNO!','UNO!']);
});
