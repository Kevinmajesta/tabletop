export type WordSearchPointer = { anchor: number | null; cell: number };
export type CoopWordPointer = { tokenId: string; round: number; pointer: WordSearchPointer | null };
export type CoopWordPeerPointer = CoopWordPointer & { playerId: string; name: string };

export function wordSearchPath(size: number, start: number, end: number): number[] {
  if (![start, end].every((cell) => Number.isInteger(cell) && cell >= 0 && cell < size * size)) return [];
  const rowDelta = Math.floor(end / size) - Math.floor(start / size);
  const colDelta = end % size - start % size;
  if (rowDelta && colDelta && Math.abs(rowDelta) !== Math.abs(colDelta)) return [];
  const length = Math.max(Math.abs(rowDelta), Math.abs(colDelta)) + 1;
  const step = Math.sign(rowDelta) * size + Math.sign(colDelta);
  return Array.from({ length }, (_, index) => start + index * step);
}
