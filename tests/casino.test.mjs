import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, gameView, gameAction, declareGame } from '../dist-server/minigames.js';
import { casinoAction, tickCasino, cancelCasino, rouletteReturn, rouletteOrder, rouletteColor, handValue, ROULETTE_SPIN_MS } from '../dist-server/casino.js';
import { removePartyMember, transferOwnership } from '../dist-server/members.js';

const card = (rank, suit=0) => ({rank,suit});
function setup(kind='roulette', count=4) {
  const game=newGame('casino',kind), room={members:{dm:{name:'DM',dm:true}},characters:[]};
  for(let i=0;i<5;i++) {const id=`p${i}`;room.members[id]={name:id};room.characters.push({id:`c${i}`,ownerId:id,revision:1,build:{name:`Hero ${i}`},sheet:{name:`Hero ${i}`},currency:{cp:7,sp:3,ep:2,gp:100,pp:1}});}
  let seq=0,clock=1000;
  const tick=now=>{clock=Math.max(clock,now);return tickCasino(game,room,clock);};
  const act=(id,type,extra={},now)=>{
    if(now!==undefined)clock=now;
    else if(game.casino.cardMotion && !game.casino.cardMotion.complete && game.casino.status!=='dealing')tick(game.casino.cardMotion.endsAt);
    return casinoAction(game,room,id,id==='dm',{type,requestId:`request-${++seq}`,round:game.casino.round,turnVersion:game.casino.turnVersion,...extra},n=>n-1,clock);
  };
  for(let i=0;i<count;i++) assert.equal(act(`p${i}`,'casino:seat',{seat:i,characterId:`c${i}`}),null);
  assert.equal(act('dm','casino:open'),null);
  return {game,room,act,t:game.casino,tick};
}
function blackjack(count=1, wager=10) {
  const x=setup('blackjack',count);
  for(let i=0;i<count;i++) assert.equal(x.act(`p${i}`,'casino:bet',{amount:wager}),null);
  assert.equal(x.act('dm','casino:deal'),null);
  // Rig already-dealt cards to exercise rule edges without depending on shuffle.
  x.t.status='players';x.t.turn=0;x.t.hand=0;delete x.t.cardMotion;
  x.t.dealer=[card(10),card(7)];
  for(let i=0;i<count;i++) x.t.seats[i].hands=[{cards:[card(10),card(8)],bet:wager,done:false}];
  return x;
}
function playDealer(x) {
  const error=x.act('dm','casino:dealer');if(error)return error;
  for(let i=0;i<30 && x.t.status==='revealing';i++)x.tick(x.t.dealerNextAt);
  assert.equal(x.t.status,'settled');return null;
}

test('four seats are exclusive, owned-character only, and never occupied by the dealer',()=>{
  const {act,t,game}=setup();
  assert.equal(t.seats.filter(Boolean).length,4);
  assert.ok(act('p4','casino:seat',{seat:0,characterId:'c4'}));
  assert.ok(act('p0','casino:seat',{seat:1,characterId:'c0'}));
  assert.ok(act('dm','casino:seat',{seat:0,characterId:'c0'}));
  assert.ok(act('p0','casino:spin'));
  assert.ok(gameAction(game,'dm',true,{type:'start'},()=>0));
  assert.ok(declareGame(game,['p0']));
  assert.equal(act('p0','casino:leave'),null);
  assert.ok(act('p4','casino:seat',{seat:0,characterId:'c1'}));
  assert.equal(act('p4','casino:seat',{seat:0,characterId:'c4'}),null);
});

test('gold wagers debit the actual character, reject overdrafts and replay safely',()=>{
  const {act,room,t}=setup();const c=room.characters[0];
  for(const amount of [0,-1,0.5,'10',NaN,Infinity,101]) assert.ok(act('p0','casino:bet',{key:'red',amount}));
  assert.ok(act('p0','casino:bet',{key:'n:37',amount:10}));
  assert.equal(c.currency.gp,100);
  assert.equal(act('p0','casino:bet',{key:'red',amount:30,requestId:'same-request-1'}),null);
  assert.equal(c.currency.gp,70);assert.equal(c.revision,2);
  assert.equal(act('p0','casino:bet',{key:'red',amount:30,requestId:'same-request-1'}),null);
  assert.equal(c.currency.gp,70);assert.equal(t.seats[0].escrow,30);
  assert.deepEqual({...c.currency,gp:100},{cp:7,sp:3,ep:2,gp:100,pp:1});
  assert.equal(act('p0','casino:clear'),null);assert.equal(c.currency.gp,100);
  assert.equal(act('p0','casino:clear'),null);assert.equal(c.currency.gp,100);
});

test('every roulette number uses standard colors, zero loses outside bets, and payouts include stake',()=>{
  assert.equal(new Set(rouletteOrder).size,37);
  assert.equal(rouletteOrder.filter(n=>rouletteColor(n)==='red').length,18);
  assert.equal(rouletteOrder.filter(n=>rouletteColor(n)==='black').length,18);
  for(let n=0;n<=36;n++) {
    assert.equal(rouletteReturn(`n:${n}`,n),36);
    assert.equal(rouletteReturn(`n:${(n+1)%37}`,n),0);
    for(const key of ['red','black','even','odd','low','high','d:1','d:2','d:3','c:1','c:2','c:3']) if(n===0) assert.equal(rouletteReturn(key,n),0);
    if(n>0) {
      assert.equal(rouletteReturn(rouletteColor(n),n),2);
      assert.equal(rouletteReturn(n%2?'odd':'even',n),2);
      assert.equal(rouletteReturn(n<=18?'low':'high',n),2);
      assert.equal(rouletteReturn(`d:${Math.ceil(n/12)}`,n),3);
      assert.equal(rouletteReturn(`c:${(n-1)%3+1}`,n),3);
    }
  }
});

test('dealer locks all four wagers and settles one shared result exactly once after the animation',()=>{
  const {game,room,act,t}=setup();
  const keys=['n:36','red','even','black'];
  for(let i=0;i<4;i++) assert.equal(act(`p${i}`,'casino:bet',{key:keys[i],amount:10}),null);
  assert.equal(act('dm','casino:spin'),null);assert.equal(t.spin.number,36);
  assert.ok(act('dm','casino:spin'));assert.ok(act('p0','casino:clear'));assert.ok(act('p0','casino:leave'));
  assert.ok(act('p1','casino:bet',{key:'red',amount:1}));
  assert.equal(t.spin.endsAt-t.spin.startedAt,ROULETTE_SPIN_MS);
  assert.equal(tickCasino(game,room,t.spin.endsAt-1),false);
  assert.equal(tickCasino(game,room,t.spin.endsAt),true);
  assert.deepEqual(room.characters.slice(0,4).map(c=>c.currency.gp),[450,110,110,90]);
  assert.deepEqual(t.seats.map(s=>s.escrow),[0,0,0,0]);
  assert.equal(tickCasino(game,room,t.spin.endsAt+2000),false);
  assert.deepEqual(t.history,[36]);
  assert.equal(act('dm','casino:open'),null);
  assert.ok(act('p0','casino:bet',{key:'red',amount:10,round:1}));
});

test('persisted roulette deadlines settle after restart without any client',()=>{
  const x=setup();x.act('p0','casino:bet',{key:'black',amount:10});x.act('dm','casino:spin');
  const saved=JSON.parse(JSON.stringify({game:x.game,room:x.room}));
  assert.equal(tickCasino(saved.game,saved.room,saved.game.casino.spin.endsAt+2000),true);
  assert.equal(saved.room.characters[0].currency.gp,90);
  assert.equal(tickCasino(saved.game,saved.room,saved.game.casino.spin.endsAt+3000),false);
});

test('dealer cancellation returns escrow including split/double bets only once',()=>{
  const {game,room,act,t}=blackjack();
  t.seats[0].hands[0].cards=[card(5),card(6)];t.shoe=[card(10)];
  assert.equal(act('p0','casino:double'),null);assert.equal(room.characters[0].currency.gp,80);
  assert.equal(act('dm','casino:cancel'),null);assert.equal(room.characters[0].currency.gp,100);
  cancelCasino(game,room.characters);assert.equal(room.characters[0].currency.gp,100);
  assert.equal(t.status,'settled');
});

test('hidden blackjack cards and the entire shoe stay off every client including DM',()=>{
  const {game,t}=blackjack();
  for(const dm of [false,true]) {
    const view=gameView(game,dm?'dm':'p0',dm).casino;
    assert.equal(view.shoe,undefined);assert.equal(view.seen,undefined);
    assert.deepEqual(view.dealer,[card(10),null]);
  }
  t.status='dealer';assert.deepEqual(gameView(game,'p0',false).casino.dealer,[card(10),null]);
  t.status='revealing';assert.deepEqual(gameView(game,'p0',false).casino.dealer,[card(10),card(7)]);
});

test('aces are flexible, dealer stands on soft 17 and ties return the original bet',()=>{
  assert.deepEqual(handValue([card(1),card(1),card(9)]),{total:21,soft:true});
  assert.deepEqual(handValue([card(1),card(1),card(10)]),{total:12,soft:false});
  const x=blackjack(),{act,t,room}=x;
  t.dealer=[card(1),card(6)];t.seats[0].hands[0].cards=[card(10),card(7)];t.shoe=[card(13)];
  assert.equal(act('p0','casino:stand'),null);assert.equal(t.status,'dealer');
  assert.equal(playDealer(x),null);
  assert.equal(t.dealer.length,2);assert.equal(room.characters[0].currency.gp,100);
  assert.equal(t.seats[0].hands[0].result,'Push');
});

test('natural blackjack pays 3:2 directly to GP and SP; a dealer natural pushes only naturals',()=>{
  for(const dealerNatural of [false,true]) {
    const x=blackjack(2,11),{act,t,room}=x;
    t.dealer=dealerNatural?[card(1),card(10)]:[card(10),card(7)];
    t.seats[0].hands[0].cards=[card(1),card(13)];
    t.seats[1].hands[0].cards=[card(10),card(9)];
    act('p0','casino:stand');act('p1','casino:stand');
    assert.equal(playDealer(x),null);
    assert.equal(room.characters[0].currency.gp,dealerNatural?100:116);
    assert.equal(room.characters[0].currency.sp,dealerNatural?3:8);
    assert.equal(room.characters[1].currency.gp,dealerNatural?89:111);
    assert.ok(act('dm','casino:dealer'),'cannot pay again');
  }
});

test('player turns, stale actions, double deductions and bust payouts are enforced by the server',()=>{
  const x=blackjack(2),{act,t,room}=x;
  assert.ok(act('p1','casino:hit'));assert.ok(act('dm','casino:hit'));
  const previous=t.turnVersion;t.shoe=[card(2),card(9)];
  assert.equal(act('p0','casino:hit'),null);
  assert.ok(act('p0','casino:hit',{turnVersion:previous}));
  assert.equal(t.turn,1,'first player busted');
  t.seats[1].hands[0].cards=[card(5),card(6)];
  assert.equal(act('p1','casino:double'),null);
  assert.equal(t.seats[1].wager,20);assert.equal(room.characters[1].currency.gp,80);
  assert.equal(playDealer(x),null);
  assert.equal(room.characters[0].currency.gp,90);assert.equal(room.characters[1].currency.gp,80);
});

test('split aces get one card each and a split 21 does not receive natural blackjack payout',()=>{
  const x=blackjack(),{act,t,room}=x;
  t.seats[0].hands[0].cards=[card(1),card(1)];t.shoe=[card(10),card(10)];
  assert.equal(act('p0','casino:split'),null);
  assert.equal(t.seats[0].hands.length,2);
  assert.ok(t.seats[0].hands.every(h=>h.done && h.cards.length===2));
  assert.equal(t.status,'dealer');assert.equal(playDealer(x),null);
  assert.equal(room.characters[0].currency.gp,120);
  assert.deepEqual(t.seats[0].hands.map(h=>h.payout),[20,20]);
});

test('dealer can stand for a disconnected player but players cannot act as dealer',()=>{
  const x=blackjack(),{act,t}=x;
  assert.ok(act('p0','casino:force-stand'));assert.ok(act('p0','casino:dealer'));
  assert.equal(act('dm','casino:force-stand'),null);assert.equal(t.status,'dealer');
  assert.equal(playDealer(x),null);
});

test('dealing conserves a six-deck shoe and each card appears six times',()=>{
  const x=setup('blackjack');
  for(let i=0;i<4;i++)x.act(`p${i}`,'casino:bet',{amount:10});
  x.act('dm','casino:deal');
  // This deterministic shuffle has no dealer natural, so the shoe is still live.
  const cards=[...x.t.shoe,...x.t.dealer,...x.t.seats.flatMap(s=>s.hands.flatMap(h=>h.cards))];
  assert.equal(cards.length,312);
  for(let suit=0;suit<4;suit++)for(let rank=1;rank<=13;rank++)assert.equal(cards.filter(c=>c.rank===rank&&c.suit===suit).length,6);
});

test('splitting is capped at four hands and rejected splits or doubles never debit gold',()=>{
  const {act,t,room}=blackjack();
  t.seats[0].hands[0].cards=[card(8),card(8)];t.shoe=Array.from({length:10},()=>card(8));
  for(let i=0;i<3;i++)assert.equal(act('p0','casino:split'),null);
  assert.equal(t.seats[0].hands.length,4);assert.equal(room.characters[0].currency.gp,60);
  assert.ok(act('p0','casino:split'));assert.equal(room.characters[0].currency.gp,60);
  t.seats[0].hands[0].cards.push(card(2));
  assert.ok(act('p0','casino:double'));assert.equal(room.characters[0].currency.gp,60);
});

test('deleting a party member refunds other seated players and preserves their seats',()=>{
  const {game,room,act,t}=setup();room.minigames=[game];room.tokens=[];room.scenes=[];room.messages=[];
  act('p0','casino:bet',{key:'red',amount:10});act('p1','casino:bet',{key:'black',amount:20});
  removePartyMember(room,'p0');
  assert.equal(room.characters.some(c=>c.id==='c0'),false);
  assert.equal(room.characters.find(c=>c.id==='c1').currency.gp,100);
  assert.equal(t.status,'settled');assert.equal(t.seats[0],null);assert.equal(t.seats[1].playerId,'p1');
});

test('reclaimed player identities keep their existing casino seat and wallet authority',()=>{
  const {game,room,t}=setup();room.minigames=[game];
  room.members.newPlayer={name:'Reclaimed'};
  transferOwnership(room,'newPlayer',['p0']);
  assert.equal(t.seats[0].playerId,'newPlayer');assert.equal(room.characters[0].ownerId,'newPlayer');
  assert.ok(!game.players.includes('p0'));
  const action={type:'casino:bet',requestId:'reclaimed-bet',round:t.round,key:'red',amount:10};
  assert.ok(casinoAction(game,room,'p0',false,action,()=>0));
  assert.equal(casinoAction(game,room,'newPlayer',false,action,()=>0),null);
  assert.equal(room.characters[0].currency.gp,90);
});

test('opening deal has an ordered shared timeline and blocks play until all four seats receive cards',()=>{
  const x=setup('blackjack');
  for(let i=0;i<4;i++)x.act(`p${i}`,'casino:bet',{amount:10});
  x.act('dm','casino:deal');
  assert.equal(x.t.status,'dealing');
  const motion=x.t.cardMotion;
  assert.equal(motion.cards.length,10);
  assert.deepEqual(motion.cards.map(c=>c.at),Array.from({length:10},(_,i)=>i*180));
  assert.equal(motion.cards.find(c=>c.seat===-1 && c.index===1).flipAt,undefined);
  for(const id of ['p0','dm'])assert.equal(gameView(x.game,id,id==='dm').casino.dealer[1],null);
  assert.ok(x.act('p0','casino:hit',{},motion.startedAt+1));
  assert.equal(x.tick(motion.endsAt-1),false);assert.equal(x.t.status,'dealing');
  assert.equal(x.tick(motion.endsAt),true);assert.equal(x.t.status,'players');
  assert.equal(x.t.seats[0].hands[0].cards.length,2);
});

test('dealer reveals the hole, draws one at a time, and pays only after the final reveal',()=>{
  const x=blackjack();
  x.t.dealer=[card(10),card(2)];x.t.shoe=[card(3),card(2)];
  x.act('p0','casino:stand');
  assert.equal(gameView(x.game,'p0',false).casino.dealer[1],null);
  assert.equal(x.act('dm','casino:dealer'),null);
  assert.equal(x.t.status,'revealing');assert.equal(x.t.dealer.length,2);
  assert.equal(x.room.characters[0].currency.gp,90);
  const holeEnds=x.t.cardMotion.endsAt;
  x.tick(holeEnds);assert.equal(x.t.dealer.length,2);assert.equal(x.t.status,'revealing');
  x.tick(x.t.dealerNextAt);assert.equal(x.t.dealer.length,3);assert.equal(handValue(x.t.dealer).total,14);
  assert.equal(x.t.seats[0].hands[0].result,undefined);
  x.tick(x.t.dealerNextAt);assert.equal(x.t.dealer.length,4);assert.equal(handValue(x.t.dealer).total,17);
  assert.equal(x.room.characters[0].currency.gp,90);
  const finish=x.t.dealerNextAt;
  x.tick(finish-1);assert.equal(x.room.characters[0].currency.gp,90);
  assert.equal(x.tick(finish),true);assert.equal(x.t.status,'settled');
  assert.equal(x.room.characters[0].currency.gp,110);assert.equal(x.t.seats[0].hands[0].result,'Win');
  assert.equal(x.tick(finish+10000),false);assert.equal(x.room.characters[0].currency.gp,110);
});

test('draw animations reject fast repeat actions and reveal cancellation refunds exactly once',()=>{
  const x=blackjack();x.t.seats[0].hands[0].cards=[card(3),card(4)];x.t.shoe=[card(2),card(2)];
  assert.equal(x.act('p0','casino:hit'),null);
  const motion=x.t.cardMotion;
  const direct=(type,id='p0')=>casinoAction(x.game,x.room,id,id==='dm',{type,requestId:`during-${type}`,round:x.t.round,turnVersion:x.t.turnVersion},()=>0,motion.startedAt+1);
  assert.ok(direct('casino:hit'));assert.ok(direct('casino:stand'));assert.ok(direct('casino:force-stand','dm'));
  assert.equal(x.t.seats[0].hands[0].cards.length,3);
  x.tick(motion.endsAt);x.act('p0','casino:stand');x.act('dm','casino:dealer');
  const snapshot=JSON.parse(JSON.stringify({game:x.game,room:x.room}));
  assert.equal(snapshot.game.casino.status,'revealing');
  const deadline=snapshot.game.casino.dealerNextAt;
  tickCasino(snapshot.game,snapshot.room,deadline);assert.equal(snapshot.game.casino.status,'settled');
  assert.equal(x.act('dm','casino:cancel'),null);assert.equal(x.room.characters[0].currency.gp,100);
  x.tick(deadline+10000);assert.equal(x.room.characters[0].currency.gp,100);
});
