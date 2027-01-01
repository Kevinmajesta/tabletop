import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io } from 'socket.io-client';
import { newScene } from '../dist-server/tabletop.js';
import { gameAction, newGame } from '../dist-server/minigames.js';
import { boardSize, rackSize, startCell } from '../dist-server/rangkai-kata-board.js';

const players = ['a','b','c','d'];
function pendingClaim() {
  const game = newGame('claim','mahjong');
  const hand = ['z1','z1','m2','m3','m4','m5','m6','p1','p2','p3','s4','s5','s6'];
  const pool = ['m','p','s','z'].flatMap(suit => Array.from({length:suit==='z'?7:9},(_,i)=>Array.from({length:4},(_,j)=>suit+(suit!=='z'&&i===4&&j===0?0:i+1))).flat());
  for (const tile of [...hand,'z1']) pool.splice(pool.indexOf(tile),1);
  const east=pool.splice(0,13),west=pool.splice(0,13),north=pool.splice(0,13);
  Object.assign(game,{players:[...players],phase:'open',round:1,declaration:1,
    mahjong:{dealer:2,walls:[[...pool,'z1',...north,...west,...hand,...east]],history:[],pending:[null,null,null,null],deadline:0}});
  assert.equal(gameAction(game,'c',false,{type:'mahjong:move',round:1,step:0,move:'discard:z1_'}),null);
  game.mahjong.deadline=Date.now()+5500;
  return game;
}

test('Rangkai Kata syncs private racks and DM review across restart; Mahjong restores claim timers alongside existing main games', {timeout:35000}, async()=>{
  const directory=await mkdtemp(join(tmpdir(),'ported-games-'));
  const scene=newScene('Ported games','main');
  const claim=pendingClaim();
  const games=[newGame('words','rangkai-kata'),claim,newGame('classic','unoclassic'),newGame('mercy','unomercy'),newGame('coop','cooprooms'),{...newGame('coop-entry','cooprooms'),linkedTokenId:'coop'}];
  scene.tokens=games.map(game=>({id:game.tokenId,minigame:game.kind,ownerId:'host',name:game.kind,image:'',x:50,y:50}));
  const room={id:'PORTED',title:'Ported games',dmKey:'host-key',members:{},messages:[],characters:[],tokens:scene.tokens,map:null,scenes:[scene],activeSceneId:'main',preparedSceneId:'main',minigames:games};
  await writeFile(join(directory,'rooms.json'),JSON.stringify({PORTED:room}));
  const portProbe=createServer();portProbe.listen(0,'127.0.0.1');await once(portProbe,'listening');const port=portProbe.address().port;await new Promise(resolve=>portProbe.close(resolve));
  let server,output='';const sockets=[];
  const pause=()=>new Promise(resolve=>setTimeout(resolve,35));
  async function until(read){for(let i=0;i<400;i++){const value=await read();if(value)return value;await pause();}assert.fail('Ported game did not synchronize: '+output);}
  async function start(){output='';server=spawn(process.execPath,['dist-server/index.js'],{env:{...process.env,PORT:String(port),DATA_DIR:directory},stdio:['ignore','pipe','pipe']});server.stdout.on('data',chunk=>output+=chunk);server.stderr.on('data',chunk=>output+=chunk);await until(()=>output.includes('berjalan'));}
  async function stop(){for(const socket of sockets.splice(0))socket.close();if(server?.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}}
  async function connect(id){const socket=io(`http://127.0.0.1:${port}`,{transports:['websocket'],reconnection:false});sockets.push(socket);const peer={socket,state:null};socket.on('room:state',state=>peer.state=state);socket.on('room:patch',({patch})=>peer.state={...peer.state,...patch});await once(socket,'connect');assert.equal((await socket.timeout(3000).emitWithAck('room:join',{roomId:'PORTED',playerId:id,playerSecret:'secret-'+id,name:id,...(id==='host'?{dmKey:'host-key'}:{})})).ok,true);await until(()=>peer.state);socket.emit('room:patches');return peer;}
  const game=(peer,id='words')=>peer.state.minigames.find(item=>item.tokenId===id);
  const send=(peer,type,extra={})=>peer.socket.timeout(3000).emitWithAck('minigame:action',{tokenId:'words',type,round:game(peer).round,version:game(peer).rangkaiKata?.version,boardSize,...extra});
  try {
    await start();let host=await connect('host'),peers=await Promise.all(players.map(connect));
    assert.ok((await send(peers[0],'rangkai:start',{players})).error);
    assert.ok((await send(host,'rangkai:start',{players:['a','b','c','absent']})).error);
    assert.equal((await send(host,'rangkai:start',{players})).ok,true);
    await until(()=>peers.every(peer=>game(peer).rangkaiKata?.ownRack.length===rackSize));
    assert.equal(game(host).rangkaiKata.ownRack.length,0);
    for(const peer of [...peers,host]){assert.equal(game(peer).rangkaiKata.racks,undefined);assert.equal(game(peer).rangkaiKata.bag,undefined);}
    const initialTurn=game(host).turn, active=peers[initialTurn], inactive=peers[(initialTurn+1)%4], scoreOwner=players[initialTurn];
    const placements=game(active).rangkaiKata.ownRack.slice(0,2).map((tile,i)=>({tileId:tile.id,cell:startCell+i}));
    assert.ok((await send(inactive,'rangkai:play',{placements})).error);
    assert.equal((await send(active,'rangkai:play',{placements})).ok,true);
    await until(()=>game(host).rangkaiKata.review);
    const points=game(host).rangkaiKata.review.points;
    assert.ok(points>0);
    assert.ok((await send(inactive,'rangkai:judge',{accepted:true})).error);
    assert.equal((await send(host,'rangkai:judge',{accepted:false})).ok,true);
    await until(()=>game(active).rangkaiKata.rejectedDraft?.length===2);
    assert.equal((await send(active,'rangkai:play',{placements})).ok,true);
    await until(()=>game(host).rangkaiKata.review);
    assert.equal((await send(host,'rangkai:judge',{accepted:true})).ok,true);
    await until(()=>peers.every(peer=>game(peer).turn===(initialTurn+1)%4&&game(peer).scores[scoreOwner]===points));
    assert.equal(game(host).rangkaiKata.board.filter(Boolean).length,2);
    await until(()=>game(host,'claim').mahjong.stage==='turn');
    assert.ok(game(host,'claim').mahjong.step>claim.mahjong.history.length,'restored server timer advances an unanswered claim');
    assert.equal(game(host,'claim').mahjong.hand.length,0);
    const before=game(active).rangkaiKata;
    const version=before.version;
    await until(async()=>{try{return JSON.parse(await readFile(join(directory,'rooms.json'),'utf8')).PORTED.minigames.find(g=>g.tokenId==='words').rangkaiKata.version===version;}catch{return false;}});
    await stop();await start();host=await connect('host');const returned=await connect(scoreOwner);
    assert.deepEqual(game(returned).rangkaiKata.ownRack,before.ownRack);
    assert.deepEqual(game(returned).rangkaiKata.board,before.board);
    assert.equal(game(returned).turn,(initialTurn+1)%4);
    assert.equal(game(returned,'mercy').kind,'unomercy');assert.equal(game(returned,'classic').kind,'unoclassic');
    assert.equal(game(returned,'coop-entry').sessionTokenId,'coop');assert.equal(game(returned,'coop-entry').linkedTokenCount,2);
    assert.ok((await send(returned,'rangkai:reset')).error);
    assert.equal((await send(host,'rangkai:reset')).ok,true);
    await until(()=>!game(returned).rangkaiKata);
  } finally {await stop();await rm(directory,{recursive:true,force:true,maxRetries:3});}
});
