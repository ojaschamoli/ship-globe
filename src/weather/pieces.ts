export interface Piece {
  from: number;
  bytes: Uint8Array;
}

/** The parts of a file that are known so far: in order, and never one over another. */
export class Pieces {
  /** How many bytes are known. */
  size = 0;
  private readonly list: Piece[] = [];

  /** Takes in a part and gives back what was new in it. */
  add(from: number, bytes: Uint8Array): Piece[] {
    const news = this.missing(from, from + bytes.length).map(([start, end]) => ({ from: start, bytes: bytes.subarray(start - from, end - from) }));
    for (const piece of news) this.size += piece.bytes.length;
    this.list.push(...news);
    this.list.sort((a, b) => a.from - b.from);
    return news;
  }

  /** The stretches between two places that are not known. */
  missing(from: number, to: number): [number, number][] {
    const gaps: [number, number][] = [];
    let at = from;
    for (const piece of this.list) {
      const end = piece.from + piece.bytes.length;
      if (end <= at) continue;
      if (piece.from >= to) break;
      if (piece.from > at) gaps.push([at, piece.from]);
      at = end;
    }
    if (at < to) gaps.push([at, to]);
    return gaps;
  }

  /** The bytes between two places, or null if any of them is missing. */
  read(from: number, to: number): Uint8Array | null {
    const first = this.list.findIndex((p) => p.from + p.bytes.length > from);
    if (first < 0) return null;
    const piece = this.list[first];
    if (piece.from <= from && piece.from + piece.bytes.length >= to) return piece.bytes.subarray(from - piece.from, to - piece.from);
    if (this.missing(from, to).length) return null;
    const out = new Uint8Array(to - from);
    for (let i = first; i < this.list.length && this.list[i].from < to; i++) {
      const { from: start, bytes } = this.list[i];
      const skip = Math.max(0, from - start);
      out.set(bytes.subarray(skip, to - start), start + skip - from);
    }
    return out;
  }
}
