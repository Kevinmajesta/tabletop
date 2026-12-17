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

const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,message){for(let i=0;i<100;i++){if(fn())return;await pause(50);}assert.fail(message);}

test('four clients race one shared buzzer; host-only keys, edits, rebounds and persistence work over sockets',{timeout:25000},async()=>{
  const data=mkdtempSync(join(tmpdir(),'buzz-trivia-')),sockets=[];
  const scene=newScene('Trivia','main');scene.map='/uploads/test.png';scene.tokens=[{id:'trivia',minigame:'buzztrivia',ownerId:'host',name:'Trivia Night',image:'',x:50,y:50}];
  const room={id:'BUZZ',title:'Trivia',dmKey:'host-key',members:{},messages:[],characters:[],scenes:[scene],tokens:scene.tokens,map:scene.map,activeSceneId:'main',preparedSceneId:'main',minigames:[newGame('trivia','buzztrivia')]};
  writeFileSync(join(data,'rooms.json'),JSON.stringify({BUZZ:room}));
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
  let server,output='';
  async function start(){output='';server=spawn(process.execPath,['dist-server/index.js'],{env:{...process.env,PORT:String(port),DATA_DIR:data},stdio:['ignore','pipe','pipe']});server.stdout.on('data',s=>output+=s);server.stderr.on('data',s=>output+=s);await until(()=>output.includes('berjalan'),'Server failed: '+output);}
  async function stop(){sockets.forEach(s=>s.disconnect());if(server?.exitCode===null){const done=once(server,'exit');server.kill();await done;}}
  async function connect(id,dm=false){
    const socket=io(`http://127.0.0.1:${port}`,{transports:['websocket'],reconnection:false});sockets.push(socket);let state;
    socket.on('room:state',s=>state=s);socket.on('room:patch',({patch})=>state={...state,...patch});await once(socket,'connect');
    const result=await socket.timeout(3000).emitWithAck('room:join',{roomId:'BUZZ',playerId:id,name:id,playerSecret:`secret-${id}`,dmKey:dm?'host-key':undefined});assert.equal(result.ok,true);await until(()=>state,'No initial state');
    return {id,socket,get state(){return state;},game:()=>state.minigames.find(g=>g.tokenId==='trivia')};
  }
  const action=(who,type,data={})=>who.socket.timeout(3000).emitWithAck('minigame:action',{tokenId:'trivia',type,round:who.game().round,version:who.game().trivia.version,clueId:who.game().trivia.current,...data});
  await start();
  try{
    const host=await connect('host',true),players=await Promise.all(['a','b','c','d'].map(id=>connect(id))),watcher=await connect('watcher'),otherDM=await connect('DM2');
    const wav=Buffer.alloc(2044);wav.write('RIFF');wav.writeUInt32LE(2036,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2000,40);
    const form=new FormData();form.append('audio',new Blob([wav],{type:'audio/wav'}),'secret-song-title.wav');
    const upload=id=>fetch(`http://127.0.0.1:${port}/api/rooms/BUZZ/audio/trivia`,{method:'POST',headers:{'x-player-id':id,'x-player-secret':`secret-${id}`,'x-dm-key':id==='host'?'host-key':''},body:form});
    assert.equal((await upload('a')).status,403);const uploaded=await upload('host');assert.equal(uploaded.status,200);const {url:audio}=await uploaded.json();
    assert.match(audio,/^\/uploads\/[a-f\d-]+\.wav$/);assert.equal((await fetch(`http://127.0.0.1:${port}${audio}`)).status,200);assert.ok(!host.state.ambience,'Trivia upload does not start ambience');
    const streamUrl=`http://127.0.0.1:${port}/api/trivia-audio/${audio.split('/').pop().replace('.wav','')}/wav`;
    const stream=await fetch(streamUrl);assert.equal(stream.status,200);assert.match(stream.headers.get('content-type'),/^application\/octet-stream/);assert.equal(stream.headers.get('content-disposition'),'inline');assert.deepEqual(Buffer.from(await stream.arrayBuffer()),wav);
    const range=await fetch(streamUrl,{headers:{Range:'bytes=0-15'}});assert.equal(range.status,206);assert.equal((await range.arrayBuffer()).byteLength,16);
    assert.equal((await fetch(streamUrl.replace('/wav','/html'))).status,404);
    const imageForm=new FormData();imageForm.append('image',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aNaYAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'question.png');
    const uploadImage=id=>fetch(`http://127.0.0.1:${port}/api/rooms/BUZZ/upload/puzzle`,{method:'POST',headers:{'x-player-id':id,'x-player-secret':`secret-${id}`,'x-dm-key':id==='host'?'host-key':''},body:imageForm});
    assert.equal((await uploadImage('a')).status,403);const imageResponse=await uploadImage('host');assert.equal(imageResponse.status,200);const {url:image}=await imageResponse.json();
    const edit={categoryId:'cat-0',id:'clue-0-0',title:'HOST CUSTOM CATEGORY',value:700,question:'Custom public clue?',answer:'PRIVATE-SECRET-ANSWER',audio,image};
    assert.ok((await action(host,'trivia:edit',{...edit,image:'/uploads/00000000-0000-0000-0000-000000000000.png'})).error,'Missing question image rejected');
    assert.ok((await action(host,'trivia:edit',{...edit,audio:'/uploads/00000000-0000-0000-0000-000000000000.mp3'})).error,'Missing upload rejected');
    assert.ok((await action(players[0],'trivia:edit',edit)).error);
    assert.equal((await action(host,'trivia:edit',edit)).ok,true);
    assert.ok((await action(host,'trivia:start',{players:['DM2']})).error,'DM cannot be a contestant');
    assert.ok((await action(host,'trivia:start',{players:['missing']})).error);
    assert.equal((await action(host,'trivia:start',{players:['a','b','c','d']})).ok,true);
    await until(()=>players.every(p=>p.game().trivia.stage==='board'),'Start not synchronized');
    assert.equal((await action(host,'trivia:pick',{id:'clue-0-0'})).ok,true);
    await until(()=>players.every(p=>p.game().trivia.current==='clue-0-0'),'Clue not synchronized');
    for(const player of [...players,watcher]){
      const text=JSON.stringify(player.game());assert.ok(!text.includes('PRIVATE-SECRET-ANSWER'));assert.equal(player.game().trivia.bank,undefined);assert.equal(player.game().trivia.clue.question,'Custom public clue?');
    }
    assert.equal(host.game().trivia.clue.answer,'PRIVATE-SECRET-ANSWER');
    assert.ok(players.every(p=>p.game().trivia.audioStartedAt===host.game().trivia.audioStartedAt && p.game().trivia.clue.audio===audio));
    assert.ok(players.every(p=>p.game().trivia.clue.image===image));
    assert.ok(players.every(p=>p.game().trivia.stage==='buzzing'),'Buzzer opens immediately with the clue');
    assert.ok((await action(watcher,'trivia:buzz')).error);assert.ok((await action(otherDM,'trivia:buzz')).error);
    const packet={tokenId:'trivia',type:'trivia:buzz',round:host.game().round,version:host.game().trivia.version,clueId:'clue-0-0'};
    const replies=await Promise.all(players.map(p=>p.socket.timeout(3000).emitWithAck('minigame:action',packet)));
    assert.ok(replies.every(r=>r.ok));await until(()=>players.every(p=>p.game().trivia.stage==='answering'),'Winner not synchronized');
    const winner=host.game().trivia.winner;assert.ok(players.some(p=>p.id===winner));
    assert.ok(players.every(p=>p.game().trivia.winner===winner));assert.deepEqual(host.game().trivia.attempted,[winner]);
    await until(()=>watcher.game().trivia.stage==='answering','Spectator did not receive the buzz');
    for(const p of [...players,watcher])assert.equal(p.game().trivia.clue.question,'','Question is hidden for everyone except DM');
    assert.equal(host.game().trivia.clue.question,'Custom public clue?');
    assert.ok(players.every(p=>p.game().trivia.audioStartedAt===null && p.game().trivia.clue.audio===undefined));
    assert.ok(players.every(p=>p.game().trivia.clue.image===undefined));
    assert.ok((await action(players[0],'trivia:judge',{verdict:'correct'})).error);
    await action(host,'trivia:judge',{verdict:'wrong'});await until(()=>players.every(p=>p.game().trivia.stage==='buzzing'),'Rebound not synchronized');
    for(const p of players){assert.equal(p.game().trivia.clue.question,'Custom public clue?');assert.equal(p.game().trivia.clue.answer,'');}
    assert.ok(players.every(p=>p.game().trivia.audioStartedAt>0),'Incorrect automatically starts the shared clip again');
    assert.ok(players.every(p=>p.game().trivia.clue.image===image),'Incorrect restores the question image');
    assert.ok((await action(players[0],'trivia:audio',{play:true})).error);
    assert.equal((await action(host,'trivia:audio',{play:true})).ok,true);await until(()=>players.every(p=>p.game().trivia.audioStartedAt>0),'Replay not synchronized');
    const loser=players.find(p=>p.id===winner);assert.ok((await action(loser,'trivia:buzz')).error);
    const next=players.find(p=>p.id!==winner);assert.equal((await action(next,'trivia:buzz')).ok,true);
    const staleJudge={type:'trivia:judge',verdict:'correct',round:host.game().round,version:host.game().trivia.version};
    assert.equal((await action(host,'trivia:judge',{verdict:'correct'})).ok,true);assert.ok((await action(host,'trivia:judge',staleJudge)).error);
    await until(()=>players.every(p=>p.game().trivia.stage==='revealed'),'Reveal not synchronized');
    for(const player of players){assert.equal(player.game().scores[winner],-700);assert.equal(player.game().scores[next.id],700);assert.equal(player.game().trivia.clue.answer,'PRIVATE-SECRET-ANSWER');}
    const back=await connect(next.id);assert.equal(back.game().scores[next.id],700);assert.equal(back.game().trivia.selector,next.id);
    await action(host,'trivia:finish');await until(()=>players.every(p=>p.game().phase==='finished'),'Final scores not synchronized');
    await until(()=>JSON.parse(readFileSync(join(data,'rooms.json'),'utf8')).BUZZ.minigames[0].phase==='finished','Final state not persisted');
    await stop();await start();const returned=await connect('host',true);
    assert.equal(returned.game().scores[next.id],700);assert.equal(returned.game().trivia.bank[0].clues[0].answer,'PRIVATE-SECRET-ANSWER');assert.equal(returned.game().round,1);
    assert.equal(returned.game().trivia.bank[0].clues[0].audio,audio);
    assert.equal(returned.game().trivia.bank[0].clues[0].image,image);
  }finally{await stop();rmSync(data,{recursive:true,force:true});}
});
