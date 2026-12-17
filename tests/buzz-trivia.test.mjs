import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newGame,gameAction,gameView} from '../dist-server/minigames.js';
import {defaultTriviaBank,readTriviaBank,removeTriviaPlayer,migrateTriviaBoard} from '../dist-server/buzz-trivia.js';
import {transferOwnership} from '../dist-server/members.js';

function table(players=['a','b','c','d']){
  const g=newGame('trivia','buzztrivia');
  const act=(id,type,data={},dm=id==='host')=>gameAction(g,id,dm,{type,round:g.round,version:g.trivia.version,clueId:g.trivia.current,...data});
  const raw=(id,action,dm=false)=>gameAction(g,id,dm,action);
  const start=()=>act('host','trivia:start',{players});
  const pick=(id='host',clue=g.trivia.bank.flatMap(c=>c.clues).find(q=>!g.trivia.played.includes(q.id)).id)=>act(id,'trivia:pick',{id:clue});
  const arm=()=>act('host','trivia:arm');
  return {g,act,raw,start,pick,arm};
}

test('one deterministic board contains 6 categories and 30 original, editable clues',()=>{
  const bank=defaultTriviaBank();assert.equal(bank.length,6);assert.ok(bank.every(c=>c.clues.length===5));
  assert.equal(new Set(bank.flatMap(c=>c.clues.map(q=>q.id))).size,30);
  assert.ok(bank.every(c=>c.clues.every(q=>q.question.trim()&&q.answer.trim()&&q.value>0)));
  assert.deepEqual(defaultTriviaBank(),bank);
  for(const c of bank)assert.deepEqual(c.clues.map(q=>q.value),[100,200,300,400,500]);
  const parsed=readTriviaBank(bank);assert.deepEqual(parsed,bank);
  for(const bad of [null,[],bank.slice(1),bank.map((c,i)=>i?c:{...c,clues:[]}),bank.map((c,i)=>i?c:{...c,title:''})])assert.equal(readTriviaBank(bad),null);
});

test('saved six-row boards lose the 600 row while preserving edits, scores and valid progress',()=>{
  const x=table();x.start();
  for(const c of x.g.trivia.bank)c.clues.push({id:`${c.id}-old-600`,value:600,question:'Old sixth row',answer:'Old answer'});
  x.g.trivia.bank[0].clues[0].question='Edited question';x.g.scores.a=300;
  x.g.trivia.played=['clue-0-0','cat-0-old-600'];
  x.g.trivia.current='cat-1-old-600';x.g.trivia.stage='answering';x.g.trivia.winner='a';x.g.trivia.attempted=['a'];
  const version=x.g.trivia.version;
  assert.equal(migrateTriviaBoard(x.g),true);assert.equal(x.g.trivia.version,version+1);
  assert.ok(x.g.trivia.bank.every(c=>c.clues.length===5));
  assert.equal(x.g.trivia.bank[0].clues[0].question,'Edited question');assert.equal(x.g.scores.a,300);
  assert.deepEqual(x.g.trivia.played,['clue-0-0']);assert.equal(x.g.trivia.stage,'board');assert.equal(x.g.trivia.current,null);assert.equal(x.g.trivia.winner,null);
  assert.equal(migrateTriviaBoard(x.g),false);assert.equal(x.g.trivia.version,version+1);
});

test('audio clues validate uploads, allow audio-only questions, stop on buzz and can be replayed by the host after a wrong answer',()=>{
  const x=table(['a','b']),audio='/uploads/12345678-1234-1234-1234-123456789abc.mp3';
  const edit={categoryId:'cat-0',id:'clue-0-0',title:'Continue the lyrics',question:'',answer:'Private lyric key',value:100,audio};
  for(const bad of ['https://example.com/clip.mp3','/uploads/../../clip.mp3','/uploads/file.html'])assert.ok(x.act('host','trivia:edit',{...edit,audio:bad}));
  assert.equal(x.act('host','trivia:edit',edit),null);assert.equal(readTriviaBank(x.g.trivia.bank)[0].clues[0].audio,audio);
  assert.ok(x.act('host','trivia:edit',{...edit,audio:''}),'audio-only question cannot lose both text and audio');
  x.start();assert.ok(!JSON.stringify(gameView(x.g,'a',false)).includes(audio));x.pick();
  assert.ok(x.g.trivia.audioStartedAt>0);assert.equal(gameView(x.g,'a',false).trivia.clue.audio,audio);
  assert.ok(x.act('a','trivia:audio',{play:true}));
  x.act('a','trivia:buzz');assert.equal(x.g.trivia.audioStartedAt,null);assert.equal(gameView(x.g,'b',false).trivia.clue.audio,undefined);
  assert.equal(gameView(x.g,'host',true).trivia.clue.audio,audio);assert.ok(x.act('host','trivia:audio',{play:true}));
  x.act('host','trivia:judge',{verdict:'wrong'});assert.equal(gameView(x.g,'b',false).trivia.clue.audio,audio);assert.ok(x.g.trivia.audioStartedAt>0);
  assert.equal(x.act('host','trivia:audio',{play:true}),null);assert.ok(x.g.trivia.audioStartedAt>0);
  assert.equal(x.act('host','trivia:audio',{play:false}),null);assert.equal(x.g.trivia.audioStartedAt,null);
  x.act('host','trivia:audio',{play:true});x.act('host','trivia:pause');assert.equal(x.g.trivia.audioStartedAt,null);
  x.arm();x.act('host','trivia:audio',{play:true});x.act('host','trivia:reveal');assert.equal(x.g.trivia.audioStartedAt,null);
  x.act('host','trivia:finish');x.act('host','trivia:reset');assert.equal(x.g.trivia.bank[0].clues[0].audio,audio);
});

test('audio Incorrect automatically replays and never reveals the key when everyone has tried, including a solo test',()=>{
  for(const players of [['a'],['a','b','c','d']]){
    const x=table(players);x.g.trivia.bank[0].clues[0].audio='/uploads/12345678-1234-1234-1234-123456789abc.mp3';x.start();x.pick();
    for(const id of players){
      assert.equal(x.act(id,'trivia:buzz'),null);const before=x.g.trivia.version;
      assert.equal(x.act('host','trivia:judge',{verdict:'wrong'}),null);assert.equal(x.g.trivia.version,before+1);
      assert.equal(x.g.trivia.stage,'buzzing');assert.equal(x.g.trivia.winner,null);assert.ok(x.g.trivia.audioStartedAt>0);
      assert.deepEqual(x.g.trivia.played,[]);assert.equal(gameView(x.g,id,false).trivia.clue.answer,'');assert.equal(x.g.scores[id],-100);
      if(id!==players.at(-1))assert.ok(x.act(id,'trivia:buzz'),'Previously incorrect contestants wait for the others');
    }
    assert.deepEqual(x.g.trivia.attempted,[]);assert.equal(x.act(players[0],'trivia:buzz'),null);
    x.act('host','trivia:judge',{verdict:'correct'});assert.equal(x.g.trivia.stage,'revealed');assert.equal(x.g.trivia.audioStartedAt,null);assert.equal(x.g.scores[players[0]],0);
    assert.ok(x.act('host','trivia:audio',{play:true}),'A correct clue cannot be reopened and scored twice');
  }
});

test('DM can recover an audio clue that already auto-revealed without resetting scores or the board',()=>{
  const x=table(['a']);x.g.trivia.bank[0].clues[0].audio='/uploads/12345678-1234-1234-1234-123456789abc.mp3';x.start();x.pick();
  x.g.scores.a=-100;x.g.trivia.stage='revealed';x.g.trivia.verdict='passed';x.g.trivia.played=['clue-0-0'];x.g.trivia.attempted=['a'];
  assert.ok(x.act('a','trivia:audio',{play:true}));assert.equal(x.act('host','trivia:audio',{play:true}),null);
  assert.equal(x.g.trivia.stage,'buzzing');assert.ok(x.g.trivia.audioStartedAt>0);assert.deepEqual(x.g.trivia.played,[]);assert.deepEqual(x.g.trivia.attempted,[]);assert.equal(x.g.scores.a,-100);
  assert.equal(gameView(x.g,'a',false).trivia.clue.answer,'');assert.equal(x.act('a','trivia:buzz'),null);
  x.act('host','trivia:judge',{verdict:'wrong'});x.act('host','trivia:reveal');assert.equal(x.g.trivia.stage,'revealed');assert.equal(x.g.trivia.audioStartedAt,null);
});

test('image clues support image-only questions, stay private until picked, hide on buzz and survive editing/reset',()=>{
  const x=table(['a','b']),image='/uploads/12345678-1234-1234-1234-123456789abc.png';
  const edit={categoryId:'cat-0',id:'clue-0-0',title:'Picture round',question:'',answer:'Private image answer',value:100,image};
  for(const bad of ['https://example.com/photo.png','/uploads/../../photo.png','/uploads/12345678-1234-1234-1234-123456789abc.gif'])assert.ok(x.act('host','trivia:edit',{...edit,image:bad}));
  assert.equal(x.act('host','trivia:edit',edit),null);assert.equal(readTriviaBank(x.g.trivia.bank)[0].clues[0].image,image);
  assert.ok(x.act('host','trivia:edit',{...edit,image:''}),'Cannot remove the only question content');
  assert.ok(!JSON.stringify(gameView(x.g,'a',false)).includes(image));x.start();x.pick();
  assert.equal(gameView(x.g,'a',false).trivia.clue.image,image);assert.equal(gameView(x.g,'a',false).trivia.clue.answer,'');
  x.act('a','trivia:buzz');assert.equal(gameView(x.g,'b',false).trivia.clue.image,undefined);assert.equal(gameView(x.g,'host',true).trivia.clue.image,image);
  x.act('host','trivia:judge',{verdict:'wrong'});assert.equal(gameView(x.g,'b',false).trivia.clue.image,image);
  x.act('host','trivia:finish');x.act('host','trivia:reset');assert.equal(x.g.trivia.bank[0].clues[0].image,image);
  assert.equal(x.act('host','trivia:edit',{...edit,question:'Text instead',image:''}),null);assert.equal(x.g.trivia.bank[0].clues[0].image,undefined);
});

test('only host can start, configure or judge, and startup resets all contestant scores',()=>{
  const x=table();assert.ok(x.act('a','trivia:start',{players:['a']}));
  assert.ok(x.act('host','trivia:start',{players:[]}));assert.ok(x.act('host','trivia:start',{players:['a','a']}));
  assert.ok(x.act('host','trivia:start',{players:['host']}));
  assert.equal(x.start(),null);assert.equal(x.g.round,1);assert.equal(x.g.trivia.stage,'board');
  assert.deepEqual(x.g.scores,{a:0,b:0,c:0,d:0});assert.equal(x.g.declaration,1);
  assert.ok(x.start(),'cannot start a second round automatically');
  for(const type of ['trivia:finish','trivia:reset','trivia:edit','trivia:bank','trivia:judge','trivia:reveal'])assert.ok(x.act('a',type));
});

test('players never receive the bank, future questions or the current answer before reveal',()=>{
  const x=table();x.start();
  const answer=x.g.trivia.bank[0].clues[0].answer;
  const future=x.g.trivia.bank[5].clues[4].question;
  let view=gameView(x.g,'a',false).trivia;
  assert.equal(view.bank,undefined);assert.equal(view.clue,null);assert.ok(!JSON.stringify(view).includes(future));
  x.pick();view=gameView(x.g,'a',false).trivia;
  assert.equal(view.clue.answer,'');assert.ok(!JSON.stringify(view).includes(answer));
  assert.equal(gameView(x.g,'host',true).trivia.clue.answer,answer);
  assert.equal(gameView(x.g,'spectator',false).trivia.bank,undefined);
  x.act('host','trivia:reveal');assert.equal(gameView(x.g,'a',false).trivia.clue.answer,answer);
  assert.ok(!JSON.stringify(gameView(x.g,'a',false).trivia).includes(future));
});

test('buzzer opens with the clue; exactly the first valid server packet takes the answer',()=>{
  const x=table();x.start();x.pick();assert.equal(x.g.trivia.stage,'buzzing');
  const packet={type:'trivia:buzz',version:x.g.trivia.version,round:x.g.round,clueId:x.g.trivia.current,clientTime:-100000};
  assert.ok(x.raw('host',packet,true));assert.ok(x.raw('spectator',packet));
  assert.equal(x.raw('c',packet),null);
  for(const id of ['a','b','d','c'])assert.equal(x.raw(id,{...packet,clientTime:-9999999}),null);
  assert.equal(x.g.trivia.winner,'c');assert.equal(x.g.trivia.stage,'answering');assert.deepEqual(x.g.trivia.attempted,['c']);
  for(const id of ['a','b','c','d','spectator']){
    const view=gameView(x.g,id,false).trivia;
    assert.equal(view.clue.question,'');assert.equal(view.clue.answer,'');
  }
  assert.equal(gameView(x.g,'host',true).trivia.clue.question,x.g.trivia.bank[0].clues[0].question);
  assert.deepEqual(x.g.scores,{a:0,b:0,c:0,d:0});
});

test('correct answer scores once and gives that player the next board selection',()=>{
  const x=table();x.start();x.pick();x.act('b','trivia:buzz');
  const judgement={type:'trivia:judge',round:x.g.round,version:x.g.trivia.version,verdict:'correct'};
  assert.equal(x.raw('host',judgement,true),null);assert.equal(x.g.scores.b,100);
  assert.ok(x.raw('host',judgement,true));assert.equal(x.g.scores.b,100);
  assert.equal(x.g.trivia.selector,'b');assert.equal(x.g.trivia.stage,'revealed');
  x.act('host','trivia:next');assert.ok(x.pick('a'));assert.equal(x.pick('b'),null);
});

test('wrong answers lose the clue value and reopen only for contestants who have not tried',()=>{
  const x=table(['a','b']);x.start();x.pick();x.act('a','trivia:buzz');
  const old={type:'trivia:buzz',round:x.g.round,version:x.g.trivia.version,clueId:x.g.trivia.current};
  x.act('host','trivia:judge',{verdict:'wrong'});assert.equal(x.g.scores.a,-100);assert.equal(x.g.trivia.stage,'buzzing');
  assert.equal(gameView(x.g,'b',false).trivia.clue.question,x.g.trivia.bank[0].clues[0].question);
  assert.ok(x.act('a','trivia:buzz'));assert.ok(x.raw('b',old),'late packet cannot steal a rebound');
  assert.equal(x.act('b','trivia:buzz'),null);x.act('host','trivia:judge',{verdict:'wrong'});
  assert.equal(x.g.scores.b,-100);assert.equal(x.g.trivia.stage,'revealed');assert.equal(x.g.trivia.winner,null);
});

test('penalties are optional and host can pause, release a mistaken buzz or close a clue',()=>{
  const x=table(['a','b']);x.act('host','trivia:start',{players:['a','b'],wrongPenalty:false});x.pick();
  x.act('host','trivia:pause');assert.ok(x.act('a','trivia:buzz'));x.arm();x.act('a','trivia:buzz');
  x.act('host','trivia:judge',{verdict:'wrong'});assert.equal(x.g.scores.a,0);
  x.act('b','trivia:buzz');x.act('host','trivia:reopen');assert.equal(x.g.trivia.stage,'revealed');
  assert.equal(x.g.trivia.played.length,1);assert.equal(x.g.scores.b,0);
  x.act('host','trivia:next');x.pick();assert.equal(x.act('host','trivia:back'),null);assert.equal(x.g.trivia.stage,'board');
  x.pick();assert.equal(x.act('host','trivia:reveal'),null);assert.equal(x.g.trivia.played.length,2);
});

test('host edits are validated atomically, saved per table and kept when the game is prepared again',()=>{
  const x=table(),q=x.g.trivia.bank[0].clues[0];
  const edit={categoryId:'cat-0',id:q.id,title:'Custom topic',value:450,question:'Custom question?',answer:'Custom secret.'};
  assert.equal(x.act('host','trivia:edit',edit),null);
  assert.equal(x.g.trivia.bank[0].title,'Custom topic');assert.equal(q.answer,'Custom secret.');
  const before=JSON.stringify(x.g.trivia.bank);
  for(const patch of [{value:0},{value:1.5},{question:''},{answer:''},{title:'x'.repeat(51)}])assert.ok(x.act('host','trivia:edit',{...edit,...patch}));
  assert.equal(JSON.stringify(x.g.trivia.bank),before);
  x.start();x.pick();assert.ok(x.act('host','trivia:edit',edit),'cannot change a live question');
  x.act('host','trivia:reveal');x.act('host','trivia:next');assert.ok(x.act('host','trivia:edit',edit),'cannot edit a played question');
  x.act('host','trivia:finish');x.act('host','trivia:reset');
  assert.equal(x.g.phase,'waiting');assert.equal(JSON.stringify(x.g.trivia.bank),before);assert.deepEqual(x.g.scores,{});
});

test('one complete board ends after exactly 30 clues with no second round or final-money phase',()=>{
  const x=table(['a']);x.start();
  for(let i=0;i<30;i++){
    x.pick();x.act('a','trivia:buzz');assert.equal(x.act('host','trivia:judge',{verdict:'correct'}),null);
    if(i<29){assert.equal(x.g.phase,'open');x.act('host','trivia:next');}
  }
  assert.equal(x.g.phase,'finished');assert.equal(x.g.trivia.stage,'finished');assert.equal(x.g.round,1);
  assert.equal(x.g.scores.a,9000);assert.equal(x.g.result,'a');assert.equal(x.g.trivia.played.length,30);
  assert.ok(x.start());assert.ok(x.act('a','trivia:buzz'));assert.ok(x.act('host','trivia:next'));
});

test('host can end early; reset invalidates old buzzer packets even after a new game starts',()=>{
  const x=table();x.start();x.pick();
  const old={type:'trivia:buzz',round:x.g.round,version:x.g.trivia.version,clueId:x.g.trivia.current};
  assert.equal(x.act('host','trivia:finish'),null);assert.equal(x.g.phase,'finished');assert.equal(x.g.trivia.current,null);
  x.act('host','trivia:reset');x.start();x.pick();assert.ok(x.raw('a',old));assert.equal(x.g.trivia.winner,null);
});

test('participant removal preserves custom questions and board progress; reclaiming identity preserves a live buzz',()=>{
  const x=table();x.start();x.pick();x.act('a','trivia:buzz');
  const room={members:{a:{name:'A'},newA:{name:'A'}},characters:[],minigames:[x.g]};
  transferOwnership(room,'newA',['a']);assert.equal(x.g.trivia.winner,'newA');assert.ok(x.g.players.includes('newA'));
  const bank=JSON.stringify(x.g.trivia.bank);
  removeTriviaPlayer(x.g,'newA');assert.equal(x.g.trivia.stage,'buzzing');assert.equal(x.g.trivia.winner,null);
  assert.equal(JSON.stringify(x.g.trivia.bank),bank);assert.ok(!x.g.players.includes('newA'));
  const version=x.g.trivia.version;removeTriviaPlayer(x.g,'unknown');assert.equal(x.g.trivia.version,version);
});

test('removing the only answering contestant closes the clue without leaving a locked buzzer',()=>{
  const x=table(['a']);x.start();x.pick();x.act('a','trivia:buzz');
  removeTriviaPlayer(x.g,'a');assert.equal(x.g.trivia.winner,null);assert.equal(x.g.trivia.stage,'revealed');
  assert.equal(x.g.trivia.verdict,'passed');assert.deepEqual(x.g.trivia.played,['clue-0-0']);
});
