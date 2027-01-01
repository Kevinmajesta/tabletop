import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';
import { newGame } from '../dist-server/minigames.js';

test('linked tokens in different scenes sync progress, pointers and reset without leaking other-team clues; survive restart and deletion', { timeout: 30000 }, async () => {
  const data = await mkdtemp(join(tmpdir(),'coop-linked-'));
  const left = newScene('Ruang A','left'), right = newScene('Ruang B','right');
  const token = id => ({id,ownerId:'gm',name:'Dua Ruangan '+id,image:'',minigame:'cooprooms',x:50,y:50});
  left.tokens.push(token('one'),token('separate')); right.tokens.push(token('two'));
  const members = Object.fromEntries(['gm','a','b','c','d'].map(id=>[id,{name:id,secret:'secret-'+id}]));
  await writeFile(join(data,'rooms.json'),JSON.stringify({ LINK:{id:'LINK',title:'Linked rooms',dmKey:'dm-key',members,messages:[],map:null,tokens:left.tokens,scenes:[left,right],activeSceneId:'left',preparedSceneId:'left',playerScenes:{b:'right',d:'right'},minigames:['one','two','separate'].map(id=>newGame(id,'cooprooms'))} }));
  const port = 45200 + Math.floor(Math.random()*500), base = `http://127.0.0.1:${port}`;
  let server; const sockets=[];
  const pause = () => new Promise(r=>setTimeout(r,30));
  async function until(check) { for(let i=0;i<200;i++){if(await check())return;await pause();}throw Error('Timed out waiting for linked game'); }
  async function start(){server=spawn(process.execPath,['dist-server/index.js'],{env:{...process.env,PORT:String(port),DATA_DIR:data},stdio:'ignore'});await until(async()=>{try{return(await fetch(base)).ok;}catch{return false;}});}
  async function stop(){for(const s of sockets.splice(0))s.close();if(server?.exitCode===null&&server.signalCode===null){const exited=once(server,'exit');server.kill();await exited;}}
  async function enter(id,view){
    const s=io(base,{transports:['websocket'],reconnection:false});sockets.push(s);const p={s,state:null,pointers:[]};
    s.on('room:state',v=>p.state=v);s.on('room:patch',({patch})=>p.state={...p.state,...patch});s.on('coop:word-pointer',v=>p.pointers.push(v));
    await once(s,'connect');assert.equal((await s.timeout(3000).emitWithAck('room:join',{roomId:'LINK',playerId:id,playerSecret:'secret-'+id,name:id,...(id==='gm'?{dmKey:'dm-key'}:{}),...(view?{view}:{})})).ok,true);
    await until(()=>!!p.state);s.emit('room:patches');p.act=action=>s.timeout(3000).emitWithAck('minigame:action',action);return p;
  }
  const game=(p,id)=>p.state.minigames.find(g=>g.tokenId===id);
  try {
    await start();let gm=await enter('gm'),gmRight=await enter('gm','right'),a=await enter('a'),b=await enter('b'),c=await enter('c'),d=await enter('d');
    assert.equal(b.state.activeSceneId,'right');assert.equal(a.state.coopLinks,undefined);
    assert.ok(gm.state.coopLinks.some(link=>link.tokenId==='two'&&link.sceneName==='Ruang B'));
    assert.ok((await b.act({tokenId:'two',type:'coop:link',targetId:'one'})).error);
    assert.ok((await gmRight.act({tokenId:'two',type:'coop:link',targetId:'missing'})).error);
    assert.equal((await gmRight.act({tokenId:'two',type:'coop:link',targetId:'one'})).ok,true);
    await until(()=>game(b,'two')?.linkedTokenCount===2);
    assert.equal((await gmRight.act({tokenId:'two',type:'coop:link',targetId:null})).ok,true);
    await until(()=>game(b,'two')?.linkedTokenCount===1);
    assert.equal(game(b,'two').sessionTokenId,'two');
    assert.equal((await gmRight.act({tokenId:'two',type:'coop:link',targetId:'one'})).ok,true);
    assert.equal((await gm.act({tokenId:'one',type:'coop:assign',teams:[['a','b'],['c','d']]})).ok,true);
    assert.equal((await gmRight.act({tokenId:'two',type:'start'})).ok,true);
    await until(()=>game(a,'one')?.phase==='open'&&game(b,'two')?.phase==='open');
    for(const [p,id]of [[a,'one'],[b,'two']]){assert.equal(game(p,id).coop.room,'chairs');assert.ok(game(p,id).coop.wordSearch);assert.equal(game(p,id).coop.wordSearch.solutions,undefined);assert.equal(game(p,id).coop.cipher,undefined);}
    for(const [p,id]of [[c,'one'],[d,'two']]){assert.equal(game(p,id).coop.room,'cipher');assert.equal(game(p,id).coop.wordSearch,undefined);assert.equal(game(p,id).coop.key,undefined);}
    assert.equal(game(a,'separate').phase,'waiting');assert.equal(game(b,'one'),undefined);
    a.s.emit('coop:word-pointer',{tokenId:'one',round:1,pointer:{anchor:0,cell:4}});
    await until(()=>b.pointers.length&&gmRight.pointers.length);
    assert.equal(b.pointers[0].tokenId,'one');assert.deepEqual(b.pointers[0].pointer,{anchor:0,cell:4});assert.equal(c.pointers.length,0);assert.equal(d.pointers.length,0);
    b.s.emit('coop:word-pointer',{tokenId:'two',round:1,pointer:{anchor:null,cell:7}});
    await until(()=>a.pointers.some(p=>p.playerId==='b'));assert.equal(a.pointers.at(-1).tokenId,'one');
    let stored;await until(async()=>{try{stored=JSON.parse(await readFile(join(data,'rooms.json'),'utf8')).LINK;return!!stored.minigames.find(g=>g.tokenId==='one').coop?.wordSearch;}catch{return false;}});
    const solution=stored.minigames.find(g=>g.tokenId==='one').coop.wordSearch.solutions[0];
    const find={type:'coop:word',round:1,start:solution.start,end:solution.end};
    assert.ok((await d.act({tokenId:'two',...find})).error);
    assert.equal((await b.act({tokenId:'two',...find})).ok,true);
    await until(()=>game(a,'one').coop.wordSearch.found.length===1&&game(d,'two').coop.wordProgress.found===1);
    assert.ok((await gmRight.act({tokenId:'two',type:'coop:link',targetId:null})).error);
    await until(async()=>{try{return JSON.parse(await readFile(join(data,'rooms.json'),'utf8')).LINK.minigames.find(g=>g.tokenId==='one').coop.wordSearch.found.length===1;}catch{return false;}});
    await stop();await start();gm=await enter('gm');gmRight=await enter('gm','right');a=await enter('a');b=await enter('b');
    assert.equal(game(b,'two').coop.wordSearch.found.length,1);
    gm.s.emit('token:remove','one');await until(()=>!game(gm,'one')&&game(b,'two')?.sessionTokenId==='two');
    assert.equal(game(b,'two').coop.wordSearch.found.length,1,'deleting original entrance preserves shared progress');
    assert.equal((await gmRight.act({tokenId:'two',type:'reset'})).ok,true);await until(()=>game(b,'two').phase==='waiting');
    assert.equal(game(a,'separate').phase,'waiting');
  } finally {await stop();await rm(data,{recursive:true,force:true,maxRetries:3});}
});
