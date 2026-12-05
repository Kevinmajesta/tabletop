import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Check, Maximize2, Minimize2 } from 'lucide-react';
import { wordSearchPath, type CoopWordPeerPointer, type WordSearchPointer } from '../server/word-search-grid';
import type { WordSearchView } from '../server/word-search';
import './word-search.css';

type Props = {
  puzzle: WordSearchView;
  round: number;
  finished: boolean;
  disabled: boolean;
  error: string;
  hideClueLength?: boolean;
  peers?: CoopWordPeerPointer[];
  onPointer?: (pointer: WordSearchPointer | null) => void;
  send: (action: Record<string, unknown>) => void;
};

export default function WordSearch({ puzzle, round, finished, disabled, error, hideClueLength = false, peers = [], onPointer, send }: Props) {
  const hintId = useId();
  const section = useRef<HTMLElement>(null);
  const normalScroll = useRef(0);
  const [expanded, setExpanded] = useState(false);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [stroke, setStroke] = useState<{ start: number; end: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [focusCell, setFocusCell] = useState(0);
  const drag = useRef<{ id: number; start: number; last: number; moved: boolean } | null>(null);
  const skipPointerClick = useRef(false);
  const enabled = !disabled && !finished;
  const { size, letters, clues, found } = puzzle;
  const foundCells = new Map<number, number>();
  for (const { start, end, id } of found) {
    for (const cell of wordSearchPath(size, start, end)) foundCells.set(cell, id % 4);
  }
  const foundClues = new Map(found.map((word) => [word.id, word.word]));
  const cursors = new Map<number, number>();
  const peerLines = new Map<number, number>();
  const orderedPeers = [...peers].sort((a, b) => a.playerId.localeCompare(b.playerId));
  for (const [index, { pointer }] of orderedPeers.entries()) {
    if (!pointer) continue;
    const tone = index % 3;
    cursors.set(pointer.cell, tone);
    if (pointer.anchor === null) continue;
    for (const cell of wordSearchPath(size, pointer.anchor, pointer.cell)) peerLines.set(cell, tone);
  }
  const first = stroke?.start ?? anchor;
  const last = stroke?.end ?? hover ?? first;
  const line = first === null || last === null ? [] : wordSearchPath(size, first, last);
  const preview = new Set(line.length ? line : first === null ? [] : [first]);

  function resize(next: boolean) {
    const dialog = section.current?.closest('dialog');
    if (next) normalScroll.current = dialog?.scrollTop ?? 0;
    setExpanded(next);
    requestAnimationFrame(() => {
      if (dialog) dialog.scrollTop = next ? 0 : normalScroll.current;
    });
  }

  function tryLine(start: number, end: number) {
    setAnchor(null);
    setHover(null);
    onPointer?.({ anchor: null, cell: end });
    if (wordSearchPath(size, start, end).length < 2) {
      setNotice('Pilih kata pada satu garis lurus.');
      return;
    }
    setNotice('');
    send({ type: 'wordsearch:find', start, end, round });
  }

  function cellAtPointer(event: PointerEvent<HTMLDivElement>) {
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('button[data-cell]');
    return button && event.currentTarget.contains(button) ? button : null;
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const row = Math.floor(index / size);
    const col = index % size;
    const destinations: Record<string, number> = {
      ArrowLeft: col > 0 ? index - 1 : index,
      ArrowRight: col < size - 1 ? index + 1 : index,
      ArrowUp: row > 0 ? index - size : index,
      ArrowDown: row < size - 1 ? index + size : index,
    };
    if (Object.hasOwn(destinations, event.key)) {
      event.preventDefault();
      event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('button[data-cell="' + destinations[event.key] + '"]')?.focus();
    }
    if (event.key === 'Escape' && anchor !== null) {
      event.preventDefault();
      setAnchor(null);
      setHover(null);
      onPointer?.({ anchor: null, cell: index });
    }
  }

  return (
    <section ref={section} className="word-search" data-expanded={expanded || undefined}
      onKeyDownCapture={(event) => {
        if (!expanded || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        resize(false);
      }}>
      <div className="word-search-heading">
        <p id={hintId}>Pecahkan petunjuk, lalu seret dari huruf pertama ke terakhir. Bisa juga klik kedua ujung kata. Kata dapat tersusun lurus, diagonal, atau terbalik.</p>
        <div className="word-search-heading-actions">
          <strong role="status">{found.length} / {clues.length} kata</strong>
          <button type="button" className="word-search-size" aria-pressed={expanded} onClick={() => resize(!expanded)}>
            {expanded ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
            {expanded ? 'Kecilkan papan' : 'Perbesar papan'}
          </button>
        </div>
      </div>
      <div className="word-search-feedback">
        {finished ? <strong role="status">Semua kata ditemukan!</strong> : (
          <>
            {anchor !== null && <button type="button" onClick={() => { setAnchor(null); setHover(null); onPointer?.(null); }}>Batal pilih</button>}
            {!!orderedPeers.length && (
              <div className="word-search-peers" aria-label="Penunjuk pemain lain">
                {orderedPeers.map(({ playerId, name }, index) => <span key={playerId} data-tone={index % 3}>{name}</span>)}
              </div>
            )}
            {(notice || error) && <span role="alert">{notice || error}</span>}
          </>
        )}
      </div>
      <div className="word-search-layout">
        <div className="word-search-board-wrap">
          <div className="word-search-board" role="group" aria-label={'Papan Cari Kata ' + size + ' kali ' + size}
            aria-describedby={hintId} style={{ gridTemplateColumns: 'repeat(' + size + ', minmax(0, 1fr))' }}
            onPointerDown={(event) => {
              if (!enabled || event.button !== 0 || !event.isPrimary) return;
              const button = cellAtPointer(event);
              if (!button) return;
              skipPointerClick.current = false;
              const cell = Number(button.dataset.cell);
              drag.current = { id: event.pointerId, start: cell, last: cell, moved: false };
              onPointer?.({ anchor: anchor ?? cell, cell });
              button.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!enabled) return;
              const button = cellAtPointer(event);
              if (!button) { onPointer?.(null); return; }
              const cell = Number(button.dataset.cell);
              const current = drag.current;
              if (current?.id === event.pointerId) {
                if (cell !== current.last) {
                  current.last = cell;
                  current.moved = true;
                  setStroke({ start: current.start, end: cell });
                }
                onPointer?.({ anchor: current.moved ? current.start : anchor, cell });
              } else {
                if (anchor !== null) setHover(cell);
                onPointer?.({ anchor, cell });
              }
            }}
            onPointerUp={(event) => {
              const current = drag.current;
              if (current?.id !== event.pointerId) return;
              drag.current = null;
              setStroke(null);
              if (!enabled || !current.moved) return;
              skipPointerClick.current = true;
              const button = cellAtPointer(event);
              if (button) tryLine(current.start, Number(button.dataset.cell));
              else onPointer?.(null);
            }}
            onPointerLeave={() => { setHover(null); onPointer?.(null); }}
            onPointerCancel={() => { drag.current = null; setStroke(null); onPointer?.(null); }}>
            {letters.map((letter, index) => (
              <button type="button" key={index} data-cell={index} data-found={foundCells.get(index)}
                data-preview={preview.has(index) ? 'true' : undefined}
                data-peer-line={peerLines.get(index)} data-peer-cursor={cursors.get(index)}
                aria-pressed={anchor === index} aria-disabled={!enabled} tabIndex={focusCell === index ? 0 : -1}
                aria-label={letter + ', baris ' + (Math.floor(index / size) + 1) + ' kolom ' + (index % size + 1)
                  + (foundCells.has(index) ? ', ditemukan' : '')}
                onFocus={() => {
                  setFocusCell(index);
                  if (anchor !== null) setHover(index);
                  if (enabled) onPointer?.({ anchor, cell: index });
                }}
                onKeyDown={(event) => moveFocus(event, index)}
                onClick={(event) => {
                  if (event.detail && skipPointerClick.current) {
                    skipPointerClick.current = false;
                    return;
                  }
                  if (!enabled) return;
                  if (anchor === null) {
                    setAnchor(index);
                    setHover(null);
                    setNotice('');
                    onPointer?.({ anchor: index, cell: index });
                  } else if (anchor === index) {
                    setAnchor(null);
                    setHover(null);
                    onPointer?.({ anchor: null, cell: index });
                  } else tryLine(anchor, index);
                }}>
                {letter}
              </button>
            ))}
          </div>
        </div>
        <aside className="word-search-clues">
          <h3>Petunjuk</h3>
          <ol>
            {clues.map(({ id, text, length }) => (
              <li key={id} data-solved={foundClues.has(id) || undefined}>
                <span>{text}</span>
                {foundClues.has(id) ? <strong><Check size={14} aria-hidden="true" /> {foundClues.get(id)}</strong> : !hideClueLength && <small>{length} huruf</small>}
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </section>
  );
}
