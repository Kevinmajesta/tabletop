export type ScoreNote = { pitch: number | null; length: 1 | 2 | 4 };
export type ScoreBoard = {
  bpm: number; measures: number; mistakes: number; draft: ScoreNote[][]; revision: number; attempts: number;
  checked?: { revision: number; corrected: number; extra: number }; corrections?: { lane: number; slot: number; note: ScoreNote }[];
};
export type ScorePuzzle = ScoreBoard & { original: ScoreNote[][]; answer: ScoreNote[][] };

const midi = [62, 64, 66, 67, 69, 71, 73, 74, 76, 78, 79];
const profiles = [
  { bpm: 108, lead: [0, 2, 4, 5, 7, 6, 4, 0], bells: [4, null, 3, 2, 5, 4, null, 2], errors: [[0, 1, 3, 2], [0, 4, 7, 1], [1, 1, 1, 2], [1, 5, 2, 2], [1, 6, 1, 2]] },
  { bpm: 116, lead: [7, 9, 8, 6, 5, 4, 2, 0], bells: [2, 3, null, 4, 2, 5, 4, null], errors: [[0, 0, 7, 4], [0, 3, 5, 2], [0, 6, null, 4], [1, 1, 3, 1], [1, 3, 6, 2], [1, 7, 0, 2]] },
  { bpm: 124, lead: [4, 6, 7, 10, 9, 7, null, 0], bells: [0, 4, 5, null, 7, 6, 4, 2], errors: [[0, 1, 7, 2], [0, 3, 10, 2], [0, 5, 6, 2], [0, 6, 2, 2], [1, 0, 1, 4], [1, 3, 3, 2], [1, 5, 6, 1]] },
] as const;
const lengths = [[2, 2, 1, 4, 4, 2, 4, 4], [4, 2, 1, 2, 4, 2, 1, 4]] as const;
const same = (a: ScoreNote, b: ScoreNote) => a.pitch === b.pitch && (a.pitch === null || a.length === b.length);

export function newScorePuzzle(round: number): ScorePuzzle {
  const profile = profiles[round % profiles.length];
  const answer: ScoreNote[][] = [profile.lead, profile.bells].map((track, lane) => track.map((pitch, slot) => ({ pitch, length: lengths[lane][slot] })));
  const original = structuredClone(answer);
  for (const [lane, slot, pitch, length] of profile.errors) original[lane][slot] = { pitch, length };
  return { bpm: profile.bpm, measures: 4, mistakes: profile.errors.length, original, answer, draft: structuredClone(original), revision: 0, attempts: 0 };
}

export function scoreView({ answer, original, corrections: _corrections, ...board }: ScorePuzzle, dm: boolean): ScoreBoard {
  if (!dm) return board;
  const corrections = answer.flatMap((track, lane) => track.flatMap((note, slot) => same(note, original[lane][slot]) ? [] : [{ lane, slot, note }]));
  return { ...board, corrections };
}

export function scoreAction(board: ScorePuzzle, action: Record<string, unknown>): string | null {
  if (action.type === 'score:check') {
    if (action.revision !== board.revision) return 'Partitur berubah. Periksa versi terbaru.';
    if (board.checked?.revision === board.revision) return null;
    let corrected = 0, extra = 0;
    board.answer.forEach((track, lane) => track.forEach((expected, slot) => {
      const wasWrong = !same(expected, board.original[lane][slot]);
      const isRight = same(expected, board.draft[lane][slot]);
      if (wasWrong && isRight) corrected++;
      if (!wasWrong && !isRight) extra++;
    }));
    board.attempts++;
    board.checked = { revision: board.revision, corrected, extra };
    return null;
  }
  const { lane, slot, field, value } = action;
  if (typeof lane !== 'number' || !Number.isInteger(lane) || !board.draft[lane] || typeof slot !== 'number' || !Number.isInteger(slot) || !board.draft[lane][slot]) return 'Posisi not tidak tersedia.';
  const previous = board.draft[lane][slot];
  let note: ScoreNote;
  if (action.type === 'score:restore') note = board.original[lane][slot];
  else if (action.type === 'score:set' && field === 'pitch' && (value === null || typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < midi.length)) {
    note = { ...previous, pitch: value, length: previous.pitch === null ? 2 : previous.length };
  } else if (action.type === 'score:set' && field === 'length' && previous.pitch !== null && (value === 1 || value === 2 || value === 4)) {
    note = { ...previous, length: value };
  } else return 'Nada atau durasi tidak tersedia.';
  if (!same(previous, note)) {
    board.draft[lane][slot] = { ...note };
    board.revision++;
  }
  return null;
}

export function scoreAudio(board: ScorePuzzle, source: unknown, lane: unknown, measure: unknown): Buffer | undefined {
  if ((source !== 'reference' && source !== 'draft') || (lane !== -1 && lane !== 0 && lane !== 1) ||
    typeof measure !== 'number' || !Number.isInteger(measure) || measure < -1 || measure >= board.measures) return;
  const tracks = source === 'reference' ? board.answer : board.draft;
  const from = measure < 0 ? 0 : measure * 2;
  const to = measure < 0 ? tracks[0].length : from + 2;
  const rate = 12_000, beat = 60 / board.bpm;
  const frames = Math.ceil((to - from) * beat * 2 * rate);
  const samples = new Float32Array(frames);
  tracks.forEach((track, index) => {
    if (lane >= 0 && lane !== index) return;
    for (let slot = from; slot < to; slot++) {
      const { pitch, length } = track[slot];
      if (pitch === null) continue;
      const start = Math.round((slot - from) * beat * 2 * rate);
      const size = Math.min(frames - start, Math.floor(beat * length / 2 * rate));
      const wave = 2 * Math.PI * 440 * 2 ** ((midi[pitch] - 69) / 12) / rate;
      for (let frame = 0; frame < size; frame++) {
        const time = frame / rate;
        const envelope = Math.min(1, time / 0.012, (size - frame) / (rate * 0.045)) * Math.exp(-time * 1.4);
        const harmonic = index === 0 ? Math.sin(wave * frame * 2) : Math.sin(wave * frame * 3);
        samples[start + frame] += (Math.sin(wave * frame) + 0.24 * harmonic) * envelope * 0.22;
      }
    }
  });
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  samples.forEach((sample, frame) => wav.writeInt16LE(Math.round(sample * 32767), 44 + frame * 2));
  return wav;
}
