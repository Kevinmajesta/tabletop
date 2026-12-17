import { randomInt as secureRandomInt, randomUUID } from 'node:crypto';

export const UNO_COLORS = ['red','yellow','green','blue'] as const;
export type UnoColor = typeof UNO_COLORS[number];
export type UnoKind = 'number'|'skip'|'reverse'|'draw2'|'draw4'|'discard'|'skipAll'|'reverse4'|'draw6'|'draw10'|'roulette'|'wild'|'wild4';
export type UnoVariant = 'mercy'|'classic';
export type UnoCard = { id:string; color:UnoColor|null; kind:UnoKind; number?:number };
export type UnoMotion = { id:number; type:'deal'|'play'|'draw'|'swap'|'pass'|'roulette'; by:string; target?:string; count:number; card?:UnoCard; revealed?:UnoCard[]; transfers?:{from:string;to:string;count:number}[]; startedAt:number; endsAt:number };
export type UnoState = {
  variant?:UnoVariant; pendingColor?:string|null;
  stage:'lobby'|'playing'|'finished'; version:number; hands:Record<string,UnoCard[]>;
  drawPile:UnoCard[]; discard:UnoCard[]; retired:UnoCard[]; current:string|null; dealer:string|null;
  direction:1|-1; color:UnoColor|null; drawDebt:number; stackMin:number; pendingRoulette:string|null;
  forcedCard:string|null; eliminated:string[]; called:string[]; unoWindow:{id:number;targets:string[]}|null;
  winner:string|null; packs:number; readyAt:number; motion:UnoMotion|null;
  announcement:{id:number;kind:'uno'|'caught'|'mercy'|'removed';by:string;target?:string;at:number}|null;
};
export type UnoView = Omit<UnoState,'hands'|'drawPile'|'discard'|'retired'|'forcedCard'> & {
  hand:UnoCard[]; seats:{playerId:string;count:number;out:boolean;called:boolean}[];
  top:UnoCard|null; drawCount:number; discardCount:number; playable:string[]; canDraw:boolean; mustPlayDrawn:boolean; canPass:boolean;
};
type UnoGame = { players:string[]; phase:'waiting'|'open'|'finished'; round:number; result:string; declaration?:number; uno?:UnoState|UnoView };
type Random = (max:number)=>number;
export const newUno = (variant:UnoVariant='mercy'):UnoState => ({variant,pendingColor:null,stage:'lobby',version:0,hands:{},drawPile:[],discard:[],retired:[],current:null,dealer:null,direction:1,color:null,drawDebt:0,stackMin:0,pendingRoulette:null,forcedCard:null,eliminated:[],called:[],unoWindow:null,winner:null,packs:1,readyAt:0,motion:null,announcement:null});
const state=(game:UnoGame)=>game.uno as UnoState;
const color=(value:unknown):value is UnoColor=>UNO_COLORS.includes(value as UnoColor);
export const unoDrawValue=(card:UnoCard)=>({draw2:2,draw4:4,reverse4:4,draw6:6,draw10:10,wild4:4} as Partial<Record<UnoKind,number>>)[card.kind]??0;
export function createUnoDeck(packs=1,variant:UnoVariant='mercy'):UnoCard[] {
  const cards:UnoCard[]=[];
  const add=(kind:UnoKind,c:UnoColor|null,count:number,number?:number)=>{for(let i=0;i<count;i++)cards.push({id:randomUUID(),color:c,kind,...(number!==undefined?{number}:{})});};
  for(let p=0;p<packs;p++){
    for(const c of UNO_COLORS){
      for(let n=0;n<=9;n++)add('number',c,variant==='classic'&&n===0?1:2,n);
      for(const kind of ['skip','reverse','draw2'] as const)add(kind,c,variant==='classic'?2:3);
      if(variant!=='classic'){add('discard',c,3);for(const kind of ['draw4','skipAll'] as const)add(kind,c,2);}
    }
    if(variant==='classic'){add('wild',null,4);add('wild4',null,4);}
    else{add('reverse4',null,8);add('roulette',null,8);add('draw6',null,4);add('draw10',null,4);}
  }
  return cards;
}
function shuffle<T>(cards:T[],random:Random):T[]{const out=[...cards];for(let i=out.length-1;i>0;i--){const j=random(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
const alive=(game:UnoGame)=>game.players.filter(id=>!state(game).eliminated.includes(id));
function next(game:UnoGame,from:string,steps=1):string {
  const ids=game.players,s=state(game);let index=ids.indexOf(from);
  for(let step=0;step<steps;step++)for(let n=0;n<ids.length;n++){index=(index+s.direction+ids.length)%ids.length;if(!s.eliminated.includes(ids[index]))break;}
  return ids[index];
}
function finish(game:UnoGame,winner:string|null){const s=state(game);s.stage='finished';s.winner=winner;s.current=null;s.pendingRoulette=null;s.pendingColor=null;s.forcedCard=null;s.unoWindow=null;s.drawDebt=0;s.stackMin=0;game.phase='finished';game.result=winner??'';}
function survivor(game:UnoGame){const ids=alive(game);if(ids.length<=1){finish(game,ids[0]??null);return true;}return false;}
function takeOne(s:UnoState,random:Random):UnoCard|null {
  if(!s.drawPile.length){
    const top=s.discard.pop();s.drawPile=shuffle([...s.discard,...s.retired],random);s.discard=top?[top]:[];s.retired=[];
  }
  return s.drawPile.pop()??null;
}
function notice(s:UnoState,kind:NonNullable<UnoState['announcement']>['kind'],by:string,now:number,target?:string){s.announcement={id:(s.announcement?.id??0)+1,kind,by,target,at:now};}
function eliminate(game:UnoGame,id:string,now:number,removed=false){
  const s=state(game);if(s.eliminated.includes(id))return;
  s.retired.push(...(s.hands[id]??[]));s.hands[id]=[];s.eliminated.push(id);s.called=s.called.filter(p=>p!==id);
  if(s.unoWindow)s.unoWindow.targets=s.unoWindow.targets.filter(p=>p!==id);
  notice(s,removed?'removed':'mercy',id,now);
}
function take(game:UnoGame,id:string,count:number,random:Random,now:number,until?:((card:UnoCard)=>boolean)){
  const s=state(game),drawn:UnoCard[]=[];
  s.called=s.called.filter(p=>p!==id);
  for(let i=0;i<count;i++){
    const card=takeOne(s,random);if(!card)break;s.hands[id].push(card);drawn.push(card);
    if(s.variant!=='classic'&&s.hands[id].length>=25){eliminate(game,id,now);break;}
    if(until?.(card))break;
  }
  return drawn;
}
export function unoCanPlay(s:UnoState,card:UnoCard,hand:UnoCard[]=s.current?s.hands[s.current]??[]:[]):boolean {
  if(s.pendingRoulette||s.pendingColor)return false;
  if(s.variant==='classic'&&!['number','skip','reverse','draw2','wild','wild4'].includes(card.kind))return false;
  if(s.drawDebt)return unoDrawValue(card)>=s.stackMin;
  if(s.forcedCard&&card.id!==s.forcedCard)return false;
  if(s.variant==='classic'&&card.kind==='wild4'&&hand.some(other=>other.color!==null&&other.color===s.color))return false;
  const top=s.discard.at(-1);
  return card.color===null || card.color===s.color || (!!top && card.kind===top.kind && (card.kind!=='number'||card.number===top.number));
}
function motion(s:UnoState,event:Omit<UnoMotion,'id'|'startedAt'|'endsAt'>,now:number,duration:number){s.readyAt=now+duration;s.motion={...event,id:(s.motion?.id??0)+1,startedAt:now,endsAt:s.readyAt};}
function windowFor(s:UnoState,changed:string[],callBy:string|null){
  s.called=s.called.filter(id=>!changed.includes(id));
  const targets=[...new Set(changed)].filter(id=>s.hands[id]?.length===1&&!s.eliminated.includes(id));
  if(callBy&&targets.includes(callBy))s.called.push(callBy);
  s.unoWindow=targets.some(id=>!s.called.includes(id))?{id:s.version+1,targets:targets.filter(id=>!s.called.includes(id))}:null;
}
export function unoView(game:UnoGame,playerId:string):UnoView {
  const s=state(game)??newUno();
  const {hands,drawPile,discard,retired:_retired,forcedCard,...publicState}=s;
  const hand=Object.hasOwn(hands,playerId)?hands[playerId]:[],turn=game.phase==='open'&&s.current===playerId&&!s.eliminated.includes(playerId);
  const playable=turn?hand.filter(card=>unoCanPlay(s,card)).map(card=>card.id):[];
  return {...publicState,hand,seats:game.players.map(id=>({playerId:id,count:hands[id]?.length??0,out:s.eliminated.includes(id),called:s.called.includes(id)})),top:discard.at(-1)??null,drawCount:drawPile.length,discardCount:discard.length,playable,canDraw:turn&&!s.pendingRoulette&&!s.pendingColor&&!s.forcedCard&&(s.variant==='classic'||s.drawDebt>0||!playable.length),mustPlayDrawn:turn&&!!forcedCard,canPass:turn&&s.variant==='classic'&&!!forcedCard};
}
export function removeUnoPlayer(game:UnoGame,id:string,now=Date.now()):void {
  const s=state(game);if(!s||!game.players.includes(id))return;
  const wasCurrent=s.current===id;
  if(game.phase==='open'){
    eliminate(game,id,now,true);
    if(!survivor(game)&&wasCurrent){s.current=next(game,id);s.pendingRoulette=null;s.pendingColor=null;s.forcedCard=null;s.drawDebt=0;s.stackMin=0;s.unoWindow=null;}
  }
  game.players=game.players.filter(p=>p!==id);delete s.hands[id];s.eliminated=s.eliminated.filter(p=>p!==id);s.called=s.called.filter(p=>p!==id);
  if(s.unoWindow)s.unoWindow.targets=s.unoWindow.targets.filter(p=>p!==id);
  if(s.dealer===id)s.dealer=game.players[0]??null;
  if(s.winner===id)finish(game,null);
  s.version++;
}
export function reclaimUnoPlayer(game:UnoGame,keepId:string,fromIds:string[]):void {
  const s=state(game);if(!s)return;
  for(const from of fromIds){
    if(from===keepId||!game.players.includes(from))continue;
    if(game.players.includes(keepId)){removeUnoPlayer(game,from);continue;}
    game.players=game.players.map(id=>id===from?keepId:id);s.hands[keepId]=s.hands[from]??[];delete s.hands[from];
    for(const key of ['current','dealer','winner','pendingRoulette','pendingColor'] as const)if(s[key]===from)s[key]=keepId;
    s.eliminated=s.eliminated.map(id=>id===from?keepId:id);s.called=s.called.map(id=>id===from?keepId:id);
    if(s.unoWindow)s.unoWindow.targets=s.unoWindow.targets.map(id=>id===from?keepId:id);
    if(game.result===from)game.result=keepId;s.version++;
  }
}
export function unoAction(game:UnoGame,playerId:string,dm:boolean,action:Record<string,unknown>,random:Random=secureRandomInt,now=Date.now()):string|null {
  const s=(game.uno??=newUno()) as UnoState,type=action.type;
  if(action.round!==game.round)return 'Ronde sudah berubah. Buka meja terbaru.';
  const reaction=type==='uno:call'||type==='uno:catch';
  if(!reaction&&action.version!==s.version)return 'Meja sudah berubah. Gunakan giliran terbaru.';
  if(type==='uno:start'){
    if(!dm)return 'Hanya DM boleh memulai permainan.';
    if(game.phase==='open')return 'Selesaikan atau reset permainan aktif dulu.';
    const players=action.players;
    if(!Array.isArray(players)||players.length<2||players.length>100||players.some(id=>typeof id!=='string'||!id||id.length>100)||new Set(players).size!==players.length)return 'Pilih minimal 2 peserta yang berbeda (maksimal 100).';
    const classic=s.variant==='classic',fresh=newUno(classic?'classic':'mercy');fresh.version=s.version+1;fresh.stage='playing';fresh.packs=Math.ceil(players.length/(classic?10:6));game.uno=fresh;game.players=[...players];game.round++;game.phase='open';game.result='';game.declaration=(game.declaration??0)+1;
    fresh.hands=Object.fromEntries(players.map(id=>[id,[]]));fresh.drawPile=shuffle(createUnoDeck(fresh.packs,fresh.variant),random);fresh.dealer=players[random(players.length)];
    const first=players.indexOf(fresh.dealer)+1;
    for(let card=0;card<7;card++)for(let seat=0;seat<players.length;seat++)fresh.hands[players[(first+seat)%players.length]].push(fresh.drawPile.pop()!);
    let top:UnoCard;const redraw:UnoCard[]=[];
    do{top=fresh.drawPile.pop()!;if(classic&&top.kind==='wild4')redraw.push(top);else fresh.discard.push(top);}while(classic?top.kind==='wild4':top.kind!=='number');
    if(redraw.length)fresh.drawPile=shuffle([...fresh.drawPile,...redraw],random);
    fresh.color=top.color;fresh.current=players[first%players.length];
    if(classic){
      if(top.kind==='draw2'){fresh.drawDebt=2;fresh.stackMin=2;}
      else if(top.kind==='skip')fresh.current=next(game,fresh.current!);
      else if(top.kind==='reverse'){fresh.direction=-1;fresh.current=fresh.dealer;}
      else if(top.kind==='wild')fresh.pendingColor=fresh.current;
    }
    motion(fresh,{type:'deal',by:fresh.dealer!,count:7},now,Math.min(5000,1500+players.length*210));return null;
  }
  if(type==='uno:reset'){
    if(!dm)return 'Hanya DM boleh reset permainan.';
    game.uno={...newUno(s.variant),version:s.version+1};game.phase='waiting';game.players=[];game.result='';return null;
  }
  if(type==='uno:remove'){
    if(!dm||typeof action.target!=='string'||!game.players.includes(action.target))return 'Peserta tidak tersedia atau kontrol bukan milik DM.';
    removeUnoPlayer(game,action.target,now);return null;
  }
  if(game.phase!=='open'||s.stage!=='playing'||!game.players.includes(playerId)||s.eliminated.includes(playerId))return 'Aksi hanya tersedia untuk peserta yang masih bermain.';
  if(type==='uno:call'){
    if(s.hands[playerId].length!==1)return 'Teriakkan UNO saat tanganmu tinggal satu kartu.';
    if(s.called.includes(playerId))return null;
    s.called.push(playerId);if(s.unoWindow)s.unoWindow.targets=s.unoWindow.targets.filter(id=>id!==playerId);notice(s,'uno',playerId,now);s.version++;return null;
  }
  if(type==='uno:catch'){
    const target=action.target;
    if(typeof target!=='string'||target===playerId||!s.unoWindow||action.windowId!==s.unoWindow.id||!s.unoWindow.targets.includes(target)||s.hands[target]?.length!==1||s.called.includes(target))return 'Kesempatan menangkap UNO sudah lewat.';
    take(game,target,2,random,now);s.unoWindow.targets=s.unoWindow.targets.filter(id=>id!==target);notice(s,'caught',playerId,now,target);s.version++;return null;
  }
  if(s.current!==playerId)return 'Belum giliranmu.';
  if(now<s.readyAt)return 'Tunggu animasi kartu selesai.';
  const hand=s.hands[playerId];
  if(type==='uno:color'){
    if(s.pendingColor!==playerId||!color(action.color))return 'Pilih warna untuk Wild pembuka.';
    s.pendingColor=null;s.color=action.color;
  } else if(type==='uno:pass'){
    if(s.variant!=='classic'||!s.forcedCard||s.drawDebt||s.pendingColor)return 'Giliran hanya boleh dilewati setelah mengambil satu kartu yang bisa dimainkan.';
    s.unoWindow=null;s.forcedCard=null;s.current=next(game,playerId);
  } else if(type==='uno:roulette'){
    if(s.pendingRoulette!==playerId||!color(action.color))return 'Pilih satu warna untuk Color Roulette.';
    s.unoWindow=null;s.color=action.color;s.pendingRoulette=null;
    const cards=take(game,playerId,25,random,now,card=>card.color===action.color);
    motion(s,{type:'roulette',by:playerId,count:cards.length,revealed:cards},now,Math.min(5000,650+cards.length*150));
    if(!survivor(game))s.current=next(game,playerId);
  } else if(type==='uno:draw'){
    if(s.pendingRoulette||s.pendingColor||s.forcedCard||(s.variant!=='classic'&&!s.drawDebt&&hand.some(card=>unoCanPlay(s,card))))return 'Mainkan kartu yang tersedia terlebih dahulu.';
    s.unoWindow=null;
    if(s.drawDebt){
      const cards=take(game,playerId,s.drawDebt,random,now);s.drawDebt=0;s.stackMin=0;
      motion(s,{type:'draw',by:playerId,count:cards.length},now,Math.min(3600,650+cards.length*85));if(!survivor(game))s.current=next(game,playerId);
    }else{
      const cards=take(game,playerId,s.variant==='classic'?1:25,random,now,card=>unoCanPlay(s,card));
      motion(s,{type:'draw',by:playerId,count:cards.length},now,Math.min(3600,650+cards.length*85));
      if(!survivor(game)){
        const last=cards.at(-1);
        if(!s.eliminated.includes(playerId)&&last&&unoCanPlay(s,last))s.forcedCard=last.id;else s.current=next(game,playerId);
      }
    }
  } else if(type==='uno:play'){
    const card=hand.find(card=>card.id===action.cardId);if(!card||!unoCanPlay(s,card))return 'Kartu itu tidak bisa dimainkan sekarang.';
    if(card.color===null&&card.kind!=='roulette'&&!color(action.color))return 'Pilih warna setelah memainkan Wild.';
    const swap=card.kind==='number'&&card.number===7&&hand.length>1;
    if(swap&&(typeof action.target!=='string'||action.target===playerId||!alive(game).includes(action.target)))return 'Kartu 7 wajib menukar tangan dengan peserta lain.';
    s.unoWindow=null;s.forcedCard=null;
    const extra=card.kind==='discard'?hand.filter(c=>c.id!==card.id&&c.color===card.color):[];
    s.hands[playerId]=hand.filter(c=>c.id!==card.id&&!extra.includes(c));s.discard.push(...extra,card);
    s.color=card.color??(card.kind==='roulette'?null:action.color as UnoColor);
    motion(s,{type:'play',by:playerId,count:extra.length+1,card},now,900);
    if(!s.hands[playerId].length){finish(game,playerId);s.version++;return null;}
    const changed=[playerId];
    if(card.kind==='number'&&card.number===7){
      const target=action.target as string,a=s.hands[playerId],b=s.hands[target];s.hands[playerId]=b;s.hands[target]=a;changed.push(target);
      motion(s,{type:'swap',by:playerId,target,count:0,card,transfers:[{from:playerId,to:target,count:a.length},{from:target,to:playerId,count:b.length}]},now,1300);
    }else if(card.kind==='number'&&card.number===0){
      const ids=alive(game),hands={...s.hands},transfers=ids.map(from=>({from,to:next(game,from),count:hands[from].length}));
      for(const {from,to} of transfers)s.hands[to]=hands[from];changed.push(...ids);
      motion(s,{type:'pass',by:playerId,count:0,card,transfers},now,1500);
    }
    const draw=unoDrawValue(card);
    if(card.kind==='reverse'||card.kind==='reverse4')s.direction=s.direction===1?-1:1;
    if(draw){
      s.drawDebt+=draw;s.stackMin=draw;
      s.current=card.kind==='reverse4'&&alive(game).length===2?playerId:next(game,playerId);
    }else if(card.kind==='skipAll'||(card.kind==='reverse'&&alive(game).length===2))s.current=playerId;
    else if(card.kind==='skip')s.current=next(game,playerId,2);
    else s.current=next(game,playerId);
    if(card.kind==='roulette')s.pendingRoulette=s.current;
    windowFor(s,changed,action.uno===true?playerId:null);
    if(action.uno===true&&s.called.includes(playerId))notice(s,'uno',playerId,now);
  }else return 'Aksi UNO tidak tersedia.';
  s.version++;return null;
}
