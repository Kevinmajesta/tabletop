import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Game } from '../server/minigames';
import type { MahjongView } from '../server/mahjong';
import './mahjong.css';

type Member = { id: string; name: string; online: boolean };
type Props = {
  game: Game;
  playerId: string;
  members: Member[];
  dm: boolean;
  disabled: boolean;
  send: (action: Record<string, unknown>) => void;
};
type Seat = MahjongView['seats'][number];

const numerals = '一二三四五六七八九';
const honors = '東南西北白發中';
const windNames = ['Timur', 'Selatan', 'Barat', 'Utara'];
const windLabels = ['E', 'S', 'W', 'N'];
const money = new Intl.NumberFormat('id-ID');
const drawLabels: Record<string, string> = {
  荒牌平局: 'Ubin habis', 九種九牌: 'Sembilan jenis terminal atau honor', 四風連打: 'Empat buangan angin yang sama',
  四家立直: 'Empat pemain Riichi', 四開槓: 'Empat Kan', 三家和: 'Tiga klaim Ron', 流し満貫: 'Nagashi Mangan',
};
const yakuLabels: Record<string, string> = {
  立直: 'Riichi', ダブル立直: 'Double Riichi', 一発: 'Ippatsu', 門前清自摸和: 'Menzen Tsumo', 断幺九: 'Tanyao',
  断么九: 'Tanyao', 平和: 'Pinfu', 一盃口: 'Iipeikou', 二盃口: 'Ryanpeikou', 七対子: 'Chiitoitsu',
  三色同順: 'Sanshoku Doujun', 一気通貫: 'Ittsu', 混全帯幺九: 'Chanta', 純全帯幺九: 'Junchan', 対々和: 'Toitoi',
  三暗刻: 'Sanankou', 混一色: 'Honitsu', 清一色: 'Chinitsu', ドラ: 'Dora', 赤ドラ: 'Aka Dora', 裏ドラ: 'Ura Dora',
  海底摸月: 'Haitei', 河底撈魚: 'Houtei', 嶺上開花: 'Rinshan Kaihou', 槍槓: 'Chankan', 国士無双: 'Kokushi Musou',
};
const spots: Record<string, number[][]> = {
  '1': [[50, 50]], '2': [[50, 28], [50, 72]], '3': [[28, 23], [50, 50], [72, 77]],
  '4': [[28, 27], [72, 27], [28, 73], [72, 73]],
  '5': [[28, 23], [72, 23], [50, 50], [28, 77], [72, 77]],
  '6': [[30, 22], [70, 22], [30, 50], [70, 50], [30, 78], [70, 78]],
  '7': [[25, 20], [50, 30], [75, 20], [30, 51], [70, 51], [30, 78], [70, 78]],
  '8': [[30, 17], [70, 17], [30, 39], [70, 39], [30, 61], [70, 61], [30, 83], [70, 83]],
  '9': [[23, 22], [50, 22], [77, 22], [23, 50], [50, 50], [77, 50], [23, 78], [50, 78], [77, 78]],
};

function tileName(tile: string) {
  const [suit, value] = tile;
  const number = Number(value) || 5;
  if (suit === 'z') return ['Timur', 'Selatan', 'Barat', 'Utara', 'Naga putih', 'Naga hijau', 'Naga merah'][number - 1];
  return `${number} ${{ m: 'karakter', p: 'lingkaran', s: 'bambu' }[suit]}${value === '0' ? ' merah' : ''}`;
}

function TileFace({ tile }: { tile?: string }) {
  if (!tile) return <span className="mj-tile mj-back" aria-hidden="true" />;
  const [suit, value] = tile;
  const number = Number(value) || 5;
  return <span className={`mj-tile mj-${suit}${value === '0' ? ' mj-red' : ''}`} aria-hidden="true">
    {suit === 'm' && <><b>{numerals[number - 1]}</b><em>萬</em></>}
    {suit === 'z' && (number === 5 ? <i className="mj-white-dragon" /> : <b data-honor={number}>{honors[number - 1]}</b>)}
    {(suit === 'p' || suit === 's') && spots[String(number)].map(([x, y], index) =>
      <i key={index} className={number === 5 && index === 2 || suit === 's' && number === 1 ? 'mj-pip-red' : ''}
        style={{ left: `${x}%`, top: `${y}%` }} />)}
  </span>;
}

function TileSet({ tiles }: { tiles: string[] }) {
  return <span className="mj-tiles" aria-label={tiles.map(tileName).join(', ')}>
    {tiles.map((tile, index) => <TileFace key={index} tile={tile} />)}
  </span>;
}

function Melds({ melds }: { melds: string[][] }) {
  return <div className="mj-melds">{melds.map((tiles, index) => <TileSet tiles={tiles} key={index} />)}</div>;
}

function Clock({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [deadline]);
  if (!deadline) return null;
  return <span className="mj-clock" aria-label="Waktu klaim">{Math.max(0, Math.ceil((deadline - now) / 1000))} dtk</span>;
}

function Lobby({ game, members, dm, disabled, send }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const players = selected.filter(id => members.some(member => member.id === id));
  return <div className="mj-table mj-lobby">
    <section>
      <TileSet tiles={['m3', 'p5', 'z6']} />
      <h3>Meja Mahjong Riichi</h3>
      <p>Satu pertandingan Timur untuk empat pemain.</p>
      {dm && <p>DM boleh ikut duduk atau menonton.</p>}
    </section>
    {dm ? <fieldset>
      <legend>Pilih pemain · {players.length}/4</legend>
      <div className="mj-roster">{members.map(member => <label key={member.id}>
        <input type="checkbox" checked={players.includes(member.id)} disabled={disabled || !players.includes(member.id) && players.length === 4}
          onChange={event => setSelected(event.target.checked ? [...players, member.id] : players.filter(id => id !== member.id))} />
        <span>{member.name}</span><small>{member.online ? 'Online' : 'Offline'}</small>
      </label>)}</div>
      <button type="button" className="mj-primary" disabled={disabled || players.length !== 4}
        onClick={() => send({ type: 'mahjong:start', round: game.round, players })}>Mulai pertandingan</button>
    </fieldset> : <p role="status">Menunggu DM mengisi empat kursi.</p>}
  </div>;
}

function Settlement({ view, name, next, disabled }: {
  view: MahjongView;
  name: (id?: string) => string;
  next: (() => void) | null;
  disabled: boolean;
}) {
  if (view.stage === 'finished') {
    const ordered = [...view.seats].sort((a, b) => (a.rank ?? 4) - (b.rank ?? 4));
    return <section className="mj-settlement" aria-label="Hasil pertandingan">
      <h3>Hasil pertandingan</h3>
      <ol>{ordered.map(seat => <li key={seat.playerId}>{name(seat.playerId)} <b>{money.format(seat.points)}</b></li>)}</ol>
    </section>;
  }
  const result = view.result;
  if (!result) return null;
  return <section className="mj-settlement" aria-label="Hasil ronde">
    <h3>{result.kind === 'draw' ? drawLabels[result.reason ?? ''] ?? 'Ronde seri'
      : `${result.kind === 'ron' ? 'Ron' : 'Tsumo'} · ${name(result.winner)}`}</h3>
    {result.from && <p>Dari buangan {name(result.from)}</p>}
    {result.tiles && <div className="mj-winning"><TileSet tiles={result.tiles} /><Melds melds={result.melds ?? []} /></div>}
    {result.ura?.length ? <div className="mj-ura">Ura Dora <TileSet tiles={result.ura} /></div> : null}
    {result.yaku && <p>{result.yaku.map(yaku => yakuLabels[yaku.name] ?? yaku.name.replace(/^役牌 /, '')).join(' · ')}</p>}
    {result.points !== undefined && <p><b>{money.format(result.points)} poin</b>
      {result.yakuman ? ` · Yakuman ×${result.yakuman}` : ` · ${result.han} han · ${result.fu} fu`}</p>}
    <ul>{result.adjustments.map(({ playerId, points }) => <li key={playerId}>{name(playerId)} <b>{points > 0 ? '+' : ''}{money.format(points)}</b></li>)}</ul>
    {next && <button type="button" className="mj-primary" disabled={disabled} onClick={next}>Lanjut</button>}
  </section>;
}

function SeatView({ seat, position, name, local, active }: {
  seat: Seat; position: string; name: string; local: boolean; active: boolean;
}) {
  return <div className={`mj-seat mj-${position}`} data-mj-seat={seat.playerId}>
    <div className={`mj-name${active ? ' mj-active' : ''}`}>
      <span className="mj-wind" aria-label={windNames[seat.wind]}>{windLabels[seat.wind]}</span>
      <strong title={name}>{name}</strong><span>{money.format(seat.points)}</span>
      {seat.riichi && <small>Riichi</small>}
    </div>
    {!local && <div className="mj-hidden-hand" aria-label={`${seat.count} ubin tertutup`}>
      {Array.from({ length: seat.count }, (_, index) => <TileFace key={index} />)}
    </div>}
    <Melds melds={seat.melds} />
  </div>;
}

function River({ seat, position, active }: { seat: Seat; position: string; active: boolean }) {
  const count = seat.discards.filter(tile => !tile.taken).length;
  const density = count > 12 ? ' mj-river-crowded' : count > 6 ? ' mj-river-long' : '';
  const last = seat.discards.length - 1;
  return <div className={`mj-river mj-river-${position}${density}`} aria-label={`Buangan ${windNames[seat.wind]}`}>
    {seat.discards.map(({ tile, riichi, taken }, index) => !taken && <span key={index}
      className={`${active && last === index ? 'mj-latest ' : ''}${riichi ? 'mj-riichi-tile' : ''}`}
      data-mj-latest={active && last === index ? true : undefined} title={tileName(tile)}><TileFace tile={tile} /></span>)}
  </div>;
}

const labels = { chi: 'Chi', pon: 'Pon', kan: 'Kan', ron: 'Ron', tsumo: 'Tsumo', abort: 'Ronde seri', pass: 'Lewati', next: 'Lanjut', discard: 'Buang', riichi: 'Riichi' };
const positions = ['bottom', 'right', 'top', 'left'];

function useDiscardMotion(view: MahjongView, hand: number, playerId: string) {
  const root = useRef<HTMLDivElement>(null);
  const localStart = useRef<DOMRect | null>(null);
  const lastDiscard = useRef<string | null>(null);
  const { event } = view;
  const seat = event?.kind === 'discard' ? view.seats.find(seat => seat.playerId === event.playerId) : undefined;
  const sourceId = seat?.playerId;
  const discardKey = seat ? `${hand}:${view.wind}:${view.round}:${view.honba}:${sourceId}:${seat.discards.length}` : '';

  useLayoutEffect(() => {
    const previous = lastDiscard.current;
    lastDiscard.current = discardKey;
    const table = root.current;
    if (previous === null || previous === discardKey || !sourceId || !table) return;

    const clicked = localStart.current;
    localStart.current = null;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const target = table.querySelector<HTMLElement>('[data-mj-latest] .mj-tile');
    const origin = table.querySelector<HTMLElement>(`[data-mj-seat="${CSS.escape(sourceId)}"] .mj-hidden-hand`);
    const from = (sourceId === playerId ? clicked ?? table.querySelector('.mj-rack')?.getBoundingClientRect() : origin?.getBoundingClientRect());
    if (!target || !from) return;

    const to = target.getBoundingClientRect();
    const dx = from.x + from.width / 2 - to.x - to.width / 2;
    const dy = from.y + from.height / 2 - to.y - to.height / 2;
    const ghost = target.cloneNode(true) as HTMLElement;
    ghost.classList.add('mj-flight');
    ghost.style.setProperty('--tile-width', `${target.offsetWidth}px`);
    ghost.style.left = `${to.left - (table.getBoundingClientRect().left + table.clientLeft)}px`;
    ghost.style.top = `${to.top - (table.getBoundingClientRect().top + table.clientTop)}px`;
    table.appendChild(ghost);
    const flight = ghost.animate([
      { transform: `translate(${dx}px, ${dy}px) rotate(-8deg) scale(1.18)` },
      { transform: `translate(${dx * .23}px, ${dy * .23 - 16}px) rotate(3deg) scale(1.07)`, offset: .65 },
      { transform: 'translate(0, 0) rotate(0) scale(1)' },
    ], { duration: 290, easing: 'cubic-bezier(.18,.68,.32,1)' });
    target.animate([{ opacity: 0 }, { opacity: 0, offset: .9 }, { opacity: 1 }], { duration: 290 });
    void flight.finished.then(() => ghost.remove(), () => ghost.remove());
  }, [discardKey, sourceId, playerId]);

  return { root, localStart };
}

export default function Mahjong(props: Props) {
  const view = props.game.mahjong as MahjongView;
  if (!view || view.stage === 'lobby') return <Lobby {...props} />;
  return <MahjongTable {...props} view={view} />;
}

function MahjongTable({ game, dm, members, playerId, disabled, send, view }: Props & { view: MahjongView }) {
  const [riichiStep, setRiichiStep] = useState('');
  const motion = useDiscardMotion(view, game.round, playerId);
  const ownSeat = view.seats.find(seat => seat.playerId === playerId);
  const origin = ownSeat?.wind ?? 0;
  const name = (id?: string) => id === playerId ? 'Kamu' : members.find(member => member.id === id)?.name ?? 'Pemain';
  const currentStep = `${game.round}:${view.step}`;
  const selectingRiichi = riichiStep === currentStep;
  const atResult = view.stage === 'result' || view.stage === 'finished';
  const buttons = view.moves.filter(item => item.kind !== 'next');
  const move = (id: string) => send({ type: 'mahjong:move', round: game.round, step: view.step, move: id });
  const event = view.event;
  const status = view.waiting ? 'Menunggu keputusan pemain lain'
    : view.stage === 'claim' && buttons.length ? (event?.kind === 'kan' ? `Klaim Kan ${name(event.playerId)}?` : `Klaim buangan ${name(event?.playerId)}?`)
      : view.stage === 'claim' ? 'Menunggu klaim'
        : selectingRiichi ? 'Pilih ubin untuk deklarasi Riichi'
          : view.turn === playerId ? 'Giliranmu · pilih ubin yang mau dibuang' : `Giliran ${name(view.turn)}`;

  return <div className="mj-table mj-match" ref={motion.root}>
    <div className="mj-dora"><span>Dora</span><TileSet tiles={view.dora} /></div>
    {view.seats.map(seat => {
      const position = positions[(seat.wind - origin + 4) % 4];
      return <SeatView key={seat.playerId} seat={seat} position={position} name={name(seat.playerId)}
        local={seat === ownSeat} active={!atResult && seat.playerId === view.turn} />;
    })}
    <div className="mj-center">
      <strong>{windNames[view.wind]} {view.round + 1}</strong>
      <span>Sisa {view.remaining} ubin</span>
      {(view.honba > 0 || view.sticks > 0) && <small>{view.honba} honba · {view.sticks} stik Riichi</small>}
    </div>
    {view.seats.map(seat => <River key={seat.playerId} seat={seat} position={positions[(seat.wind - origin + 4) % 4]}
      active={event?.kind === 'discard' && seat.playerId === event.playerId} />)}
    {!atResult && <div className="mj-actions">
      <span role="status">{status}</span>
      {view.stage === 'claim' && !!buttons.length && <Clock deadline={view.deadline} />}
      {buttons.map(button => <button type="button" key={button.id} className={button.kind === 'pass' ? '' : 'mj-primary'}
        disabled={disabled} onClick={() => move(button.id)}>
        {labels[button.kind]}{button.tiles.length > 0 && <TileSet tiles={button.tiles} />}
      </button>)}
      {view.hand.some(tile => tile.riichi) && <button type="button" disabled={disabled}
        onClick={() => setRiichiStep(selectingRiichi ? '' : currentStep)}>{selectingRiichi ? 'Batal Riichi' : 'Riichi'}</button>}
    </div>}
    {ownSeat && <div className="mj-rack" aria-label="Ubin di tanganmu">
      {view.hand.map(({ tile, drawn, discard, riichi }, index) => {
        const action = selectingRiichi ? riichi : discard;
        return <button key={drawn ? `draw-${view.wind}-${view.round}-${view.honba}-${view.remaining}` : index} type="button" className={drawn ? 'mj-drawn' : ''}
          disabled={disabled || !action} aria-label={(selectingRiichi ? 'Riichi dengan membuang ' : 'Buang ') + tileName(tile)}
          title={tileName(tile)} onClick={event => {
            if (!action) return;
            motion.localStart.current = event.currentTarget.getBoundingClientRect();
            move(action);
          }}><TileFace tile={tile} /></button>;
      })}
    </div>}
    {atResult && <Settlement view={view} name={name} disabled={disabled}
      next={view.stage === 'result' && (ownSeat || dm) ? () => move('next') : null} />}
  </div>;
}
