import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {io} from 'socket.io-client';
import {newScene} from '../dist-server/tabletop.js';
import {newGame} from '../dist-server/minigames.js';
import {createUnoDeck} from '../dist-server/uno-classic.js';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,message){for(let i=0;i<140;i++){if(fn())return;await pause(40);}assert.fail(message);}

const kind = 'unoclassic';
test(`${kind}: five real players get private hands, shared turns, UNO races and restart-safe hands`,{timeout:40000},async()=>{
  const data=mkdtempSync(join(tmpdir(),'uno-classic-')),sockets=[];
  const scene=newScene('UNO','main');scene.map='/uploads/test.png';scene.tokens=['uno','catch','stack'].map(id=>({id,minigame:id==='stack'?'unoclassic':kind,ownerId:'host',name:'UNO',image:'',x:50,y:50}));
  scene.tokens.push({id:'legacy-uno',minigame:'unomercy',ownerId:'host',name:'UNO lama',image:'',x:50,y:50});
  const race=newGame('catch',kind);race.players=['a','b','c','d','e'];race.phase='open';race.round=1;race.declaration=1;
  const s=race.uno;s.stage='playing';s.current='a';s.dealer='e';s.color='red';s.packs=3;let deck=createUnoDeck(3);
  const get=(color,number)=>{const index=deck.findIndex(c=>c.color===color&&c.kind==='number'&&c.number===number);return deck.splice(index,1)[0];};
  s.discard=[get('red',5)];s.hands=Object.fromEntries(race.players.map(id=>[id,[get('green',2),get('blue',3)]]));const returned=s.hands.a[0];s.hands.a[0]=get('red',2);deck.push(returned);s.drawPile=deck;
  const stack=newGame('stack','unoclassic');stack.players=[...race.players];stack.phase='open';stack.round=1;Object.assign(stack.uno,{stage:'playing',current:'a',dealer:'e',color:'red',drawPile:createUnoDeck(2),discard:[{id:'stack-top',color:'red',kind:'number',number:5}],hands:Object.fromEntries(race.players.map(id=>[id,[{id:`${id}-draw`,color:id==='b'||id==='c'?null:'red',kind:id==='b'?'wild6':id==='c'?'wild4':'draw2'},{id:`${id}-number`,color:'blue',kind:'number',number:9}]]))});
  const room={id:'UNO',title:'UNO test',dmKey:'host-key',members:{},messages:[],characters:[],scenes:[scene],tokens:scene.tokens,map:scene.map,activeSceneId:'main',preparedSceneId:'main',minigames:[newGame('uno',kind),race,stack,{...newGame('legacy-uno',kind),kind:'unomercy'}]};
  writeFileSync(join(data,'rooms.json'),JSON.stringify({UNO:room}));
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));let server,output='';
  async function start(){output='';server=spawn(process.execPath,['dist-server/index.js'],{env:{...process.env,PORT:String(port),DATA_DIR:data},stdio:['ignore','pipe','pipe']});server.stdout.on('data',s=>output+=s);server.stderr.on('data',s=>output+=s);await until(()=>output.includes('berjalan'),'Server failed: '+output);}
  async function stop(){sockets.forEach(s=>s.disconnect());if(server?.exitCode===null){const done=once(server,'exit');server.kill();await done;}}
  async function connect(id,dm=false){
    const socket=io(`http://127.0.0.1:${port}`,{transports:['websocket'],reconnection:false});sockets.push(socket);let state;
    socket.on('room:state',next=>state=next);socket.on('room:patch',({patch})=>state={...state,...patch});await once(socket,'connect');
    const result=await socket.timeout(3000).emitWithAck('room:join',{roomId:'UNO',playerId:id,name:id,playerSecret:`secret-${id}`,dmKey:dm?'host-key':undefined});assert.equal(result.ok,true);await until(()=>state,'No room state');
    return {id,socket,state:()=>state,game:(token='uno')=>state.minigames.find(g=>g.tokenId===token)};
  }
  const action=(who,type,data={},token='uno')=>who.socket.timeout(3000).emitWithAck('minigame:action',{tokenId:token,type,round:who.game(token).round,version:who.game(token).uno.version,...data});
  await start();
  try{
    const host=await connect('host',true),players=await Promise.all(['a','b','c','d','e'].map(id=>connect(id))),watcher=await connect('watcher');
    assert.equal(host.game('legacy-uno'),undefined);
    assert.ok(!host.state().tokens.some(token=>token.id==='legacy-uno'));
    assert.ok((await host.socket.timeout(3000).emitWithAck('minigame:action',{type:'create',kind:'unomercy'})).error);
    assert.ok((await action(players[0],'uno:start',{players:players.map(p=>p.id)})).error);
    assert.ok((await action(host,'uno:start',{players:['a','fake']})).error);
    assert.equal((await action(host,'uno:start',{players:players.map(p=>p.id)})).ok,true);
    await until(()=>players.every(p=>p.game().uno.seats.length===5),'Five seats not synchronized');
    for(const p of [...players,host,watcher]){
      const v=p.game().uno;assert.equal(v.hand.length,players.includes(p)?7:0);assert.equal(v.hands,undefined);assert.equal(v.drawPile,undefined);
      for(const other of players.filter(other=>other!==p))for(const card of other.game().uno.hand)assert.ok(!JSON.stringify(v).includes(card.id),'Opponent card leaked');
    }
    await until(()=>Date.now()>host.game().uno.readyAt,'Deal animation did not end');
    const current=players.find(p=>p.id===host.game().uno.current),foreign=players.find(p=>p!==current).game().uno.hand[0];
    if(current.game().uno.pendingColor){assert.equal((await action(current,'uno:color',{color:'red'})).ok,true);await until(()=>players.every(p=>!p.game().uno.pendingColor),'Opening color not synchronized');}
    assert.ok((await action(current,'uno:play',{cardId:foreign.id,color:'red',target:players.find(p=>p!==current).id})).error);
    assert.ok((await action(watcher,'uno:draw')).error);
    const view=current.game().uno;
    const moveData=view.playable.length?{type:'uno:play',cardId:view.playable[0],color:'red',target:players.find(p=>p!==current).id}:{type:'uno:draw'};
    const packet={tokenId:'uno',round:current.game().round,version:view.version,...moveData};assert.equal((await current.socket.timeout(3000).emitWithAck('minigame:action',packet)).ok,true);
    assert.ok((await current.socket.timeout(3000).emitWithAck('minigame:action',packet)).error,'Duplicate packet cannot perform a second move');
    await until(()=>players.every(p=>p.game().uno.version>view.version),'Move not synchronized');
    const a=players[0],b=players[1],card=a.game('catch').uno.hand.find(c=>c.color==='red');assert.ok(card);
    assert.equal((await action(a,'uno:play',{cardId:card.id},'catch')).ok,true);await until(()=>players.every(p=>p.game('catch').uno.unoWindow),'UNO window not synchronized');
    const w=a.game('catch').uno.unoWindow.id,version=a.game('catch').uno.version;
    const replies=await Promise.all([
      a.socket.timeout(3000).emitWithAck('minigame:action',{tokenId:'catch',type:'uno:call',round:1,version}),
      b.socket.timeout(3000).emitWithAck('minigame:action',{tokenId:'catch',type:'uno:catch',round:1,version,windowId:w,target:'a'}),
    ]);
    assert.equal(replies.filter(r=>r.ok).length,1,'Exactly the first call/catch packet wins');
    await until(()=>players.every(p=>p.game('catch').uno.version===version+1),'UNO race state diverged');
    const after=a.game('catch').uno;assert.ok(after.hand.length===3||after.hand.length===1&&after.called.includes('a'));
    for(const p of players)assert.equal(p.game('catch').uno.seats.find(seat=>seat.playerId==='a').count,after.hand.length);
    assert.ok((await action(players[2],'uno:catch',{target:'a',windowId:w},'catch')).error);
    if(kind==='unoclassic'){
      assert.equal((await action(a,'uno:play',{cardId:'a-draw'},'stack')).ok,true);await until(()=>players.every(p=>p.game('stack').uno.drawDebt===2),'Initial +2 not synchronized');await until(()=>Date.now()>b.game('stack').uno.readyAt,'+2 animation incomplete');
      assert.equal((await action(b,'uno:play',{cardId:'b-draw',color:'blue'},'stack')).ok,true);await until(()=>players.every(p=>p.game('stack').uno.drawDebt===8&&p.game('stack').uno.stackMin===6),'Direct +2 to +6 not synchronized');
      await until(()=>Date.now()>players[2].game('stack').uno.readyAt,'+6 animation incomplete');assert.ok((await action(players[2],'uno:play',{cardId:'c-draw',color:'red'},'stack')).error,'+4 cannot stack after +6');
      assert.equal((await action(players[2],'uno:draw',{},'stack')).ok,true);await until(()=>players.every(p=>p.game('stack').uno.drawDebt===0&&p.game('stack').uno.current==='d'),'Debt payment and skipped turn not synchronized');assert.equal(players[2].game('stack').uno.hand.length,10);
    }
    const beforeRestart=a.game().uno.hand.map(c=>c.id),savedVersion=a.game().uno.version;
    await until(()=>JSON.parse(readFileSync(join(data,'rooms.json'),'utf8')).UNO.minigames[0].uno.version===savedVersion,'UNO hand not saved');
    await stop();await start();const rejoined=await connect('a'),returnedHost=await connect('host',true);
    assert.deepEqual(rejoined.game().uno.hand.map(c=>c.id),beforeRestart);assert.equal(returnedHost.game().uno.hand.length,0);assert.equal(rejoined.game().uno.version,savedVersion);
    const removed=returnedHost.game().uno.current;assert.equal((await action(returnedHost,'uno:remove',{target:removed})).ok,true);await until(()=>returnedHost.game().players.length===4,'Forfeit did not remove seat');assert.equal(returnedHost.game().phase,'open');
    assert.equal((await action(returnedHost,'uno:reset')).ok,true);assert.equal((await action(returnedHost,'uno:start',{players:['a','b']})).ok,true);
    assert.ok((await rejoined.socket.timeout(3000).emitWithAck('minigame:action',packet)).error,'Old hand packet cannot change the new round');
  }finally{await stop();rmSync(data,{recursive:true,force:true});}
});
