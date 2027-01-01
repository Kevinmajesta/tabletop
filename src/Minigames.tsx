import type { CoopLinkTarget } from '../server/minigame-links';
import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { Game } from '../server/minigames';
import type { Character } from '../server/characters';
import { isCasino } from '../server/casino';
import { gameCatalog, fixedPlayers, isOpenParty, type GameKind } from '../server/game-catalog';
import type { BoardToken, MinigameAreaShape } from '../server/tabletop';
import './minigames.css';

import { deferredMinigame } from './deferred-minigame';

const CasinoTable = deferredMinigame(() => import('./CasinoTable'));
const TriviaNight = deferredMinigame(() => import('./TriviaNight'));
const UnoMercy = deferredMinigame(() => import('./UnoMercy'));
const UnoClassic = deferredMinigame(() => import('./UnoClassic'));
const Mahjong = deferredMinigame(() => import('./Mahjong'));
const RangkaiKata = deferredMinigame(() => import('./RangkaiKata'));
const Crossword = deferredMinigame(() => import('./Crossword'));
const WordSearch = deferredMinigame(() => import('./WordSearch'));
const Poster = deferredMinigame(() => import('./Poster'));
const FalseScore = deferredMinigame(() => import('./FalseScore'));
const CoopPuzzle = deferredMinigame(() => import('./CoopPuzzle'));
const WallClock = deferredMinigame(() => import('./WallClock'));
const RelicScale = deferredMinigame(() => import('./RelicScale'));
const TornJournal = deferredMinigame(() => import('./TornJournal'));
const Cryptex = deferredMinigame(() => import('./Cryptex'));
const TileFloor = deferredMinigame(() => import('./TileFloor'));
const Whodunit = deferredMinigame(() => import('./Whodunit'));
const Lockpick = deferredMinigame(() => import('./Lockpick'));
const Ritual = deferredMinigame(() => import('./Ritual'));
const QuickMath = deferredMinigame(() => import('./QuickMath'));
const MirrorRoom = deferredMinigame(() => import('./MirrorRoom'));
const WireHack = deferredMinigame(() => import('./WireHack'));
const TavernBill = deferredMinigame(() => import('./TavernBill'));
const Alchemy = deferredMinigame(() => import('./Alchemy'));
const Potion = deferredMinigame(() => import('./Potion'));
const Compass = deferredMinigame(() => import('./Compass'));
const Runes = deferredMinigame(() => import('./Runes'));
const Shift = deferredMinigame(() => import('./Shift'));
const Jigsaw = deferredMinigame(() => import('./Jigsaw'));
const Quiz = deferredMinigame(() => import('./Quiz'));
const Lich = deferredMinigame(() => import('./Lich'));

const minigamePreloads: Partial<Record<GameKind, () => Promise<void>>> = {
  roulette: CasinoTable.preload,
  blackjack: CasinoTable.preload,
  buzztrivia: TriviaNight.preload,
  unoclassic: UnoClassic.preload,
  mahjong: Mahjong.preload,
  "rangkai-kata": RangkaiKata.preload,
  unomercy: UnoMercy.preload,
  crossword: Crossword.preload,
  ttspilihan: Crossword.preload,
  wordsearch: WordSearch.preload,
  poster: Poster.preload,
  falsescore: FalseScore.preload,
  cooprooms: CoopPuzzle.preload,
  wallclock: WallClock.preload,
  relicscale: RelicScale.preload,
  journal: TornJournal.preload,
  cryptex: Cryptex.preload,
  tilefloor: TileFloor.preload,
  whodunit: Whodunit.preload,
  lockpick: Lockpick.preload,
  ritual: Ritual.preload,
  quickmath: QuickMath.preload,
  mirrors: MirrorRoom.preload,
  wirehack: WireHack.preload,
  tavern: TavernBill.preload,
  alchemy: Alchemy.preload,
  potion: Potion.preload,
  compass: Compass.preload,
  runes: Runes.preload,
  shift: Shift.preload,
  jigsaw: Jigsaw.preload,
  quiz: Quiz.preload,
  lich: Lich.preload,
};

export const gameNames = Object.fromEntries(Object.entries(gameCatalog).map(([kind, entry]) => [kind, entry.name]));
const choices: Record<string, string> = { rock: 'Batu', paper: 'Kertas', scissors: 'Gunting' };
function DrawingBoard({ strokes = [], enabled, send }: { strokes?: number[][][]; enabled: boolean; send: (action: Record<string, unknown>) => void }) {
  const [current, setCurrent] = useState<number[][]>([]);
  const point = (element: SVGSVGElement, x: number, y: number) => { const box = element.getBoundingClientRect(); return [Math.max(0, Math.min(1, (x - box.left) / box.width)), Math.max(0, Math.min(1, (y - box.top) / box.height))]; };
  const finish = () => { if (current.length > 1) send({ type: 'drawing:stroke', points: current }); setCurrent([]); };
  return <svg className="drawing-canvas" viewBox="0 0 100 70" aria-label="Kanvas gambar" onPointerDown={event => { if (!enabled) return; event.currentTarget.setPointerCapture(event.pointerId); setCurrent([point(event.currentTarget, event.clientX, event.clientY)]); }} onPointerMove={event => { if (!enabled || !event.currentTarget.hasPointerCapture(event.pointerId)) return; setCurrent(points => [...points.slice(-98), point(event.currentTarget, event.clientX, event.clientY)]); }} onPointerUp={finish} onPointerCancel={() => setCurrent([])}>
    {[...strokes, current].filter(points => points.length > 1).map((points, index) => <polyline key={index} points={points.map(([x, y]) => `${x * 100},${y * 70}`).join(' ')} />)}
  </svg>;
}
// Aksi cepat yang dikirim tanpa menunggu jawaban aksi sebelumnya (lihat send).
const liveAction = /^(jigsaw:|crossword:(letter|answer)$|coop:crossword$|score:(set|restore)$|runes:draft$|alch:draft$|lock:draft$|potion:place$|compass:(step|undo)$|shift:(walk|pull)$|trivia:buzz$|uno:(call|catch)$)/;

function AudioTestPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [source, setSource] = useState('');
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(100);
  const [error, setError] = useState('');

  useEffect(() => {
    const audio = audioRef.current;
    let active = true;
    void import('./audio-test-rain.wav?inline').then(
      clip => { if (active) setSource(clip.default); },
      () => { if (active) setError('Suara tes gagal dimuat. Buka ulang token untuk mencoba lagi.'); },
    );
    return () => { active = false; audio?.pause(); };
  }, []);

  function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    setError('');
    if (!audio.paused) {
      audio.pause();
    } else {
      void audio.play().catch(cause => {
        if (cause.name !== 'AbortError') setError('Suara tes gagal diputar. Coba lagi.');
      });
    }
  }

  return <div className="audio-test-player">
    <audio ref={audioRef} src={source || undefined} preload="none"
      onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
    <button type="button" disabled={!source} onClick={togglePlayback}>{playing ? 'Jeda suara' : 'Putar suara'}</button>
    <label className="audio-test-volume">
      <span>Volume</span>
      <input type="range" min={0} max={100} value={volume} aria-valuetext={`${volume}%`} onChange={event => {
        const nextVolume = event.currentTarget.valueAsNumber;
        if (audioRef.current) audioRef.current.volume = nextVolume / 100;
        setVolume(nextVolume);
      }} />
      <span aria-hidden="true">{volume}%</span>
    </label>
    {error && <p role="alert">{error}</p>}
  </div>;
}

const areaGameOptions = Object.entries(gameCatalog).filter(([kind]) => kind !== 'crossword');

export default function Minigames({ games, coopLinks = [], characters = [], socket, dm, playerId, members, connected, openToken, onClose, onOpen, uploadPuzzle, uploadTriviaAudio, areaTools }: { games: Game[]; coopLinks?: CoopLinkTarget[]; characters?: Character[]; socket: Socket | null; dm: boolean; playerId: string; members: { id: string; name: string; online: boolean; dm: boolean }[]; connected: boolean; openToken: string | null; onClose: () => void; onOpen: (id: string) => void; uploadPuzzle?: (file: File) => Promise<string>; uploadTriviaAudio?: (file: File) => Promise<string>;
  areaTools?: {
    tokens: BoardToken[];
    shown: boolean;
    setShown: (shown: boolean) => void;
    draw: (kind: GameKind, shape: MinigameAreaShape, tokenId?: string) => void;
  };
}) {
  const installedKinds = [...new Set(games.map(item => item.kind))].sort().join(',');
  useEffect(() => {
    for (const kind of installedKinds.split(',')) {
      // Prefetch only visible, installed games; an opened game offers retry on failure.
      void minigamePreloads[kind as GameKind]?.().catch(() => {});
    }
  }, [installedKinds]);

  const [rangkaiFocus, setRangkaiFocus] = useState(false);
  useEffect(() => { setRangkaiFocus(false); }, [openToken]);
  const [participants, setParticipants] = useState<string[]>([]);
  const [response, setResponse] = useState('');
  const seenDeclarations = useRef(new Map<string, number>());
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const tokenMenu = useRef<HTMLDetailsElement>(null);
  const game = games.find(game => game.tokenId === openToken);
  const [areaKind, setAreaKind] = useState<GameKind>('audiotest');
  const [areaShape, setAreaShape] = useState<MinigameAreaShape>('ellipse');
  useEffect(() => {
    if (!connected) { seenDeclarations.current.clear(); return; }
    const next = games.find(item => item.declaration && item.declaration !== seenDeclarations.current.get(item.tokenId) &&
      (!["mahjong", "rangkai-kata"].includes(item.kind) || dm || item.players.includes(playerId)));
    for (const item of games) if (item.declaration) seenDeclarations.current.set(item.tokenId, item.declaration);
    if (next) onOpen(next.tokenId);
  }, [games, connected, dm, playerId, onOpen]);
  useEffect(() => {
    setError(''); setParticipants([]);
    if (!game) return;
    const previous = document.activeElement as HTMLElement | null;
    const currentDialog = dialog.current;
    currentDialog?.showModal();
    return () => { currentDialog?.close(); previous?.focus(); };
  }, [game?.tokenId]);
  useEffect(() => { setResponse(''); setError(''); }, [game?.tokenId, game?.round, game?.phase, game?.turn, game?.cipherStage, game?.drawingRound]);
  function send(action: Record<string, unknown>) {
    if (!socket || !connected) return;
    // Aksi cepat beruntun (seret keping, ketik rune, langkah jalur) tidak boleh dibuang saat aksi sebelumnya
    // belum dijawab server. socket.io menjaga urutannya, jadi aksi ini dikirim langsung tanpa status sibuk.
    if (typeof action.type === 'string' && liveAction.test(action.type)) {
      socket.timeout(5000).emit('minigame:action', { tokenId: game?.tokenId, ...action }, (timeout: Error | null, result?: { error?: string }) => {
        setError(timeout ? 'Koneksi terputus. Periksa status ronde sebelum mencoba lagi.' : result?.error || '');
      });
      return;
    }
    if (busy) return;
    setBusy(true); setError('');
    socket.timeout(5000).emit('minigame:action', { tokenId: game?.tokenId, ...action }, (timeout: Error | null, result?: { error?: string }) => {
      setBusy(false); setError(timeout ? 'Koneksi terputus. Periksa status ronde sebelum mencoba lagi.' : result?.error || '');
    });
  }
  function remove(target: Game) {
    if (!socket || !connected || busy || !confirm(`Hapus token ${gameNames[target.kind]} dari map?`)) return;
    socket.emit('token:remove', target.tokenId);
    if (game?.tokenId === target.tokenId) onClose();
  }
  const disabled = !connected || busy;
  const openParty = isOpenParty(game?.kind);
  const name = (id: string) => members.find(member => member.id === id)?.name || 'Pemain';
  function drawArea(kind: GameKind, tokenId?: string) {
    if (tokenMenu.current) tokenMenu.current.open = false;
    areaTools?.draw(kind, areaShape, tokenId);
  }
  return <section className="minigames">{dm && <details ref={tokenMenu}>
      <summary>Minigame{games.length ? ` · ${games.length} di peta` : ''}</summary>
      <div className="minigame-menu">
        <header className="minigame-menu-head">
          <div><strong>Minigame di peta</strong></div>
          <button type="button" aria-label="Tutup menu token minigame" onClick={() => { if (tokenMenu.current) { tokenMenu.current.open = false; tokenMenu.current.querySelector('summary')?.focus(); } }}>×</button>
        </header>
        {!game && error && <p role="alert">{error}</p>}
        {areaTools && <section className="minigame-menu-group minigame-area-tools">
          <h4>Area klik</h4>
          <div className="minigame-area-selectors">
            <label>Minigame<select value={areaKind} onChange={event => setAreaKind(event.target.value as GameKind)}>
              {areaGameOptions.map(([kind, entry]) => <option key={kind} value={kind}>{entry.name}</option>)}
            </select></label>
            <label>Bentuk<select value={areaShape} onChange={event => setAreaShape(event.target.value as MinigameAreaShape)}>
              <option value="ellipse">Lingkaran / oval</option>
              <option value="rect">Kotak</option>
              <option value="polygon">Bentuk bebas</option>
            </select></label>
          </div>
          <div className="minigame-actions">
            <button type="button" disabled={disabled} onClick={() => drawArea(areaKind)}>Gambar area di map</button>
            {!!areaTools.tokens.length && <button type="button" aria-pressed={areaTools.shown} onClick={() => areaTools.setShown(!areaTools.shown)}>{areaTools.shown ? 'Sembunyikan batas' : 'Tampilkan batas'}</button>}
          </div>
        </section>}
        {!!games.length && <section className="minigame-menu-group">
          <h4>Di peta sekarang</h4>
          <div className="minigame-token-list">{games.map(item => {
            const isArea = areaTools?.tokens.some(token => token.id === item.tokenId);
            return <div className={areaTools ? 'minigame-list-with-area' : undefined} key={item.tokenId}>
              <button onClick={() => onOpen(item.tokenId)}>{gameNames[item.kind]}{isArea ? ' · Area' : item.kind !== 'audiotest' && item.kind !== 'poster' && item.kind !== 'buzztrivia' && item.kind !== 'unomercy' && item.kind !== 'unoclassic' && item.kind !== 'mahjong' && item.kind !== 'rangkai-kata' ? ` · ronde ${item.round}` : ''}</button>
              {areaTools && <button type="button" disabled={disabled} title={isArea ? 'Gambar ulang dengan bentuk terpilih' : 'Ubah token menjadi area klik'} onClick={() => drawArea(item.kind, item.tokenId)}>{isArea ? 'Gambar ulang' : 'Jadikan area'}</button>}
              <button className="remove-action" aria-label={`Hapus ${gameNames[item.kind]} dari map`} disabled={disabled} onClick={() => remove(item)}>Hapus</button>
            </div>;
          })}</div>
        </section>}
        {([['party', 'Semua pemain'], ['duel', '2 pemain'], ['solo', '1 pemain']] as const).map(([mode, label]) => {
          const list = Object.entries(gameCatalog).filter(([kind, entry]) => kind !== 'crossword' && entry.mode === mode);
          return list.length ? <section key={mode} className="minigame-menu-group">
            <h4>{label}</h4>
            <div className="minigame-create-grid">{list.map(([kind, entry]) => <button key={kind} type="button" className="minigame-create" disabled={disabled} onClick={() => send({ type: 'create', kind })} aria-label={`Keluarkan ${entry.name}`}>
              <b aria-hidden="true">{entry.mark}</b><span>{entry.name}</span>
            </button>)}</div>
          </section> : null;
        })}
      </div>
    </details>}
    {game?.kind === 'audiotest' && <dialog ref={dialog} className="minigame-dialog audio-test-dialog" onCancel={onClose} aria-labelledby="minigame-title">
      <header><h2 id="minigame-title">{gameNames[game.kind]}</h2><button onClick={onClose} aria-label="Tutup tes audio">Tutup</button></header>
      <AudioTestPlayer key={game.tokenId} />
    </dialog>}
    {game?.kind === 'poster' && <dialog ref={dialog} className="minigame-dialog poster-dialog" onCancel={onClose} aria-labelledby="minigame-title">
      <header><h2 id="minigame-title">Poster</h2><button type="button" onClick={onClose}>Tutup</button></header>
      <Poster key={game.tokenId} tokenId={game.tokenId} images={game.posterImages ?? []} dm={dm} connected={connected} socket={socket} upload={uploadPuzzle} />
    </dialog>}
    {game && isCasino(game.kind) && <dialog ref={dialog} className="minigame-dialog casino-dialog" onCancel={onClose} aria-labelledby="minigame-title">
      <header><div><h2 id="minigame-title">{gameNames[game.kind]}</h2><small>FOUR SEATS · {dm ? 'DEALER' : 'TABLE GAME'}</small></div><button type="button" onClick={onClose} aria-label="Close casino table">×</button></header>
      <CasinoTable key={game.tokenId} game={game} characters={characters} playerId={playerId} dm={dm} disabled={disabled} name={name} online={id=>!!members.find(m=>m.id===id)?.online} send={send}/>
      {!connected && <p className="casino-error" role="status">Disconnected. Your seat and wagers are saved.</p>}
      {error && <p className="casino-error" role="alert">{error}</p>}
    </dialog>}
    {game?.kind === 'buzztrivia' && <dialog ref={dialog} className="minigame-dialog trivia-dialog" onCancel={onClose} aria-labelledby="minigame-title">
      <header><div><h2 id="minigame-title">Trivia Night</h2><small>{dm?'HOST TABLE':'CONTESTANT TABLE'}</small></div><button type="button" onClick={onClose} aria-label="Close Trivia Night">×</button></header>
      <TriviaNight uploadImage={uploadPuzzle} uploadAudio={uploadTriviaAudio} key={game.tokenId} game={game} playerId={playerId} dm={dm} members={members} disabled={disabled} send={send}/>
      {!connected && <p className="tn-error" role="status">Disconnected. Your place and scores are saved.</p>}
      {error && <p className="tn-error" role="alert">{error}</p>}
    </dialog>}
    {game?.kind === 'unomercy' && <dialog ref={dialog} className="minigame-dialog uno-dialog" onCancel={onClose} aria-labelledby="minigame-title">
      <header><div><h2 id="minigame-title">UNO No Mercy</h2><small>Stack higher · 25 cards and out</small></div><button type="button" onClick={onClose} aria-label="Close UNO table">×</button></header>
      <UnoMercy key={game.tokenId} game={game} playerId={playerId} dm={dm} members={members} disabled={disabled} send={send}/>
      {!connected && <p className="um-error" role="status">Disconnected. Your hand is saved. Reconnect to continue.</p>}
      {error && <p className="um-error" role="alert">{error}</p>}
    </dialog>}
    {game?.kind === 'unoclassic' && <dialog ref={dialog} className="minigame-dialog uno-classic-dialog" onCancel={onClose} aria-labelledby="minigame-title">
      <header><div><h2 id="minigame-title">UNO Classic · 7–0</h2><small>7–0 house rules</small></div><button type="button" onClick={onClose} aria-label="Close UNO table">×</button></header>
      <UnoClassic key={game.tokenId} game={game} playerId={playerId} dm={dm} members={members} disabled={disabled} send={send}/>
      {!connected && <p className="uc-error" role="status">Disconnected. Your hand is saved. Reconnect to continue.</p>}
      {error && <p className="uc-error" role="alert">{error}</p>}
    </dialog>}
    {game?.kind === 'mahjong' && <dialog ref={dialog} className="minigame-dialog mahjong-dialog" onCancel={onClose} aria-labelledby="minigame-title">
      <header>
        <h2 id="minigame-title">Mahjong</h2><small>Riichi · 4 pemain</small>
        <details className="mj-rules">
          <summary>Aturan</summary>
          <section>
            <p>Di giliranmu, satu ubin diambil otomatis. Pilih ubin untuk dibuang. Untuk menang, tangan harus lengkap dan punya minimal satu yaku. Dora menambah nilai, tetapi bukan yaku.</p>
            <p>Pakai Chi untuk urutan dari buangan pemain sebelumnya, Pon untuk tiga ubin sama, dan Kan untuk empat. Ron menang dari buangan lawan. Tsumo menang dari ubin yang kamu ambil. Jendela klaim berlangsung hingga 15 detik.</p>
            <p>Riichi tersedia saat tangan tertutup dan tinggal menunggu satu ubin. Pilih ubin untuk dibuang dan pasang 1.000 poin. Furiten membatasi Ron.</p>
            <a href="https://mahjong-europe.org/portal/images/docs/Riichi-rules-2025-EN.pdf" target="_blank" rel="noreferrer">Panduan Riichi</a>
          </section>
        </details>
        {dm && game.phase !== 'waiting' && <button type="button" disabled={disabled} onClick={() => {
          if (game.phase === 'finished' || confirm('Akhiri pertandingan dan kembali ke lobby?'))
            send({ type: 'mahjong:reset', round: game.round });
        }}>Lobby</button>}
        <button type="button" onClick={onClose} aria-label="Tutup meja Mahjong">×</button>
      </header>
      {!connected && <p className="mj-notice" role="status">Koneksi terputus. Sambungkan kembali untuk melanjutkan.</p>}
      {error && <p className="mj-notice" role="alert">{error}</p>}
      <Mahjong key={game.tokenId} game={game} playerId={playerId} members={members} dm={dm} disabled={disabled} send={send} />
    </dialog>}
    {game?.kind === 'rangkai-kata' && <dialog ref={dialog} className="minigame-dialog rk-dialog" onCancel={onClose} aria-labelledby="minigame-title">
      <header>
        <h2 id="minigame-title">Rangkai Kata</h2><small>Bahasa Indonesia · 4 pemain</small>
        {game.rangkaiKata && <button type="button" aria-pressed={rangkaiFocus} onClick={() => setRangkaiFocus(value => !value)}>Fokus papan</button>}
        <details className="rk-rules">
          <summary>Aturan</summary>
          <section>
            <p>Buat kata minimal dua huruf dalam satu baris atau kolom. Kata pertama melewati petak tengah. Setelah itu, sambungkan ke huruf yang sudah dimainkan.</p>
            <p>Ajukan kata untuk dinilai DM. Nilai huruf dan bonus terlihat sebelum kamu mengajukan. Bonus hanya berlaku untuk petak yang baru diisi.</p>
            <p>Permainan selesai ketika kantong kosong dan seorang pemain menghabiskan raknya, atau setelah 8 giliran berturut-turut tanpa kata baru. Nilai huruf yang tersisa dikurangi dari skor masing-masing. Skor tertinggi menang.</p>
          </section>
        </details>
        {dm && game.phase !== 'waiting' && <button type="button" disabled={disabled} onClick={() => {
          if (game.phase === 'finished' || confirm('Akhiri pertandingan dan kembali ke lobby?'))
            send({ type: 'rangkai:reset', round: game.round });
        }}>Lobby</button>}
        <button className="rk-close" type="button" onClick={onClose} aria-label="Tutup Rangkai Kata">×</button>
      </header>
      {!connected && <p className="rk-notice" role="status">Koneksi terputus. Sambungkan kembali untuk melanjutkan.</p>}
      {error && <p className="rk-notice" role="alert">{error}</p>}
      <RangkaiKata key={game.tokenId} game={game} playerId={playerId} members={members} dm={dm} disabled={disabled} focus={rangkaiFocus} send={send} />
    </dialog>}
    {game && game.kind !== 'audiotest' && game.kind !== 'poster' && game.kind !== 'buzztrivia' && game.kind !== 'unomercy' && game.kind !== 'unoclassic' && game.kind !== 'mahjong' && game.kind !== 'rangkai-kata' && !isCasino(game.kind) && <dialog ref={dialog} className={`minigame-dialog ${game.kind === 'cooprooms' ? 'coop-dialog' : game.kind === 'falsescore' ? 'score-dialog' : ''}`} onCancel={onClose} aria-labelledby="minigame-title">
      <header><h2 id="minigame-title">{gameNames[game.kind]}</h2><button onClick={onClose} aria-label="Tutup permainan">Tutup</button></header>
      <p>Ronde {game.round} · {({ waiting: game.kind === 'wordsearch' || game.kind === 'falsescore' ? 'Menunggu GM memulai' : 'Menunggu peserta', open: 'Ronde dibuka', finished: 'Ronde selesai' })[game.phase]}</p>
      {!connected && <p role="status">Koneksi terputus. Menunggu sambungan kembali.</p>}
      {game.kind !== 'cooprooms' && game.kind !== 'falsescore' && <ul className="minigame-scores">{game.players.map(id => <li key={id}>{name(id)} · {game.scores[id]} poin {game.choices[id] ? '· pilihan terkunci' : ''}</li>)}</ul>}
      {!openParty && !game.players.length && <p>Menunggu GM deklarasikan peserta.</p>}
      {!openParty && !dm && !game.players.includes(playerId) && <p>Kamu penonton. Aksi permainan hanya untuk peserta yang dipilih GM.</p>}
      {game.phase === 'waiting' && <div className="minigame-actions">
        {dm && !openParty && game.kind !== 'cooprooms' && game.kind !== 'lich' && <fieldset className="minigame-participants"><legend>{fixedPlayers(game.kind) === 2 ? (game.kind === 'quiz' ? 'Pilih dua pemain (satu tim)' : 'Pilih dua peserta 1v1') : fixedPlayers(game.kind) === 1 ? 'Pilih satu pemain' : 'Seluruh pemain online menjadi peserta'}</legend>
          {fixedPlayers(game.kind) > 0 && members.filter(member => member.online).map(member => <label key={member.id}><input type="checkbox" checked={participants.includes(member.id)} disabled={disabled || (fixedPlayers(game.kind) === 2 && !participants.includes(member.id) && participants.length >= 2)} onChange={e => setParticipants(current => fixedPlayers(game.kind) === 1 ? (e.target.checked ? [member.id] : []) : e.target.checked ? [...current, member.id] : current.filter(id => id !== member.id))} />{member.name}{member.dm ? ' (GM)' : ''}</label>)}
          <button disabled={disabled || (fixedPlayers(game.kind) > 0 && participants.length !== fixedPlayers(game.kind))} onClick={() => send({ type: 'declare', players: participants })}>Deklarasikan {gameNames[game.kind]}</button>
        </fieldset>}
        {dm && <button disabled={disabled || (!openParty && game.players.length < (gameCatalog[game.kind].mode === 'duel' ? 2 : 1))} onClick={() => send({ type: 'start' })}>Mulai ronde</button>}
      </div>}
      {game.kind === 'journal' && <TornJournal key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} />}
      {game.kind === 'whodunit' && <Whodunit key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} />}
      {game.kind === 'tilefloor' && game.players.length === 2 && <TileFloor key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'wirehack' && <WireHack key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'jigsaw' && <Jigsaw key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} upload={uploadPuzzle} socket={socket} />}
      {game.kind === 'runes' && <Runes key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'quiz' && <Quiz key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'shift' && <Shift key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'compass' && <Compass key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'potion' && <Potion key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'alchemy' && <Alchemy key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'tavern' && <TavernBill key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'mirrors' && <MirrorRoom key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} />}
      {game.kind === 'lich' && <Lich key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} members={members} />}
      {game.kind === 'ritual' && <Ritual key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} name={name} dm={dm} />}
      {game.kind === 'lockpick' && <Lockpick key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} />}
      {game.kind === 'cryptex' && <Cryptex key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} dm={dm} />}
      {game.kind === 'relicscale' && <RelicScale key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} />}
      {game.kind === 'wallclock' && <WallClock key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} />}
      {game.kind === 'cooprooms' && <CoopPuzzle game={game} links={coopLinks} disabled={disabled} error={error} send={send} dm={dm} members={members} socket={socket} />}
      {game.kind === 'quickmath' && <QuickMath key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} playerId={playerId} dm={dm} name={name} />}
      {game.kind === 'drawing' && <>
        <p>Player 1 menggambar. Player 2 menebak. Tiga ronde: hewan, makanan, lalu buah.</p>
        {game.phase !== 'waiting' && <><p>Ronde {Math.min((game.drawingRound || 0) + 1, 3)} dari 3</p>
          {playerId === game.players[0] && !game.drawingWord && <div className="minigame-actions">{game.drawingChoices?.map(word => <button key={word} disabled={disabled} onClick={() => send({ type: 'drawing:choose', word })}>{word}</button>)}</div>}
          {playerId === game.players[0] && game.drawingWord && <p>Kata untuk digambar: <strong>{game.drawingWord}</strong></p>}
          {playerId === game.players[1] && !game.drawingStrokes?.length && <p>Menunggu gambar.</p>}
          <DrawingBoard strokes={game.drawingStrokes} enabled={!disabled && game.phase === 'open' && playerId === game.players[0] && !!game.drawingWord} send={send} />
          {playerId === game.players[0] && game.drawingWord && <button disabled={disabled} onClick={() => send({ type: 'drawing:clear' })}>Bersihkan kanvas</button>}
          {playerId === game.players[1] && game.phase === 'open' && <form onSubmit={event => { event.preventDefault(); if (response.trim()) send({ type: 'drawing:guess', answer: response.trim() }); }}><label>Tebakan<input value={response} maxLength={40} disabled={disabled || !game.drawingStrokes?.length} onChange={event => setResponse(event.target.value)} /></label><button disabled={disabled || !response.trim() || !game.drawingStrokes?.length}>Tebak</button></form>}
        </>}
        {game.phase === 'finished' && <p role="status">Tiga ronde selesai. {name(game.players[1])} mendapat {game.scores[game.players[1]]} poin.</p>}
      </>}
      {game.kind === 'wordsearch' && game.wordSearch && game.phase !== 'waiting' && (
        <WordSearch key={game.tokenId + ':' + game.round} puzzle={game.wordSearch} round={game.round}
          finished={game.phase === 'finished'} disabled={disabled} error={error} send={send} />
      )}
      {game.kind === 'falsescore' && game.scorePuzzle && game.phase !== 'waiting' && (
        <FalseScore key={game.tokenId + ':' + game.round} board={game.scorePuzzle} round={game.round} tokenId={game.tokenId}
          dm={dm} disabled={disabled} finished={game.phase === 'finished'} socket={socket} send={send} />
      )}
      {(game.kind === 'crossword' || game.kind === 'ttspilihan') && game.phase !== 'waiting' && <Crossword key={game.tokenId + ':' + game.round} game={game} disabled={disabled} send={send} />}
      {game.kind === 'seating' && <>
        <p>Susun sembilan orang mengelilingi meja. Jendela A dan B menjadi patokan. Semua pemain boleh mengubah kursi.</p>
        {game.phase !== 'waiting' && <><ol className="seating-clues">{game.seatingClues?.map(clue => <li key={clue}>{clue}</li>)}</ol><div className="seating-room"><b className="window-a">Jendela A</b><b className="window-b">Jendela B</b><div className="seating-table">MEJA</div>{game.seatingSeats?.map((occupant, seat) => <label className={`seat seat-${seat}`} key={seat}><span>Kursi {seat + 1}</span><select aria-label={`Kursi ${seat + 1}`} value={occupant} disabled={disabled || game.phase !== 'open'} onChange={event => send({ type: 'seating:place', seat, name: event.target.value })}><option value="">Kosong</option>{game.seatingNames?.map(person => <option key={person} value={person} disabled={game.seatingSeats?.includes(person) && person !== occupant}>{person}</option>)}</select></label>)}</div></>}
        {game.phase === 'finished' && <p role="status">Susunan benar! Diselesaikan oleh {name(game.result)}.</p>}
      </>}
      {(game.kind === 'reliccipher' || game.kind === 'chaincipher') && <>
        <p>{game.kind === 'chaincipher' ? 'Pecahkan berurutan: Morse menghasilkan sandi A–Z, lalu sandi A–N, baru kalimat akhir.' : 'Tiga lapis sandi saling mengunci. Hasil lapis sebelumnya menjadi kunci lapis berikutnya.'} Semua peserta boleh mengirim jawaban.</p>
        {game.phase !== 'waiting' && <div className="relic-cipher">
          <div className="cipher-progress" aria-label={`Lapis ${Math.min((game.cipherStage || 0) + 1, 3)} dari 3`}>{[0, 1, 2].map(index => <span key={index} className={index < (game.cipherStage || 0) ? 'solved' : index === (game.cipherStage || 0) && game.phase === 'open' ? 'active' : ''}>{index < (game.cipherStage || 0) ? '✓' : index + 1}</span>)}</div>
          {game.cipherLayers?.map((layer, index) => <article className={`cipher-layer ${index < (game.cipherStage || 0) ? 'solved' : ''}`} key={layer.title}>
            <header><h3>{layer.title}</h3>{index < (game.cipherStage || 0) && <b>TERPECAHKAN</b>}</header>
            <pre>{layer.cipher}</pre>
            {game.kind !== 'chaincipher' && <dl><div><dt>Metode</dt><dd>{layer.method}</dd></div><div><dt>Petunjuk</dt><dd>{layer.clue}</dd></div></dl>}
          </article>)}
          {game.phase === 'open' && (dm || game.players.includes(playerId)) && <form className="cipher-answer" onSubmit={event => { event.preventDefault(); if (response.trim()) send({ type: 'cipher:answer', answer: response.trim() }); }}>
            <label>Jawaban lapis {(game.cipherStage || 0) + 1}<input autoComplete="off" maxLength={120} value={response} disabled={disabled} onChange={event => setResponse(event.target.value)} placeholder="Spasi dan tanda baca boleh diabaikan" /></label>
            <button disabled={disabled || !response.trim()}>Uji jawaban</button>
          </form>}
        </div>}
        {game.phase === 'finished' && <p role="status">Relik terbuka. {name(game.result)} memecahkan lapis terakhir dan mendapat 1 poin.</p>}
      </>}
      {game.kind === 'memory' && <>
        <p>{game.players.map(id => `${name(id)}: ${game.scores[id]} pasang`).join(' · ')}</p>
        {game.phase === 'open' && <p role="status">{game.memoryCloseAt ? 'Tidak cocok. Kartu akan tertutup dalam 1 detik.' : `Giliran ${name(game.players[game.turn])}.`}</p>}
        {game.phase === 'finished' && <p role="status">{game.result === 'Seri.' ? 'Permainan Seri.' : `${name(game.result)} menang.`}</p>}
        {game.phase !== 'waiting' && <div className="memory-board">{game.memoryBoard?.map((card, i) => <button key={i} aria-label={`Kartu ${i + 1}`} disabled={disabled || !!game.memoryCloseAt || game.phase !== 'open' || game.players[game.turn] !== playerId || !!game.board[i] || (game.memoryOpen && game.memoryOpen.includes(i))} onClick={() => send({ type: 'flip', index: i })} className={game.board[i] ? 'memory-matched' : game.memoryOpen?.includes(i) ? 'memory-open' : ''}>{card || '?'}</button>)}</div>}
      </>}
      {game.kind === 'bombdefuse' && <>
        <p>Player 1 adalah Expert dan membaca manual. Player 2 adalah Operator yang menekan perangkat. Selesaikan keempat modul tanpa salah input.</p>
        {game.phase === 'open' && playerId === game.players[0] && !dm
          ? <aside className="bomb-sheet"><strong>EXPERT MANUAL</strong><a href="/manual/bomb-defusal-manual.pdf" target="_blank" rel="noreferrer">Buka manual PDF</a><small>Fokus pada manual, lalu arahkan Operator.</small></aside>
          : game.phase === 'open' && <div className="bomb-game">
            {dm && <aside className="bomb-sheet"><strong>EXPERT MANUAL</strong><a href="/manual/bomb-defusal-manual.pdf" target="_blank" rel="noreferrer">Buka manual PDF</a></aside>}
            <div className="bomb-device" aria-label="Bom dengan modul kabel, tombol, dan simbol">
              <div className="bomb-display">{game.bombModules?.filter(module => module.progress.length === module.solution?.length).length || 0}/{game.bombModules?.length || 4}</div>
              <div className="bomb-modules">{game.bombModules?.map(module => <section className="bomb-module" key={module.id}><b>{module.label}</b><small>{module.clue}</small><div className={module.id === 'wires' ? 'bomb-wires' : 'bomb-options'}>{module.options.map((value, index) => <button key={value} aria-label={module.id === 'wires' ? `Kabel ${'ABC'[index]}, warna ${value}` : value} className={`${module.id === 'wires' ? `bomb-wire wire-${value}` : 'bomb-option'} ${module.progress.includes(value) ? 'cut' : ''}`} disabled={disabled || playerId !== game.players[1] || module.progress.includes(value) || module.progress.length === module.solution?.length} onClick={() => send({ type: 'bomb:input', module: module.id, value })}><span>{module.id === 'wires' ? `${'ABC'[index]} · ${value}` : value}</span></button>)}</div></section>)}</div>
            </div>
          </div>}
        {game.phase === 'open' && playerId === game.players[1] && <p role="status">Kamu Operator. Sebutkan clue pada perangkat dan ikuti instruksi Expert.</p>}
        {game.phase === 'finished' && <p role="status">{game.result === 'defused' ? 'Bom berhasil dijinakkan! +1 poin untuk Operator.' : 'Boom! Ada input yang salah.'}</p>}
      </>}
      {game.kind === 'rps' && game.phase === 'open' && <div className="minigame-actions">{game.players.includes(playerId) && !game.choices[playerId] ? Object.entries(choices).map(([choice, label]) => <button key={choice} disabled={disabled} onClick={() => send({ type: 'choose', choice })}>{label}</button>) : <p>Menunggu pilihan peserta lain.</p>}</div>}
      {game.kind === 'rps' && game.phase === 'finished' && <><p>{game.result === 'Seri.' ? game.result : `${name(game.result)} menang, +1 poin.`}</p><ul>{game.players.map(id => <li key={id}>{name(id)}: {choices[game.choices[id]]}</li>)}</ul></>}
      {game.kind === 'connectfour' && <>
        <p>{game.players.map((id, i) => `${name(id)}: ${i === 0 ? 'Merah (X)' : 'Emas (O)'}`).join(' · ')}</p>
        {game.phase === 'open' && <p role="status">Giliran {name(game.players[game.turn])}.</p>}
        <div className="connectfour-columns">{Array.from({ length: 7 }, (_, column) => <button key={column} aria-label={`Jatuhkan keping di kolom ${column + 1}`} disabled={disabled || game.phase !== 'open' || game.players[game.turn] !== playerId || !!game.board[column]} onClick={() => send({ type: 'drop', column })}>{column + 1}</button>)}</div>
        <div className="connectfour-board" role="img" aria-label={`Papan Connect Four. ${game.board.map((cell, i) => `Baris ${Math.floor(i / 7) + 1} kolom ${i % 7 + 1}: ${cell || 'kosong'}`).join('; ')}`}>{game.board.map((cell, i) => <span key={i} className={cell === 'X' ? 'piece-red' : cell === 'O' ? 'piece-gold' : ''} aria-hidden="true">{cell || '·'}</span>)}</div>
        {game.phase === 'finished' && <p role="status">{game.result === 'Seri.' ? 'Seri.' : `${name(game.result)} menang, +1 poin.`}</p>}
      </>}
      {game.kind === 'tictactoe' && <>
        <p>{game.players.map((id, i) => `${name(id)}: ${i === 0 ? 'X' : 'O'}`).join(' · ')} · Maksimal enam tanda; tanda paling lama hilang saat langkah berikutnya.</p>
        {game.phase === 'open' && <p role="status">Giliran {name(game.players[game.turn])} ({game.turn === 0 ? 'X' : 'O'}).</p>}
        <div className="tictactoe-board">{game.board.map((cell, i) => <button key={i} aria-label={`Baris ${Math.floor(i / 3) + 1}, kolom ${i % 3 + 1}: ${cell || 'kosong'}`} disabled={disabled || game.phase !== 'open' || game.players[game.turn] !== playerId || !!cell} onClick={() => send({ type: 'cell', cell: i })}>{cell || '·'}</button>)}</div>
        {game.phase === 'finished' && <p role="status">{game.result === 'Seri.' ? 'Seri.' : `${name(game.result)} menang, +1 poin.`}</p>}
      </>}
      <div className="minigame-actions">
        {dm && game.phase !== 'waiting' && <button disabled={disabled} onClick={() => send({ type: 'reset' })}>{game.phase === 'finished' ? 'Siapkan ronde berikutnya' : 'Batalkan ronde'}</button>}
        {dm && <button className="remove-action" disabled={disabled} onClick={() => remove(game)}>Hapus token dari map</button>}
      </div>
      {busy && <p role="status">Mengirim aksi…</p>}{error && game.kind !== "cooprooms" && !(game.kind === "wordsearch" && game.wordSearch) && <p role="alert" className="minigame-error">{error}</p>}
    </dialog>}
  </section>;
}
