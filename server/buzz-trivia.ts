export type TriviaClue = { id: string; value: number; question: string; answer: string; audio?: string; image?: string };
export type TriviaCategory = { id: string; title: string; clues: TriviaClue[] };
export type TriviaState = {
  bank: TriviaCategory[];
  stage: 'lobby' | 'board' | 'reading' | 'buzzing' | 'answering' | 'revealed' | 'finished';
  current: string | null; winner: string | null; selector: string | null;
  attempted: string[]; played: string[]; version: number; wrongPenalty: boolean;
  verdict: 'correct' | 'passed' | null; lastAnswerer: string | null;
  audioStartedAt?: number | null;
};
export type TriviaView = Omit<TriviaState, 'bank'> & {
  categories: { id: string; title: string; clues: { id: string; value: number; played: boolean }[] }[];
  clue: (TriviaClue & { category: string }) | null;
  bank?: TriviaCategory[];
};
type TriviaGame = { phase: 'waiting' | 'open' | 'finished'; round: number; players: string[]; scores: Record<string, number>; result: string; declaration?: number; trivia?: TriviaState | TriviaView };

// Original placeholder questions. Hosts can replace them from the table editor.
export function defaultTriviaBank(): TriviaCategory[] {
  const groups: [string, [string, string][]][] = [
    ['Indonesia', [
      ['Apa warna bagian atas bendera Indonesia?', 'Merah.'],
      ['Apa nama pulau tempat Kota Bandung berada?', 'Jawa.'],
      ['Siapa dua tokoh yang menandatangani teks Proklamasi Indonesia?', 'Soekarno dan Mohammad Hatta.'],
      ['Apa nama alat musik bambu dari Jawa Barat yang dimainkan dengan digoyangkan?', 'Angklung.'],
      ['Kerajaan Majapahit mencapai puncak kejayaannya pada masa raja siapa?', 'Hayam Wuruk.'],
    ]],
    ['Science Lab', [
      ['Apa nama planet yang dijuluki Planet Merah?', 'Mars.'],
      ['Apa lambang kimia untuk oksigen?', 'O.'],
      ['Organ apa yang memompa darah ke seluruh tubuh manusia?', 'Jantung.'],
      ['Gas apa yang diserap tumbuhan dari udara untuk fotosintesis?', 'Karbon dioksida / CO₂.'],
      ['Apa satuan SI untuk gaya?', 'Newton.'],
    ]],
    ['World Tour', [
      ['Di negara mana Menara Eiffel berada?', 'Prancis.'],
      ['Apa nama samudra terbesar di Bumi?', 'Samudra Pasifik.'],
      ['Apa ibu kota Jepang?', 'Tokyo.'],
      ['Piramida Giza berada di negara mana?', 'Mesir.'],
      ['Apa nama pegunungan yang membentang di sepanjang bagian barat Amerika Selatan?', 'Pegunungan Andes.'],
    ]],
    ['Pop Culture', [
      ['Siapa nama penyihir muda dengan bekas luka berbentuk petir di dahinya?', 'Harry Potter.'],
      ['Dalam film Toy Story, siapa nama koboi mainan pemimpin kelompok Andy?', 'Woody.'],
      ['Apa nama identitas superhero Bruce Wayne?', 'Batman.'],
      ['Dalam The Lord of the Rings, apa nama gunung tempat One Ring harus dihancurkan?', 'Mount Doom / Orodruin.'],
      ['Siapa pelukis karya The Starry Night?', 'Vincent van Gogh.'],
    ]],
    ['Game Night', [
      ['Dalam catur, bidak apa yang bergerak membentuk huruf L?', 'Kuda / Knight.'],
      ['Apa nama dimensi berbahaya di Minecraft yang biasanya dimasuki melalui portal obsidian?', 'The Nether.'],
      ['Dalam seri Super Mario, siapa nama saudara Mario yang memakai pakaian hijau?', 'Luigi.'],
      ['Dalam Dungeons & Dragons, dadu apa yang umum dipakai untuk attack roll?', 'D20 / dadu 20 sisi.'],
      ['Dalam VALORANT, apa nama alat yang dipasang tim penyerang dan harus dijinakkan tim bertahan?', 'Spike.'],
    ]],
    ['Quick Thinking', [
      ['Berapa hasil 7 × 8?', '56.'],
      ['Apa angka berikutnya: 2, 4, 8, 16, …?', '32.'],
      ['Sebuah barang berharga 200 GP didiskon 25%. Berapa harga akhirnya?', '150 GP.'],
      ['Jika hari ini Senin, hari apa 100 hari lagi?', 'Rabu.'],
      ['Lima mesin membuat lima barang dalam lima menit. Dengan kecepatan yang sama, berapa menit 100 mesin membuat 100 barang?', '5 menit.'],
    ]],
  ];
  return groups.map(([title, entries], category) => ({ id: `cat-${category}`, title, clues: entries.map(([question, answer], row) => ({ id: `clue-${category}-${row}`, value: (row + 1) * 100, question, answer })) }));
}
export const newTrivia = (bank = defaultTriviaBank()): TriviaState => ({ bank, stage: 'lobby', current: null, winner: null, selector: null, attempted: [], played: [], version: 0, wrongPenalty: true, verdict: null, lastAnswerer: null });
const state = (g: TriviaGame) => g.trivia as TriviaState;
const activeClue = (s: TriviaState) => {
  for (const category of s.bank) { const clue = category.clues.find(c => c.id === s.current); if (clue) return { ...clue, category: category.title }; }
  return null;
};
export function triviaView(s: TriviaState, dm: boolean): TriviaView {
  const { bank, ...publicState } = s;
  const clue = activeClue(s);
  const reveal = dm || s.stage === 'revealed' || s.stage === 'finished';
  return { ...publicState,
    categories: bank.map(c => ({ id: c.id, title: c.title, clues: c.clues.map(q => ({ id: q.id, value: q.value, played: s.played.includes(q.id) })) })),
    clue: clue ? { ...clue, ...(!dm && s.stage === 'answering' ? { question: '', audio: undefined, image: undefined } : {}), answer: reveal ? clue.answer : '' } : null,
    ...(dm ? { bank } : {}),
  };
}
export function readTriviaBank(value: unknown): TriviaCategory[] | null {
  if (!Array.isArray(value) || value.length !== 6) return null;
  const ids = new Set<string>();
  const result: TriviaCategory[] = [];
  const text = (x: unknown, max: number): x is string => typeof x === 'string' && !!x.trim() && x.length <= max;
  for (let i = 0; i < value.length; i++) {
    const category = value[i];
    if (!category || !text(category.title, 50) || !Array.isArray(category.clues) || category.clues.length !== 5) return null;
    const clues: TriviaClue[] = [];
    for (let j = 0; j < category.clues.length; j++) {
      const q = category.clues[j];
      if (!q || typeof q.question !== 'string' || q.question.length > 1500 || (!q.question.trim() && !isTriviaAudio(q.audio) && !isTriviaImage(q.image)) || !text(q.answer, 1000) || !Number.isSafeInteger(q.value) || q.value < 1 || q.value > 10000 || (q.audio !== undefined && q.audio !== '' && !isTriviaAudio(q.audio)) || (q.image !== undefined && q.image !== '' && !isTriviaImage(q.image))) return null;
      const id = `clue-${i}-${j}`;
      if (ids.has(id)) return null;
      ids.add(id); clues.push({ id, value: q.value, question: q.question.trim(), answer: q.answer.trim(), ...(q.audio ? { audio: q.audio } : {}), ...(q.image ? { image: q.image } : {}) });
    }
    result.push({ id: `cat-${i}`, title: category.title.trim(), clues });
  }
  return result;
}
export const isTriviaAudio = (url: unknown): url is string => typeof url === 'string' && /^\/uploads\/[a-f\d-]{36}\.(mp3|ogg|wav)$/i.test(url);
export const isTriviaImage = (url: unknown): url is string => typeof url === 'string' && /^\/uploads\/[a-f\d-]{36}\.(png|jpg|webp)$/i.test(url);
function finish(game: TriviaGame) {
  const s = state(game); s.stage = 'finished'; s.winner = null; s.audioStartedAt = null; game.phase = 'finished';
  const best = Math.max(...game.players.map(id => game.scores[id] ?? 0));
  game.result = game.players.filter(id => game.scores[id] === best).join(',');
}
function closeClue(game: TriviaGame, verdict: TriviaState['verdict'], by: string | null) {
  const s = state(game);
  if (s.current && !s.played.includes(s.current)) s.played.push(s.current);
  s.stage = 'revealed'; s.verdict = verdict; s.lastAnswerer = by; s.winner = null; s.audioStartedAt = null;
  if (s.played.length === s.bank.reduce((n,c) => n + c.clues.length,0)) finish(game);
}
// Upgrade saved boards while preserving custom edits and scores.
export function migrateTriviaBoard(game: TriviaGame): boolean {
  const s = game.trivia as TriviaState | undefined;
  if (!s?.bank) return false;
  let changed = false;
  for (const category of s.bank) for (const clue of category.clues) {
    if (clue.question === 'Dalam permainan kartu standar tanpa joker, ada berapa kartu dalam satu dek?' && clue.answer === '52 kartu.') {
      const replacement = defaultTriviaBank()[4].clues[2];
      clue.question = replacement.question; clue.answer = replacement.answer; changed = true;
    }
    if (clue.question === 'Dalam catur, apa istilah posisi raja terancam dan tidak punya langkah legal untuk keluar?' && clue.answer === 'Skakmat / Checkmate.') {
      const replacement = defaultTriviaBank()[4].clues[4];
      clue.question = replacement.question; clue.answer = replacement.answer; changed = true;
    }
    if (clue.question === 'Dalam Pokémon, apa nama evolusi Pikachu?' && clue.answer === 'Raichu.') {
      const replacement = defaultTriviaBank()[4].clues[4];
      clue.question = replacement.question; clue.answer = replacement.answer; changed = true;
    }
  }
  if (!s.bank.some(c => c.clues.length > 5)) {
    if (changed) s.version++;
    return changed;
  }
  s.bank = s.bank.map(c => ({ ...c, clues: c.clues.slice(0, 5) }));
  const ids = new Set(s.bank.flatMap(c => c.clues.map(q => q.id)));
  s.played = s.played.filter(id => ids.has(id));
  if (s.current && !ids.has(s.current)) {
    s.current = null; s.winner = null; s.attempted = []; s.verdict = null; s.lastAnswerer = null; s.audioStartedAt = null;
    if (game.phase === 'open') s.stage = 'board';
  }
  if (game.phase === 'open' && s.played.length === ids.size) finish(game);
  s.version++;
  return true;
}
export function removeTriviaPlayer(game: TriviaGame, id: string) {
  const s = state(game); if (!s) return;
  if (!game.players.includes(id) && s.winner !== id && s.selector !== id && s.lastAnswerer !== id && !s.attempted.includes(id)) return;
  game.players = game.players.filter(p => p !== id); delete game.scores[id];
  s.attempted = s.attempted.filter(p => p !== id);
  if (s.selector === id) s.selector = null;
  if (s.winner === id) {
    s.winner = null; s.audioStartedAt = null;
    if (game.players.some(p => !s.attempted.includes(p))) s.stage = 'buzzing';
    else closeClue(game, 'passed', null);
  }
  if (s.lastAnswerer === id) s.lastAnswerer = null;
  s.version++;
  if (game.phase === 'finished') finish(game);
}
export function triviaAction(game: TriviaGame, playerId: string, dm: boolean, action: Record<string, unknown>): string | null {
  const s = (game.trivia ??= newTrivia()) as TriviaState;
  if (action.round !== game.round || action.version !== s.version) {
    // Losing packets in the same buzz race are expected; never replace the
    // winner, and do not show contestants an error for a normal lost race.
    if (action.type === 'trivia:buzz' && action.round === game.round && action.clueId === s.current && s.stage === 'answering' && s.winner && !dm && game.players.includes(playerId)) return null;
    return 'Meja sudah berubah. Gunakan soal dan buzzer terbaru.';
  }
  const type = action.type;
  const hostOnly = !['trivia:buzz', 'trivia:pick'].includes(String(type));
  if (hostOnly && !dm) return 'Kontrol ini khusus DM sebagai host.';
  if (type === 'trivia:start') {
    if (game.phase !== 'waiting' || s.stage !== 'lobby') return 'Permainan ini hanya satu ronde. Siapkan ulang untuk bermain lagi.';
    const players = action.players;
    if (!Array.isArray(players) || players.length < 1 || players.length > 20 || !players.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100) || new Set(players).size !== players.length || players.includes(playerId)) return 'Pilih 1–20 peserta; DM menjadi host.';
    game.players = [...players]; game.scores = Object.fromEntries(players.map(id => [id, 0]));
    game.round++; game.phase = 'open'; game.result = ''; game.declaration = (game.declaration ?? 0) + 1;
    s.stage = 'board'; s.wrongPenalty = action.wrongPenalty !== false;
  } else if (type === 'trivia:reset') {
    const next = newTrivia(s.bank); next.version = s.version + 1; next.wrongPenalty = s.wrongPenalty;
    game.trivia = next; game.phase = 'waiting'; game.players = []; game.scores = {}; game.result = ''; return null;
  } else if (type === 'trivia:bank') {
    if (s.stage !== 'lobby') return 'Siapkan ulang ronde sebelum mengganti seluruh bank soal.';
    const bank = readTriviaBank(action.bank); if (!bank) return 'Bank harus berisi 6 kategori × 5 soal, lengkap dengan nilai, pertanyaan, dan jawaban.';
    s.bank = bank;
  } else if (type === 'trivia:edit') {
    if (!['lobby','board'].includes(s.stage)) return 'Tutup soal aktif sebelum mengedit.';
    const category = s.bank.find(c => c.id === action.categoryId);
    const clue = category?.clues.find(q => q.id === action.id);
    if (!category || !clue || s.played.includes(clue.id)) return 'Soal tidak tersedia atau sudah dimainkan.';
    const { title, question, answer, value } = action;
    if (typeof title !== 'string' || !title.trim() || title.length > 50 || typeof question !== 'string' || (!question.trim() && !isTriviaAudio(action.audio ?? clue.audio) && !isTriviaImage(action.image ?? clue.image)) || question.length > 1500 || typeof answer !== 'string' || !answer.trim() || answer.length > 1000 || typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 10000) return 'Isi kategori, pertanyaan atau media, jawaban, dan nilai 1–10.000.';
    if (action.audio !== undefined && action.audio !== '' && !isTriviaAudio(action.audio)) return 'Gunakan audio MP3, OGG, atau WAV yang diunggah dari editor.';
    if (action.image !== undefined && action.image !== '' && !isTriviaImage(action.image)) return 'Gunakan gambar PNG, JPG, atau WebP yang diunggah dari editor.';
    category.title = title.trim(); Object.assign(clue, { question: question.trim(), answer: answer.trim(), value });
    if (action.audio !== undefined) { if (action.audio) clue.audio = action.audio as string; else delete clue.audio; }
    if (action.image !== undefined) { if (action.image) clue.image = action.image as string; else delete clue.image; }
  } else if (type === 'trivia:pick') {
    if (game.phase !== 'open' || s.stage !== 'board' || (!dm && (s.selector !== playerId || !game.players.includes(playerId)))) return 'Tunggu giliran memilih soal.';
    const clue = s.bank.flatMap(c => c.clues).find(q => q.id === action.id);
    if (!clue || s.played.includes(clue.id)) return 'Soal ini sudah selesai atau tidak tersedia.';
    s.current = clue.id; s.stage = 'buzzing'; s.winner = null; s.attempted = []; s.verdict = null; s.lastAnswerer = null;
    s.audioStartedAt = clue.audio ? Date.now() : null;
  } else if (type === 'trivia:buzz') {
    if (game.phase !== 'open' || s.stage !== 'buzzing' || s.winner || dm || !game.players.includes(playerId) || s.attempted.includes(playerId)) return 'Buzzer belum dibuka, sudah terkunci, atau kamu sudah mencoba soal ini.';
    if (action.clueId !== s.current) return 'Buzzer berasal dari soal lama.';
    s.winner = playerId; s.attempted.push(playerId); s.stage = 'answering'; s.audioStartedAt = null;
  } else if (type === 'trivia:audio') {
    if (game.phase === 'open' && s.stage === 'revealed' && s.verdict === 'passed' && activeClue(s)?.audio && action.clueId === s.current && action.play === true) {
      s.played = s.played.filter(id => id !== s.current);
      s.stage = 'buzzing'; s.winner = null; s.attempted = []; s.verdict = null; s.lastAnswerer = null;
    }
    if (game.phase !== 'open' || !['reading','buzzing'].includes(s.stage) || !activeClue(s)?.audio || action.clueId !== s.current || typeof action.play !== 'boolean') return 'Audio hanya bisa diputar saat soal aktif dan belum ada yang menjawab.';
    s.audioStartedAt = action.play ? Date.now() : null;
  } else if (type === 'trivia:arm') {
    if (game.phase !== 'open' || s.stage !== 'reading' || !game.players.some(id => !s.attempted.includes(id))) return 'Tidak ada buzzer yang bisa dibuka.';
    s.stage = 'buzzing';
  } else if (type === 'trivia:pause') {
    if (s.stage !== 'buzzing') return 'Buzzer tidak sedang terbuka.';
    s.stage = 'reading'; s.audioStartedAt = null;
  } else if (type === 'trivia:judge') {
    if (game.phase !== 'open' || s.stage !== 'answering' || !s.winner || !['correct','wrong'].includes(String(action.verdict))) return 'Belum ada peserta yang sedang menjawab.';
    const clue = activeClue(s)!; const winner = s.winner;
    game.scores[winner] = (game.scores[winner] ?? 0) + (action.verdict === 'correct' ? clue.value : s.wrongPenalty ? -clue.value : 0);
    if (action.verdict === 'correct') { s.selector = winner; closeClue(game, 'correct', winner); }
    else {
      s.winner = null;
      if (clue.audio) {
        // A lyric clue stays live until the host closes it or someone is correct.
        // Once everyone has tried, begin a fresh buzz cycle (also supports solo tests).
        if (!game.players.some(id => !s.attempted.includes(id))) s.attempted = [];
        s.stage = 'buzzing'; s.audioStartedAt = Date.now();
      } else if (game.players.some(id => !s.attempted.includes(id))) s.stage = 'buzzing';
      else closeClue(game, 'passed', null);
    }
  } else if (type === 'trivia:reopen') {
    if (s.stage !== 'answering') return 'Tidak ada buzz yang bisa dilepas.';
    s.winner = null;
    if (game.players.some(id => !s.attempted.includes(id))) s.stage = 'buzzing'; else closeClue(game, 'passed', null);
  } else if (type === 'trivia:reveal') {
    if (game.phase !== 'open' || !['reading','buzzing','answering'].includes(s.stage)) return 'Tidak ada soal aktif untuk ditutup.';
    closeClue(game, 'passed', null);
  } else if (type === 'trivia:back') {
    if (!['reading','buzzing'].includes(s.stage) || s.attempted.length) return 'Soal yang sudah dibuzz tidak bisa dikembalikan.';
    s.stage = 'board'; s.current = null; s.audioStartedAt = null;
  } else if (type === 'trivia:next') {
    if (game.phase !== 'open' || s.stage !== 'revealed') return 'Selesaikan soal ini dulu.';
    s.stage = 'board'; s.current = null; s.winner = null; s.attempted = [];
  } else if (type === 'trivia:finish') {
    if (game.phase !== 'open') return 'Ronde belum dimulai atau sudah selesai.';
    // An unfinished clue remains unanswered; no points are awarded on exit.
    s.current = null; finish(game);
  } else return 'Aksi trivia tidak tersedia.';
  s.version++;
  return null;
}
