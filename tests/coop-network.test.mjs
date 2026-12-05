import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {io} from 'socket.io-client';
test('four clients receive only assigned room and cannot act in other room',async()=>{
 const data=mkdtempSync(join(process.env.TMPDIR||tmpdir(),'coop-'));const port=45000+Math.floor(Math.random()*1000),base=`http://localhost:${port}`;
 const server=spawn(process.execPath,['dist-server/index.js'],{env:{...process.env,PORT:String(port),DATA_DIR:data},stdio:'ignore'});const sockets=[];
 try {
  for(let i=0;i<100;i++){try{await fetch(base);break;}catch{await new Promise(r=>setTimeout(r,100));}}
  const room=await(await fetch(base+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json();
  async function connect(id,gm=false){const s=io(base);sockets.push(s);const client={s,state:null};s.on('room:state',v=>client.state=v);await new Promise(r=>s.once('connect',r));await new Promise(r=>s.emit('room:join',{roomId:room.id,name:id,playerId:id,playerSecret:'secret-'+id,dmKey:gm?room.dmKey:''},r));return client;}
  const gm=await connect('gm',true),a=await connect('a'),b=await connect('b'),c=await connect('c'),d=await connect('d');
  const act=(client,p)=>new Promise(r=>client.s.emit('minigame:action',p,r));
  assert.ok((await act(gm,{type:'create',kind:'cooprooms'})).ok);
  await new Promise(r=>setTimeout(r,100));const tokenId=gm.state.minigames.find(g=>g.kind==='cooprooms').tokenId;
  assert.ok((await act(gm,{tokenId,type:'coop:assign',teams:[['a','b'],['c','d']]})).ok);
  assert.ok((await act(gm,{tokenId,type:'start'})).ok);await new Promise(r=>setTimeout(r,100));
  for(const client of [a,b]) {const view=client.state.minigames.find(g=>g.tokenId===tokenId);assert.equal(view.coop.room,'chairs');assert.equal(view.coop.wordSearch.clues.length,10);assert.ok(!('solutions' in view.coop.wordSearch));assert.equal(view.coop.cipher,undefined);}
  for(const client of [c,d]) {const view=client.state.minigames.find(g=>g.tokenId===tokenId);assert.equal(view.coop.room,'cipher');assert.ok(view.coop.cipher);assert.equal(view.coop.wordSearch,undefined);}
  assert.ok((await act(c,{tokenId,type:'coop:seat',seat:0,name:'ANI'})).error);
  const pointerEvents = new Map([[gm,[]],[b,[]],[c,[]],[d,[]]]);
  for(const [peer,events] of pointerEvents) peer.s.on('coop:word-pointer',event=>events.push(event));
  a.s.emit('coop:word-pointer',{tokenId,round:1,pointer:{anchor:0,cell:4}});
  for(let i=0;i<30 && !pointerEvents.get(b).length;i++) await new Promise(r=>setTimeout(r,40));
  assert.deepEqual(pointerEvents.get(b)[0]?.pointer,{anchor:0,cell:4});
  assert.deepEqual(pointerEvents.get(gm)[0]?.pointer,{anchor:0,cell:4});
  assert.equal(pointerEvents.get(c).length,0);
  assert.equal(pointerEvents.get(d).length,0);
  c.s.emit('coop:word-pointer',{tokenId,round:1,pointer:{anchor:null,cell:2}});
  a.s.emit('coop:word-pointer',{tokenId,round:1,pointer:null});
  for(let i=0;i<30 && pointerEvents.get(b).length<2;i++) await new Promise(r=>setTimeout(r,40));
  assert.deepEqual(pointerEvents.get(b).map(event=>event.pointer),[{anchor:0,cell:4},null]);
  assert.equal(pointerEvents.get(c).length,0);
  let solution;
  for(let i=0;i<30 && !solution;i++) {
    try { solution=JSON.parse(readFileSync(join(data,'rooms.json'),'utf8'))[room.id]?.minigames.find(g=>g.tokenId===tokenId)?.coop?.wordSearch?.solutions[0]; } catch {}
    if(!solution) await new Promise(r=>setTimeout(r,100));
  }
  assert.ok(solution,'test server saved the solution');
  const find={tokenId,type:'coop:word',round:1,start:solution.end,end:solution.start};
  assert.ok((await act(c,find)).error);
  assert.ok((await act(a,find)).ok);await new Promise(r=>setTimeout(r,100));
  assert.equal(b.state.minigames.find(g=>g.tokenId===tokenId).coop.wordSearch.found[0].word,solution.word);
  assert.deepEqual(d.state.minigames.find(g=>g.tokenId===tokenId).coop.wordProgress,{found:1,total:10});
 }finally{sockets.forEach(s=>s.disconnect());server.kill();await new Promise(r=>server.once('exit',r));rmSync(data,{recursive:true,force:true});}
});
