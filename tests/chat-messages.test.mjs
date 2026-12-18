import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';

const require=createRequire(import.meta.url),exports={};
const source=readFileSync(new URL('../src/ChatMessages.tsx',import.meta.url),'utf8');
runInNewContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{
 exports,require:id=>id==='./RollCard'?{default:props=>createElement('b',{'data-roll':JSON.stringify(props)})}:require(id),
});
const render=(messages,pendingRollIds=[])=>renderToStaticMarkup(createElement(exports.default,{messages,pendingRollIds,endRef:{current:null}}));
const message=(id,extra={})=>({id,name:'Aria',text:'Halo party',kind:'chat',time:1700000000000,...extra});

test('message list preserves empty state, chat, whisper and all status icons',()=>{
 assert.match(render([]),/class="chat-intro"/);
 const html=render([
  message('chat',{text:'A < B & C'}),
  message('whisper',{whisperTo:{id:'dm',name:'DM'},text:'Rahasia'}),
  message('afk',{kind:'status',text:'Aria AFK'}),
  message('back',{kind:'status',text:'Aria kembali'}),
  message('hand',{kind:'status',text:'Aria mau berbicara'}),
 ]);
 assert.doesNotMatch(html,/chat-intro/);
 assert.match(html,/A &lt; B &amp; C/);assert.match(html,/class="message chat whisper"/);
 assert.match(html,/Whisper ke DM/);assert.match(html,/lucide-coffee/);
 assert.match(html,/lucide-log-in/);assert.match(html,/lucide-hand/);
 assert.match(html,/<time>/);
});

test('pending dice results stay hidden independently and reveal with labels and mastery intact',()=>{
 const roll=message('roll',{kind:'roll',text:'1d20 + 3',roll:{sides:20,modifier:3,values:[17],total:20},label:'Serangan',mastery:{name:'Vex',note:'Keuntungan'}});
 const first=render([message('chat'),roll],['roll']);assert.doesNotMatch(first,/data-roll|Serangan/);
 const revealed=render([message('chat'),roll]);assert.match(revealed,/data-roll/);assert.match(revealed,/Serangan/);assert.match(revealed,/Vex/);assert.match(revealed,/Keuntungan/);
 assert.match(render([message('fallback',{kind:'roll',text:'Hasil lama'})]),/Hasil lama/);
});
