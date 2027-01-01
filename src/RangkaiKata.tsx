import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { Game } from '../server/minigames';
import {
  boardSize, cellBonus, evaluateMove, letterValues, rackSize, startCell,
  type Letter, type Placement,
} from '../server/rangkai-kata-board';
import type { RangkaiView } from '../server/rangkai-kata';
import './rangkai-kata.css';

type Member = { id: string; name: string; online: boolean };
type Props = {
  game: Game;
  playerId: string;
  members: Member[];
  dm: boolean;
  disabled: boolean;
  focus: boolean;
  send: (action: Record<string, unknown>) => void;
};
const seatColors = ['#316787', '#ad5933', '#46705a', '#755780'];
const cells = Array.from({ length: boardSize ** 2 }, (_, cell) => cell);
const zoomLevels = [1, 1.25, 1.6, 2, 2.5] as const;
type BoardCamera = { zoomIndex: number; x: number; y: number };

const number = new Intl.NumberFormat('id-ID');

function TileFace({ letter, draft = false }: { letter: Letter; draft?: boolean }) {
  return <span className={`rk-tile${draft ? ' rk-draft' : ''}`} aria-hidden="true">
    {letter}<small>{letterValues[letter]}</small>
  </span>;
}

function Lobby({ game, members, dm, disabled, send }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const players = selected.filter(id => members.some(member => member.id === id));
  return <div className="rk-lobby">
    <section>
      <div className="rk-lobby-tiles" aria-hidden="true">{(['K', 'A', 'T', 'A'] as const).map((letter, index) =>
        <TileFace key={index} letter={letter} />
      )}</div>
      <h3>Rangkai Kata</h3>
      <p>Bentuk kata bahasa Indonesia di papan {boardSize}×{boardSize}. DM menilai kata yang diajukan.</p>
    </section>
    {dm ? <fieldset>
      <legend>Pilih pemain · {players.length}/4</legend>
      <div className="rk-roster">{members.map(member => <label key={member.id}>
        <input type="checkbox" checked={players.includes(member.id)}
          disabled={disabled || (!players.includes(member.id) && players.length === 4)}
          onChange={event => setSelected(event.target.checked ? [...players, member.id] : players.filter(id => id !== member.id))} />
        <span>{member.name}</span><small>{member.online ? 'Online' : 'Offline'}</small>
      </label>)}</div>
      <button type="button" className="rk-primary" disabled={disabled || players.length !== 4}
        onClick={() => send({ type: 'rangkai:start', round: game.round, players })}>Mulai pertandingan</button>
    </fieldset> : <p role="status">Menunggu DM memilih empat pemain.</p>}
  </div>;
}

export default function RangkaiKata(props: Props) {
  const view = props.game.rangkaiKata as RangkaiView | undefined;
  if (!view) return <Lobby {...props} />;
  return <MatchSession key={props.game.round} {...props} view={view} />;
}

function MatchSession(props: Props & { view: RangkaiView }) {
  const camera = useRef<BoardCamera>({ zoomIndex: 1, x: .5, y: .5 });
  return <Match key={props.view.version} {...props} camera={camera.current} />;
}

function Match({ game, view, playerId, members, dm, disabled, focus, send, camera }: Props & { view: RangkaiView; camera: BoardCamera }) {
  const [draft, setDraft] = useState<Placement[]>(view.rejectedDraft ?? []);
  const [selected, setSelected] = useState<number | null>(null);
  const [order, setOrder] = useState(view.ownRack.map(tile => tile.id));
  const [exchange, setExchange] = useState<number[] | null>(null);
  const [activeCell, setActiveCell] = useState(startCell);
  const grid = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [zoomIndex, setZoomIndex] = useState(camera.zoomIndex);
  const zoom = zoomLevels[zoomIndex];
  const myTurn = game.players[view.turn] === playerId && game.phase === 'open';
  const canEdit = myTurn && !view.review && !disabled;
  const rackById = new Map(view.ownRack.map(tile => [tile.id, tile.letter]));
  const draftByCell = new Map(draft.map(({ cell, tileId }) => [cell, rackById.get(tileId)!]));
  const reviewByCell = new Map(view.review?.letters.map(({ cell, letter }) => [cell, letter]));
  const latest = view.history[0];
  const proposed = draft.length ? evaluateMove(view.board, view.ownRack, draft) : null;
  const scored = proposed && 'words' in proposed ? proposed : null;
  const name = (seat: number) => game.players[seat] === playerId ? 'Kamu' : members.find(member => member.id === game.players[seat])?.name ?? 'Pemain';
  const heading = view.result ? 'Skor akhir'
    : view.review ? (dm ? 'Nilai kata' : 'Menunggu penilaian DM')
      : myTurn ? 'Giliranmu' : `Giliran ${name(view.turn)}`;

  useLayoutEffect(() => {
    const surface = viewport.current;
    if (!surface) return;
    surface.scrollLeft = camera.x * surface.scrollWidth - surface.clientWidth / 2;
    surface.scrollTop = camera.y * surface.scrollHeight - surface.clientHeight / 2;
  }, [camera, zoom, focus]);

  function zoomTo(index: number) {
    camera.zoomIndex = index;
    setZoomIndex(index);
  }

  function goTo(cell: number) {
    camera.x = (cell % boardSize + .5) / boardSize;
    camera.y = (Math.floor(cell / boardSize) + .5) / boardSize;
    const surface = viewport.current;
    if (surface) surface.scrollTo({
      left: camera.x * surface.scrollWidth - surface.clientWidth / 2,
      top: camera.y * surface.scrollHeight - surface.clientHeight / 2,
    });
  }

  function act(type: string, extra: Record<string, unknown> = {}) {
    send({ type: `rangkai:${type}`, round: game.round, version: view.version, boardSize, ...extra });
  }

  function place(cell: number, tileId: number | null) {
    if (!canEdit || exchange || view.board[cell]) return;
    if (tileId === null) {
      setDraft(draft.filter(item => item.cell !== cell));
      return;
    }
    if (!rackById.has(tileId)) return;
    setDraft([...draft.filter(item => item.cell !== cell && item.tileId !== tileId), { cell, tileId }]);
    setSelected(null);
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, cell: number) {
    const col = cell % boardSize;
    const offsets: Record<string, number> = {
      ArrowLeft: col === 0 ? 0 : -1,
      ArrowRight: col === boardSize - 1 ? 0 : 1,
      ArrowUp: -boardSize,
      ArrowDown: boardSize,
    };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const next = cell + offsets[event.key];
    if (next < 0 || next >= cells.length) return;
    setActiveCell(next);
    grid.current?.querySelector<HTMLButtonElement>(`[data-cell="${next}"]`)?.focus();
  }

  const rack = view.ownRack.length > 0 && <div className="rk-rack">
    <div className="rk-rack-label">Rak hurufmu <small>{exchange ? `${exchange.length} dipilih` : `${draft.length} huruf di papan`}</small></div>
    <div className="rk-slots">
      {Array.from({ length: rackSize }, (_, index) => {
        const id = order[index];
        const letter = draft.some(item => item.tileId === id) ? undefined : rackById.get(id);
        const picked = exchange ? exchange.includes(id) : selected === id;
        return <div className="rk-slot" key={index}>{letter && <button type="button" disabled={!canEdit}
          aria-label={`${letter}, ${letterValues[letter]} poin`} aria-pressed={picked} draggable={canEdit && !exchange}
          onDragStart={event => { event.dataTransfer.setData('application/x-rangkai-kata', String(id)); event.dataTransfer.effectAllowed = 'move'; }}
          onClick={() => exchange
            ? setExchange(picked ? exchange.filter(tileId => tileId !== id) : [...exchange, id])
            : setSelected(picked ? null : id)}>
          <TileFace letter={letter} />
        </button>}</div>;
      })}
    </div>
  </div>;

  return <div className={`rk-main${focus ? ' rk-focus' : ''}`}>
    <section className="rk-table" aria-label="Papan Rangkai Kata">
      <div className="rk-zoom-controls" aria-label="Navigasi papan">
        <button type="button" aria-label="Perkecil papan" disabled={zoomIndex === 0} onClick={() => zoomTo(zoomIndex - 1)}>−</button>
        <button type="button" aria-label="Perbesar papan" disabled={zoomIndex === zoomLevels.length - 1} onClick={() => zoomTo(zoomIndex + 1)}>+</button>
        <button type="button" aria-pressed={zoomIndex === 0} onClick={() => zoomTo(zoomIndex === 0 ? 1 : 0)}>Lihat semua</button>
        <button type="button" onClick={() => goTo(startCell)}>Ke tengah</button>
      </div>
      <div ref={viewport} className="rk-viewport" onScroll={event => {
        const surface = event.currentTarget;
        camera.x = (surface.scrollLeft + surface.clientWidth / 2) / surface.scrollWidth;
        camera.y = (surface.scrollTop + surface.clientHeight / 2) / surface.scrollHeight;
      }}>
      <div className="rk-grid" ref={grid} aria-label={`Papan ${boardSize} kali ${boardSize}`}
        style={{ '--rk-board-size': boardSize, '--rk-zoom': zoom } as CSSProperties}>
        {cells.map(cell => {
          const locked = view.board[cell];
          const temporary = reviewByCell.get(cell) ?? draftByCell.get(cell);
          const letter = locked ?? temporary;
          const bonus = cellBonus(cell);
          const usable = canEdit && !exchange && !locked && (selected !== null || draftByCell.has(cell));
          const row = Math.floor(cell / boardSize);
          const pos = `${String.fromCharCode(65 + row)}${cell % boardSize + 1}`;
          const label = letter ? `${pos}, ${letter}${temporary ? ', huruf yang disusun' : ''}`
            : `${pos}, ${bonus === 'letter' ? 'bonus huruf 2' : bonus === 'word' ? 'bonus kata 3' : cell === startCell ? 'mulai' : 'kosong'}`;
          return <button key={cell} type="button" className={`rk-cell${latest?.cells.includes(cell) ? ' rk-last-cell' : ''}`}
            data-cell={cell} data-bonus={bonus ?? (cell === startCell ? 'start' : undefined)} tabIndex={cell === activeCell ? 0 : -1}
            aria-label={label} aria-disabled={!usable} onKeyDown={event => moveFocus(event, cell)}
            onFocus={() => setActiveCell(cell)}
            onDragOver={event => {
              if (canEdit && !exchange && !locked && event.dataTransfer.types.includes('application/x-rangkai-kata'))
                event.preventDefault();
            }}
            onDrop={event => {
              if (!event.dataTransfer.types.includes('application/x-rangkai-kata')) return;
              event.preventDefault();
              const raw = event.dataTransfer.getData('application/x-rangkai-kata');
              if (raw) place(cell, Number(raw));
            }}
            onClick={() => { if (usable) place(cell, selected); }}>
            {letter ? <TileFace letter={letter} draft={!!temporary} />
              : bonus ? <span className="rk-bonus"><b>+{bonus === 'word' ? 3 : 2}</b>{bonus === 'word' ? 'Kata' : 'Huruf'}</span>
                : cell === startCell && <span className="rk-start">Mulai</span>}
          </button>;
        })}
      </div>
      </div>
      <div className="rk-legend"><span><i />+2 nilai huruf</span><span><i />+3 nilai kata</span><span><i />Huruf yang diajukan</span></div>
      {!focus && rack}
    </section>

    <aside className="rk-panel" aria-label="Kontrol, skor, dan riwayat">
      <div className="rk-turn">
        <h3>{heading}</h3>
        <p>{view.result ? (view.result.reason === 'empty' ? 'Kantong dan salah satu rak habis.' : '8 giliran tanpa kata baru.')
          : `Sisa ${view.bagCount} huruf${view.scoreless ? ` · ${view.scoreless}/8 giliran tanpa kata` : ''}`}</p>
      </div>
      {focus && rack && <section className="rk-section">{rack}</section>}

      {view.review ? <section className="rk-section">
        <h4>{name(view.turn)} mengajukan</h4>
        <div className="rk-preview" role="status"><strong>{view.review.words.join(', ')}</strong><b>+{view.review.points}</b></div>
        {dm && <div className="rk-controls rk-judge">
          <button type="button" className="rk-primary" disabled={disabled} onClick={() => act('judge', { accepted: true })}>Benar</button>
          <button type="button" disabled={disabled} onClick={() => act('judge', { accepted: false })}>Salah</button>
        </div>}
      </section> : myTurn && <section className="rk-section">
        {view.rejectedDraft && <p className="rk-warning" role="status">DM menolak kata tadi. Kamu bisa memperbaikinya atau lewati giliran.</p>}
        {exchange ? <>
          <h4>Pilih huruf untuk ditukar</h4>
          <p>Kantong berisi {view.bagCount} huruf. Menukar huruf mengakhiri giliranmu.</p>
          <div className="rk-controls">
            <button type="button" className="rk-primary" disabled={!canEdit || !exchange.length || view.bagCount < exchange.length}
              onClick={() => act('exchange', { tileIds: exchange })}>Tukar huruf terpilih</button>
            <button type="button" onClick={() => setExchange(null)}>Batal</button>
          </div>
        </> : <>
          <h4>Kata yang kamu susun</h4>
          {scored ? <>
            <div className="rk-preview" aria-live="polite"><strong>{scored.words.map(word => word.word).join(', ')}</strong><b>+{scored.points}</b></div>
            <p>{scored.words.reduce((sum, word) => sum + word.letters, 0)} nilai huruf
              {scored.words.some(word => word.letterBonus + word.wordBonus) && ` + ${scored.words.reduce((sum, word) => sum + word.letterBonus + word.wordBonus, 0)} bonus`}</p>
          </> : <p>{proposed && 'error' in proposed ? proposed.error : 'Pilih huruf di rak, lalu klik petak. Kamu juga bisa menyeret huruf.'}</p>}
          <div className="rk-controls">
            <button type="button" className="rk-primary" disabled={!canEdit || !scored} onClick={() => act('play', { placements: draft })}>Ajukan kata</button>
            <button type="button" disabled={!canEdit || !draft.length} onClick={() => { setDraft([]); setSelected(null); }}>Ambil kembali</button>
            <button type="button" disabled={!canEdit || !view.bagCount || !!draft.length}
              title={draft.length ? 'Ambil kembali huruf yang ada di papan dulu' : undefined}
              onClick={() => { setSelected(null); setExchange([]); }}>Tukar huruf</button>
            <button type="button" disabled={!canEdit || order.length < 2} onClick={() => setOrder(previous => {
              const shuffled = [...previous];
              for (let i = shuffled.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
              }
              return shuffled;
            })}>Acak rak</button>
            <button type="button" disabled={!canEdit} onClick={() => {
              if (!draft.length || confirm('Lewati giliran dan ambil kembali huruf yang sudah ditaruh?')) act('pass');
            }}>Lewati</button>
          </div>
        </>}
      </section>}

      <section className="rk-section">
        <h4>{view.result ? (view.result.winners.length > 1 ? `Seri · ${view.result.winners.map(name).join(', ')}` : `${name(view.result.winners[0])} menang`) : 'Skor pemain'}</h4>
        <ul className="rk-players">
          {(view.result?.standings ?? game.players.map((id, seat) => ({ seat, score: game.scores[id], deduction: 0, total: game.scores[id] })))
            .map(({ seat, score, deduction, total }) => <li key={seat} className={!view.result && seat === view.turn ? 'rk-active' : ''}>
              <i style={{ background: seatColors[seat] }} /><span>{name(seat)}
                {view.result && <small>{number.format(score)} − {number.format(deduction)} nilai sisa rak</small>}
              </span><b>{number.format(total)}</b>
            </li>)}
        </ul>
      </section>
      {view.history.length > 0 && <section className="rk-section">
        <h4>Langkah terakhir</h4>
        <ul className="rk-history">{view.history.slice(0, 3).map((entry, index) => <li key={index}>
          <span>{name(entry.seat)}</span><b>{entry.kind === 'play' ? entry.words.join(', ') : entry.kind === 'exchange' ? 'Tukar huruf' : 'Lewati'}</b>
          {entry.kind === 'play' && <strong>+{entry.points}</strong>}
        </li>)}</ul>
      </section>}
    </aside>
  </div>;
}
