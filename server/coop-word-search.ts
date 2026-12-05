import { ttsPilihanEntries } from './tts-pilihan.js';
import type { WordSearchState } from './word-search.js';

// Gunakan papan yang sama setiap ronde Dua Ruangan.
const rows = [
  'TEAGAPMASSLOO',
  'OPAUTEPGEDRKV',
  'YABVGAOOOBAUS',
  'KONSERTUMILES',
  'PRTPDOOMGMPLO',
  'FEMEWOHAWASAB',
  'GENAPDAJKRKRT',
  'THUTDMNBPABTA',
  'IEKOOPOUDTSMS',
  'GSIGRLADRALOT',
  'RLMRAVISMMWEA',
  'NHMTANEPAAMED',
  'DMPAKLPOELKSE',
];

const placements = [
  { entryId: '4M', start: 75, end: 71 },
  { entryId: '7M', start: 39, end: 44 },
  { entryId: '8M', start: 38, end: 134 },
  { entryId: '12M', start: 20, end: 80 },
  { entryId: '16M', start: 91, end: 43 },
  { entryId: '17M', start: 51, end: 45 },
  { entryId: '18M', start: 150, end: 94 },
  { entryId: '1T', start: 139, end: 61 },
  { entryId: '12T', start: 78, end: 82 },
  { entryId: '13T', start: 124, end: 54 },
];

export function newCoopWordSearch(): WordSearchState {
  const clues: WordSearchState['clues'] = [];
  const solutions: WordSearchState['solutions'] = [];
  for (const [id, { entryId, start, end }] of placements.entries()) {
    const entry = ttsPilihanEntries.find(({ id: candidate }) => candidate === entryId);
    if (!entry) throw new Error('Petunjuk Cari Kata tidak ditemukan: ' + entryId);
    clues.push({ id, text: entry.clue, length: entry.answer.length });
    solutions.push({ id, word: entry.answer, start, end });
  }
  return { size: rows.length, letters: [...rows.join('')], clues, found: [], solutions };
}
