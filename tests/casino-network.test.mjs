import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';
import { newGame } from '../dist-server/minigames.js';
import { emptyBuild, buildGroups, validateBuild } from '../dist-server/characters.js';
import { rouletteReturn } from '../dist-server/casino.js';

const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn, message) {for(let i=0;i<150;i++){if(fn())return;await pause(100);}assert.fail(message);}
async function fixture() {
  const data=mkdtempSync(join(tmpdir(),'casino-'));
  const scene=newScene('Casino','main');scene.map='/uploads/test-map.png';
  scene.tokens=['roulette','blackjack'].map((kind,i)=>({id:kind,name:kind,minigame:kind,ownerId:'dm',image:'',x:30+i*30,y:50}));
  const build={...emptyBuild(),name:'Casino test hero'};
  for(let i=0;i<6;i++)for(const group of buildGroups(build))if(!build.choices[group.key]){
    const used=Object.values(build.choices).flat();build.choices[group.key]=group.options.filter(o=>!['skill','language'].includes(group.kind)||!used.includes(o.id)).slice(0,group.count).map(o=>o.id);
  }
  build.choices['background.bonus.one']=['wis'];const valid=validateBuild(build);assert.deepEqual(valid.errors,[]);
  const characters=Array.from({length:5},(_,i)=>({id:`c${i}`,ownerId:`p${i}`,revision:1,ruleset:'srd-2014',build:{...valid.build,name:`Hero ${i}`},sheet:valid.sheet,hp:valid.sheet.hp,tempHp:0,slotsUsed:0,deathSuccess:0,deathFailure:0,conditions:[],currency:{cp:7,sp:3,ep:2,gp:100,pp:1}}));
  const room={id:'CASINO',title:'Casino',dmKey:'key',members:{},messages:[],characters,tokens:scene.tokens,map:scene.map,scenes:[scene],activeSceneId:'main',preparedSceneId:'main',minigames:['roulette','blackjack'].map(k=>newGame(k,k))};
  writeFileSync(join(data,'rooms.json'),JSON.stringify({CASINO:room}));
  const portFinder=createServer();portFinder.listen(0,'127.0.0.1');await once(portFinder,'listening');const port=portFinder.address().port;await new Promise(r=>portFinder.close(r));
  const base=`http://127.0.0.1:${port}`,sockets=[];let server,output='';
  async function start(){server=spawn(process.execPath,['dist-server/index.js'],{env:{...process.env,PORT:String(port),DATA_DIR:data},stdio:['ignore','pipe','pipe']});server.stdout.on('data',c=>output+=c);server.stderr.on('data',c=>output+=c);await until(()=>output.includes('berjalan'),'Server failed: '+output);}
  async function stop(){sockets.forEach(s=>s.disconnect());const done=once(server,'exit');server.kill();await done;output='';}
  async function connect(id) {
    const socket=io(base,{transports:['websocket'],reconnection:false});sockets.push(socket);await once(socket,'connect');let state;
    socket.on('room:state',r=>state=r);socket.on('room:patch',({patch})=>state={...state,...patch});
    const ack=await socket.timeout(3000).emitWithAck('room:join',{roomId:'CASINO',name:id,playerId:id,playerSecret:`secret-${id}`,patches:true});assert.equal(ack.ok,true);
    await until(()=>state,'Initial room state did not arrive');
    return {socket,get state(){return state;},game:k=>state.minigames.find(g=>g.tokenId===k),char:()=>state.characters.find(c=>c.ownerId===id)};
  }
  let seq=0;
  const act=(who,kind,type,extra={})=>who.socket.timeout(3000).emitWithAck('minigame:action',{tokenId:kind,type,round:who.game(kind).casino.round,turnVersion:who.game(kind).casino.turnVersion,requestId:`network-request-${++seq}`,...extra});
  await start();
  return {data,start,stop,connect,act,get output(){return output;},cleanup:async()=>{await stop();rmSync(data,{recursive:true,force:true});}};
}

test('four network players stake their own GP, see one wheel, recover seats, and receive one server payout', {timeout:30000}, async()=>{
  const f=await fixture();
  try {
    const dm=await f.connect('dm'),players=await Promise.all([0,1,2,3,4].map(i=>f.connect(`p${i}`)));
    for(let i=0;i<4;i++)assert.equal((await f.act(players[i],'roulette','casino:seat',{seat:i,characterId:`c${i}`})).ok,true);
    assert.ok((await f.act(players[4],'roulette','casino:seat',{seat:0,characterId:'c4'})).error);
    assert.equal((await f.act(dm,'roulette','casino:open')).ok,true);
    await until(()=>players.every(p=>p.game('roulette').casino.status==='betting'),'Betting did not sync');
    const keys=['red','black','n:0','even'];
    const bets=await Promise.all(players.slice(0,4).map((p,i)=>f.act(p,'roulette','casino:bet',{key:keys[i],amount:10})));
    assert.ok(bets.every(r=>r.ok));
    await until(()=>players.slice(0,4).every(p=>p.char().currency.gp===90),'Actual GP did not sync');
    assert.equal(players[4].char().currency.gp,100);
    const bad=await players[0].socket.timeout(3000).emitWithAck('character:action',{type:'currency',id:'c0',revision:players[0].char().revision,currency:{cp:7,sp:3,ep:2,gp:999,pp:1}});
    assert.match(bad.error,/kasino/);
    assert.ok((await f.act(players[0],'roulette','casino:spin')).error);
    assert.equal((await f.act(dm,'roulette','casino:spin')).ok,true);
    assert.ok((await f.act(players[0],'roulette','casino:clear')).error);
    const rejoin=await f.connect('p0');
    assert.equal(rejoin.game('roulette').casino.seats[0].playerId,'p0');assert.equal(rejoin.char().currency.gp,90);
    await until(()=>dm.game('roulette').casino.status==='settled','Server did not settle the wheel');
    const number=dm.game('roulette').casino.spin.number;
    await until(()=>players.every(p=>p.game('roulette').casino.status==='settled'),'Settlement did not sync');
    for(let i=0;i<4;i++) {
      assert.equal(players[i].char().currency.gp,90+10*rouletteReturn(keys[i],number));
      assert.equal(players[i].game('roulette').casino.spin.number,number);
    }
    assert.equal((await f.act(dm,'roulette','casino:cancel')).error!==undefined,true);
    assert.ok((await f.act(dm,'roulette','casino:spin')).error);
    await until(()=>JSON.parse(readFileSync(join(f.data,'rooms.json'),'utf8')).CASINO.minigames[0].casino.status==='settled','Final state was not saved');
    await f.stop();await f.start();const back=await f.connect('p0');
    assert.equal(back.char().currency.gp,90+10*rouletteReturn(keys[0],number));
    assert.equal(back.game('roulette').casino.seats[0].playerId,'p0');
    const saved=JSON.parse(readFileSync(join(f.data,'rooms.json'),'utf8')).CASINO;
    assert.equal(saved.minigames[0].casino.status,'settled');
  } finally {await f.cleanup();}
});

test('blackjack hole cards stay private over sockets and deleting a betting token refunds every character', {timeout:40000},async()=>{
  const f=await fixture();
  try {
    const dm=await f.connect('dm'),players=await Promise.all([0,1,2,3].map(i=>f.connect(`p${i}`)));
    for(let i=0;i<4;i++)assert.equal((await f.act(players[i],'blackjack','casino:seat',{seat:i,characterId:`c${i}`})).ok,true);
    await f.act(dm,'blackjack','casino:open');await until(()=>players.every(p=>p.game('blackjack').casino.status==='betting'),'No betting state');
    await Promise.all(players.map(p=>f.act(p,'blackjack','casino:bet',{amount:10})));
    assert.equal((await f.act(dm,'blackjack','casino:deal')).ok,true);
    await until(()=>players.every(p=>p.game('blackjack').casino.dealer.length===2),'Cards did not sync');
    const state=dm.game('blackjack').casino;
    for(const p of [...players,dm]) {
      assert.equal(p.game('blackjack').casino.shoe,undefined);
      if(['dealing','players','dealer'].includes(state.status))assert.equal(p.game('blackjack').casino.dealer[1],null);
    }
    await until(()=>['players','dealer','settled'].includes(dm.game('blackjack').casino.status),'Initial dealing did not finish');
    let turns=0;
    while(dm.game('blackjack').casino.status==='players' && turns++<10) {
      assert.equal((await f.act(dm,'blackjack','casino:force-stand')).ok,true);
    }
    if(dm.game('blackjack').casino.status==='dealer')assert.equal((await f.act(dm,'blackjack','casino:dealer')).ok,true);
    await until(()=>dm.game('blackjack').casino.status==='settled','Dealer reveal did not finish');
    assert.equal(dm.game('blackjack').casino.status,'settled');
    assert.equal((await f.act(dm,'blackjack','casino:open')).ok,true);
    await until(()=>players.every(p=>p.game('blackjack').casino.status==='betting'),'Next round not synced');
    const before=players.map(p=>p.char().currency.gp);
    await Promise.all(players.map(p=>f.act(p,'blackjack','casino:bet',{amount:5})));
    const deleteChar=await players[0].socket.timeout(3000).emitWithAck('character:action',{type:'delete',id:'c0'});assert.ok(deleteChar.error);
    dm.socket.emit('token:remove','blackjack');
    await until(()=>players.every((p,i)=>!p.game('blackjack') && p.char().currency.gp===before[i]),'Token deletion did not refund all wagers');
    // The same catalog entry also works with an invisible clickable area.
    const created=await dm.socket.timeout(3000).emitWithAck('minigame:action',{type:'create',kind:'roulette',sceneId:'main',area:{shape:'ellipse',points:[{x:40,y:40},{x:60,y:60}]}});
    assert.equal(created.ok,true);
    assert.ok(dm.state.tokens.some(t=>t.minigame==='roulette' && t.minigameArea));
  } finally {await f.cleanup();}
});
