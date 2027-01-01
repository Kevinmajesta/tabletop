import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Armchair, Check, DoorClosed, DoorOpen, Grid3x3, KeyRound, Play, ScrollText } from 'lucide-react';
import type { Game } from '../server/minigames';
import type { CoopLinkTarget } from '../server/minigame-links';
import type { Socket } from 'socket.io-client';
import Crossword from './Crossword';
import WordSearch from './WordSearch';
import useCoopWordPresence from './use-coop-word-presence';
import './coop.css';

type Props = {
  game: Game;
  links?: CoopLinkTarget[];
  socket: Socket | null;
  disabled: boolean;
  error: string;
  send: (action: Record<string, unknown>) => void;
  dm: boolean;
  members: { id: string; name: string; online: boolean; dm: boolean }[];
};
const names = ['ANI', 'BUDI', 'CITRA', 'DODI', 'EKA', 'FANI', 'GALIH', 'HANA', 'IWAN'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// Rekaman Morse sekali jalan: tidak bisa dijeda, dimundurkan, dilompati, atau dipercepat.
// Tombol putar baru aktif lagi setelah rekaman selesai sampai akhir.
function MorseAudio({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const active = useRef(false); // sedang dalam satu putaran penuh (dibaca event audio, jadi tidak boleh basi)
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('meja-coop-morse-volume') : null;
      const value = saved === null ? 70 : Number(saved);
      return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 70;
    } catch { return 70; }
  });
  const [error, setError] = useState('');
  useEffect(() => {
    if (audio.current) audio.current.volume = volume / 100;
    try { window.localStorage.setItem('meja-coop-morse-volume', String(volume)); } catch { /* Storage can be disabled. */ }
  }, [volume]);
  // Dialog ditutup: hentikan rekaman tanpa memicu lanjut-otomatis di bawah.
  const closing = useRef(false);
  useEffect(() => { closing.current = false; return () => { closing.current = true; active.current = false; audio.current?.pause(); }; }, []);
  const start = () => {
    const a = audio.current;
    if (!a || playing) return;
    setError('');
    a.currentTime = 0;
    a.volume = volume / 100;
    a.playbackRate = 1;
    active.current = true;
    setPlaying(true);
    a.play().catch(() => { active.current = false; setPlaying(false); setError('Audio gagal diputar. Coba tekan lagi.'); });
  };
  return (
    <div className="coop-morse-audio">
      <audio ref={audio} src={src} preload="auto"
        onLoadedMetadata={event => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
        onRateChange={event => { if (event.currentTarget.playbackRate !== 1) event.currentTarget.playbackRate = 1; }}
        // Jeda dari luar (mis. tombol media keyboard) dilanjutkan lagi selama rekaman belum selesai.
        onPause={event => { const a = event.currentTarget; if (!closing.current && active.current && !a.ended) window.setTimeout(() => { if (!closing.current && active.current && a.paused && !a.ended) a.play().catch(() => undefined); }, 0); }}
        onEnded={() => { active.current = false; setPlaying(false); setTime(0); }} />
      <button type="button" className="coop-primary" disabled={playing} onClick={start}>
        <Play size={16} aria-hidden="true" />{playing ? 'Sedang diputar…' : 'Putar sandi'}
      </button>
      <div className="coop-morse-progress" role="progressbar" aria-label="Posisi rekaman" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(time)}>
        <i style={{ width: duration ? `${(time / duration) * 100}%` : '0%' }} />
      </div>
      <small>{clock(time)} / {duration ? clock(duration) : '–:––'}</small>
      <label className="coop-morse-volume">Volume
        <input aria-label="Volume sandi Morse" type="range" min="0" max="100" step="1" value={volume}
          onChange={event => {
            const next = Number(event.currentTarget.value);
            if (audio.current) audio.current.volume = next / 100;
            setVolume(next);
          }} />
        <span>{volume}%</span>
      </label>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
const cipherStages = ['Morse', 'Transposisi'];
const nameRe = new RegExp(`\\b(${names.join('|')})\\b`, 'gi');

// Petunjuk dari server ditulis KAPITAL semua. Ubah ke kalimat biasa supaya enak dibaca, dan tebalkan nama orang.
function readable(text: string): ReactNode {
  const shouting = /[A-Z]/.test(text) && text === text.toUpperCase();
  let sentence = text;
  if (shouting) {
    sentence = text.toLowerCase();
    sentence = sentence.charAt(0).toUpperCase() + sentence.slice(1);
    if (!/[.!?]$/.test(sentence)) sentence += '.';
  }
  const parts = sentence.split(nameRe);
  return parts.map((part, i) => (i % 2 === 1 ? <b key={i}>{part.toUpperCase()}</b> : <Fragment key={i}>{part}</Fragment>));
}

export default function CoopPuzzle(props: Props) {
  return <>
    {props.dm && <CoopSessionLinks key={props.game.tokenId} game={props.game} links={props.links || []} disabled={props.disabled} send={props.send} />}
    <CoopPuzzleContent {...props} />
  </>;
}

function CoopSessionLinks({ game, links, disabled, send }: Pick<Props, 'game' | 'disabled' | 'send'> & { links: CoopLinkTarget[] }) {
  const [target, setTarget] = useState('');
  const sessionId = game.sessionTokenId || game.tokenId;
  const linked = (game.linkedTokenCount || 1) > 1;
  const options = links.filter(link => link.sessionTokenId !== sessionId);
  const waiting = game.phase === 'waiting';
  return <details className="coop-session-links">
    <summary>{linked ? `${game.linkedTokenCount} token · Satu sesi` : 'Hubungkan token · Khusus DM'}</summary>
    <p>{linked ? 'Tim dan progres dibagikan ke semua token dalam sesi ini.' : 'Pilih token lain, termasuk di scene berbeda. Token ini akan memakai tim dan progres sesi tujuan.'}</p>
    {!waiting && <p>Reset sesi terlebih dahulu untuk mengubah hubungan token.</p>}
    {linked ? <button type="button" disabled={disabled || !waiting} onClick={() => {
      if (confirm('Pisahkan token ini menjadi sesi baru? Token lainnya tetap terhubung.')) send({ type: 'coop:link', targetId: null });
    }}>Pisahkan token ini</button> : <div>
      <select aria-label="Sesi Dua Ruangan tujuan" value={target} disabled={disabled || !waiting} onChange={event => setTarget(event.target.value)}>
        <option value="">Pilih token di scene…</option>
        {options.map((link, index) => <option key={link.tokenId} value={link.tokenId}>{link.sceneName} · {link.name} · {index + 1}</option>)}
      </select>
      <button type="button" disabled={disabled || !waiting || !options.some(link => link.tokenId === target)} onClick={() => {
        if (confirm('Hubungkan token ini? Tim dan progres sesi tujuan akan digunakan.')) send({ type: 'coop:link', targetId: target });
      }}>Hubungkan</button>
    </div>}
    {!linked && !options.length && <p>Belum ada token Dua Ruangan lain di campaign ini.</p>}
  </details>;
}

function CoopPuzzleContent({ game, socket, disabled, error, send, dm, members }: Props) {
  const coop = game.coop;
  const assigned = [coop?.teams[0]?.[0] || '', coop?.teams[0]?.[1] || '', coop?.teams[1]?.[0] || '', coop?.teams[1]?.[1] || ''];
  const assignmentKey = JSON.stringify(assigned);
  const [players, setPlayers] = useState(assigned);
  const [cipherAnswer, setCipherAnswer] = useState('');
  const [finalAnswer, setFinalAnswer] = useState('');
  const [panel, setPanel] = useState<'chairs' | 'words' | 'cipher'>('chairs');
  useEffect(() => { setPanel(game.coop?.room === 'cipher' ? 'cipher' : 'chairs'); }, [game.tokenId, game.coop?.room]);
  useEffect(() => { setPlayers(JSON.parse(assignmentKey)); }, [game.tokenId, game.round, assignmentKey]);
  useEffect(() => { setCipherAnswer(''); setFinalAnswer(''); }, [game.tokenId, game.round, game.phase, coop?.cipherStage]);
  const canAssign = players.every(id => id && members.some(member => member.id === id)) && new Set(players).size === 4;
  const locked = disabled || game.phase !== 'open';
  const chairs = dm || coop?.room === 'chairs';
  const cipher = dm || coop?.room === 'cipher';
  const puzzle = coop?.wordSearch;
  const wordsOpen = chairs && panel === 'words' && !!puzzle;
  const presence = useCoopWordPresence(socket, game.tokenId, game.round, wordsOpen && game.phase === 'open', game.sessionTokenId);
  const memberName = (id: string) => members.find(member => member.id === id)?.name || 'Pemain';
  const teamNames = (index: number) => (coop?.teams[index] || []).map(memberName).join(' & ');

  if (game.phase === 'waiting') return <section className="coop-setup">
    <p className="coop-lede">Dua pemain masuk ruang kursi, dua pemain masuk ruang sandi. Setiap ruang hanya memegang separuh petunjuk, jadi kedua tim harus saling bicara.</p>
    {error && <p role="alert" className="minigame-error">{error}</p>}
    {dm ? <fieldset className="coop-assign" disabled={disabled}>
      <legend>Bagi empat pemain ke dua ruangan</legend>
      {[0, 1].map(room => (
        <div key={room} className="coop-assign-room" data-room={room === 0 ? 'chairs' : 'cipher'}>
          <h4>{room === 0 ? <Armchair size={18} aria-hidden="true" /> : <KeyRound size={18} aria-hidden="true" />}{room === 0 ? 'Ruang Kursi' : 'Ruang Sandi'}</h4>
          {[0, 1].map(slot => {
            const index = room * 2 + slot;
            return <label key={index}>
              Pemain {slot + 1}
              <select value={players[index]} onChange={event => setPlayers(current => current.map((value, i) => i === index ? event.target.value : value))}>
                <option value="">Pilih pemain</option>
                {members.map(member => <option key={member.id} value={member.id} disabled={players.some((value, i) => i !== index && value === member.id)}>{member.name}{member.online ? '' : ' (offline)'}{member.dm ? ' (GM)' : ''}</option>)}
              </select>
            </label>;
          })}
        </div>
      ))}
      <div className="coop-assign-actions">
        <button type="button" className="coop-primary" disabled={disabled || !canAssign} onClick={() => send({ type: 'coop:assign', teams: [players.slice(0, 2), players.slice(2, 4)] })}>Tetapkan tim</button>
        <p>Setelah tim ditetapkan, tekan Mulai ronde.</p>
      </div>
    </fieldset> : <p className="coop-waiting">Menunggu GM menetapkan tim dan membuka ronde.</p>}
    {coop?.teams.some(team => team.length > 0) && <ul className="coop-team-list">{coop.teams.map((team, index) => <li key={index}>{index === 0 ? <Armchair size={16} aria-hidden="true" /> : <KeyRound size={16} aria-hidden="true" />}<span>{index === 0 ? 'Ruang Kursi' : 'Ruang Sandi'}</span><strong>{team.map(memberName).join(' & ')}</strong></li>)}</ul>}
  </section>;

  if (!coop) return <p role="status">Menunggu data ruang.</p>;
  if (!chairs && !cipher) return <p className="coop-waiting">Kamu penonton. Kedua tim sedang bertukar petunjuk.</p>;

  const progress = coop.wordProgress;
  const solved = progress?.found ?? coop.crossword?.crosswordSolved?.length;
  const total = progress?.total ?? coop.crossword?.crosswordEntries?.length ?? 19;
  const wordSearchRound = !!progress;
  const puzzleName = wordSearchRound ? 'Cari Kata' : 'Teka-teki silang';
  const cipherDone = Math.min(coop.cipherStage, cipherStages.length);
  const room = dm ? 'dm' : coop.room;
  const lines = (coop.cipher || '').split('\n');
  const cipherIntro = lines[0];
  const cipherBody = lines.slice(1).join('\n');

  return <section className="coop-workspace" data-room={room}>
    <div className="coop-banner">
      <div className="coop-emblem" aria-hidden="true">{room === 'cipher' ? <KeyRound size={26} /> : room === 'chairs' ? <Armchair size={26} /> : <Grid3x3 size={26} />}</div>
      <div className="coop-banner-text">
        <span className="coop-kicker">{room === 'dm' ? 'Tampilan GM' : 'Kamu berada di'}</span>
        <h3>{room === 'cipher' ? 'Ruang Sandi' : room === 'chairs' ? 'Ruang Kursi' : 'Kedua ruangan'}</h3>
        <p>
          {room === 'chairs' && <>Bersama <b>{teamNames(0)}</b>. Tim sebelah: <b>{teamNames(1)}</b> di Ruang Sandi.</>}
          {room === 'cipher' && <>Bersama <b>{teamNames(1)}</b>. Tim sebelah: <b>{teamNames(0)}</b> di Ruang Kursi.</>}
          {room === 'dm' && <>Ruang Kursi: <b>{teamNames(0)}</b>. Ruang Sandi: <b>{teamNames(1)}</b>.</>}
        </p>
      </div>
      <ol className="coop-milestones" aria-label="Progres sesi">
        <li data-done={solved === total || undefined}>
          <span>{puzzleName}</span>
          <strong>{solved ?? '—'}<small>/{total}</small></strong>
          <i className="coop-meter" aria-hidden="true"><i style={{ width: `${((solved ?? 0) / total) * 100}%` }} /></i>
        </li>
        <li data-done={coop.seatDone || undefined}>
          <span>Susunan kursi</span>
          <strong>{coop.seatDone ? <><Check size={16} aria-hidden="true" /> Selesai</> : 'Disusun'}</strong>
        </li>
        <li data-done={cipherDone === cipherStages.length || undefined}>
          <span>Sandi</span>
          <strong>{cipherDone}<small>/{cipherStages.length}</small></strong>
          <span className="coop-dots" aria-hidden="true">{cipherStages.map((_, i) => <i key={i} data-on={i < cipherDone || undefined} />)}</span>
        </li>
        <li data-done={coop.finalDone || undefined}>
          <span>Pintu</span>
          <strong>{coop.finalDone ? <><DoorOpen size={16} aria-hidden="true" /> Terbuka</> : <><DoorClosed size={16} aria-hidden="true" /> Terkunci</>}</strong>
        </li>
      </ol>
    </div>

    {dm && !!coop.key?.length && <details className="coop-key">
      <summary><KeyRound size={15} aria-hidden="true" />Kunci jawaban (hanya GM)</summary>
      <div className="coop-key-grid">
        {coop.key.map(section => <section key={section.title}>
          <h5>{section.title}</h5>
          <ul>{section.lines.map(line => <li key={line}>{line}</li>)}</ul>
        </section>)}
      </div>
    </details>}

    {coop.finalDone && <p className="coop-victory" role="status"><DoorOpen size={20} aria-hidden="true" /> Pintu terbuka. Kedua ruang berhasil dipecahkan!</p>}

    <nav className="coop-tabs" aria-label="Panel puzzle">
      {chairs && <>
        <button type="button" aria-pressed={panel === 'chairs'} onClick={() => setPanel('chairs')}><Armchair size={16} aria-hidden="true" />Susunan kursi</button>
        <button type="button" aria-pressed={panel === 'words'} onClick={() => setPanel('words')}><Grid3x3 size={16} aria-hidden="true" />{puzzleName}</button>
      </>}
      {cipher && <button type="button" aria-pressed={panel === 'cipher'} onClick={() => setPanel('cipher')}><KeyRound size={16} aria-hidden="true" />Ruang sandi</button>}
    </nav>

    {error && (panel !== 'words' || !puzzle) && <p role="alert" className="minigame-error">{error}</p>}
    <div className={wordsOpen ? 'coop-columns coop-word-columns' : 'coop-columns'}>
      {!wordsOpen && !!coop.clues?.length && <aside className="coop-notes">
        <h4><ScrollText size={16} aria-hidden="true" />{room === 'cipher' ? 'Pesan terpecahkan' : 'Catatan ruangan'}</h4>
        <ol>{coop.clues.map((clue, index) => <li key={index}>{readable(clue)}</li>)}</ol>
        <p>{room === 'cipher' ? 'Bacakan pesan ini kepada tim kursi.' : 'Sampaikan petunjuk kepada tim sebelah lewat suara atau chat.'}</p>
      </aside>}

      <div className="coop-main">
        {chairs && panel === 'words' && <section className="coop-panel coop-word-panel">
          {puzzle ? (
            <>
              <p className="coop-tts-note">Petunjuk di tab Susunan kursi terbuka setelah {Math.ceil(puzzle.clues.length / 2)} dan {puzzle.clues.length} kata ditemukan.</p>
              <WordSearch key={game.tokenId + ':' + game.round} puzzle={puzzle} round={game.round} hideClueLength
                finished={puzzle.found.length === puzzle.clues.length} disabled={locked} error={error}
                peers={presence.peers} onPointer={presence.updatePointer}
                send={action => send({ ...action, type: 'coop:word' })} />
            </>
          ) : coop.crossword ? (
            <>
              <p className="coop-tts-note">Petunjuk kursi terbuka saat separuh TTS terisi dan saat TTS selesai.</p>
              <Crossword key={game.tokenId + ':' + game.round} game={coop.crossword} disabled={locked}
                send={action => send({ ...action, type: 'coop:crossword' })} />
            </>
          ) : <p>Menunggu papan permainan.</p>}
        </section>}

        {chairs && <section hidden={panel !== 'chairs'} className="coop-panel">
          <div className="coop-panel-head">
            <h4>Susunan kursi{coop.seatDone && <span className="coop-badge"><Check size={14} aria-hidden="true" /> Selesai</span>}</h4>
            <p>Kursi 1 berada di atas meja. Nomor bertambah searah jarum jam.</p>
          </div>
          <div className="coop-table-room">
            <div className="coop-table" aria-hidden="true">
              <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" /><path d="M50 3 A47 47 0 0 1 93 33" /><polygon points="93,33 88,25 96,27" /></svg>
              <span>Meja</span>
            </div>
            {names.map((_, seat) => {
              const value = coop.seats?.[seat] || '';
              return <label key={seat} className="coop-seat" data-filled={value ? '' : undefined} style={{ ['--angle' as string]: `${-90 + seat * 40}deg` }}>
                <span className="coop-seat-num">{seat + 1}</span>
                <select aria-label={`Kursi ${seat + 1}`} value={value} disabled={locked || coop.seatDone} onChange={event => send({ type: 'coop:seat', seat, name: event.target.value })}>
                  <option value="">Kosong</option>{names.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>;
            })}
          </div>
          {coop.reward && <p className="coop-reward" role="status">{coop.reward}</p>}
          <form className="coop-door" onSubmit={event => { event.preventDefault(); if (!locked && !coop.finalDone && finalAnswer.trim()) send({ type: 'coop:final', answer: finalAnswer.trim() }); }}>
            <span className="coop-door-icon" aria-hidden="true">{coop.finalDone ? <DoorOpen size={22} /> : <DoorClosed size={22} />}</span>
            <label>Kode pintu akhir<input value={finalAnswer} onChange={event => setFinalAnswer(event.target.value)} disabled={locked || coop.finalDone} autoComplete="off" inputMode="numeric" placeholder="18 digit dari tim sandi" /></label>
            <button className="coop-primary" disabled={locked || coop.finalDone || !finalAnswer.trim()}>Buka pintu</button>
          </form>
        </section>}

        {cipher && <section hidden={panel !== 'cipher'} className="coop-panel coop-cipher">
          <ol className="coop-stepper" aria-label="Tahap sandi">
            {cipherStages.map((name, i) => <li key={name} data-state={i < coop.cipherStage ? 'done' : i === coop.cipherStage ? 'current' : 'later'}><span>{i < coop.cipherStage ? <Check size={14} aria-hidden="true" /> : i + 1}</span>{name}</li>)}
          </ol>
          {coop.cipher ? <>
            {!coop.audio && <p className="coop-cipher-intro">{cipherIntro}</p>}
            {coop.audio && <MorseAudio src={coop.audio} />}
            {cipherBody && <pre className="coop-cipher-text">{cipherBody}</pre>}
            {!!coop.fragments?.length && <div className="coop-fragments" aria-label="Sembilan pasangan angka">{coop.fragments.map(fragment => <div key={fragment.name}><small>{fragment.name}</small><strong>{fragment.text}</strong></div>)}</div>}
            {coop.cipherStage < cipherStages.length && <form className="coop-answer" onSubmit={event => { event.preventDefault(); if (!locked && cipherAnswer.trim()) send({ type: 'coop:cipher', answer: cipherAnswer.trim() }); }}>
              <label>{coop.cipherStage >= 1 ? 'Kode pintu 18 digit' : 'Jawaban sandi'}<input value={cipherAnswer} onChange={event => setCipherAnswer(event.target.value)} disabled={locked} autoComplete="off" /></label>
              <button className="coop-primary" disabled={locked || !cipherAnswer.trim()}>Kirim jawaban</button>
            </form>}
          </> : <p className="coop-waiting" role="status">Menunggu sandi berikutnya atau petunjuk dari tim kursi.</p>}
        </section>}
      </div>
    </div>
  </section>;
}
