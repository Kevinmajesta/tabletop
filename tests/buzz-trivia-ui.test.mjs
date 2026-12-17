import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {newGame,gameView,gameAction} from '../dist-server/minigames.js';

const require=createRequire(import.meta.url),source=readFileSync(new URL('../src/TriviaNight.tsx',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
const out={};runInNewContext(compiled,{exports:out,require:p=>p.endsWith('.css')?{}:require(p)});
const members=[{id:'host',name:'Host',dm:true,online:true},...['a','b','c','d'].map(id=>({id,name:`Player ${id}`,dm:false,online:true}))];
function setup(){const g=newGame('trivia','buzztrivia');const act=(id,type,data={})=>gameAction(g,id,id==='host',{type,round:g.round,version:g.trivia.version,clueId:g.trivia.current,...data});return {g,act};}
const render=(g,dm=false)=>renderToStaticMarkup(createElement(out.default,{game:gameView(g,dm?'host':'a',dm),dm,playerId:dm?'host':'a',members,disabled:false,send:()=>{}}));

test('host gets roster and editor controls; one board has 30 clue tiles',()=>{
  const {g,act}=setup();const lobby=render(g,true);
  assert.match(lobby,/Edit questions/);assert.match(lobby,/Start the round/);assert.match(lobby,/4 selected/);assert.doesNotMatch(render(g),/Start the round/);
  act('host','trivia:start',{players:['a','b','c','d']});const board=render(g);
  assert.equal((board.match(/aria-label="[^"]+ points"/g)||[]).length,30);assert.match(board,/SINGLE ROUND/);assert.match(board,/Contestant scores/);
});

test('active clue hides its key from players, exposes host judging only after a buzz, and reveals to all when closed',()=>{
  const {g,act}=setup();g.trivia.bank[0].clues[0].answer='THE-PRIVATE-KEY';
  g.trivia.bank[0].clues[0].question='UNIQUE-QUESTION-TO-HIDE';
  act('host','trivia:start',{players:['a','b']});act('host','trivia:pick',{id:'clue-0-0'});
  assert.doesNotMatch(render(g),/THE-PRIVATE-KEY/);assert.match(render(g,true),/THE-PRIVATE-KEY/);
  assert.match(render(g),/UNIQUE-QUESTION-TO-HIDE/);assert.match(render(g),/Buzzers are open/);
  act('a','trivia:buzz');assert.match(render(g),/You’re up/);
  assert.doesNotMatch(render(g),/Judge Player a/);assert.match(render(g,true),/Judge Player a/);
  assert.doesNotMatch(render(g),/UNIQUE-QUESTION-TO-HIDE/);assert.match(render(g,true),/UNIQUE-QUESTION-TO-HIDE/);
  act('host','trivia:judge',{verdict:'wrong'});assert.match(render(g),/UNIQUE-QUESTION-TO-HIDE/);
  act('b','trivia:buzz');assert.doesNotMatch(render(g),/UNIQUE-QUESTION-TO-HIDE/);
  act('host','trivia:judge',{verdict:'correct'});assert.match(render(g),/THE-PRIVATE-KEY/);
});

test('Space buzzer ignores repeats, typing, modified shortcuts and unrelated buttons, and sends once per armed version',()=>{
  const {g,act}=setup();act('host','trivia:start',{players:['a']});act('host','trivia:pick',{id:'clue-0-0'});
  const effects=[],sent=[],listeners=new Map(),runtime={};
  const fakeReact={...require('react'),useState:initial=>[initial,()=>{}],useRef:current=>({current}),useEffect:fn=>effects.push(fn)};
  runInNewContext(compiled,{exports:runtime,require:p=>p==='react'?fakeReact:p.endsWith('.css')?{}:require(p),window:{addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:k=>listeners.delete(k)}});
  runtime.default({game:gameView(g,'a',false),playerId:'a',dm:false,members,disabled:false,send:p=>sent.push(p)});
  const cleanup=effects.map(fn=>fn());const key=listeners.get('keydown');let prevented=0;
  const event={code:'Space',repeat:false,ctrlKey:false,altKey:false,metaKey:false,target:{isContentEditable:false,closest:()=>null},preventDefault:()=>prevented++};
  key({...event,repeat:true});key({...event,ctrlKey:true});key({...event,target:{closest:selector=>selector.includes('input')?{}:null}});
  key({...event,target:{closest:selector=>selector==='button'?{}:null}});assert.equal(sent.length,0);
  key(event);key(event);assert.equal(sent.length,1);assert.equal(sent[0].type,'trivia:buzz');assert.equal(sent[0].clueId,'clue-0-0');assert.equal(sent[0].version,g.trivia.version);assert.ok(prevented>0);
  cleanup.forEach(fn=>fn?.());assert.equal(listeners.size,0);
});

test('audio clue renders shared playback and local volume, hides on buzz, and offers replay only to the host',()=>{
  const {g,act}=setup(),audio='/uploads/12345678-1234-1234-1234-123456789abc.mp3';
  Object.assign(g.trivia.bank[0].clues[0],{audio,question:''});
  act('host','trivia:start',{players:['a','b']});act('host','trivia:pick',{id:'clue-0-0'});
  assert.match(render(g),/AUDIO CLUE/);assert.match(render(g),/Volume/);assert.match(render(g),/Continue the lyrics/);assert.doesNotMatch(render(g),new RegExp(audio),'Raw MP3 URLs must never be placed in media elements');
  assert.doesNotMatch(render(g),/Replay audio/);assert.match(render(g,true),/Replay audio/);
  act('a','trivia:buzz');assert.doesNotMatch(render(g),new RegExp(audio));assert.doesNotMatch(render(g,true),/Replay audio/);
  act('host','trivia:judge',{verdict:'wrong'});assert.match(render(g),/AUDIO CLUE/);assert.match(render(g,true),/Replay audio/);
  assert.doesNotMatch(render(g),/No correct answer on this clue/);assert.ok(g.trivia.audioStartedAt>0);
});

test('solo audio Incorrect keeps the buzzer open, and the host can reopen a previously revealed unanswered clip',()=>{
  const {g,act}=setup();Object.assign(g.trivia.bank[0].clues[0],{audio:'/uploads/12345678-1234-1234-1234-123456789abc.mp3',question:'',answer:'SECRET-LYRIC-KEY'});
  act('host','trivia:start',{players:['a']});act('host','trivia:pick',{id:'clue-0-0'});act('a','trivia:buzz');act('host','trivia:judge',{verdict:'wrong'});
  assert.match(render(g),/Buzzers are open/);assert.doesNotMatch(render(g),/SECRET-LYRIC-KEY|No correct answer on this clue/);assert.ok(g.trivia.audioStartedAt>0);
  act('host','trivia:reveal');assert.match(render(g,true),/Replay &amp; reopen clue/);assert.doesNotMatch(render(g),/Replay &amp; reopen clue/);
  act('host','trivia:audio',{play:true});assert.match(render(g),/Buzzers are open/);assert.doesNotMatch(render(g),/SECRET-LYRIC-KEY/);
});

test('question image is displayed without text, hidden from all players during an answer, and restored after Incorrect',()=>{
  const {g,act}=setup(),image='/uploads/12345678-1234-1234-1234-123456789abc.png';
  Object.assign(g.trivia.bank[0].clues[0],{image,question:'',answer:'PRIVATE-PICTURE-ANSWER'});
  assert.doesNotMatch(render(g),new RegExp(image));
  act('host','trivia:start',{players:['a','b']});act('host','trivia:pick',{id:'clue-0-0'});
  assert.match(render(g),new RegExp(image));assert.match(render(g),/alt="Trivia question image"/);assert.doesNotMatch(render(g),/PRIVATE-PICTURE-ANSWER/);
  act('a','trivia:buzz');assert.doesNotMatch(render(g),new RegExp(image));assert.match(render(g,true),new RegExp(image));
  act('host','trivia:judge',{verdict:'wrong'});assert.match(render(g),new RegExp(image));assert.doesNotMatch(render(g),/PRIVATE-PICTURE-ANSWER/);
});

test('shared audio seeks late arrivals to the live clip, pauses on cleanup, and handles autoplay rejection',async()=>{
  async function mount(startedAt,reject=false){
    const effects=[],statuses=[],listeners=new Map();let paused=0,plays=0,refs=0;
    const audio={duration:20,readyState:1,currentTime:0,volume:1,pause:()=>paused++,play:()=>{plays++;return reject?Promise.reject({name:'NotAllowedError'}):Promise.resolve();},addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:k=>listeners.delete(k)};
    const fakeReact={...require('react'),useState:initial=>[initial,value=>statuses.push(value)],useRef:current=>({current:refs++===0?audio:current}),useEffect:fn=>effects.push(fn)};
    const runtime={};runInNewContext(compiled,{exports:runtime,Date:{now:()=>10000},require:p=>p==='react'?fakeReact:p.endsWith('.css')?{}:require(p)});
    runtime.TriviaAudioPlayer({source:'blob:clip',startedAt});const cleanup=effects.map(fn=>fn());await new Promise(resolve=>setImmediate(resolve));
    return {audio,statuses,listeners,cleanup,get paused(){return paused;},get plays(){return plays;}};
  }
  const live=await mount(7000);assert.equal(live.audio.currentTime,3);assert.equal(live.audio.volume,0.6);assert.equal(live.plays,1);
  live.cleanup.forEach(fn=>fn?.());assert.ok(live.paused>0);assert.equal(live.listeners.size,0);
  const stopped=await mount(null);assert.equal(stopped.plays,0);assert.ok(stopped.paused>0);
  const blocked=await mount(7000,true);assert.ok(blocked.statuses.includes('blocked'));
  const ended=await mount(-20000);assert.equal(ended.plays,0,'Late arrivals must not restart a clip that already ended');
  const loading=await mount(null);assert.equal(loading.plays,0);
});

test('audio loader uses a binary endpoint and an in-memory media URL, revokes it on close and aborts unfinished loads',async()=>{
  const calls=[],blobs=[],revoked=[],effects=[],states=[],runtime={};
  const fakeReact={...require('react'),useState:initial=>[initial,value=>states.push(value)],useEffect:fn=>effects.push(fn)};
  runInNewContext(compiled,{exports:runtime,Blob,AbortController,URL:{createObjectURL:blob=>{blobs.push(blob);return 'blob:private-clip';},revokeObjectURL:url=>revoked.push(url)},fetch:async(url,options)=>{calls.push({url,options});return {ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer};},require:p=>p==='react'?fakeReact:p.endsWith('.css')?{}:require(p)});
  const url='/uploads/12345678-1234-1234-1234-123456789abc.mp3';
  runtime.TriviaAudio({url,startedAt:7000});const cleanup=effects.map(fn=>fn());await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls[0].url,'/api/trivia-audio/12345678-1234-1234-1234-123456789abc/mp3');assert.equal(calls[0].options.headers.Accept,'application/octet-stream');
  assert.equal(blobs[0].type,'audio/mpeg');assert.equal(blobs[0].size,3);assert.equal(states[0].source,'blob:private-clip');
  cleanup.forEach(fn=>fn?.());assert.deepEqual(revoked,['blob:private-clip']);assert.equal(calls[0].options.signal.aborted,true);
  const abort=new AbortController();const pending=runtime.loadTriviaAudio(url,abort.signal);abort.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(blobs.length,1);
  await assert.rejects(runtime.loadTriviaAudio('https://example.com/song.mp3',new AbortController().signal),/valid/);
});
