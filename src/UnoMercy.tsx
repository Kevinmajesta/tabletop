import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Check, RotateCcw, Shuffle, Volume2, VolumeX, X } from 'lucide-react';
import type { Game } from '../server/minigames';
import type { UnoCard, UnoColor, UnoKind, UnoView } from '../server/uno-mercy';
import './uno-mercy.css';

type Member={id:string;name:string;dm:boolean;online:boolean};
type Send=(action:Record<string,unknown>)=>void;
const colors:UnoColor[]=['red','yellow','green','blue'];
const ink:Record<UnoColor,string>={red:'#e92836',yellow:'#ffcb29',green:'#12a568',blue:'#167bd7'};
const titles:Record<UnoKind,string>={number:'',skip:'SKIP',reverse:'REVERSE',draw2:'DRAW TWO',draw4:'DRAW FOUR',discard:'DISCARD ALL',skipAll:'SKIP EVERYONE',reverse4:'REVERSE +4',draw6:'DRAW SIX',draw10:'DRAW TEN',roulette:'COLOR ROULETTE',wild:'WILD',wild4:'WILD DRAW FOUR'};
const glyphs:Record<UnoKind,string>={number:'',skip:'⊘',reverse:'⇄',draw2:'+2',draw4:'+4',discard:'×',skipAll:'↻',reverse4:'+4',draw6:'+6',draw10:'+10',roulette:'?',wild:'✦',wild4:'+4'};
export const unoCardName=(card:UnoCard)=>card.kind==='wild'?'wild':`${card.color??'wild'} ${card.kind==='number'?card.number:card.kind==='wild4'?'draw four':titles[card.kind].toLowerCase()}`;
function seatPosition(index:number,count:number):CSSProperties {
  const angle=Math.PI/2+index*2*Math.PI/Math.max(1,count);
  return {'--seat-index':index,'--seat-x':`${50+41*Math.cos(angle)}%`,'--seat-y':`${50+38*Math.sin(angle)}%`} as CSSProperties;
}

export function UnoCardArt({card,back=false,classic=false}:{card?:UnoCard|null;back?:boolean;classic?:boolean}){
  const hidden=back||!card,c=card?.color,glyph=card?.kind==='number'?String(card.number):glyphs[card?.kind??'number'];
  const face=c?ink[c]:'#17191d',symbol=c?ink[c]:'#fff',corner=c==='yellow'?'#242527':'#fff';
  return <svg className={`um-card-art${hidden?' um-card-back':''}`} viewBox="0 0 92 136" aria-hidden="true">
    <rect x=".5" y=".5" width="91" height="135" rx="8" fill="#faf9f5" stroke="#000" strokeOpacity=".18"/>
    <rect x="5" y="5" width="82" height="126" rx="4" fill={hidden?'#e92836':face}/>
    {hidden?<>
      <ellipse cx="46" cy="68" rx="33" ry="48" transform="rotate(28 46 68)" fill="#191b20" stroke="#fff" strokeWidth="2"/>
      <g transform="rotate(-14 46 68)" fill="#fff" stroke="#191b20" strokeWidth="1.5" paintOrder="stroke" fontFamily="Arial,sans-serif" fontWeight="900" textAnchor="middle" fontStyle="italic">
        {classic?<text x="44" y="79" fontSize="29" letterSpacing="-2">UNO</text>:<><text x="46" y="65" fontSize="27">NO</text><text x="46" y="84" fontSize="15" letterSpacing="-.5">MERCY</text></>}
      </g>
    </>:<>
      <ellipse cx="46" cy="67" rx="31" ry="47" transform="rotate(28 46 67)" fill={c?'#fff':'#17191d'}/>
      {!c&&<g transform="rotate(28 46 67)">{colors.map((col,i)=><path key={col} d={['M46 67V25A28 42 0 0 1 74 67Z','M46 67H74A28 42 0 0 1 46 109Z','M46 67V109A28 42 0 0 1 18 67Z','M46 67H18A28 42 0 0 1 46 25Z'][i]} fill={ink[col]}/>)}</g>}
      <text x="44" y="84" textAnchor="middle" fill={symbol} stroke={c?'#242527':'#17191d'} strokeWidth={c?'1.1':'3'} paintOrder="stroke" fontFamily="Arial,sans-serif" fontSize={glyph.length>2?'35':glyph.length>1?'43':'61'} fontWeight="900" fontStyle="italic" letterSpacing="-3">{glyph}</text>
      {card?.kind==='reverse4'&&<text x="46" y="101" textAnchor="middle" fill="#fff" stroke="#17191d" strokeWidth="1" paintOrder="stroke" fontSize="17">⇄</text>}
      <g fill={corner} fontFamily="Arial,sans-serif" fontSize={glyph.length>2?'12':'16'} fontWeight="800"><text x="10" y="24">{glyph}</text><text x="10" y="24" transform="rotate(180 46 68)">{glyph}</text></g>
      {card?.kind!=='number'&&<text x="46" y="122" textAnchor="middle" fill={corner} fontSize={card?.kind==='roulette'?'6':'6.5'} fontWeight="800" fontFamily="Arial,sans-serif" letterSpacing=".4">{titles[card?.kind??'number']}</text>}
    </>}
  </svg>;
}

function useUnoCardMotion(s:UnoView,playerId:string,round:number,page:number) {
  const root=useRef<HTMLDivElement>(null);
  const previous=useRef<{round:number;rects:Map<string,DOMRect>;top:SVGElement|null}>({round,rects:new Map(),top:null});
  const seen=useRef('');
  useLayoutEffect(()=>{
    const table=root.current;
    if(!table||!s)return;
    const hand=Array.from(table.querySelectorAll<HTMLElement>('[data-uno-card]'));
    const rects=new Map(hand.map(node=>[node.dataset.unoCard!,node.getBoundingClientRect()]));
    const old=previous.current;
    const top=table.querySelector<SVGElement>('.um-top-card svg');
    previous.current={round,rects,top:top?.cloneNode(true) as SVGElement|null};
    const motion=s.motion;
    const motionKey=motion?round+':'+motion.id+':'+motion.startedAt:'';
    const fresh=motionKey!==seen.current;
    seen.current=motionKey;
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||!table.animate)return;
    const animations:Animation[]=[];
    const hidden=new Set<HTMLElement>();
    const discardGhosts:HTMLElement[]=[];
    const layer=document.createElement('div');
    layer.className='um-card-flight-layer';
    layer.setAttribute('aria-hidden','true');
    table.append(layer);
    const origin=table.getBoundingClientRect();
    type Spot={x:number;y:number;width:number;height:number};
    const spot=(node:Element|null|undefined):Spot|null=>{
      if(!node)return null;
      const r=node.getBoundingClientRect();
      return {x:r.left-origin.left+table.scrollLeft,y:r.top-origin.top+table.scrollTop,width:r.width,height:r.height};
    };
    const seat=(id:string)=>{
      const node=Array.from(table.querySelectorAll<HTMLElement>('[data-uno-player]')).find(n=>n.dataset.unoPlayer===id);
      return spot(id===playerId?table.querySelector('.um-hand-cards'):node);
    };
    const center=(p:Spot,width=65):Spot=>({x:p.x+p.width/2-width/2,y:p.y+p.height/2-width*136/92/2,width,height:width*136/92});
    const deck=spot(table.querySelector('.um-draw-pile button'));
    const discard=spot(table.querySelector('.um-top-card'));
    const back=table.querySelector<SVGElement>('.um-draw-pile svg');
    const elapsed=motion?Math.max(0,Date.now()-motion.startedAt):0;
    const flight=(from:Spot|null,to:Spot|null,art:SVGElement|null,delay:number,duration:number,tilt=0)=>{
      if(!from||!to||!art||elapsed>=delay+duration)return;
      const node=document.createElement('div');
      node.className='um-card-flight';
      Object.assign(node.style,{left:from.x+'px',top:from.y+'px',width:from.width+'px'});
      node.append(art.cloneNode(true));layer.append(node);
      const dx=to.x-from.x,dy=to.y-from.y,scale=to.width/from.width;
      const a=node.animate([
        {transform:'translate(0,0) rotate('+tilt+'deg) scale(1)',opacity:0,offset:0},
        {opacity:1,offset:.06},
        {transform:`translate(${dx*.48}px,${dy*.48-42}px) rotate(${-tilt*.6}deg) scale(${Math.max(scale,1.1)})`,opacity:1,offset:.5},
        {transform:`translate(${dx}px,${dy}px) rotate(0deg) scale(${scale})`,opacity:1,offset:.94},
        {transform:`translate(${dx}px,${dy}px) rotate(0deg) scale(${scale})`,opacity:0,offset:1}
      ],{duration,delay:delay-elapsed,easing:'cubic-bezier(.22,.68,.2,1)',fill:'both'});
      animations.push(a);
    };
    // Animate hand reflow separately from the hover transform.
    if(old.round===round){
      for(const node of hand){
        const before=old.rects.get(node.dataset.unoCard!),after=rects.get(node.dataset.unoCard!);
        if(!before||!after)continue;
        const dx=before.left-after.left,dy=before.top-after.top;
        if(Math.abs(dx)+Math.abs(dy)>1)animations.push(node.animate([
          {translate:dx+'px '+dy+'px'},{translate:'0px 0px'}
        ],{duration:360,easing:'cubic-bezier(.2,.8,.2,1)'}));
      }
    }
    let reveal:ReturnType<typeof setTimeout>|undefined;
    if(fresh&&motion&&elapsed<motion.endsAt-motion.startedAt){
      const remaining=motion.endsAt-Date.now();
      const actor=seat(motion.by);
      if(motion.card&&discard){
        const ownCard=old.round===round?old.rects.get(motion.card.id):undefined;
        const from=ownCard?{x:ownCard.left-origin.left,y:ownCard.top-origin.top,width:ownCard.width,height:ownCard.height}:actor?center(actor):deck;
        const topNode=table.querySelector<HTMLElement>('.um-top-card');
        if(topNode){
          hidden.add(topNode);topNode.style.visibility='hidden';
          if(old.top&&old.round===round){
            const under=document.createElement('div');under.className='um-card-flight';
            Object.assign(under.style,{left:discard.x+'px',top:discard.y+'px',width:discard.width+'px'});
            under.append(old.top);layer.append(under);discardGhosts.push(under);
          }
        }
        flight(from,discard,top,0,520,-14);
      }
      if(motion.type==='deal'){
        const seats=Array.from(table.querySelectorAll<HTMLElement>('[data-uno-player]'));
        const duration=motion.endsAt-motion.startedAt;
        const step=Math.min(55,Math.max(12,(duration-500)/(7*Math.max(1,seats.length))));
        for(let i=0;i<7;i++)seats.forEach((node,j)=>flight(deck,center(spot(node)!),back,(i*seats.length+j)*step,460,-7));
      }
      if(motion.type==='draw'||motion.type==='roulette'){
        const count=Math.min(12,motion.count);
        const step=Math.min(90,Math.max(16,(motion.endsAt-motion.startedAt-420)/Math.max(1,count)));
        for(let i=0;i<count;i++)flight(deck,actor?center(actor):discard,back,i*step,430,-7+i*2);
      }
      if(motion.type==='swap'||motion.type==='pass'){
        for(const transfer of motion.transfers??[]){
          const from=seat(transfer.from),to=seat(transfer.to);
          if(!from||!to)continue;
          for(let i=0;i<Math.min(3,transfer.count);i++)flight(center(from),center(to),back,350+i*75,620,-8+i*7);
        }
      }
      if(motion.type==='deal'||((motion.type==='draw'||motion.type==='roulette')&&motion.by===playerId)){
        for(const node of hand)if(motion.type==='deal'||!old.rects.has(node.dataset.unoCard!)){
          node.style.visibility='hidden';hidden.add(node);
        }
      }
      const arrival=motion.type==='play'?520:motion.type==='swap'||motion.type==='pass'?1120:remaining+elapsed;
      reveal=setTimeout(()=>{
        for(const node of hidden)node.style.visibility='';
        hidden.clear();
        discardGhosts.forEach(node=>node.remove());
        if(discard&&motion.card){
          const node=table.querySelector('.um-top-card');
          if(node)animations.push(node.animate([{transform:'rotate(-7deg) scale(1.07)'},{transform:'rotate(-3deg) scale(1)'}],{duration:220,easing:'ease-out'}));
        }
      },Math.max(0,arrival-elapsed));
    }
    return()=>{
      if(reveal)clearTimeout(reveal);
      animations.forEach(a=>a.cancel());
      hidden.forEach(node=>{node.style.visibility='';});
      layer.remove();
    };
  },[s?.version,round,page,playerId]);
  return root;
}

export default function UnoMercy({game,playerId,dm,members,disabled,send}:{game:Game;playerId:string;dm:boolean;members:Member[];disabled:boolean;send:Send}){
  const s=game.uno as UnoView;
  const classic=game.kind==='unoclassic'||s?.variant==='classic',tableSize=classic?10:6;
  const [selected,setSelected]=useState<string[]|null>(null),[choice,setChoice]=useState<string|null>(null),[sound,setSound]=useState(true),[clock,setClock]=useState(Date.now);
  const [seatPage,setSeatPage]=useState(0);
  const focus=useRef<HTMLDivElement>(null),heard=useRef<string|null>(null);
  const name=(id:string|null|undefined)=>members.find(m=>m.id===id)?.name??'Player';
  const act:Send=data=>send({round:game.round,version:s.version,...data});
  const playing=game.phase==='open',participant=game.players.includes(playerId),out=s?.eliminated.includes(playerId),myTurn=playing&&s?.current===playerId&&!out;
  const animating=playing&&clock<s?.readyAt;
  const own=s?.seats.find(seat=>seat.playerId===playerId);
  const picked=s?.hand.find(card=>card.id===choice);
  const roster=(selected??members.filter(m=>m.online&&!m.dm).map(m=>m.id)).filter(id=>members.some(m=>m.id===id));
  const pending=s?.pendingRoulette===playerId||s?.pendingColor===playerId,startingColor=s?.pendingColor===playerId;
  useEffect(()=>{
    setClock(Date.now());if(!s?.readyAt||s.readyAt<=Date.now())return;
    const timer=window.setInterval(()=>{setClock(Date.now());if(Date.now()>=s.readyAt)window.clearInterval(timer);},90);
    return()=>window.clearInterval(timer);
  },[s?.readyAt]);
  useEffect(()=>{
    if(!s?.announcement)return;
    const timer=window.setTimeout(()=>setClock(Date.now()),Math.max(0,s.announcement.at+5001-Date.now()));
    return()=>window.clearTimeout(timer);
  },[s?.announcement?.id]);
  useEffect(()=>{
    if(choice&&(!s?.hand.some(c=>c.id===choice)||!myTurn))setChoice(null);
  },[s?.version,choice,myTurn]);
  useEffect(()=>{if(picked||pending)focus.current?.querySelector<HTMLButtonElement>('button')?.focus();},[choice,pending]);
  useEffect(()=>{
    const event=s?.announcement;if(!event)return;const key=`${game.round}:${event.id}`;if(key===heard.current)return;heard.current=key;
    if(event.kind!=='uno'||!sound||Date.now()-event.at>4000||!window.speechSynthesis||typeof SpeechSynthesisUtterance==='undefined')return;
    const voice=new SpeechSynthesisUtterance('UNO!');voice.lang='en-US';voice.rate=1.15;voice.pitch=1.2;voice.volume=0.65;window.speechSynthesis.speak(voice);
  },[s?.announcement?.id,sound,game.round]);
  const motionRoot=useUnoCardMotion(s,playerId,game.round,seatPage);
  if(!s)return <p>Loading cards…</p>;
  const reset=()=>{if(confirm('End this game and return everyone to the lobby?')){setSelected([...game.players]);setChoice(null);act({type:'uno:reset'});}};
  const play=(card:UnoCard,extra:Record<string,unknown>={})=>{setChoice(null);act({type:'uno:play',cardId:card.id,...extra});};
  const choose=(card:UnoCard)=>{
    if((card.color===null&&card.kind!=='roulette')||(card.kind==='number'&&card.number===7&&s.hand.length>1))setChoice(card.id);else play(card);
  };
  const catchable=s.unoWindow?.targets.filter(id=>id!==playerId)??[];
  const latest=s.announcement&&clock-s.announcement.at<5000?s.announcement:null;
  const top=s.top;
  const mySeat=s.seats.findIndex(seat=>seat.playerId===playerId);
  const orderedSeats=mySeat<0?s.seats:[...s.seats.slice(mySeat),...s.seats.slice(0,mySeat)];
  const otherSeats=orderedSeats.filter(seat=>seat.playerId!==playerId),seatsPerPage=own?9:10;
  const pages=Math.max(1,Math.ceil(otherSeats.length/seatsPerPage)),page=Math.min(seatPage,pages-1);
  const opponents=otherSeats.slice(page*seatsPerPage,(page+1)*seatsPerPage),ringCount=opponents.length+(own?1:0);
  const currentPage=Math.floor(otherSeats.findIndex(seat=>seat.playerId===s.current)/seatsPerPage);
  return <div ref={motionRoot} className={`uno-mercy${classic?' um-classic':''} um-stage-${s.stage}`}>
    <div className="um-toolbar"><div><span className="um-kicker">{classic?'CLASSIC · 7–0':'SHOW ’EM NO MERCY'}</span><span>{s.stage==='lobby'?'Set your table':`${s.seats.filter(seat=>!seat.out).length} in · ${s.packs} ${s.packs===1?'deck':'decks'} · ${s.direction===1?'clockwise':'counterclockwise'}`}</span></div><div><button type="button" className="um-sound" aria-label={sound?'Mute UNO voice':'Enable UNO voice'} aria-pressed={sound} onClick={()=>setSound(!sound)}>{sound?<Volume2 size={15}/>:<VolumeX size={15}/>}</button>{dm&&s.stage!=='lobby'&&<button type="button" disabled={disabled} onClick={reset}><RotateCcw size={13}/>Lobby</button>}</div></div>
    <details className="um-rules"><summary>Rules <span>{classic?'7 cards · 7–0 · +2 → +4':'7 cards · stack higher · out at 25'}</span></summary>{classic?<div><p>Mainkan kartu dengan warna, angka, atau simbol yang cocok. Boleh mengambil satu kartu; setelah itu hanya kartu baru tersebut yang boleh dimainkan, atau klik Pass turn. Jika tidak cocok, giliran langsung lewat.</p><p><b>0</b>: semua tangan dioper mengikuti arah giliran. <b>7</b>: pilih satu lawan untuk bertukar tangan. Kartu terakhir langsung menang, termasuk 0 dan 7.</p><p><b>Stacking meja ini:</b> +2 boleh ditumpuk +2 atau +4. Setelah +4, hanya +4. Total penalti dijumlahkan; yang mengambil seluruh penalti kehilangan gilirannya. Warna tidak membatasi stacking.</p><p>Wild memilih warna. Di luar stacking, Wild +4 hanya boleh dimainkan saat tidak punya warna aktif. Jumlah kartu tidak membuat pemain gugur. Tinggal satu kartu? Tekan UNO! Lawan yang menangkap kelalaianmu memberi penalti +2.</p><p><a href="https://service.mattel.com/instruction_sheets/B0001-Eng.pdf" target="_blank" rel="noreferrer">Aturan dasar Mattel</a> · Varian meja: 7–0 dan stacking naik. 2–10 pemain per dek; lebih banyak memakai dek tambahan.</p></div>:<div><p>Mainkan warna, angka, atau simbol yang cocok. Kalau tidak punya, ambil terus sampai mendapat kartu yang bisa dimainkan; kartu itu wajib dimainkan.</p><p>Stack +2 / +4 / +6 / +10 dengan nilai sama atau lebih tinggi dari kartu tarik terakhir, atau ambil seluruh penalti dan lewat giliran. 25 kartu langsung gugur.</p><p><b>7</b>: tukar tangan. <b>0</b>: oper semua tangan mengikuti arah. <b>Skip Everyone</b>: main lagi. <b>Discard All</b>: buang semua kartu sewarna. <b>Wild Reverse +4</b>: balik arah lalu +4; saat berdua, penalti kembali kepadamu dan bisa di-stack.</p><p><b>Color Roulette</b>: pemain berikutnya memilih warna, lalu membuka kartu sampai warna itu muncul; Wild tidak dihitung. Semua kartu masuk tangannya, lalu gilirannya lewat.</p><p>Tinggal satu? Klik <b>UNO!</b> dan teriakkan. Lawan bisa menangkap sebelum aksi giliran berikutnya dimulai: +2 kartu. Menang saat kartu terakhir dimainkan atau hanya kamu yang tersisa. Kartu terakhir langsung menang, termasuk 0 dan 7.</p><p><a href="https://service.mattel.com/instruction_sheets/HVW18-Eng.pdf" target="_blank" rel="noreferrer">Mattel rule sheet</a> · Jumlah resmi 2–6; lebih banyak peserta memakai dek tambahan. Tombol UNO mencatat seruanmu untuk semua pemain.</p></div>}<p className="um-asset-credit">Table textures: <a href="https://www.magnific.com/free-photo/green-textile-texture_1462439.htm" target="_blank" rel="noreferrer">Magnific / Freepik</a> · <a href="https://www.magnific.com/free-photo/walnut-wood-textured-design-background_18835116.htm" target="_blank" rel="noreferrer">Wood by rawpixel.com</a></p></details>
    {s.stage==='lobby'?<section className="um-lobby"><div className="um-lobby-intro"><div className="um-lobby-cards"><UnoCardArt classic={classic} card={{id:'sample-a',color:'red',kind:classic?'number':'draw4',number:7}}/><UnoCardArt classic={classic} card={{id:'sample-b',color:null,kind:classic?'wild4':'draw10'}}/><UnoCardArt classic={classic} card={{id:'sample-c',color:'blue',kind:classic?'number':'skipAll',number:0}}/></div><span className="um-kicker">{classic?'CLASSIC · 7–0':'NO MERCY'}</span><h3>Let’s play UNO.</h3><p>{classic?'Mainkan 0 untuk oper tangan, 7 untuk bertukar.':'Mulai dengan 7 kartu. Habiskan tanganmu untuk menang.'}<br/>DM memilih siapa yang duduk di meja.</p></div>{dm?<fieldset className="um-roster"><legend>Players <span>{roster.length} selected</span></legend><div>{members.map(member=><label key={member.id}><input type="checkbox" checked={roster.includes(member.id)} disabled={disabled||(!roster.includes(member.id)&&roster.length>=100)} onChange={e=>setSelected(e.target.checked?[...roster,member.id]:roster.filter(id=>id!==member.id))}/><span>{member.name}<small>{member.dm?'DM · ':''}{member.online?'Online':'Offline'}</small></span><span className={`um-online${member.online?' is-online':''}`}/></label>)}</div><p>{roster.length>tableSize?`${Math.ceil(roster.length/tableSize)} decks will be shuffled together.`:'Pilih minimal 2 pemain. DM juga boleh ikut bermain.'}</p><button type="button" className="um-primary" disabled={disabled||roster.length<2} onClick={()=>act({type:'uno:start',players:roster})}><Shuffle size={16}/>Shuffle & deal <ArrowRight size={16}/></button></fieldset>:<div className="um-wait"><span className="um-loading-dot"/><h4>Waiting for the DM</h4><p>Peserta dan kartu akan muncul setelah permainan dimulai.</p></div>}</section>:<>
      <div className="um-table-scene"><div className={`um-arena${ringCount>6?' um-arena-dense':''}`} aria-label="Players around the table">
      <div className="um-table-felt" aria-hidden="true"/>
      <div className="um-opponents" aria-label="Other players">{opponents.map((seat,index)=><section key={seat.playerId} data-uno-player={seat.playerId} className={`um-seat${seat.playerId===s.current?' is-current':''}${seat.out?' is-out':''}`} style={seatPosition(index+(own?1:0),ringCount)}>
        <div className="um-seat-top"><span className="um-avatar">{name(seat.playerId).slice(0,1).toUpperCase()}</span><div><strong>{name(seat.playerId)}</strong><small>{seat.out?'OUT':!members.find(m=>m.id===seat.playerId)?.online?'Offline':seat.playerId===s.current?'Their turn':'At the table'}</small></div>{dm&&!seat.out&&playing&&<button type="button" className="um-remove" aria-label={`Remove ${name(seat.playerId)} from game`} disabled={disabled} onClick={()=>{if(confirm(`Remove ${name(seat.playerId)} from this game? Their cards will be set aside.`))act({type:'uno:remove',target:seat.playerId});}}>×</button>}</div>
        <div className="um-hidden-hand">{Array.from({length:seat.out?0:Math.min(7,seat.count)},(_,i)=><span key={i} style={{'--i':i} as CSSProperties}><UnoCardArt classic={classic} back/></span>)}<b key={seat.count}>{seat.out?'—':seat.count}</b>{seat.called&&!seat.out&&<em>UNO</em>}</div>
      </section>)}</div>
      <section className="um-table" aria-label="UNO table">
        <div className="um-turn-label" role="status"><span className="um-kicker">{s.stage==='finished'?'HAND COMPLETE':animating&&s.motion?.type==='deal'?'DEALING':myTurn?'YOUR TURN':'ON THE TABLE'}</span><h3>{s.stage==='finished'?`${name(s.winner)} wins`:animating&&s.motion?.type==='deal'?'Seven cards each':(s.pendingRoulette||s.pendingColor)?`${name(s.pendingRoulette||s.pendingColor)} chooses a color`:s.drawDebt?`${name(s.current)} faces +${s.drawDebt}`:myTurn?'Your turn':`${name(s.current)}’s turn`}</h3><p>{s.stage==='finished'?'Play another hand from the lobby.':s.drawDebt?(classic?(s.stackMin===4?'Stack another +4, or take the full penalty.':'Stack +2 or +4, or take the full penalty.'):`Stack +${s.stackMin} or higher, or take the full penalty.`):s.mustPlayDrawn?(classic?'Play the card you just drew or pass.':'Play the card you just drew.'):s.pendingColor?'Choose the opening Wild color.':s.pendingRoulette?'Draw until the chosen color appears.':out?'You reached the mercy limit. You’re spectating.':!participant?'You’re watching. Player hands stay private.':'Match a color, number or symbol.'}</p></div>
        <div className="um-piles"><div className="um-draw-pile"><button type="button" aria-label={s.drawDebt?`Take ${s.drawDebt} penalty cards`:classic?'Draw one card':'Draw until playable'} disabled={disabled||animating||!s.canDraw||!!picked} onClick={()=>act({type:'uno:draw'})}><UnoCardArt classic={classic} back/></button><small>{s.drawCount} <span>IN DRAW PILE</span></small></div><div className="um-direction" aria-label={s.direction===1?'Clockwise':'Counterclockwise'}>{s.direction===1?'↻':'↺'}{s.drawDebt>0&&<b>+{s.drawDebt}</b>}</div><div className="um-discard-pile"><div className="um-discard-under"><UnoCardArt classic={classic} back/></div><div key={top?.id} className="um-top-card"><UnoCardArt classic={classic} card={top}/></div><small>DISCARD</small></div><div className="um-active-color"><span style={{background:s.color?ink[s.color]:'conic-gradient(#df443b,#e7b83c,#34866b,#4385b9,#df443b)'}}/><small>{s.color??'choose'}<b>ACTIVE COLOR</b></small></div></div>
        {s.motion&&clock<s.motion.endsAt&&<div key={`${s.motion.id}:${s.motion.startedAt}`} className={`um-motion um-motion-${s.motion.type}`} aria-hidden="true">{s.motion.type==='deal'?Array.from({length:7},(_,i)=><span className="um-flying-card" key={i} style={{'--i':i} as CSSProperties}><UnoCardArt classic={classic} back/></span>):['draw','roulette'].includes(s.motion.type)?<><span className="um-flying-card"><UnoCardArt classic={classic} back/></span><strong>+{s.motion.count}</strong><small>{name(s.motion.by)}</small></>:s.motion.type==='swap'||s.motion.type==='pass'?<><Shuffle size={32}/><strong>{s.motion.type==='swap'?'HANDS SWAPPED':'HANDS PASSED'}</strong></>:null}</div>}
        {s.motion?.type==='roulette'&&clock<s.motion.endsAt&&<div className="um-roulette-reveal" aria-label="Revealed roulette cards">{s.motion.revealed?.map((card,i)=><span key={card.id} style={{animationDelay:`${i*120}ms`} as CSSProperties}><UnoCardArt classic={classic} card={card}/></span>)}</div>}
        {latest&&<div key={`${latest.id}:${latest.at}`} className={`um-announcement um-announcement-${latest.kind}`} role="status">{latest.kind==='uno'?<><b>UNO!</b><span>{name(latest.by)}</span></>:latest.kind==='caught'?<><b>CAUGHT · +2</b><span>{name(latest.by)} caught {name(latest.target)}</span></>:<><b>{latest.kind==='mercy'?'NO MERCY':'PLAYER OUT'}</b><span>{name(latest.by)} {latest.kind==='mercy'?'reached 25 cards':'left the game'}</span></>}</div>}
      </section>
      {own&&<section data-uno-player={playerId} className={`um-seat um-self-seat${myTurn?' is-current':''}${out?' is-out':''}`} style={seatPosition(0,ringCount)} aria-label="Your seat"><div className="um-seat-top"><span className="um-avatar">{name(playerId).slice(0,1).toUpperCase()}</span><div><strong>{name(playerId)} <em>YOU</em></strong><small>{out?'OUT':myTurn?'Your turn':'At the table'}</small></div><span className="um-self-count">{own.count}<small>cards</small></span>{own.called&&!out&&<span className="um-self-uno">UNO</span>}</div></section>}
      </div>
      {pages>1&&<nav className="um-seat-pages" aria-label="Table seat pages"><button type="button" aria-label="Previous table seats" disabled={page===0} onClick={()=>setSeatPage(page-1)}>←</button><span>Other seats {page*seatsPerPage+1}–{Math.min((page+1)*seatsPerPage,otherSeats.length)} / {otherSeats.length}</span><button type="button" aria-label="Next table seats" disabled={page===pages-1} onClick={()=>setSeatPage(page+1)}>→</button>{currentPage>=0&&currentPage!==page&&<button type="button" onClick={()=>setSeatPage(currentPage)}>Show {name(s.current)}’s seat</button>}</nav>}
      {participant&&!out&&playing&&<section className="um-own-hand" aria-label="Your hand"><div className="um-hand-heading"><div><span className="um-kicker">YOUR HAND</span><strong>{s.hand.length} cards</strong></div><div className="um-hand-actions">{s.canDraw&&<button type="button" disabled={disabled||animating||!!picked} onClick={()=>act({type:'uno:draw'})}>{s.drawDebt?`Take +${s.drawDebt}`:classic?'Draw one card':'Draw to match'}</button>}{s.canPass&&<button type="button" disabled={disabled||animating||!!picked} onClick={()=>act({type:'uno:pass'})}>Pass turn</button>}<button type="button" className={`um-uno-button${own?.called?' is-called':''}`} disabled={disabled||s.hand.length!==1||!!own?.called} onClick={()=>act({type:'uno:call'})}>{own?.called?<Check size={17}/>:null}UNO!</button></div></div>
        {catchable.length>0&&<div className="um-catch-strip">{catchable.map(id=><button type="button" key={id} disabled={disabled} onClick={()=>act({type:'uno:catch',target:id,windowId:s.unoWindow?.id})}>Catch {name(id)} · forgot UNO · +2</button>)}</div>}
        <div className={`um-hand-cards${s.hand.length>12?' um-hand-many':''}`}>{s.hand.map((card,i)=><button type="button" className={`um-card-button${s.playable.includes(card.id)&&myTurn?' is-playable':''}`} key={card.id} data-uno-card={card.id} style={{'--i':i,'--fan-angle':`${Math.max(-5,Math.min(5,(i-(s.hand.length-1)/2)*1.2))}deg`,'--fan-lift':`${Math.min(12,Math.abs(i-(s.hand.length-1)/2)*1.5)}px`} as CSSProperties} disabled={disabled||!myTurn||animating||!!picked||!s.playable.includes(card.id)} aria-label={`Play ${unoCardName(card)}`} title={unoCardName(card)} onClick={()=>choose(card)}><UnoCardArt classic={classic} card={card}/></button>)}</div>
        <p className="um-hand-hint">{s.hand.length===1&&!own?.called?'One card left — hit UNO before someone catches you.':myTurn?'Highlighted cards can be played.':'Your cards are visible only to you.'}</p>
      </section>}
      {s.stage==='finished'&&<div className="um-finished"><span>WINNER</span><strong>{name(s.winner)}</strong>{dm&&<button type="button" className="um-primary" disabled={disabled} onClick={()=>{setSelected([...game.players]);act({type:'uno:reset'});}}>Back to lobby<ArrowRight size={16}/></button>}</div>}
      </div>
    </>}
    {(picked||pending&&playing)&&<div className="um-choice-shade" onKeyDown={e=>{if(e.key==='Escape'&&picked){e.preventDefault();e.stopPropagation();setChoice(null);}}}><div className="um-choice" ref={focus} role="dialog" aria-modal="true" aria-label={pending?(startingColor?'Choose the starting color':'Choose your roulette color'):picked?.color===null?'Choose the next color':'Choose a hand to swap'}><span className="um-kicker">{pending?(startingColor?'OPENING WILD':'COLOR ROULETTE'):picked?.color===null?'WILD CARD':'SEVEN · SWAP HANDS'}</span><h4>{pending?(startingColor?'Choose the starting color.':'Pick the color you’ll draw to.'):picked?.color===null?'Choose the next color.':'Whose hand do you want?'}</h4>{pending||picked?.color===null?<div className="um-color-picker">{colors.map(c=><button type="button" key={c} disabled={disabled||pending&&animating} style={{'--color':ink[c]} as CSSProperties} onClick={()=>{if(pending)act({type:startingColor?'uno:color':'uno:roulette',color:c});else if(picked)play(picked,{color:c});}}><span/>{c}</button>)}</div>:<div className="um-target-picker">{s.seats.filter(seat=>seat.playerId!==playerId&&!seat.out).map(seat=><button type="button" key={seat.playerId} disabled={disabled} onClick={()=>picked&&play(picked,{target:seat.playerId})}>{name(seat.playerId)}<span>{seat.count} cards</span></button>)}</div>}{picked&&<button type="button" className="um-quiet" onClick={()=>setChoice(null)}><X size={13}/>Cancel</button>}</div></div>}
  </div>;
}
