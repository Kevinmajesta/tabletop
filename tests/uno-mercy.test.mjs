import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createUnoDeck,newUno,unoAction,unoView,unoCanPlay,removeUnoPlayer,reclaimUnoPlayer} from '../dist-server/uno-mercy.js';
import {newGame,gameView,gameAction,declareGame} from '../dist-server/minigames.js';
import {transferOwnership,removePartyMember} from '../dist-server/members.js';

let cardId=0;
const c=(color='red',kind='number',number=5)=>({id:`test-${++cardId}`,color,kind,...(kind==='number'?{number}:{})});
const rng=seed=>max=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%max;};
function table(players=['a','b','c','d']){
  const g=newGame('uno','unomercy');g.uno=newUno();g.players=[...players];g.round=1;g.phase='open';
  const s=g.uno;Object.assign(s,{stage:'playing',hands:Object.fromEntries(players.map(id=>[id,[c('green','number',2),c('blue','number',8)]])),current:players[0],dealer:players.at(-1),color:'red',drawPile:Array.from({length:160},()=>c('yellow','number',3)),discard:[c('red','number',5)]});
  let now=1000;const random=rng(46);
  const act=(id,type,extra={},dm=id==='host')=>{now=Math.max(now,s.readyAt+1);return unoAction(g,id,dm,{round:g.round,version:g.uno.version,type,...extra},random,now++);};
  return {g,s,act,raw:(id,data,dm=false,time=now)=>unoAction(g,id,dm,data,random,time)};
}

test('168-card No Mercy deck has the right composition and opaque unique card identifiers',()=>{
  const cards=createUnoDeck();assert.equal(cards.length,168);assert.equal(new Set(cards.map(c=>c.id)).size,168);
  for(const color of ['red','yellow','green','blue']){
    for(let n=0;n<10;n++)assert.equal(cards.filter(c=>c.color===color&&c.kind==='number'&&c.number===n).length,2);
    for(const [kind,count] of [['skip',3],['reverse',3],['draw2',3],['discard',3],['draw4',2],['skipAll',2]])assert.equal(cards.filter(c=>c.color===color&&c.kind===kind).length,count);
  }
  for(const [kind,count] of [['reverse4',8],['roulette',8],['draw6',4],['draw10',4]])assert.equal(cards.filter(c=>c.kind===kind).length,count);
  assert.ok(cards.every(c=>/^[a-f\d-]{36}$/.test(c.id)));assert.equal(createUnoDeck(2).length,336);
});

test('DM picks the participants, deals seven each, and more than six players use extra decks',()=>{
  for(const count of [2,4,5,6,7,13,100]){
    const g=newGame('uno','unomercy'),players=Array.from({length:count},(_,i)=>`p${i}`);
    assert.ok(unoAction(g,'a',false,{type:'uno:start',round:0,version:0,players},rng(1),1000));
    assert.equal(unoAction(g,'host',true,{type:'uno:start',round:0,version:0,players},rng(1),1000),null);
    const s=g.uno;assert.equal(g.players.length,count);assert.ok(players.every(id=>s.hands[id].length===7));assert.equal(s.packs,Math.ceil(count/6));
    assert.equal(s.discard.at(-1).kind,'number');assert.equal(s.drawDebt,0);assert.equal(s.current,players[(players.indexOf(s.dealer)+1)%count]);assert.ok(s.readyAt>1000);
  }
  const x=table();for(const players of [[],['a'],['a','a']]){x.g.phase='waiting';assert.ok(x.act('host','uno:start',{players}));}
  assert.ok(declareGame(x.g,['a','b']),'Generic minigame declaration cannot bypass the UNO lobby');
});

test('view exposes only the viewer hand, counts and public cards, even to a DM spectator',()=>{
  const x=table();x.s.forcedCard=x.s.hands.a[0].id;
  for(const id of ['a','b','host','watcher']){
    const view=gameView(x.g,id,id==='host').uno;
    assert.equal(view.hands,undefined);assert.equal(view.drawPile,undefined);assert.equal(view.retired,undefined);assert.equal(view.forcedCard,undefined);
    assert.equal(view.hand.length,x.g.players.includes(id)?2:0);
    for(const other of x.g.players.filter(p=>p!==id))assert.ok(!JSON.stringify(view).includes(x.s.hands[other][0].id));
    assert.ok(!JSON.stringify(view).includes(x.s.drawPile[0].id));
  }
  assert.equal(unoView(x.g,'host').canDraw,false);
});

test('matching uses color, number or symbol; wilds are legal while normal unrelated cards are not',()=>{
  const x=table();assert.equal(unoCanPlay(x.s,c('blue','number',5)),true);assert.equal(unoCanPlay(x.s,c('red','number',3)),true);
  assert.equal(unoCanPlay(x.s,c('blue','number',3)),false);assert.equal(unoCanPlay(x.s,c(null,'draw10')),true);
  x.s.discard=[c('blue','skip')];assert.equal(unoCanPlay(x.s,c('yellow','skip')),true);assert.equal(unoCanPlay(x.s,c('yellow','reverse')),false);
});

test('turn, animation, round and version guards reject without modifying hands',()=>{
  const x=table(),card=c('red','number',2);x.s.hands.a=[card,c('green')];x.s.readyAt=5000;
  const action={round:1,version:0,type:'uno:play',cardId:card.id};const before=JSON.stringify(x.g);
  for(const [id,patch,time] of [['b',{},6000],['a',{round:0},6000],['a',{version:99},6000],['a',{},2000],['watcher',{},6000]])assert.ok(x.raw(id,{...action,...patch},false,time));
  assert.equal(JSON.stringify(x.g),before);assert.equal(x.raw('a',action,false,6000),null);assert.equal(x.s.current,'b');
});

test('without a match draw until playable, then only that newly drawn card can be played',()=>{
  const x=table();x.s.drawPile=[c('red','number',8),c('yellow','number',3),c('blue','number',9)];
  const playable=x.s.drawPile[0];assert.equal(x.act('a','uno:draw'),null);assert.equal(x.s.hands.a.length,5);assert.equal(x.s.forcedCard,playable.id);assert.equal(x.s.current,'a');
  assert.ok(x.act('a','uno:draw'));assert.ok(x.act('a','uno:play',{cardId:x.s.hands.a[0].id}));assert.equal(x.act('a','uno:play',{cardId:playable.id}),null);assert.equal(x.s.current,'b');
  x.s.hands.b=[c('red'),c('green')];assert.ok(x.act('b','uno:draw'),'Cannot draw instead of playing a match');
});

test('draw stacking follows the last card value rather than total debt and ignores color',()=>{
  const x=table();const plays=[c('red','draw2'),c('blue','draw4'),c(null,'draw6'),c(null,'draw10')];
  for(let i=0;i<4;i++)x.s.hands[x.g.players[i]]=[plays[i],c('green')];
  for(let i=0;i<4;i++)assert.equal(x.act(x.g.players[i],'uno:play',{cardId:plays[i].id,color:'red'}),null);
  assert.equal(x.s.drawDebt,22);assert.equal(x.s.stackMin,10);assert.equal(x.s.current,'a');
  x.s.hands.a.push(c('red','draw4'));assert.ok(x.act('a','uno:play',{cardId:x.s.hands.a.at(-1).id}));
  assert.equal(x.act('a','uno:draw'),null);assert.equal(x.s.hands.a.length,24);assert.equal(x.s.drawDebt,0);assert.equal(x.s.current,'b');
});

test('Skip, Reverse, Skip Everyone and two-player reverse follow turn order',()=>{
  for(const [kind,direction,turn] of [['skip',1,'c'],['reverse',-1,'d'],['skipAll',1,'a']]){
    const x=table(),card=c('red',kind);x.s.hands.a=[card,c('blue')];assert.equal(x.act('a','uno:play',{cardId:card.id}),null);assert.equal(x.s.direction,direction);assert.equal(x.s.current,turn);
  }
  const x=table(['a','b']),card=c('red','reverse');x.s.hands.a=[card,c('blue')];x.act('a','uno:play',{cardId:card.id});assert.equal(x.s.current,'a');
});

test('Wild Reverse +4 reverses a stack and with two players makes the player face their own +4',()=>{
  for(const players of [['a','b'],['a','b','c','d']]){
    const x=table(players),card=c(null,'reverse4');x.s.hands.a=[card,c('red','draw4'),c('blue')];
    x.act('a','uno:play',{cardId:card.id,color:'blue'});assert.equal(x.s.current,players.length===2?'a':'d');assert.equal(x.s.drawDebt,4);assert.equal(x.s.direction,-1);
    if(players.length===2){assert.equal(x.act('a','uno:play',{cardId:x.s.hands.a[0].id}),null);assert.equal(x.s.current,'b');assert.equal(x.s.drawDebt,8);}
  }
});

test('Discard All removes only the same color and does not trigger discarded action cards',()=>{
  const x=table(),card=c('red','discard');x.s.hands.a=[card,c('red','draw4'),c('red','skipAll'),c('blue'),c(null,'draw10')];
  x.act('a','uno:play',{cardId:card.id});assert.equal(x.s.hands.a.length,2);assert.equal(x.s.discard.at(-1).id,card.id);assert.equal(x.s.drawDebt,0);assert.equal(x.s.current,'b');assert.equal(x.s.motion.count,3);
  const y=table(),all=c('red','discard');y.s.hands.a=[all,c('red','number',7),c('red','draw4')];y.act('a','uno:play',{cardId:all.id});assert.equal(y.g.result,'a');assert.equal(y.g.phase,'finished');
});

test('7 swaps hands atomically with a chosen active opponent and reveals neither hand to spectators',()=>{
  const x=table(),card=c('red','number',7);x.s.hands.a=[card,c('red')];const before=x.s.hands.b.map(c=>c.id),own=x.s.hands.a[1].id;
  const snapshot=JSON.stringify(x.g);assert.ok(x.act('a','uno:play',{cardId:card.id,target:'a'}));assert.equal(JSON.stringify(x.g),snapshot);
  assert.equal(x.act('a','uno:play',{cardId:card.id,target:'b'}),null);assert.deepEqual(x.s.hands.a.map(c=>c.id),before);assert.equal(x.s.hands.b[0].id,own);assert.ok(x.s.unoWindow.targets.includes('b'));assert.equal(x.s.current,'b');
  assert.ok(!JSON.stringify(unoView(x.g,'host')).includes(own));
});

test('0 passes all active hands in either direction, skips eliminated seats, and clears old UNO calls',()=>{
  for(const direction of [1,-1]){
    const x=table();x.s.direction=direction;x.s.eliminated=['c'];x.s.hands.c=[];const card=c('red','number',0),left=c('yellow');x.s.hands.a=[card,left];x.s.called=['a'];
    const b=x.s.hands.b.map(c=>c.id),d=x.s.hands.d.map(c=>c.id);x.act('a','uno:play',{cardId:card.id});
    assert.equal(x.s.hands[direction===1?'b':'d'][0].id,left.id);assert.deepEqual(x.s.hands.a.map(c=>c.id),direction===1?d:b);assert.deepEqual(x.s.called,[]);assert.equal(x.s.hands.c.length,0);
  }
});

test('Roulette is answered by the victim, wilds do not match, all revealed cards are kept and the victim loses their turn',()=>{
  const x=table(),card=c(null,'roulette');x.s.hands.a=[card,c('red')];x.s.drawPile=[c('blue'),c(null,'draw10'),c('red')];
  x.act('a','uno:play',{cardId:card.id});assert.equal(x.s.pendingRoulette,'b');assert.equal(x.s.color,null);
  assert.ok(x.act('a','uno:roulette',{color:'blue'}));assert.ok(x.act('b','uno:play',{cardId:x.s.hands.b[0].id}));
  assert.equal(x.act('b','uno:roulette',{color:'blue'}),null);assert.equal(x.s.hands.b.length,5);assert.equal(x.s.color,'blue');assert.equal(x.s.current,'c');assert.equal(x.s.motion.revealed.length,3);
});

test('Mercy eliminates immediately at exactly 25, even if the 25th card is playable; last survivor wins',()=>{
  const x=table(['a','b']);x.s.hands.a=Array.from({length:24},()=>c('green','number',8));x.s.drawPile=[c('red')];
  x.act('a','uno:draw');assert.equal(x.g.phase,'finished');assert.equal(x.g.result,'b');assert.deepEqual(x.s.hands.a,[]);assert.equal(x.s.retired.length,25);
  const y=table();y.s.hands.b=Array.from({length:24},()=>c('red'));const roulette=c(null,'roulette');y.s.hands.a=[roulette,c('red')];y.s.drawPile=[c('blue'),c('red')];
  y.act('a','uno:play',{cardId:roulette.id});y.act('b','uno:roulette',{color:'blue'});assert.ok(y.s.eliminated.includes('b'));assert.equal(y.s.motion.count,1);assert.equal(y.s.current,'c');assert.equal(y.s.drawPile.length,1);
});

test('empty draw pile reshuffles discards and retired hands while preserving the top discard',()=>{
  const x=table(),top=x.s.discard[0],recycled=c('red'),retired=c('blue','number',4);x.s.drawPile=[];x.s.discard=[recycled,top];x.s.retired=[retired];
  x.act('a','uno:draw');assert.equal(x.s.discard.length,1);assert.equal(x.s.discard[0].id,top.id);assert.equal(x.s.retired.length,0);assert.ok(x.s.hands.a.some(card=>card.id===recycled.id));
});

test('UNO call and catch race is shared, immediate during animations, and closes when the next player acts',()=>{
  const x=table(),card=c('red','number',2);x.s.hands.a=[card,c('blue')];x.act('a','uno:play',{cardId:card.id});const windowId=x.s.unoWindow.id;
  assert.ok(x.act('watcher','uno:catch',{target:'a',windowId}));assert.equal(x.act('b','uno:catch',{target:'a',windowId}),null);assert.equal(x.s.hands.a.length,3);assert.ok(x.act('c','uno:catch',{target:'a',windowId}));
  const y=table(),play=c('red','number',2);y.s.hands.a=[play,c('blue')];y.act('a','uno:play',{cardId:play.id});const w=y.s.unoWindow.id;
  assert.equal(y.raw('a',{type:'uno:call',round:1,version:-5},false,y.s.readyAt-500),null);assert.ok(y.act('b','uno:catch',{target:'a',windowId:w}));
  const z=table(),start=c('red','number',2);z.s.hands.a=[start,c('blue')];z.s.hands.b=[c('red','number',9),c('green')];z.act('a','uno:play',{cardId:start.id});const old=z.s.unoWindow.id;
  z.act('b','uno:play',{cardId:z.s.hands.b[0].id});assert.ok(z.act('c','uno:catch',{target:'a',windowId:old}));assert.equal(z.s.hands.a.length,1);
});

test('playing a final card wins immediately including 0/7 and all wilds; repeated packets cannot score or play twice',()=>{
  for(const card of [c('red','number',0),c('red','number',7),c(null,'draw10'),c(null,'roulette')]){
    const x=table();x.s.hands.a=[card];const packet={type:'uno:play',round:1,version:0,cardId:card.id,color:'blue'};
    assert.equal(x.raw('a',packet,false,1000),null);assert.equal(x.g.result,'a');assert.equal(x.g.phase,'finished');assert.equal(x.s.unoWindow,null);assert.ok(x.raw('a',packet,false,2000));
  }
});

test('identity reclaim and party deletion preserve the remaining round and private hands',()=>{
  const x=table(),ids=x.s.hands.a.map(c=>c.id);const room={members:{a:{name:'A'},newA:{name:'A'}},minigames:[x.g]};
  transferOwnership(room,'newA',['a']);assert.equal(x.s.current,'newA');assert.deepEqual(x.s.hands.newA.map(c=>c.id),ids);assert.equal(x.s.hands.a,undefined);
  removeUnoPlayer(x.g,'newA');assert.equal(x.g.phase,'open');assert.equal(x.s.current,'b');assert.equal(x.s.retired.length,2);assert.ok(!x.g.players.includes('newA'));
  const untouched=x.s.hands.b.map(c=>c.id);removePartyMember({members:{b:{name:'B'}},characters:[],tokens:[],scenes:[],messages:[],minigames:[x.g]},'b');assert.equal(x.s.current,'c');assert.equal(x.g.phase,'open');assert.equal(x.s.retired.length,4);
  assert.ok(untouched.every(id=>x.s.retired.some(c=>c.id===id)));
});

test('reset protects the next hand from stale packets and DM may play with their own private hand',()=>{
  const x=table(['host','a']);assert.equal(x.act('host','uno:reset'),null);assert.equal(x.g.phase,'waiting');assert.ok(x.raw('a',{type:'uno:call',round:0},false));
  assert.equal(x.act('host','uno:start',{players:['host','a']}),null);assert.equal(gameView(x.g,'host',true).uno.hand.length,7);assert.equal(gameView(x.g,'watcher',false).uno.hand.length,0);
  const selected=x.g.uno.current,card=x.g.uno.hands[selected].find(c=>unoCanPlay(x.g.uno,c));if(card)assert.equal(unoAction(x.g,selected,selected==='host',{type:'uno:play',round:x.g.round,version:x.g.uno.version,cardId:card.id,color:'red',target:selected==='host'?'a':'host'},rng(2),x.g.uno.readyAt+1),null);
});

test('120 seeded full games conserve every card, respect mercy limits and finish without invalid-state loops',()=>{
  for(let seed=1;seed<=120;seed++){
    const random=rng(seed),g=newGame(`uno-${seed}`,'unomercy'),players=Array.from({length:2+seed%7},(_,i)=>`p${i}`);let now=1000;
    assert.equal(unoAction(g,'host',true,{type:'uno:start',round:0,version:0,players},random,now),null);
    for(let moves=0;moves<2500&&g.phase==='open';moves++){
      const s=g.uno;now=Math.max(now+1,s.readyAt+1);const id=s.current,view=unoView(g,id);let action;
      if(s.pendingRoulette)action={type:'uno:roulette',color:['red','yellow','green','blue'][random(4)]};
      else if(view.playable.length){const cardId=view.playable[random(view.playable.length)],card=s.hands[id].find(c=>c.id===cardId);action={type:'uno:play',cardId:card.id,color:['red','yellow','green','blue'][random(4)],target:players.filter(p=>p!==id&&!s.eliminated.includes(p))[0],uno:true};}
      else action={type:'uno:draw'};
      assert.equal(unoAction(g,id,false,{...action,round:g.round,version:s.version},random,now),null,`seed ${seed}, move ${moves}`);
      const all=[...s.drawPile,...s.discard,...s.retired,...Object.values(s.hands).flat()];assert.equal(all.length,168*s.packs);assert.equal(new Set(all.map(c=>c.id)).size,all.length);
      for(const p of players)assert.ok(s.eliminated.includes(p)?s.hands[p].length===0:s.hands[p].length<25);
    }
    assert.equal(g.phase,'finished',`seed ${seed} did not finish`);assert.ok(players.includes(g.result));
  }
});
