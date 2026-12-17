import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, RotateCw, Coins, LogOut, Undo2 } from 'lucide-react';
import type { Game } from '../server/minigames';
import type { Character } from '../server/characters';
import { rouletteOrder, rouletteColor, rouletteReturn, handValue, BLACKJACK_FLIP_MS, type CasinoCard, type CasinoView, type CasinoCardMotion } from '../server/casino';
import { randomId } from './random-id';
import './casino.css';

const fmt = (n: number) => n.toLocaleString('en-US');
const rouletteBetInfo = (key: string) => {
  if (key.startsWith('n:')) {
    const number = Number(key.slice(2));
    return { description: `Angka ${number} keluar.`, multiplier: rouletteReturn(key, number) };
  }
  const info: Record<string, [string, number]> = {
    red: ['Angka merah keluar; 0 tidak termasuk.', 1], black: ['Angka hitam keluar; 0 tidak termasuk.', 2],
    even: ['Angka genap 2–36 keluar; 0 tidak termasuk.', 2], odd: ['Angka ganjil 1–35 keluar.', 1],
    low: ['Angka 1–18 keluar.', 1], high: ['Angka 19–36 keluar.', 19],
    'd:1': ['Angka 1–12 keluar.', 1], 'd:2': ['Angka 13–24 keluar.', 13], 'd:3': ['Angka 25–36 keluar.', 25],
    'c:1': ['Angka 1, 4, 7, 10, …, 34 keluar.', 1], 'c:2': ['Angka 2, 5, 8, 11, …, 35 keluar.', 2], 'c:3': ['Angka 3, 6, 9, 12, …, 36 keluar.', 3],
  };
  const [description, winner] = info[key];
  return { description, multiplier: rouletteReturn(key, winner) };
};

function CasinoRules({ kind }: { kind: Game['kind'] }) {
  const rouletteRows = [
    ['n:17', 'Single number · 0–36', 'Satu angka yang kamu pilih keluar.'],
    ['red', 'Red / Black', 'Warna yang kamu pilih keluar.'],
    ['even', 'Even / Odd', 'Genap / ganjil sesuai pilihanmu.'],
    ['low', '1–18 / 19–36', 'Angka masuk rentang yang kamu pilih.'],
    ['d:1', '1st 12', rouletteBetInfo('d:1').description],
    ['d:2', '2nd 12', rouletteBetInfo('d:2').description],
    ['d:3', '3rd 12', rouletteBetInfo('d:3').description],
    ['c:1', 'Column 1', rouletteBetInfo('c:1').description],
    ['c:2', 'Column 2', rouletteBetInfo('c:2').description],
    ['c:3', 'Column 3', rouletteBetInfo('c:3').description],
  ];
  return <details className="casino-rules">
    <summary><span>Rules & payouts</span><small>Pengali gold & cara main</small></summary>
    <div className="casino-rules-content">
      <p className="casino-rules-intro"><strong>Semua pengali di sini sudah termasuk modal.</strong> {kind === 'roulette' ? 'Contoh: taruhan 10 GP dengan pengembalian 3× berarti kamu menerima 30 GP — untung bersih 20 GP.' : 'Contoh: blackjack dengan taruhan 10 GP mengembalikan 25 GP — untung bersih 15 GP.'}</p>
      {kind === 'roulette' ? <>
        <table className="casino-payout-table"><caption>Roulette · contoh taruhan 10 GP</caption><thead><tr><th>Bet</th><th>Menang kalau…</th><th>Total kembali</th><th>Dari 10 GP</th></tr></thead><tbody>
          {rouletteRows.map(([key, label, description]) => { const { multiplier } = rouletteBetInfo(key); return <tr key={key}><th scope="row">{label}</th><td>{description}</td><td><b>{multiplier}×</b></td><td>{multiplier * 10} GP <small>+{(multiplier - 1) * 10} GP bersih</small></td></tr>; })}
        </tbody></table>
        <p className="casino-rule-callout"><strong>Kalau keluar 0:</strong> hanya taruhan langsung ke angka 0 yang menang, dengan total kembali 36×. Semua taruhan warna, genap/ganjil, rentang, dozen, dan column kalah. Taruhan yang kalah tidak kembali.</p>
        <ol className="casino-rule-steps"><li>Pilih karakter lalu <b>Take seat</b>.</li><li>Saat DM membuka taruhan, pilih jumlah GP lalu klik kotak yang ingin kamu pasang. Setiap klik menambah taruhan sebesar jumlah itu.</li><li>Boleh memasang di beberapa kotak. <b>Clear bets</b> mengembalikan seluruh taruhanmu selama taruhan masih terbuka.</li><li>DM menekan <b>Close bets & spin</b>. Taruhan terkunci; setelah roda berhenti, hasil tiap kotak dihitung dan kemenangan masuk ke kantongmu.</li></ol>
      </> : <>
        <table className="casino-payout-table"><caption>Blackjack · contoh taruhan 10 GP</caption><thead><tr><th>Hasil</th><th>Kondisi</th><th>Total kembali</th><th>Dari 10 GP</th></tr></thead><tbody>
          <tr><th scope="row">Win</th><td>Nilaimu lebih tinggi dari dealer, atau dealer bust; nilaimu tidak lebih dari 21.</td><td><b>2×</b></td><td>20 GP <small>+10 GP bersih</small></td></tr>
          <tr><th scope="row">Blackjack</th><td>Dua kartu pertama: Ace + kartu bernilai 10. Dealer tidak blackjack; bukan hasil split.</td><td><b>2.5×</b></td><td>25 GP <small>+15 GP bersih</small></td></tr>
          <tr><th scope="row">Push</th><td>Sama-sama blackjack, atau nilai sama dan dealer bukan blackjack.</td><td><b>1×</b></td><td>10 GP <small>Modal kembali</small></td></tr>
          <tr><th scope="row">Lose / Bust</th><td>Kalah dari dealer, dealer blackjack sementara kamu tidak, atau nilaimu melewati 21. Kalau kamu bust, tetap kalah meskipun dealer juga bust.</td><td><b>0×</b></td><td>0 GP <small>Taruhan hilang</small></td></tr>
        </tbody></table>
        <dl className="casino-action-guide">
          <div><dt>Hit</dt><dd>Ambil satu kartu lagi. Lewat 21 berarti bust.</dd></div><div><dt>Stand</dt><dd>Berhenti mengambil kartu dan simpan nilaimu.</dd></div>
          <div><dt>Double down</dt><dd>Tambah taruhan sebesar taruhan tangan itu, ambil tepat satu kartu, lalu otomatis stand. Hanya saat masih dua kartu.</dd></div>
          <div><dt>Split</dt><dd>Pisahkan sepasang kartu dengan rank sama menjadi dua tangan. Tambah satu taruhan yang sama; tiap tangan dihitung sendiri. Maksimal empat tangan.</dd></div>
        </dl>
        <p><strong>Nilai kartu:</strong> 2–10 sesuai angkanya; J, Q, K bernilai 10; Ace bernilai 1 atau 11. Dealer memakai enam dek, memeriksa blackjack, dan berhenti di semua nilai 17 termasuk soft 17. Pemain yang bust tidak bisa push.</p>
        <p>Double boleh setelah split. Split Ace mendapat satu kartu per tangan; 21 dari split membayar total 2×, bukan 2.5×. Jika pembayaran menyisakan 0.5 GP, bagian itu masuk sebagai 5 SP. Tidak ada insurance atau surrender.</p>
        <p>Sesudah <b>Place bet</b>, DM membagikan kartu. Saat giliranmu, pilih aksi di bawah meja. Setelah semua pemain selesai, DM menekan <b>Play dealer hand</b> untuk menyelesaikan ronde.</p>
      </>}
      <p className="casino-rule-footer">Taruhan langsung memakai GP karakter. Menutup jendela atau terputus koneksi tetap menyimpan kursi dan taruhanmu. Keluar dari kursi saat betting mengembalikan taruhan; DM juga bisa <b>Cancel & refund</b> untuk membatalkan ronde dan mengembalikan semua taruhan.</p>
    </div>
  </details>;
}
const seatColors = ['#dfbd7b', '#8cbac5', '#bc9dcf', '#b1c18b'];
const suits = [
  'M0 -13 C-5 -6 -13 -3 -11 4 C-9 11 -3 10 0 6 C-1 11 -2 13 -5 15 H5 C2 13 1 11 0 6 C3 10 9 11 11 4 C13 -3 5 -6 0 -13Z',
  'M0 12 C-17 1 -14 -11 -6 -11 C-2 -11 0 -8 0 -6 C0 -8 2 -11 6 -11 C14 -11 17 1 0 12Z',
  'M0 -14 L11 0 L0 14 L-11 0Z',
  'M0 -4 C-12 -16 -15 8 -3 6 C-4 11 -5 13 -7 15 H7 C5 13 4 11 3 6 C15 8 12 -16 0 -4 C-11 -9 -5 -21 0 -14 C5 -21 11 -9 0 -4Z',
];
const pips: Record<number, [number,number][]> = {
  1:[[44,62]], 2:[[44,34],[44,90]], 3:[[44,30],[44,62],[44,94]],
  4:[[29,34],[59,34],[29,90],[59,90]], 5:[[29,30],[59,30],[44,62],[29,94],[59,94]],
  6:[[29,30],[59,30],[29,62],[59,62],[29,94],[59,94]],
  7:[[29,30],[59,30],[29,62],[59,62],[29,94],[59,94],[44,46]],
  8:[[29,30],[59,30],[29,62],[59,62],[29,94],[59,94],[44,46],[44,78]],
  9:[[29,28],[59,28],[29,51],[59,51],[29,75],[59,75],[29,98],[59,98],[44,62]],
  10:[[29,28],[59,28],[29,51],[59,51],[29,75],[59,75],[29,98],[59,98],[44,39],[44,86]],
};

export function PlayingCard({ card }: { card: CasinoCard | null }) {
  const id = useId().replace(/:/g, '');
  const rank = card ? ({ 1:'A', 11:'J', 12:'Q', 13:'K' }[card.rank] ?? String(card.rank)) : '';
  const ink = card && [1,2].includes(card.suit) ? '#9e2938' : '#202a30';
  const suit = (x: number, y: number, scale = 0.6, turn = 0) => <path d={suits[card!.suit]} transform={`translate(${x} ${y}) rotate(${turn}) scale(${scale})`} />;
  return <svg className={`casino-card${card ? '' : ' card-back'}`} viewBox="0 0 88 124" role="img" aria-label={card ? `${rank} ${['spades','hearts','diamonds','clubs'][card.suit]}` : 'Face-down card'}>
    <defs>
      <linearGradient id={`paper${id}`} x2="0.7" y2="1"><stop stopColor="#fffdf7"/><stop offset="1" stopColor="#e7e2d6"/></linearGradient>
      <pattern id={`back${id}`} width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 4L4 0L8 4L4 8Z" fill="none" stroke="#c0b491" strokeWidth=".5" opacity=".5"/></pattern>
    </defs>
    <rect x=".7" y=".7" width="86.6" height="122.6" rx="6" fill={`url(#paper${id})`} stroke="#c9c2b3"/>
    {card ? <g fill={ink}>
      <g><text x="11" y="18" textAnchor="middle" fontSize="15" fontFamily="Georgia, serif" fontWeight="bold">{rank}</text>{suit(11,28,.32)}</g>
      <g transform="rotate(180 44 62)"><text x="11" y="18" textAnchor="middle" fontSize="15" fontFamily="Georgia, serif" fontWeight="bold">{rank}</text>{suit(11,28,.32)}</g>
      {card.rank <= 10 ? pips[card.rank].map(([x,y], i) => <g key={i}>{suit(x,y,card.rank === 1 ? 1.35 : .54,y > 62 ? 180 : 0)}</g>) : <>
        <rect x="23" y="21" width="42" height="82" rx="1" fill="none" stroke={ink} strokeWidth=".7"/>
        {[false,true].map(flip => <g key={String(flip)} transform={flip ? 'rotate(180 44 62)' : undefined}>
          <path d="M27 60L31 48L37 51L44 43L51 51L57 48L61 60Z" fill="#bda16a"/>
          <path d="M33 47V37L38 40L44 33L50 40L55 37V47Z" fill="none" stroke={ink} strokeWidth="1.2"/>
          <path d="M38 49Q44 56 50 49L48 60H40Z" fill={ink}/>
          <path d="M27 62L39 55L44 62L49 55L61 62" fill="none" stroke="#bda16a" strokeWidth="2"/>
        </g>)}
        {suit(44,77,.44)}
      </>}
    </g> : <>
      <rect x="5" y="5" width="78" height="114" rx="3" fill="#173e42"/>
      <rect x="8" y="8" width="72" height="108" rx="2" fill={`url(#back${id})`} stroke="#b9ad88" strokeWidth=".7"/>
      <path d="M44 30L62 62L44 94L26 62Z" fill="#173e42" stroke="#d4c29a"/>
      <path d={suits[0]} transform="translate(44 61) scale(.8)" fill="#d4c29a"/>
    </>}
  </svg>;
}

export function AnimatedPlayingCard({ card, motion, seat, hand = 0, index, serverNow }: { card: CasinoCard | null; motion?: CasinoCardMotion; seat: number; hand?: number; index: number; serverNow: number }) {
  const slot = useRef<HTMLDivElement>(null), turn = useRef<HTMLDivElement>(null);
  const cue = motion?.cards.find(c => c.seat === seat && c.hand === hand && c.index === index);
  const elapsed = motion ? Math.max(0, serverNow - motion.startedAt) : Infinity;
  const ready = !!card && (!cue || motion?.complete || (cue.flipAt !== undefined && elapsed >= cue.flipAt + BLACKJACK_FLIP_MS / 2));
  const [shown, setShown] = useState(ready);
  useLayoutEffect(() => {
    const animations: Animation[] = [];
    let timer: number | undefined;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setShown(!!card && (reduced || ready));
    if (motion && cue && !motion.complete && elapsed < motion.endsAt - motion.startedAt && !reduced) {
      if (motion.kind !== 'reveal' && slot.current) animations.push(slot.current.animate([
        { transform:'translate(48px, -32px) rotate(-9deg)', opacity:0 },
        { transform:'translate(0, 0) rotate(0deg)', opacity:1 },
      ], { delay:cue.at, duration:350, easing:'cubic-bezier(.18,.75,.3,1)', fill:'both' }));
      if (card && cue.flipAt !== undefined && turn.current) {
        animations.push(turn.current.animate([{ transform:'rotateY(180deg)' }, { transform:'rotateY(0deg)' }], { delay:cue.flipAt, duration:BLACKJACK_FLIP_MS, easing:'cubic-bezier(.3,.05,.25,1)', fill:'both' }));
        if (!ready) timer = window.setTimeout(() => setShown(true), Math.max(0, cue.flipAt + BLACKJACK_FLIP_MS / 2 - elapsed));
      }
      for (const animation of animations) animation.currentTime = elapsed;
    }
    return () => { if (timer !== undefined) window.clearTimeout(timer); for (const animation of animations) animation.cancel(); };
  }, [motion?.startedAt, motion?.complete, motion?.kind, cue?.at, cue?.flipAt, card?.rank, card?.suit]);
  const faceUp = !!card && shown;
  const label = faceUp ? `${({ 1:'A', 11:'J', 12:'Q', 13:'K' }[card.rank] ?? card.rank)} ${['spades','hearts','diamonds','clubs'][card.suit]}` : 'Face-down card';
  return <div ref={slot} className={`casino-card-shell${faceUp ? '' : ' is-face-down'}`} role="img" aria-label={label} aria-busy={!!card && !shown}>
    <div ref={turn} className="casino-card-turn">
      <div className="casino-card-face casino-card-front" aria-hidden="true">{card && <PlayingCard card={card}/>}</div>
      <div className="casino-card-face casino-card-back" aria-hidden="true"><PlayingCard card={null}/></div>
    </div>
  </div>;
}

export function RouletteWheel({ table }: { table: CasinoView }) {
  const wheel = useRef<SVGGElement>(null), ball = useRef<SVGGElement>(null), drop = useRef<SVGGElement>(null);
  const [settling, setSettling] = useState(false);
  const id = useId().replace(/:/g, '');
  const spin = table.spin;
  const angle = spin ? 3240 + (360 - rouletteOrder.indexOf(spin.number) * 360 / 37) % 360 : 0;
  useEffect(() => {
    if (!spin || table.status !== 'spinning') { setSettling(false); return; }
    const elapsed = Math.max(0, table.serverNow - spin.startedAt);
    const duration = spin.endsAt - spin.startedAt;
    setSettling(elapsed >= duration * .7);
    const timer = elapsed < duration * .7 ? window.setTimeout(() => setSettling(true), duration * .7 - elapsed) : undefined;
    const animations: Animation[] = [];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced && elapsed < duration && wheel.current && ball.current && drop.current) {
      animations.push(wheel.current.animate([{ transform:'rotate(0deg)' },{ transform:`rotate(${angle}deg)` }], { duration, easing:'cubic-bezier(.15,.5,.35,1)', fill:'both' }));
      animations.push(ball.current.animate([{ transform:'rotate(-4320deg)' },{ transform:'rotate(0deg)' }], { duration, easing:'cubic-bezier(.18,.45,.3,1)', fill:'both' }));
      // The ball circles the outer track before dropping and lightly rattling
      // into its final pocket. Every animation seeks the same server timeline.
      animations.push(drop.current.animate([
        { transform:'translateY(-46px)', offset:0 }, { transform:'translateY(-46px)', offset:.65 },
        { transform:'translateY(9px)', offset:.78 }, { transform:'translateY(-7px)', offset:.85 },
        { transform:'translateY(4px)', offset:.9 }, { transform:'translateY(-2px)', offset:.95 },
        { transform:'translateY(0px)', offset:1 },
      ], { duration, easing:'linear', fill:'both' }));
      for (const animation of animations) animation.currentTime = elapsed;
    }
    return () => { if (timer !== undefined) window.clearTimeout(timer); for (const animation of animations) animation.cancel(); };
  }, [spin?.startedAt, angle, table.status]);
  const point = (r: number, deg: number) => { const a = deg * Math.PI / 180; return [200 + r * Math.cos(a), 200 + r * Math.sin(a)]; };
  const landed = table.status === 'settled' && spin;
  return <div className={`casino-wheel-stage${table.status === 'spinning' ? ' wheel-in-motion' : ''}`}>
  <svg className="casino-wheel" viewBox="0 0 400 400" role="img" aria-label={landed ? `Roulette result: ${spin.number} ${rouletteColor(spin.number)}` : 'European roulette wheel'}>
    <defs><radialGradient id={`wood${id}`}><stop stopColor="#725036"/><stop offset=".75" stopColor="#38291f"/><stop offset="1" stopColor="#201b16"/></radialGradient><radialGradient id={`hub${id}`}><stop stopColor="#d7c39b"/><stop offset=".55" stopColor="#a48b5e"/><stop offset="1" stopColor="#473b2a"/></radialGradient></defs>
    <circle cx="200" cy="200" r="195" fill={`url(#wood${id})`} stroke="#89724e" strokeWidth="2"/>
    <circle cx="200" cy="200" r="183" fill="#171e1d" stroke="#bdab7a" strokeWidth="1"/>
    <g ref={wheel} style={{ transform:`rotate(${angle}deg)`, transformOrigin:'200px 200px' }}>
      {rouletteOrder.map((n,i) => {
        const start = -90 + (i-.5)*360/37, end = start+360/37;
        const a=point(174,start), b=point(174,end), c=point(125,end), d=point(125,start);
        const label=point(153,-90+i*360/37);
        return <g key={n}><path d={`M${a} A174 174 0 0 1 ${b} L${c} A125 125 0 0 0 ${d}Z`} fill={n === 0 ? '#346b50' : rouletteColor(n) === 'red' ? '#8a343a' : '#1a2526'} stroke="#b3a483" strokeWidth=".65"/><text x={label[0]} y={label[1]} transform={`rotate(${i*360/37} ${label[0]} ${label[1]})`} fill="#fff9e8" textAnchor="middle" dominantBaseline="central" fontSize="12" fontFamily="Georgia, serif">{n}</text></g>;
      })}
      <circle cx="200" cy="200" r="121" fill={`url(#wood${id})`} stroke="#9a8159"/>
      <circle cx="200" cy="200" r="86" fill="none" stroke="#a38e6655"/>
      {[0,90,180,270].map(deg => <path key={deg} d="M192 198L196 141Q200 133 204 141L208 198Z" transform={`rotate(${deg} 200 200)`} fill={`url(#hub${id})`}/>)}
      <circle cx="200" cy="200" r="20" fill={`url(#hub${id})`} stroke="#b5a17c"/>
      <circle cx="200" cy="200" r="8" fill="#d9caa7"/>
    </g>
    {spin && <g ref={ball} style={{ transformOrigin:'200px 200px' }}><g ref={drop}><circle cx="200" cy="66" r="5.5" fill="#0008" transform="translate(1 2)"/><circle cx="200" cy="66" r="5" fill="#f7f1d9"/><circle cx="198.8" cy="64.8" r="1.5" fill="#fff"/></g></g>}
    <path d="M193 7L200 19L207 7" fill="#d6c598"/>
  </svg>
  <div className={`casino-wheel-caption${landed ? ' wheel-landed' : ''}`} role="status" aria-live="polite">
    {landed ? <><b className={`number-${rouletteColor(spin.number)}`}>{spin.number}</b><span>{rouletteColor(spin.number).toUpperCase()}<small>FINAL RESULT</small></span></> : table.status === 'spinning' ? <span>{settling ? 'Ball settling…' : 'Wheel in motion'}<small>{settling ? 'WATCH THE POCKET' : 'ALL BETS LOCKED'}</small></span> : <span>Ready to spin<small>WAITING FOR THE DEALER</small></span>}
  </div>
  </div>;
}

type Props = { game: Game; characters: Character[]; playerId: string; dm: boolean; disabled: boolean; name: (id:string) => string; online: (id:string) => boolean; send: (action:Record<string,unknown>) => void };
export default function CasinoTable({ game, characters, playerId, dm, disabled: networkDisabled, name, online, send }: Props) {
  const table = game.casino as CasinoView;
  const own = characters.filter(c => c.ownerId === playerId);
  const [selectedChar, setSelectedChar] = useState(own[0]?.id ?? '');
  const [amount, setAmount] = useState('10');
  if (!table) return <p>Loading table…</p>;
  const cardBusy = game.kind === 'blackjack' && !!table.cardMotion && !table.cardMotion.complete;
  const disabled = networkDisabled || cardBusy;
  const handCovered = (seat: number, hand = 0) => cardBusy && table.cardMotion!.cards.some(c => c.seat === seat && c.hand === hand);
  const animatedCard = (card: CasinoCard | null, seat: number, hand: number, index: number) => <AnimatedPlayingCard key={`${table.round}-${hand}-${index}`} card={card} motion={table.cardMotion} seat={seat} hand={hand} index={index} serverNow={table.serverNow}/>;
  const myIndex = table.seats.findIndex(s => s?.playerId === playerId), me = table.seats[myIndex];
  const myCharacter = characters.find(c => c.id === (me?.characterId ?? selectedChar)) ?? own[0];
  const playing = table.status === 'players' && !cardBusy;
  const canBet = !dm && !!me && table.status === 'betting' && !disabled;
  const active = table.seats[table.turn], hand = active?.hands[table.hand];
  const mine = playing && myIndex === table.turn && !dm;
  const betAmount = Number(amount);
  const validAmount = Number.isInteger(betAmount) && betAmount > 0 && betAmount <= 1000000;
  const act = (type: string, data: Record<string,unknown> = {}) => send({ type, requestId: randomId(), round: table.round, turnVersion: table.turnVersion, ...data });
  const wager = (key?: string) => act('casino:bet', { amount: betAmount, key });
  const statuses = { lobby:'Waiting for the dealer', betting:'Place your bets', spinning:'No more bets', dealing:'Dealing cards…', players:cardBusy ? 'Drawing card…' : active ? `${name(active.playerId)}’s turn` : 'Player turns', dealer:cardBusy ? 'Drawing card…' : 'Dealer’s turn', revealing:'Dealer reveals…', settled:table.note || 'Round complete' };
  const field = (key: string, label: string, className = '', showPayout = false) => {
    const { description, multiplier } = rouletteBetInfo(key);
    const example = validAmount ? betAmount : 10;
    const hint = `${label}: ${description} Menang: total kembali ${multiplier}× termasuk modal. Taruhan ${fmt(example)} GP → ${fmt(example * multiplier)} GP; untung bersih ${fmt(example * (multiplier - 1))} GP.`;
    const winning = table.status === 'settled' && table.spin && rouletteReturn(key, table.spin.number) > 0;
    return <button type="button" key={key} className={`casino-field ${className}${winning ? ' winning-field' : ''}`} disabled={!canBet || !validAmount || betAmount > (myCharacter?.currency?.gp ?? 0)} onClick={() => wager(key)} title={hint} aria-label={`Bet ${amount} GP on ${label}, total return ${multiplier}× including stake. ${description}`}>
    <span>{label}</span>{showPayout && <small>{multiplier}× return</small>}
    <i className="casino-bet-markers">{table.seats.map((s,i) => { const bet=s?.bets.find(b=>b.key===key); return bet ? <b key={i} style={{ background:seatColors[i] }} title={`${name(s!.playerId)}: ${fmt(bet.amount)} GP`}>{i+1}</b> : null; })}</i>
  </button>;
  };
  return <div className={`casino casino-${game.kind}${table.status === 'spinning' ? ' is-spinning' : ''}${table.status === 'revealing' ? ' is-revealing' : ''}`}>
    <div className="casino-statusbar"><div><i className={table.status === 'betting' ? 'is-open' : ''}/><span role="status">{statuses[table.status]}</span></div><small>ROUND {table.round.toString().padStart(2,'0')}<span> / </span>{dm ? 'DEALER' : myIndex >= 0 ? `SEAT ${myIndex+1}` : 'SPECTATOR'}</small></div>
    <CasinoRules kind={game.kind}/>
    <div className="casino-felt">
      {game.kind === 'roulette' ? <div className="casino-roulette-layout">
        <div className="casino-wheel-side"><RouletteWheel table={table}/><div className="casino-history" aria-label="Recent results">{table.history.length ? table.history.map((n,i)=><b className={`number-${rouletteColor(n)}`} key={`${table.round}-${i}`}>{n}</b>) : <span>EUROPEAN ROULETTE · SINGLE ZERO</span>}</div></div>
        <div className="casino-betting-layout">
          <div className="casino-table-caption"><span>STRAIGHT UP <b>36× return</b></span><small>Total return includes your stake</small></div>
          <div className="casino-number-grid">{field('n:0','0','zero number-green')}{[3,2,1].flatMap(row=>Array.from({length:12},(_,i)=>{const n=i*3+row;return field(`n:${n}`,String(n),`number-${rouletteColor(n)}`);} ))}</div>
          <div className="casino-dozens">{[1,2,3].map(n=>field(`d:${n}`,['1st 12','2nd 12','3rd 12'][n-1],'',true))}</div>
          <div className="casino-outside">{field('low','1–18','',true)}{field('even','EVEN','',true)}{field('red','RED','number-red',true)}{field('black','BLACK','number-black',true)}{field('odd','ODD','',true)}{field('high','19–36','',true)}</div>
          <div className="casino-columns">{[1,2,3].map(n=>field(`c:${n}`,`Column ${n}`,'',true))}</div>
          <p className="casino-table-note">Zero wins only a straight-up bet on 0.</p>
        </div>
      </div> : <div className="casino-blackjack-layout">
        <div className="casino-dealer-label"><span>DEALER</span><b>{handCovered(-1) ? '…' : table.dealer.length && !table.dealer.includes(null) ? handValue(table.dealer as CasinoCard[]).total : table.dealer[0] ? handValue([table.dealer[0]]).total : '—'}</b></div>
        <div className="casino-dealer-cards">{table.dealer.length ? table.dealer.map((card,i)=>animatedCard(card,-1,0,i)) : <><div className="casino-card-outline"/><div className="casino-card-outline"/></>}</div>
        <div className="casino-blackjack-print"><span>BLACKJACK PAYS <b>3 TO 2</b></span><small>Dealer stands on all 17s · Six decks</small></div>
        {playing && <p className="casino-turn-note">{mine ? 'Your turn — choose an action below.' : `Waiting for ${active ? name(active.playerId) : 'players'}${active && !online(active.playerId) ? ' · Offline' : ''}`}</p>}
        {(table.status === 'dealing' || table.status === 'revealing') && <p className="casino-turn-note casino-reveal-note" role="status">{table.status === 'dealing' ? 'Cards on the table…' : 'Dealer’s hand is unfolding…'}</p>}
      </div>}
      <div className="casino-seats">{table.seats.map((seat,i)=><section key={i} className={`casino-seat${seat?.playerId === playerId ? ' my-seat' : ''}${playing && table.turn === i ? ' active-seat' : ''}`} style={{ '--seat-color':seatColors[i] } as React.CSSProperties}>
        <div className="casino-seat-heading"><span><i/>{String(i+1).padStart(2,'0')}</span>{seat && (dm || seat.playerId === playerId) && ['lobby','betting','settled'].includes(table.status) && <button className="casino-seat-leave" type="button" disabled={disabled} title={dm ? 'Remove from seat and refund wager' : 'Leave seat and refund wager'} onClick={()=>act(dm ? 'casino:kick':'casino:leave',{seat:i})}><LogOut size={13}/></button>}</div>
        {seat ? <>
          <strong title={name(seat.playerId)}>{name(seat.playerId)}{seat.playerId === playerId && <small> YOU</small>}{!online(seat.playerId) && <small> · OFFLINE</small>}</strong><span className="casino-character-name">{seat.characterName}</span>
          {game.kind === 'blackjack' && !!seat.hands.length && <div className={`casino-player-hands${seat.hands.length > 1 ? ' split-hands' : ''}`}>{seat.hands.map((h,j)=><div className={`casino-player-hand${playing && table.turn === i && table.hand === j ? ' hand-active' : ''}${h.result ? ' hand-resolved' : ''}`} key={j}><div className="casino-hand-cards">{h.cards.map((card,k)=>animatedCard(card,i,j,k))}</div><span>{handCovered(i,j) ? 'Revealing…' : <>{handValue(h.cards).total}{h.result ? ` · ${h.result}` : h.done ? handValue(h.cards).total > 21 ? ' · Bust' : ' · Stand' : ''}</>}{seat.hands.length > 1 ? ` · ${fmt(h.bet)} GP` : ''}</span></div>)}</div>}
          <div className="casino-seat-wager"><span>Wager</span><b>{fmt(seat.wager)} <small>GP</small></b></div>
          {table.status === 'settled' && seat.wager > 0 && <div className={`casino-net ${seat.payout >= seat.wager ? 'positive' : 'negative'}`}>{seat.payout >= seat.wager ? '+' : '−'}{fmt(Math.abs(seat.payout-seat.wager))} GP <small>net</small></div>}
        </> : <div className="casino-empty-seat"><span>Open seat</span><button type="button" disabled={disabled || dm || myIndex >= 0 || !myCharacter || !['lobby','betting','settled'].includes(table.status)} onClick={()=>act('casino:seat',{seat:i,characterId:myCharacter?.id})}>{dm ? 'Awaiting player' : 'Take seat'}<ArrowRight size={13}/></button></div>}
      </section>)}</div>
    </div>
    {!dm && <div className="casino-player-bar">
      <div className="casino-wallet"><Coins size={17}/><div><small>YOUR POCKET</small><b>{fmt(myCharacter?.currency?.gp ?? 0)} <span>GP</span>{!!myCharacter?.currency?.sp && <small> + {fmt(myCharacter.currency.sp)} SP</small>}</b></div></div>
      {myIndex < 0 ? <label className="casino-character-select">Play as<select aria-label="Character to use for casino wagers" value={myCharacter?.id ?? ''} disabled={disabled} onChange={e=>setSelectedChar(e.target.value)}><option value="" disabled>Select character</option>{own.map(c=><option key={c.id} value={c.id}>{c.build.name}</option>)}</select>{!own.length && <small>Create a character before taking a seat.</small>}</label> : table.status === 'betting' ? <>
        <div className="casino-denominations">{[1,5,10,25,100].map(n=><button type="button" key={n} aria-pressed={Number(amount)===n} disabled={disabled} onClick={()=>setAmount(String(n))}>{n}</button>)}</div>
        <label className="casino-bet-amount">BET SIZE<div><input aria-label="Wager in GP" type="number" min="1" max="1000000" step="1" value={amount} onChange={e=>setAmount(e.target.value)}/><span>GP</span></div></label>
        {game.kind === 'blackjack' && <button className="casino-primary" disabled={!canBet || !validAmount || betAmount > (myCharacter?.currency?.gp ?? 0)} onClick={()=>wager()}>Place bet</button>}
        <button className="casino-text-button" disabled={disabled || !me?.escrow} onClick={()=>act('casino:clear')}><Undo2 size={14}/>Clear bets</button>
      </> : mine ? <div className="casino-hand-actions"><button disabled={disabled} onClick={()=>act('casino:hit')}>Hit</button><button disabled={disabled} onClick={()=>act('casino:stand')}>Stand</button><button disabled={disabled || hand?.cards.length !== 2 || (myCharacter?.currency?.gp ?? 0) < (hand?.bet ?? 0)} onClick={()=>act('casino:double')}>Double down</button><button disabled={disabled || hand?.cards.length !== 2 || hand.cards[0].rank !== hand.cards[1].rank || me!.hands.length >= 4 || (myCharacter?.currency?.gp ?? 0) < (hand?.bet ?? 0)} onClick={()=>act('casino:split')}>Split</button></div> : <span className="casino-player-hint">{cardBusy || table.status === 'revealing' ? 'Watch the cards. Results follow the reveal.' : table.status === 'settled' ? 'Winnings have been returned to your character’s pocket.' : table.status === 'lobby' ? 'Take a seat. The dealer will open betting.' : 'Wagers are locked until this round ends.'}</span>}
    </div>}
    {dm && <div className="casino-dealer-bar"><div><span>DEALER CONTROLS</span><small>Four seats · Bets use character gold</small></div><div className="casino-dealer-actions">
      {['lobby','settled'].includes(table.status) && <button className="casino-primary" disabled={disabled} onClick={()=>act('casino:open')}>Open betting<ArrowRight size={15}/></button>}
      {table.status === 'betting' && <button className="casino-primary" disabled={disabled || !table.seats.some(s=>s?.escrow)} onClick={()=>act(game.kind === 'roulette' ? 'casino:spin':'casino:deal')}>{game.kind === 'roulette' ? <RotateCw size={15}/> : null}{game.kind === 'roulette' ? 'Close bets & spin':'Close bets & deal'}</button>}
      {playing && <button disabled={disabled} onClick={()=>act('casino:force-stand')}>Stand for {active ? name(active.playerId) : 'player'}</button>}
      {table.status === 'dealer' && <button className="casino-primary" disabled={disabled} onClick={()=>act('casino:dealer')}>Play dealer hand<ArrowRight size={15}/></button>}
      {!['lobby','settled'].includes(table.status) && <button className="casino-text-button" disabled={networkDisabled} onClick={()=>{if(confirm('Cancel this round and return every wager to its character?'))act('casino:cancel');}}>Cancel & refund</button>}
    </div></div>}
  </div>;
}
