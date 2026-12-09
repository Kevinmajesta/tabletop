import { useEffect, useRef, useState } from 'react';
import { Check, Headphones, LockKeyhole, Music2, RotateCcw, Square } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import type { ScoreBoard, ScoreNote } from '../server/false-score';
import './false-score.css';

const notes = ['D4', 'E4', 'F♯4', 'G4', 'A4', 'B4', 'C♯5', 'D5', 'E5', 'F♯5', 'G5'];
const tracks = ['Piano', 'Lonceng'];
const durationNames = { 1: '½ ketukan', 2: '1 ketukan', 4: '2 ketukan' };
const label = (note: ScoreNote) => note.pitch === null ? 'Tanda diam' : `${notes[note.pitch]} · ${durationNames[note.length]}`;
type Props = {
  board: ScoreBoard; round: number; tokenId: string; socket: Socket | null; dm: boolean;
  disabled: boolean; finished: boolean; send: (action: Record<string, unknown>) => void;
};

function Notation({ note }: { note: ScoreNote }) {
  const y = note.pitch === null ? 41 : 66 - note.pitch * 5;
  const down = note.pitch !== null && note.pitch >= 5;
  const stem = down ? `M22 ${y}v23` : `M32 ${y}v-23`;
  return <svg viewBox="0 0 54 82" preserveAspectRatio="none" aria-hidden="true">
    {[21, 31, 41, 51, 61].map(line => <line key={line} x1="0" x2="54" y1={line} y2={line} stroke="#514736" strokeWidth="1" />)}
    {note.pitch === null ? <rect x="20" y="37" width="14" height="4" rx=".5" fill="currentColor" /> : <>
      {notes[note.pitch].includes('♯') && <text x="9" y={y + 4} fill="currentColor" fontSize="12">♯</text>}
      <ellipse cx="27" cy={y} rx="5.4" ry="3.5" transform={`rotate(-16 27 ${y})`} stroke="currentColor" strokeWidth="1.8" fill={note.length === 4 ? '#fcf2da' : 'currentColor'} />
      <path d={stem} stroke="currentColor" strokeWidth="1.6" fill="none" />
      {note.length === 1 && <path d={down ? `M22 ${y + 23}q11-7 5-14q1 7-5 10z` : `M32 ${y - 23}q11 7 5 14q1-7-5-10z`} fill="currentColor" />}
    </>}
  </svg>;
}

export default function FalseScore({ board, round, tokenId, socket, dm, disabled, finished, send }: Props) {
  const [selection, setSelection] = useState({ lane: 0, slot: 0 });
  const [listenLane, setListenLane] = useState(-1);
  const [measure, setMeasure] = useState(-1);
  const [activeSlot, setActiveSlot] = useState(-1);
  const [playingLane, setPlayingLane] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const audio = useRef<AudioContext | null>(null);
  const sourceNode = useRef<AudioBufferSourceNode | null>(null);
  const frame = useRef(0);
  const request = useRef(0);
  const { draft, bpm, checked: checks, measures } = board;
  const current = draft[selection.lane][selection.slot];

  useEffect(() => () => {
    request.current++;
    cancelAnimationFrame(frame.current);
    const context = audio.current;
    audio.current = null;
    if (context) void context.close().catch(() => {});
  }, []);

  function stop() {
    request.current++;
    cancelAnimationFrame(frame.current);
    const node = sourceNode.current;
    sourceNode.current = null;
    node?.stop();
    setLoading(false);
    setActiveSlot(-1);
  }

  async function listen(source: 'reference' | 'draft') {
    if (!socket) return;
    stop();
    const id = request.current;
    setError('');
    setLoading(true);
    try {
      const context = audio.current ??= new AudioContext();
      await context.resume();
      if (request.current !== id) return;
      const reply = await socket.timeout(5000).emitWithAck('minigame:score-audio', { tokenId, round, source, lane: listenLane, measure });
      if (request.current !== id) return;
      if (!reply?.wave) throw new Error(reply?.error || 'Potongan audio belum tersedia.');
      const sound = await context.decodeAudioData(reply.wave);
      if (request.current !== id) return;
      const first = measure < 0 ? 0 : measure * 2;
      const start = context.currentTime;
      const node = context.createBufferSource();
      node.buffer = sound;
      node.connect(context.destination);
      sourceNode.current = node;
      node.onended = () => {
        node.disconnect();
        if (sourceNode.current === node) { sourceNode.current = null; stop(); }
      };
      setLoading(false);
      setPlayingLane(listenLane);
      const follow = () => {
        setActiveSlot(first + Math.floor((context.currentTime - start) / (120 / bpm)));
        frame.current = requestAnimationFrame(follow);
      };
      node.start(start);
      follow();
    } catch (problem) {
      if (request.current === id) {
        setLoading(false);
        setError(problem instanceof Error ? problem.message : 'Audio belum bisa diputar.');
      }
    }
  }

  const edit = (field: 'pitch' | 'length', value: number | null) => send({ type: 'score:set', round, ...selection, field, value });

  return <section className="false-score" aria-label="Papan Partitur Palsu">
    <p>Temukan <strong>{board.mistakes} posisi yang salah</strong>. Dengarkan rekaman asli, lalu edit pitch, durasi, atau tanda diam pada partitur bersama.</p>
    <div className="score-audio">
      <label>Jalur <select value={listenLane} onChange={event => { stop(); setListenLane(Number(event.target.value)); }}>
        <option value={-1}>Keduanya</option>{tracks.map((track, index) => <option key={track} value={index}>{track}</option>)}
      </select></label>
      <label>Birama <select value={measure} onChange={event => { stop(); setMeasure(Number(event.target.value)); }}>
        <option value={-1}>Semua</option>{Array.from({ length: measures }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
      </select></label>
      <button type="button" disabled={disabled} onClick={() => void listen('reference')}><Headphones size={15} /> Dengar rekaman</button>
      <button type="button" disabled={disabled} onClick={() => void listen('draft')}><Music2 size={15} /> Dengar partitur</button>
      <button type="button" disabled={!loading && activeSlot < 0} onClick={stop}><Square size={14} /> Hentikan</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="score-paper">
      <div className="score-measures" aria-hidden="true"><span>{bpm} BPM</span>{Array.from({ length: measures }, (_, i) => <span key={i}>Birama {i + 1}</span>)}</div>
      {draft.map((track, lane) => <div className="score-staff" key={tracks[lane]}>
        <strong>{tracks[lane]} <span aria-hidden="true">𝄞</span></strong>
        {track.map((note, slot) => <button type="button" key={slot} data-bar={slot % 2 === 0}
          aria-label={`${tracks[lane]}, birama ${Math.floor(slot / 2) + 1}, posisi ${slot % 2 + 1}, ${label(note)}`}
          title={label(note)} aria-pressed={selection.lane === lane && selection.slot === slot}
          data-playing={slot === activeSlot && (playingLane < 0 || playingLane === lane)} onClick={() => setSelection({ lane, slot })}>
          <Notation note={note} />
        </button>)}
      </div>)}
    </div>
    <div className="score-edit">
      <strong>{tracks[selection.lane]} · Birama {Math.floor(selection.slot / 2) + 1} · Posisi {selection.slot % 2 + 1}</strong>
      <label>Nada <select value={current.pitch ?? 'rest'} disabled={disabled || finished} onChange={event => edit('pitch', event.target.value === 'rest' ? null : Number(event.target.value))}>
        <option value="rest">Tanda diam</option>{notes.map((note, index) => <option key={note} value={index}>{note}</option>)}
      </select></label>
      <label>Durasi <select value={current.length} disabled={disabled || finished || current.pitch === null} onChange={event => edit('length', Number(event.target.value))}>
        <option value={1}>½ ketukan</option><option value={2}>1 ketukan</option><option value={4}>2 ketukan</option>
      </select></label>
      {!finished && <button type="button" disabled={disabled} onClick={() => send({ type: 'score:restore', round, ...selection })}><RotateCcw size={14} /> Pulihkan not</button>}
    </div>
    <div className="score-result">
      <p role="status">{finished ? 'Semua koreksi tepat. Partitur sudah cocok.' : checks ? `Pemeriksaan ${board.attempts}: ${checks.corrected}/${board.mistakes} koreksi tepat · ${checks.extra} not asli ikut berubah.` : 'Setiap posisi menempati dua ketukan. Sisa waktunya diam.'}</p>
      {!finished && <button type="button" className="score-check" disabled={disabled || board.revision === 0 || checks?.revision === board.revision} onClick={() => send({ type: 'score:check', round, revision: board.revision })}><Check size={15} /> Periksa</button>}
    </div>
    {dm && board.corrections && <details className="score-answer"><summary><LockKeyhole size={14} /> Kunci koreksi DM</summary>
      <ul>{board.corrections.map(({ lane, slot, note }) => <li key={`${lane}-${slot}`}>{tracks[lane]} · Birama {Math.floor(slot / 2) + 1}, posisi {slot % 2 + 1} → {label(note)}</li>)}</ul>
    </details>}
  </section>;
}
