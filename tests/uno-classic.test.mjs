import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createUnoDeck,newUno,unoAction,unoView,unoCanPlay} from '../dist-server/uno-classic.js';
import {newGame,gameView,gameAction} from '../dist-server/minigames.js';
import {removePartyMember} from '../dist-server/members.js';
let serial=0;
const c=(color='red',kind='number',number=5)=>({id:`classic-${++serial}`,color,kind,...(kind==='number'?{number}:{})});
const rng=seed=>max=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%max;};
function table(players=['a','b','c','d']){
  const g=newGame('classic','unoclassic'),s=g.uno;g.players=[...players];g.phase='open';g.round=1;
  Object.assign(s,{stage:'playing',hands:Object.fromEntries(players.map(id=>[id,[c('green','number',2),c('blue','number',8)]])),current:players[0],dealer:players.at(-1),color:'red',discard:[c('red')],drawPile:Array.from({length:100},()=>c('yellow','number',3))});
  let clock=1000;const random=rng(25);const act=(id,type,extra={},dm=id==='host')=>{clock=Math.max(clock,s.readyAt+1);return unoAction(g,id,dm,{type,round:g.round,version:g.uno.version,...extra},random,clock++);};return{g,s,act};
}

test('the deck has 112 unique cards with four each of Wild, +4 and +6',()=>{
  const cards=createUnoDeck(1);assert.equal(cards.length,112);assert.equal(new Set(cards.map(c=>c.id)).size,112);
  for(const color of ['red','yellow','green','blue']){
    for(let number=0;number<10;number++)assert.equal(cards.filter(c=>c.color===color&&c.kind==='number'&&c.number===number).length,number===0?1:2);
    for(const kind of ['draw2','skip','reverse'])assert.equal(cards.filter(c=>c.color===color&&c.kind===kind).length,2);
  }
  for (const kind of ['wild', 'wild4', 'wild6']) {
    const matching = cards.filter(card => card.kind === kind);
    assert.equal(matching.length, 4);
    assert.ok(matching.every(card => card.color === null));
  }
  assert.ok(!cards.some(c=>['draw4','draw6','draw10','roulette','discard','skipAll','reverse4'].includes(c.kind)));
});

test('classic lobby uses its own variant, deals 7, supports 7–10 on one deck and preserves the variant on reset',()=>{
  for(const count of [2,4,5,7,10,11]){
    const g=newGame('normal','unoclassic'),players=Array.from({length:count},(_,i)=>`p${i}`);
    assert.equal(gameAction(g,'host',true,{type:'uno:start',round:0,version:0,players,variant:'mercy'},rng(count)),null);
    assert.equal(g.uno.variant,'classic');assert.equal(g.uno.packs,Math.ceil(count/10));assert.ok(players.every(id=>g.uno.hands[id].length===7));
    assert.equal([...g.uno.drawPile,...g.uno.discard,...Object.values(g.uno.hands).flat()].length,112*g.uno.packs);
    assert.equal(gameAction(g,'host',true,{type:'uno:reset',round:g.round,version:g.uno.version}),null);assert.equal(g.uno.variant,'classic');
  }
});

test('opening actions resolve correctly; a starting Wild +4 or +6 is returned and a plain Wild asks the first player for color',()=>{
  const seen=new Set();
  for(let seed=1;seed<=140;seed++){
    const g=newGame('classic','unoclassic'),players=['a','b','c','d'];unoAction(g,'host',true,{type:'uno:start',round:0,version:0,players},rng(seed),1000);
    const s=g.uno,top=s.discard.at(-1),left=players[(players.indexOf(s.dealer)+1)%4];seen.add(top.kind);assert.ok(!['wild4', 'wild6'].includes(top.kind));
    if(top.kind==='reverse'){assert.equal(s.direction,-1);assert.equal(s.current,s.dealer);}
    else if(top.kind==='skip')assert.equal(s.current,players[(players.indexOf(left)+1)%4]);
    else assert.equal(s.current,left);
    if(top.kind==='draw2')assert.equal(s.drawDebt,2);
    if(top.kind==='wild'){
      assert.equal(s.pendingColor,left);assert.deepEqual(unoView(g,left).playable,[]);assert.equal(unoView(g,left).canDraw,false);
      const packet={type:'uno:color',color:'blue',round:1,version:s.version};assert.ok(unoAction(g,'host',true,packet,rng(1),s.readyAt+1));
      assert.equal(unoAction(g,left,false,packet,rng(1),s.readyAt+1),null);assert.equal(s.color,'blue');assert.equal(s.pendingColor,null);assert.equal(s.current,left);
    }
  }
  for(const kind of ['number','skip','reverse','draw2','wild'])assert.ok(seen.has(kind),`opening ${kind} covered`);
});

test('0 rotates every hand in the direction of play and 7 swaps with exactly the selected opponent',()=>{
  for(const direction of [1,-1]){
    const x=table(),zero=c('red','number',0),own=c('yellow');x.s.hands.a=[zero,own];x.s.direction=direction;
    const others=Object.fromEntries(Object.entries(x.s.hands).map(([id,hand])=>[id,hand.map(c=>c.id)]));
    assert.equal(x.act('a','uno:play',{cardId:zero.id}),null);assert.equal(x.s.hands[direction===1?'b':'d'][0].id,own.id);assert.deepEqual(x.s.hands.a.map(c=>c.id),others[direction===1?'d':'b']);
  }
  const x=table(),seven=c('red','number',7),keep=c('green');x.s.hands.a=[seven,keep];const other=x.s.hands.c.map(c=>c.id),untouched=x.s.hands.b.map(c=>c.id);
  assert.ok(x.act('a','uno:play',{cardId:seven.id,target:'a'}));assert.equal(x.act('a','uno:play',{cardId:seven.id,target:'c'}),null);
  assert.deepEqual(x.s.hands.a.map(c=>c.id),other);assert.equal(x.s.hands.c[0].id,keep.id);assert.deepEqual(x.s.hands.b.map(c=>c.id),untouched);assert.equal(x.s.current,'b');
});

test('requested ascending stacking allows +2 to +4 and repeated +4, refuses +4 to +2, and totals every card',()=>{
  const x=table(),cards=[c('red','draw2'),c(null,'wild4'),c(null,'wild4'),c('yellow','draw2')];
  for(let i=0;i<4;i++)x.s.hands[x.g.players[i]]=[cards[i],c('red','number',9)];
  assert.equal(x.act('a','uno:play',{cardId:cards[0].id}),null);
  assert.equal(x.act('b','uno:play',{cardId:cards[1].id,color:'green'}),null,'+4 may stack over +2 even while holding the active color');
  assert.equal(x.act('c','uno:play',{cardId:cards[2].id,color:'blue'}),null);assert.equal(x.s.drawDebt,10);assert.equal(x.s.stackMin,4);
  assert.ok(x.act('d','uno:play',{cardId:cards[3].id}));assert.deepEqual(unoView(x.g,'d').playable,[]);
  assert.equal(x.act('d','uno:draw'),null);assert.equal(x.s.hands.d.length,12);assert.equal(x.s.current,'a');assert.equal(x.s.drawDebt,0);
});

test('Wild +6 stacks directly over +2 and can follow +4 or +6', () => {
  for (const stackMin of [2, 4, 6]) {
    const { g, s, act } = table();
    const plusTwo = c('red', 'draw2');
    const plusFour = c(null, 'wild4');
    const plusSix = c(null, 'wild6');
    s.drawDebt = stackMin;
    s.stackMin = stackMin;
    s.hands.a = [plusTwo, plusFour, plusSix, c('red')];

    if (stackMin === 6) {
      assert.deepEqual(unoView(g, 'a').playable, [plusSix.id]);
      assert.ok(act('a', 'uno:play', { cardId: plusTwo.id }));
      assert.ok(act('a', 'uno:play', { cardId: plusFour.id, color: 'green' }));
    }
    assert.equal(act('a', 'uno:play', { cardId: plusSix.id, color: 'blue' }), null);
    assert.equal(s.color, 'blue');
    assert.equal(s.drawDebt, stackMin + 6);
    assert.equal(s.stackMin, 6);
    assert.equal(act('b', 'uno:draw'), null);
    assert.equal(s.hands.b.length, 2 + stackMin + 6);
    assert.equal(s.current, 'c');
  }
});

test('+2 can stack over +2 irrespective of color while plain Wild and non-draw cards cannot cancel the debt',()=>{
  const x=table();x.s.drawDebt=2;x.s.stackMin=2;x.s.hands.a=[c('blue','draw2'),c(null,'wild'),c('red','reverse')];
  for(const card of x.s.hands.a.slice(1))assert.ok(x.act('a','uno:play',{cardId:card.id,color:'red'}));
  assert.equal(x.act('a','uno:play',{cardId:x.s.hands.a[0].id}),null);assert.equal(x.s.drawDebt,4);
});

test('outside a stack Wild +4 and +6 require no active-color cards', () => {
  for (const [kind, penalty] of [['wild4', 4], ['wild6', 6]]) {
    const { g, s, act } = table();
    const wildDraw = c(null, kind);
    const plainWild = c(null, 'wild');
    s.hands.a = [wildDraw, c('red', 'number', 8), plainWild];

    assert.ok(act('a', 'uno:play', { cardId: wildDraw.id, color: 'green' }));
    assert.deepEqual(unoView(g, 'a').playable, [s.hands.a[1].id, plainWild.id]);
    s.hands.a.splice(1, 1);
    assert.ok(act('a', 'uno:play', { cardId: wildDraw.id }));
    assert.equal(act('a', 'uno:play', { cardId: wildDraw.id, color: 'yellow' }), null);
    assert.equal(s.color, 'yellow');
    assert.equal(s.drawDebt, penalty);
  }
});

test('normal draw is exactly one card, permits a voluntary draw, and allows only the drawn card or Pass turn afterward',()=>{
  const x=table(),old=c('red'),drawn=c('red','number',4);x.s.hands.a=[old,c('blue')];x.s.drawPile=[c('yellow'),drawn];
  assert.equal(unoView(x.g,'a').canDraw,true);assert.equal(x.act('a','uno:draw'),null);assert.equal(x.s.hands.a.length,3);assert.equal(x.s.drawPile.length,1);assert.equal(x.s.current,'a');assert.equal(x.s.forcedCard,drawn.id);assert.equal(unoView(x.g,'a').canPass,true);
  assert.ok(x.act('a','uno:play',{cardId:old.id}));assert.ok(x.act('a','uno:draw'));assert.equal(x.act('a','uno:pass'),null);assert.equal(x.s.current,'b');assert.equal(x.s.forcedCard,null);
  const y=table();y.s.drawPile=[c('green','number',8),c('red','number',9)];y.act('a','uno:draw');const card=y.s.hands.a.at(-1);assert.equal(y.act('a','uno:play',{cardId:card.id}),null);assert.equal(y.s.current,'b');
});

test('drawing a nonmatching card ends the turn immediately and passing without drawing is rejected',()=>{
  const x=table();assert.ok(x.act('a','uno:pass'));x.s.drawPile=[c('green','number',8)];assert.equal(x.act('a','uno:draw'),null);assert.equal(x.s.hands.a.length,3);assert.equal(x.s.current,'b');assert.equal(x.s.forcedCard,null);
});

test('classic has no 25-card knockout and can absorb large stacked penalties',()=>{
  const x=table(['a','b']);x.s.hands.a=Array.from({length:24},()=>c('green','number',8));x.s.drawPile=[c('blue','number',8)];x.act('a','uno:draw');assert.equal(x.s.hands.a.length,25);assert.equal(x.g.phase,'open');assert.deepEqual(x.s.eliminated,[]);
  const y=table();y.s.drawDebt=36;y.s.stackMin=4;y.act('a','uno:draw');assert.equal(y.s.hands.a.length,38);assert.deepEqual(y.s.eliminated,[]);assert.equal(y.s.current,'b');
});

test('classic keeps private hands, UNO catches, party removal and replay-packet guards',()=>{
  const x=table(),card=c('red','number',8);x.s.hands.a=[card,c('blue')];x.act('a','uno:play',{cardId:card.id});const windowId=x.s.unoWindow.id;
  assert.equal(x.act('b','uno:catch',{target:'a',windowId}),null);assert.equal(x.s.hands.a.length,3);assert.ok(x.act('c','uno:catch',{target:'a',windowId}));
  assert.equal(gameView(x.g,'host',true).uno.hand.length,0);assert.equal(gameView(x.g,'host',true).uno.hands,undefined);
  removePartyMember({members:{b:{name:'B'}},characters:[],tokens:[],scenes:[],messages:[],minigames:[x.g]},'b');assert.equal(x.s.current,'c');assert.equal(x.g.phase,'open');assert.equal(x.s.variant,'classic');
});

test('80 seeded classic games conserve their 112-card decks and finish with no Mercy-only behavior',()=>{
  for(let seed=1;seed<=80;seed++){
    const random=rng(seed),g=newGame('classic','unoclassic'),players=Array.from({length:2+seed%7},(_,i)=>`p${i}`);let now=1000;
    assert.equal(unoAction(g,'host',true,{type:'uno:start',round:0,version:0,players},random,now),null);
    for(let move=0;move<6000&&g.phase==='open';move++){
      const s=g.uno,id=s.current,v=unoView(g,id);now=Math.max(now+1,s.readyAt+1);let action;
      if(s.pendingColor)action={type:'uno:color',color:'red'};
      else if(v.canPass&&random(2))action={type:'uno:pass'};
      else if(v.playable.length&&(!s.drawDebt||random(3))){const cardId=v.playable[random(v.playable.length)];action={type:'uno:play',cardId,color:['red','yellow','green','blue'][random(4)],target:players.find(p=>p!==id),uno:true};}
      else if(v.canPass)action={type:'uno:pass'};
      else action={type:'uno:draw'};
      assert.equal(unoAction(g,id,false,{...action,round:g.round,version:s.version},random,now),null,`seed ${seed}, move ${move}`);
      const all=[...s.drawPile,...s.discard,...s.retired,...Object.values(s.hands).flat()];assert.equal(all.length,112*s.packs);assert.equal(new Set(all.map(c=>c.id)).size,all.length);assert.deepEqual(s.eliminated,[]);
    }
    assert.equal(g.phase,'finished',`seed ${seed} did not finish`);assert.ok(players.includes(g.result));
  }
});
