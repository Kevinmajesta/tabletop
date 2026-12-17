import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as rules from '../dist-server/casino.js';
import { newGame, gameView } from '../dist-server/minigames.js';

const require=createRequire(import.meta.url),exports={};
const source=readFileSync(new URL('../src/CasinoTable.tsx',import.meta.url),'utf8');
runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{
  exports,require:path=>path==='../server/casino'?rules:path==='./random-id'?{randomId:()=> 'render-test'}:path.endsWith('.css')?{}:require(path),
});
const render=(game,dm=false)=>renderToStaticMarkup(createElement(exports.default,{game:gameView(game,'p0',dm),dm,playerId:'p0',characters:[{id:'c0',ownerId:'p0',build:{name:'Hero'},currency:{gp:73,sp:5}}],disabled:false,name:id=>id,online:()=>true,send:()=>{}}));
const buttons=html=>(html.match(/<button\b[\s\S]*?<\/button>/g)||[]).join('');

test('roulette renders four seats, 37 betting numbers, live wager marks and actual pocket GP',()=>{
  const game=newGame('table','roulette');
  game.casino.status='betting';game.casino.round=1;
  game.casino.seats[0]={playerId:'p0',characterId:'c0',characterName:'Hero',bets:[{key:'red',amount:10}],hands:[],wager:10,escrow:10,payout:0};
  const html=render(game);
  assert.equal((html.match(/<section class="casino-seat/g)||[]).length,4);
  for(let n=0;n<=36;n++)assert.ok(html.includes(`on ${n}, total return 36×`),`bet on ${n} exists`);
  assert.match(html,/YOUR POCKET/);assert.match(html,/>73 <span>GP/);
  assert.match(html,/p0: 10 GP/);assert.match(html,/Clear bets/);
  assert.doesNotMatch(html,/DEALER CONTROLS/);
  assert.doesNotMatch(buttons(html),/Close bets &amp; spin/);
  assert.match(html,/Rules &amp; payouts/);assert.match(html,/Semua pengali di sini sudah termasuk modal/);
  assert.match(html,/1st 12<\/th><td>Angka 1–12 keluar\.<\/td><td><b>3×<\/b><\/td><td>30 GP/);
  const dealer=render(game,true);
  assert.match(dealer,/DEALER CONTROLS/);assert.match(dealer,/Close bets &amp; spin/);
  assert.doesNotMatch(dealer,/YOUR POCKET/);
});

test('blackjack art covers all 52 cards, card backs conceal rank, and turn actions appear only for that player',()=>{
  for(let suit=0;suit<4;suit++)for(let rank=1;rank<=13;rank++){
    const html=renderToStaticMarkup(createElement(exports.PlayingCard,{card:{rank,suit}}));
    assert.match(html,/role="img"/);assert.doesNotMatch(html,/undefined|NaN/);
  }
  const back=renderToStaticMarkup(createElement(exports.PlayingCard,{card:null}));
  assert.match(back,/Face-down card/);assert.doesNotMatch(back,/<text/);
  const game=newGame('table','blackjack');
  game.casino.status='players';game.casino.turn=0;game.casino.dealer=[{rank:10,suit:0},{rank:1,suit:1}];
  game.casino.seats[0]={playerId:'p0',characterId:'c0',characterName:'Hero',bets:[],wager:10,escrow:10,payout:0,hands:[{cards:[{rank:8,suit:0},{rank:8,suit:1}],bet:10,done:false}]};
  const html=render(game);assert.match(html,/Face-down card/);assert.match(buttons(html),/>Double down</);assert.match(buttons(html),/>Split</);
  assert.doesNotMatch(html,/aria-label="A hearts"/);
  game.casino.turn=1;assert.doesNotMatch(buttons(render(game)),/>Double down</);
});

test('wheel, orbit and ball drop share the server deadline, seek on reopen and stop at settlement',()=>{
  const effects=[],animations=[],timers=[],cleared=[],stages=[],runtime={};
  let reduced=false;
  const fakeReact={...require('react'),useId:()=> 'wheel-test',useState:initial=>[initial,value=>stages.push(value)],
    useEffect:fn=>effects.push(fn),useRef:()=>({current:{animate:(frames,options)=>{
      const animation={frames,options,currentTime:0,cancelled:false,cancel(){this.cancelled=true;}};
      animations.push(animation);return animation;
    }}})};
  runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{
    exports:runtime,require:path=>path==='react'?fakeReact:path==='../server/casino'?rules:path==='./random-id'?{}:path.endsWith('.css')?{}:require(path),
    window:{matchMedia:()=>({matches:reduced}),setTimeout:(fn,delay)=>{timers.push({fn,delay});return timers.length;},clearTimeout:id=>cleared.push(id)},
  });
  const table={...rules.newCasino(),status:'spinning',spin:{number:17,startedAt:1000,endsAt:11000},serverNow:1800};
  runtime.RouletteWheel({table});const cleanup=effects.pop()();
  assert.equal(animations.length,3);
  assert.ok(animations.every(a=>a.options.duration===10000 && a.currentTime===800));
  assert.equal(timers[0].delay,6200);
  const drop=animations[2].frames;
  assert.equal(drop[0].transform,'translateY(-46px)');
  assert.equal(drop.at(-1).transform,'translateY(0px)');
  assert.ok(drop.some(frame=>frame.offset>.7 && frame.transform==='translateY(9px)'));
  cleanup();assert.ok(animations.every(a=>a.cancelled));assert.deepEqual(cleared,[1]);
  // A viewer reopening in the slow final section starts at that instant.
  runtime.RouletteWheel({table:{...table,serverNow:8900}});const lateCleanup=effects.pop()();
  assert.ok(animations.slice(3).every(a=>a.currentTime===7900));assert.equal(stages.at(-1),true);
  lateCleanup();
  const before=animations.length;
  runtime.RouletteWheel({table:{...table,status:'settled',serverNow:11050}});effects.pop()();
  assert.equal(animations.length,before,'settlement uses the static landing pose without another spin');
  reduced=true;
  runtime.RouletteWheel({table});const reducedCleanup=effects.pop()();
  assert.equal(animations.length,before,'reduced motion skips wheel and bounce animations');
  reducedCleanup();
});

test('card slide and flip seek to server time, wait before revealing, and clean up when closed',()=>{
  const effects=[],animations=[],timers=[],cleared=[],shown=[],runtime={};let reduced=false;
  const fakeReact={...require('react'),useId:()=> 'card-test',useState:initial=>[initial,value=>shown.push(value)],
    useLayoutEffect:fn=>effects.push(fn),useRef:()=>({current:{animate:(frames,options)=>{
      const animation={frames,options,currentTime:0,cancelled:false,cancel(){this.cancelled=true;}};
      animations.push(animation);return animation;
    }}})};
  runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{
    exports:runtime,require:path=>path==='react'?fakeReact:path==='../server/casino'?rules:path==='./random-id'?{}:path.endsWith('.css')?{}:require(path),
    window:{matchMedia:()=>({matches:reduced}),setTimeout:(fn,delay)=>{timers.push({fn,delay});return timers.length;},clearTimeout:id=>cleared.push(id)},
  });
  const motion={kind:'reveal',startedAt:1000,endsAt:2450,cards:[{seat:-1,hand:0,index:1,at:0,flipAt:650}]};
  const props={card:{rank:1,suit:0},seat:-1,index:1,serverNow:1200,motion};
  runtime.AnimatedPlayingCard(props);const cleanup=effects.pop()();
  assert.equal(animations.length,1,'the existing dealer hole card flips in place');
  assert.equal(animations[0].options.delay,650);assert.equal(animations[0].options.duration,rules.BLACKJACK_FLIP_MS);
  assert.equal(animations[0].currentTime,200);assert.equal(shown.at(-1),false);
  assert.equal(timers[0].delay,775);timers[0].fn();assert.equal(shown.at(-1),true);
  cleanup();assert.ok(animations[0].cancelled);assert.deepEqual(cleared,[1]);
  const draw={...motion,kind:'draw',cards:[{seat:0,hand:0,index:2,at:0,flipAt:350}]};
  runtime.AnimatedPlayingCard({...props,seat:0,index:2,motion:draw});const drawCleanup=effects.pop()();
  assert.equal(animations.length,3,'new cards slide in and then flip');
  assert.ok(animations.slice(1).every(a=>a.currentTime===200));drawCleanup();
  reduced=true;const before=animations.length;
  runtime.AnimatedPlayingCard(props);const reducedCleanup=effects.pop()();
  assert.equal(animations.length,before);assert.equal(shown.at(-1),true);reducedCleanup();
});
