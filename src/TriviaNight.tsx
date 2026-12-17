import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Download, Lock, Settings2, Upload, X, Zap } from 'lucide-react';
import type { Game } from '../server/minigames';
import type { TriviaCategory, TriviaClue, TriviaView } from '../server/buzz-trivia';
import './trivia-night.css';

type Send = (action: Record<string, unknown>) => void;
type UploadMedia = (file: File) => Promise<string>;
type Member = { id: string; name: string; dm: boolean; online: boolean };
const points = (n: number) => n.toLocaleString('en-US');

export async function loadTriviaAudio(url: string, signal: AbortSignal): Promise<string> {
  const parts=/^\/uploads\/([a-f\d-]{36})\.(mp3|ogg|wav)$/i.exec(url);
  if(!parts)throw new Error('Alamat audio tidak valid.');
  const format=parts[2].toLowerCase();
  const response=await fetch(`/api/trivia-audio/${parts[1]}/${format}`,{signal,headers:{Accept:'application/octet-stream'}});
  if(!response.ok)throw new Error('Audio gagal dimuat. Cek file atau koneksi.');
  const bytes=await response.arrayBuffer();
  signal.throwIfAborted();
  return URL.createObjectURL(new Blob([bytes],{type:format==='mp3'?'audio/mpeg':`audio/${format}`}));
}

function useTriviaAudioSource(url: string) {
  const [clip,setClip]=useState({url:'',source:'',error:''});
  useEffect(()=>{
    const abort=new AbortController();let source='';
    void loadTriviaAudio(url,abort.signal).then(value=>{
      if(abort.signal.aborted){URL.revokeObjectURL(value);return;}
      source=value;setClip({url,source,error:''});
    }).catch(cause=>{if(!abort.signal.aborted)setClip({url,source:'',error:cause instanceof Error?cause.message:'Audio gagal dimuat.'});});
    return()=>{abort.abort();if(source)URL.revokeObjectURL(source);};
  },[url]);
  return clip.url===url?clip:{source:'',error:''};
}

export function TriviaAudio({ url, startedAt }: { url: string; startedAt: number | null }) {
  const clip=useTriviaAudioSource(url);
  return <TriviaAudioPlayer source={clip.source} startedAt={startedAt} loadingError={clip.error}/>;
}

function TriviaAudioPreview({url}:{url:string}) {
  const clip=useTriviaAudioSource(url),media=useRef<HTMLAudioElement>(null);
  useEffect(()=>{const audio=media.current;return()=>audio?.pause();},[clip.source]);
  return <><audio ref={media} src={clip.source||undefined} controls controlsList="nodownload" preload="none" aria-label="Preview audio clue"/>{clip.error && <small role="alert">{clip.error}</small>}</>;
}

export function TriviaAudioPlayer({ source, startedAt, loadingError='' }: { source: string; startedAt: number | null; loadingError?: string }) {
  const media = useRef<HTMLAudioElement>(null), retry = useRef<() => void>(()=>{});
  const [volume, setVolume] = useState(0.6), [status, setStatus] = useState<'ready'|'blocked'|'error'>('ready');
  useEffect(()=>{ if (media.current) media.current.volume=volume; },[volume]);
  useEffect(()=>{
    const audio=media.current; if(!audio)return;
    let cancelled=false; setStatus('ready');
    const play=()=>{
      if(cancelled || !source || startedAt===null)return;
      const elapsed=Math.max(0,(Date.now()-startedAt)/1000);
      if(Number.isFinite(audio.duration) && elapsed>=audio.duration){audio.pause();setStatus('ready');return;}
      try { if(audio.readyState>=1)audio.currentTime=elapsed; }
      catch { /* Metadata may still be loading; loadedmetadata retries the seek. */ }
      void audio.play().then(()=>{if(!cancelled)setStatus('ready');}).catch(cause=>{if(!cancelled && cause?.name!=='AbortError')setStatus(cause?.name==='NotAllowedError'?'blocked':'error');});
    };
    retry.current=play;
    audio.addEventListener('loadedmetadata',play);
    if(startedAt===null || !source)audio.pause(); else play();
    return()=>{cancelled=true;audio.removeEventListener('loadedmetadata',play);audio.pause();retry.current=()=>{};};
  },[source,startedAt]);
  return <div className="tn-shared-audio"><audio ref={media} src={source||undefined} preload="metadata" onError={()=>setStatus('error')}/><div><span className="tn-eyebrow">AUDIO CLUE</span><small>{loadingError?'Audio unavailable':!source?'Loading audio…':startedAt===null?'Playback stopped':'Listen to the clip'}</small></div><label>Volume<input type="range" min={0} max={1} step={0.05} value={volume} onChange={e=>setVolume(Number(e.target.value))}/></label>{status==='blocked' && startedAt!==null && <button type="button" onClick={()=>retry.current()}>Enable audio</button>}{(status==='error' || loadingError) && <small role="alert">{loadingError || 'Audio tidak bisa diputar. Cek file atau koneksi.'}</small>}</div>;
}

function QuestionEditor({ bank, played, lobby, disabled, send, onClose, uploadAudio, uploadImage }: { bank: TriviaCategory[]; played: string[]; lobby: boolean; disabled: boolean; send: Send; onClose: () => void; uploadAudio?: UploadMedia; uploadImage?: UploadMedia }) {
  const [categoryIndex, setCategory] = useState(0), [rowIndex, setRow] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, TriviaClue & { title: string }>>({});
  const [error, setError] = useState(''); const upload = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false); const audioInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const category = bank[categoryIndex], original = category.clues[rowIndex];
  const draft = drafts[original.id] ?? { ...original, title: category.title };
  const dirty = draft.title !== category.title || draft.value !== original.value || draft.question !== original.question || draft.answer !== original.answer || (draft.audio ?? '') !== (original.audio ?? '') || (draft.image ?? '') !== (original.image ?? '');
  const change = (patch: Partial<typeof draft>) => setDrafts(all => ({ ...all, [original.id]: { ...draft, ...patch } }));
  async function attachAudio(file?: File) {
    if (!file || !uploadAudio || uploading) return;
    setError('');
    if (!['audio/mpeg','audio/ogg','audio/wav','audio/x-wav'].includes(file.type) || file.size > 15*1024*1024) { setError('Gunakan MP3, OGG, atau WAV maksimal 15 MB.'); return; }
    const target = { ...draft }; setUploading(true);
    try { const url = await uploadAudio(file); setDrafts(all=>({...all,[target.id]:{...(all[target.id]??target),audio:url}})); }
    catch(cause) { setError(cause instanceof Error?cause.message:'Upload audio gagal.'); }
    finally { setUploading(false); }
  }
  async function attachImage(file?: File) {
    if (!file || !uploadImage || uploading) return;
    setError('');
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 10*1024*1024) { setError('Gunakan PNG, JPG, atau WebP maksimal 10 MB.'); return; }
    const target={...draft};setUploading(true);
    try { const url=await uploadImage(file);setDrafts(all=>({...all,[target.id]:{...(all[target.id]??target),image:url}})); }
    catch(cause) { setError(cause instanceof Error?cause.message:'Upload gambar gagal.'); }
    finally { setUploading(false); }
  }
  function exportBank() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(bank, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'trivia-night-bank.json'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importBank(file?: File) {
    if (!file) return;
    setError('');
    if (file.size > 128000) { setError('File JSON maksimal 128 KB.'); return; }
    try { const data: unknown = JSON.parse(await file.text()); send({ type: 'trivia:bank', bank: data }); }
    catch { setError('File tidak bisa dibaca. Gunakan JSON hasil Export questions.'); }
  }
  return <section className="tn-editor" aria-label="Question editor">
    <div className="tn-editor-heading"><div><span className="tn-eyebrow">HOST WORKSPACE</span><h3>Question editor</h3><p>Ganti kategori, pertanyaan, kunci jawaban, dan nilainya. Soal yang sudah dimainkan dikunci.</p></div><button type="button" onClick={onClose}><ArrowLeft size={14}/>Back to table</button></div>
    <div className="tn-editor-tabs" aria-label="Categories">{bank.map((c,i) => <button type="button" key={c.id} aria-pressed={categoryIndex===i} onClick={()=>setCategory(i)}>{c.title}</button>)}</div>
    <div className="tn-editor-body"><nav aria-label="Questions in category">{category.clues.map((q,i)=><button key={q.id} type="button" aria-pressed={rowIndex===i} onClick={()=>setRow(i)}><span>Question {i+1}</span><b>{points(q.value)}</b>{played.includes(q.id) && <Lock size={12}/>}</button>)}</nav>
      <form onSubmit={e=>{e.preventDefault();send({type:'trivia:edit',categoryId:category.id,...draft});}}>
        <div className="tn-editor-fields"><label>Category name<input maxLength={50} value={draft.title} disabled={disabled || played.includes(original.id)} onChange={e=>change({title:e.target.value})}/></label><label>Points<input type="number" min="1" max="10000" step="1" value={draft.value} disabled={disabled || played.includes(original.id)} onChange={e=>change({value:Number(e.target.value)})}/></label></div>
        <label>Question · optional with audio or image<textarea rows={4} maxLength={1500} value={draft.question} disabled={disabled || played.includes(original.id)} onChange={e=>change({question:e.target.value})}/></label>
        <div className="tn-editor-image"><span>Image clue <small>PNG / JPG / WebP · max 10 MB</small></span><div><button type="button" disabled={disabled || uploading || !uploadImage || played.includes(original.id)} onClick={()=>imageInput.current?.click()}><Upload size={14}/>{uploading?'Uploading…':draft.image?'Replace image':'Upload image'}</button>{draft.image && <button type="button" disabled={disabled || uploading || played.includes(original.id)} onClick={()=>change({image:''})}>Remove image</button>}</div>{draft.image && <img src={draft.image} alt="Preview question image" draggable={false}/>}<small>Bisa dipakai sendiri atau digabung dengan teks dan audio. Klik Save question setelah upload.</small><input ref={imageInput} type="file" hidden accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={e=>{void attachImage(e.target.files?.[0]);e.currentTarget.value='';}}/></div>
        <div className="tn-editor-audio"><span>Audio clue <small>MP3 / OGG / WAV · max 15 MB</small></span><div><button type="button" disabled={disabled || uploading || !uploadAudio || played.includes(original.id)} onClick={()=>audioInput.current?.click()}><Upload size={14}/>{uploading?'Uploading…':draft.audio?'Replace audio':'Upload audio'}</button>{draft.audio && <button type="button" disabled={disabled || uploading || played.includes(original.id)} onClick={()=>change({audio:''})}>Remove audio</button>}</div>{draft.audio && <TriviaAudioPreview key={draft.audio} url={draft.audio}/>}<small>Upload potongan lagu yang sudah dipotong. Kunci lanjutan lirik hanya terlihat oleh DM.</small><input ref={audioInput} type="file" hidden accept="audio/mpeg,audio/ogg,audio/wav,audio/x-wav,.mp3,.ogg,.wav" onChange={e=>{void attachAudio(e.target.files?.[0]);e.currentTarget.value='';}}/></div>
        <label>Answer key · DM only<textarea rows={3} maxLength={1000} value={draft.answer} disabled={disabled || played.includes(original.id)} onChange={e=>change({answer:e.target.value})}/></label>
        <div className="tn-editor-save"><button type="submit" className="tn-primary" disabled={disabled || uploading || !dirty || played.includes(original.id) || !draft.title.trim() || (!draft.question.trim() && !draft.audio && !draft.image) || !draft.answer.trim() || !Number.isInteger(draft.value) || draft.value < 1 || draft.value > 10000}>Save question<Check size={14}/></button><small>{played.includes(original.id) ? 'Soal ini sudah dimainkan.' : dirty ? 'Ada perubahan yang belum disimpan.' : 'Saved to this table.'}</small></div>
      </form>
    </div>
    <div className="tn-bank-tools"><button type="button" disabled={disabled} onClick={exportBank}><Download size={14}/>Export questions</button><button type="button" disabled={disabled || !lobby} onClick={()=>upload.current?.click()}><Upload size={14}/>Import JSON</button><small>{lobby ? 'Import mengganti seluruh bank: 6 kategori × 5 soal. Export dulu untuk menyimpan cadangan.' : 'Import tersedia saat ronde belum dimulai.'}</small><input ref={upload} type="file" accept="application/json,.json" hidden onChange={e=>{void importBank(e.target.files?.[0]);e.currentTarget.value='';}}/></div>
    {error && <p className="tn-error" role="alert">{error}</p>}
  </section>;
}

export default function TriviaNight({ game, dm, playerId, members, disabled, send, uploadAudio, uploadImage }: { game: Game; dm: boolean; playerId: string; members: Member[]; disabled: boolean; send: Send; uploadAudio?: UploadMedia; uploadImage?: UploadMedia }) {
  const s = game.trivia as TriviaView;
  const [editor, setEditor] = useState(false), [selected, setSelected] = useState<string[] | null>(null), [penalty, setPenalty] = useState(s?.wrongPenalty ?? true);
  const [pressed, setPressed] = useState(false); const pressedVersion = useRef<number | null>(null);
  const trigger = useRef<() => void>(()=>{});
  const isParticipant = game.players.includes(playerId);
  const canBuzz = !dm && isParticipant && s?.stage === 'buzzing' && !s.attempted.includes(playerId) && !disabled;
  const act: Send = data => send({ round:game.round, version:s.version, clueId:s.current, ...data });
  trigger.current = () => {
    if (!canBuzz || pressedVersion.current === s.version) return;
    pressedVersion.current = s.version; setPressed(true); act({type:'trivia:buzz'});
  };
  useEffect(()=>{ pressedVersion.current=null;setPressed(false); },[s?.version,disabled]);
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement | null;
      if(event.code!=='Space' || event.repeat || event.ctrlKey || event.altKey || event.metaKey || target?.isContentEditable || target?.closest('input,textarea,select,summary,[role="textbox"]') || (target?.closest('button') && !target.closest('.tn-buzzer')))return;
      if(trigger.current && canBuzz){event.preventDefault();trigger.current();}
    };
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[canBuzz]);
  if (!s) return <p>Loading trivia table…</p>;
  const name = (id:string|null) => members.find(m=>m.id===id)?.name ?? 'Player';
  const eligible = members.filter(m=>!m.dm);
  const roster = (selected ?? eligible.filter(m=>m.online).slice(0,20).map(m=>m.id)).filter(id=>eligible.some(m=>m.id===id));
  const total = s.categories.reduce((sum,c)=>sum+c.clues.length,0);
  const standings = [...game.players].sort((a,b)=>(game.scores[b]??0)-(game.scores[a]??0));
  const canPick = !disabled && game.phase==='open' && s.stage==='board' && (dm || s.selector===playerId);
  const editingAllowed = s.stage==='lobby' || s.stage==='board';
  const closed = s.stage==='revealed' || s.stage==='finished';
  const stages = {lobby:'Waiting for the host',board:s.selector?`${name(s.selector)} picks next`:'Host picks the first clue',reading:'Buzzers paused',buzzing:'Buzzers are open',answering:`${name(s.winner)} is answering`,revealed:'Answer revealed',finished:'Round complete'};
  return <div className={`trivia-night tn-stage-${s.stage}`}>
    <div className="tn-topline"><span><i/>SINGLE ROUND</span><div><b>{s.played.length}</b> / {total} clues played</div>{dm && <button type="button" disabled={disabled || !editingAllowed} onClick={()=>setEditor(!editor)}><Settings2 size={14}/>{editor?'Back to table':'Edit questions'}</button>}</div>
    {editor && dm && s.bank && editingAllowed ? <QuestionEditor uploadImage={uploadImage} uploadAudio={uploadAudio} bank={s.bank} played={s.played} lobby={s.stage==='lobby'} disabled={disabled} send={act} onClose={()=>setEditor(false)}/> : <>
      <details className="tn-rules"><summary>How to play<span>Space to buzz · DM judges the answers</span></summary><div><p>Satu ronde berisi {total} soal. DM memilih soal pertama; setelah jawaban benar, pemain itu memilih soal berikutnya. DM tetap bisa memilih kapan saja.</p><p>Buzzer langsung aktif begitu soal dibuka. Klik <b>BUZZ</b> atau tekan <kbd>Space</kbd>; pemain tercepat mendapat giliran menjawab dan soal langsung disembunyikan dari pemain. Jawab lewat suara, lalu DM menilai. Jika salah, soal muncul kembali dan pemain lain bisa buzz.</p><p>Benar: tambah nilai soal. Salah: {s.wrongPenalty?'kurangi nilai soal; skor boleh negatif':'skor tetap'}. Untuk soal teks, setiap pemain hanya bisa mencoba sekali. Untuk soal audio, jawaban salah otomatis memutar ulang potongan lagu dan memberi pemain lain kesempatan; setelah semua mencoba, semua peserta bisa buzz lagi sampai DM menutup soal. DM bisa menutup soal atau mengakhiri ronde lebih awal. Skor ini adalah poin trivia, bukan gold karakter.</p></div></details>
      <div className="tn-status" role="status"><span className="tn-eyebrow">{s.stage==='buzzing'?'LIVE BUZZER':s.stage==='answering'?'BUZZ LOCKED':'TRIVIA NIGHT'}</span><strong>{stages[s.stage]}</strong></div>
      {s.stage==='lobby' && dm && <section className="tn-lobby"><div><h3>One board. One round.</h3><p>30 soal contoh sudah siap. Edit dulu kalau perlu, lalu pilih siapa yang bermain.</p><label className="tn-penalty"><input type="checkbox" checked={penalty} onChange={e=>setPenalty(e.target.checked)}/>Wrong answer subtracts points</label></div><fieldset><legend>Contestants <small>{roster.length} selected · DM hosts</small></legend><div>{eligible.map(m=><label key={m.id}><input type="checkbox" checked={roster.includes(m.id)} disabled={disabled || (!roster.includes(m.id) && roster.length>=20)} onChange={e=>setSelected(e.target.checked?[...roster,m.id]:roster.filter(id=>id!==m.id))}/><span>{m.name}<small>{m.online?'Online':'Offline'}</small></span></label>)}</div>{!eligible.length && <p>Belum ada pemain di party.</p>}<button type="button" className="tn-primary" disabled={disabled || !roster.length} onClick={()=>{setEditor(false);act({type:'trivia:start',players:roster,wrongPenalty:penalty});}}>Start the round<ArrowRight size={15}/></button></fieldset></section>}
      {(s.stage==='board' || s.stage==='lobby') && <div className={`tn-board${s.stage==='lobby'?' tn-board-preview':''}`} role="group" aria-label="Trivia category board">{s.categories.map(category=><section key={category.id} className="tn-category"><h3>{category.title}</h3>{category.clues.map(clue=><button key={clue.id} type="button" disabled={!canPick || clue.played} className={clue.played?'tn-played':''} aria-label={`${category.title}, ${clue.value} points${clue.played?', already played':''}`} onClick={()=>act({type:'trivia:pick',id:clue.id})}>{clue.played?<Check size={17}/>:points(clue.value)}</button>)}</section>)}</div>}
      {s.clue && s.stage!=='finished' && <section className="tn-question-stage"><article className={`tn-question${!dm && s.stage==='answering'?' tn-question-hidden':''}`} ><div className="tn-question-meta"><span>{s.clue.category}</span><b>{points(s.clue.value)} <small>POINTS</small></b></div>{(dm || s.stage!=='answering') && (s.clue.question || s.clue.audio) && <h3>{s.clue.question || (s.clue.audio?'Listen to the clip. Continue the lyrics.':'')}</h3>}{s.clue.image && (dm || s.stage!=='answering') && <figure className="tn-clue-image"><img src={s.clue.image} alt="Trivia question image" draggable={false}/></figure>}{s.clue.audio && <TriviaAudio key={s.clue.id} url={s.clue.audio} startedAt={s.audioStartedAt ?? null}/>}
        {closed ? <div className="tn-answer-reveal"><span className="tn-eyebrow">ANSWER</span><p>{s.clue.answer}</p><small>{s.verdict==='correct'?`${name(s.lastAnswerer)} +${points(s.clue.value)} points`:'No correct answer on this clue.'}</small></div> : s.winner ? <div className="tn-buzz-winner"><span>{name(s.winner).slice(0,1).toUpperCase()}</span><div><small>FIRST TO BUZZ</small><strong>{s.winner===playerId?'You’re up':name(s.winner)}</strong><p>Jawab sekarang. Tunggu penilaian DM.</p></div></div> : <div className="tn-buzzer-area"><button type="button" className={`tn-buzzer${pressed?' tn-buzzer-pressed':''}`} disabled={!canBuzz || pressed} onPointerDown={e=>{if(e.button===0){e.preventDefault();trigger.current();}}} onClick={e=>{if(e.detail===0)trigger.current();}}><Zap size={23}/><strong>{pressed?'BUZZ SENT':'BUZZ'}</strong><kbd>SPACE</kbd></button><p>{dm?'Players can buzz immediately. First buzz locks the question.':!isParticipant?'You’re watching this round.':s.attempted.includes(playerId)?'Kamu sudah mencoba soal ini. Tunggu soal berikutnya.':s.stage==='buzzing'?'Buzzer terbuka. Siapa yang paling cepat?':'Buzzer dijeda oleh DM.'}</p></div>}
        {!!s.attempted.length && <div className="tn-attempts">Buzzed: {s.attempted.map(id=><span key={id}>{name(id)}</span>)}</div>}
      </article>{dm && <aside className="tn-host-panel"><span className="tn-eyebrow">HOST CONTROLS</span>{!closed && <details className="tn-host-key"><summary>Answer key · DM only</summary><p>{s.clue.answer}</p></details>}
        {s.clue.audio && ['reading','buzzing'].includes(s.stage) && <><button type="button" disabled={disabled} onClick={()=>act({type:'trivia:audio',play:true})}>Replay audio</button>{s.audioStartedAt && <button type="button" disabled={disabled} onClick={()=>act({type:'trivia:audio',play:false})}>Stop audio</button>}</>}{s.stage==='reading' && <button type="button" className="tn-primary" disabled={disabled} onClick={()=>act({type:'trivia:arm'})}><Zap size={16}/>Resume buzzers</button>}
        {s.stage==='buzzing' && <button type="button" disabled={disabled} onClick={()=>act({type:'trivia:pause'})}><Lock size={14}/>Pause buzzers</button>}
        {s.stage==='answering' && <><p className="tn-host-answerer">Judge {name(s.winner)}’s answer</p><button type="button" className="tn-correct" disabled={disabled} onClick={()=>act({type:'trivia:judge',verdict:'correct'})}><Check size={17}/>Correct +{points(s.clue.value)}</button><button type="button" className="tn-wrong" disabled={disabled} onClick={()=>act({type:'trivia:judge',verdict:'wrong'})}><X size={17}/>Incorrect {s.wrongPenalty?`−${points(s.clue.value)}`:''}</button><button type="button" className="tn-quiet" disabled={disabled} onClick={()=>act({type:'trivia:reopen'})}>Release buzz · no score change</button></>}
        {!closed && <button type="button" className="tn-quiet" disabled={disabled} onClick={()=>act({type:'trivia:reveal'})}>Reveal answer & close clue</button>}
        {['reading','buzzing'].includes(s.stage) && !s.attempted.length && <button type="button" className="tn-quiet" disabled={disabled} onClick={()=>act({type:'trivia:back'})}><ArrowLeft size={13}/>Return clue to board</button>}
        {s.stage==='revealed' && s.verdict==='passed' && s.clue.audio && <button type="button" disabled={disabled} onClick={()=>act({type:'trivia:audio',play:true})}>Replay & reopen clue</button>}{s.stage==='revealed' && <button type="button" className="tn-primary" disabled={disabled} onClick={()=>act({type:'trivia:next'})}>Back to board<ArrowRight size={15}/></button>}
      </aside>}</section>}
      {s.stage==='finished' && <section className="tn-finale"><span className="tn-eyebrow">ONE ROUND · FINAL STANDINGS</span><h3>{standings.length>1 && game.scores[standings[0]]===game.scores[standings[1]]?'It’s a tie.':'That’s the round.'}</h3><ol>{standings.map(id=><li key={id}><span>{standings.filter(other=>(game.scores[other]??0)>(game.scores[id]??0)).length+1}</span><strong>{name(id)}</strong><b>{points(game.scores[id]??0)}<small>PTS</small></b></li>)}</ol>{s.clue && <div className="tn-last-answer"><small>LAST ANSWER</small><p>{s.clue.question}</p><strong>{s.clue.answer}</strong></div>}{dm && <button type="button" disabled={disabled} onClick={()=>{setSelected(null);act({type:'trivia:reset'});}}>Prepare a new game</button>}</section>}
      {game.players.length>0 && s.stage!=='finished' && <div className="tn-scoreboard" aria-label="Contestant scores">{game.players.map(id=><div key={id} className={`${s.winner===id?'tn-score-buzzed':''}${id===playerId?' tn-score-me':''}`}><span>{name(id).slice(0,1).toUpperCase()}</span><strong>{name(id)}{id===playerId && <small>YOU</small>}</strong><b>{points(game.scores[id]??0)}<small>PTS</small></b></div>)}</div>}
      {dm && game.phase==='open' && <div className="tn-end-round"><small>{s.played.length} / {total} clues complete · One round only</small><button type="button" className="tn-quiet" disabled={disabled} onClick={()=>{if(confirm('End this round now and show the current final scores?'))act({type:'trivia:finish'});}}>End round early</button></div>}
    </>}
  </div>;
}
