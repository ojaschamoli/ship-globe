import { OmDataType, OmFileReader } from '@openmeteo/file-reader';
import type { Cells } from './grid';
import { Pieces, type Piece } from './pieces';
import type { Server, Wish } from './server';
import type { FileId, Vault } from './vault';

/** Joins small neighbours, as the makers of the reader advise. */
const IO = { ioSizeMax: 65_536n, ioSizeMerge: 2048n };
/** When something small is missing, this much from there on is read too: the next thing to be asked for is beside it. */
const AROUND = 4096;
/** Small parts closer together than this are read as one. */
const NEAR = 16_384;
/** A request costs more than the bytes between two parts that are closer than this. */
const CHEAP = 1500;
/** Larger parts are split, because several connections together fill a long link faster than one. */
const LARGEST = 262_144;

type Span = [from: number, to: number];
/** The window to read, once the number of rows and columns is known. */
export type Window = (height: number, width: number) => Cells;

export interface Way extends Wish {
  /** Join requests until there are no more than this. Fewer are faster over a long link, more cost less. */
  most?: number;
}

interface Download {
  from: number;
  to: number;
  here: Promise<Piece[]>;
  stop: AbortController;
  /** How many still want it. */
  wanted: number;
}

class NotHere extends Error {}
/** What was read so far belongs to an older file of the same name. The next try starts from its beginning. */
export class Changed extends Error {}

/** One forecast file on the server. What was read of it once is never asked for again. */
export class OmFile {
  private known = new Pieces();
  private id?: FileId;
  private recalled?: Promise<void>;
  private end?: Promise<void>;
  private downloads: Download[] = [];

  constructor(
    readonly path: string,
    /** The table of contents is within this many bytes from the end. */
    private readonly tail: number,
    private readonly server: Server,
    private readonly vault: Vault,
  ) {}

  /** Bytes in memory. */
  get size(): number {
    return this.known.size;
  }

  /** The values of some variables in a window, row by row from the south. */
  async read(names: string[], window: Window, way: Way = {}): Promise<Float32Array[]> {
    const news = await this.fetch(names, window, way);
    // Not waited for: the map comes first.
    if (news.pieces.length) void this.vault.add(this.path, this.id!, news.pieces, false);
    return this.contents(names, async (from, size) => this.known.read(from, from + size)!, async (all) => {
      const out: Float32Array[] = [];
      for (const one of all) {
        const [height, width] = one.getDimensions();
        out.push(await values(one, window(height, width), width));
      }
      return out;
    });
  }

  /** What is here of a window, without asking the server. The rest is NaN. Null if nothing is. */
  async recall(names: string[], window: Window): Promise<Float32Array[] | null> {
    await this.remember();
    if (!this.id) return null;
    let any = false;
    const here = async (from: number, size: number): Promise<Uint8Array> => {
      const bytes = this.known.read(from, from + size);
      if (!bytes) throw new NotHere();
      return bytes;
    };
    try {
      return await this.contents(names, here, async (all) => {
        const out: Float32Array[] = [];
        for (const one of all) {
          const [height, width] = one.getDimensions();
          const [high, wide] = one.getChunkDimensions();
          const { y0, y1, x0, x1 } = window(height, width);
          const field = new Float32Array((y1 - y0) * (x1 - x0)).fill(NaN);
          // Block by block, because a file on the device may have holes anywhere.
          for (let y = y0; y < y1; y = Math.min(y1, (Math.floor(y / high) + 1) * high)) {
            for (let x = x0; x < x1; x = Math.min(x1, (Math.floor(x / wide) + 1) * wide)) {
              const block = { y0: y, y1: Math.min(y1, (Math.floor(y / high) + 1) * high), x0: x, x1: Math.min(x1, (Math.floor(x / wide) + 1) * wide) };
              try {
                const part = await values(one, block, width);
                any = true;
                const across = block.x1 - block.x0;
                for (let row = 0; row < block.y1 - block.y0; row++) field.set(part.subarray(row * across, (row + 1) * across), (y - y0 + row) * (x1 - x0) + x - x0);
              } catch (error) {
                if (!(error instanceof NotHere)) throw error;
              }
            }
          }
          out.push(field);
        }
        return any ? out : null;
      });
    } catch (error) {
      if (error instanceof NotHere) return null;
      throw error;
    }
  }

  /** Puts everything a window needs into the store, to stay there. */
  async save(names: string[], window: Window, way: Way = {}): Promise<void> {
    const { parts } = await this.fetch(names, window, { most: Infinity, later: true, ...way });
    // What is in memory may have been dropped from the store, so the store is asked, not the memory.
    const stored = new Pieces();
    for (const { from, bytes } of (await this.vault.file(this.path))?.pieces ?? []) stored.add(from, bytes);
    const lacking = parts.flatMap(([from, to]) => stored.missing(from, to)).flatMap(([from, to]) => stored.add(from, this.known.read(from, to)!));
    if (!(await this.vault.add(this.path, this.id!, lacking, true))) throw new Error('the device is full');
  }

  /** Gets all bytes for a window. Tells which ones it needs, and which of them are new. */
  private async fetch(names: string[], window: Window, way: Way): Promise<{ parts: Span[]; pieces: Piece[] }> {
    await this.remember();
    const pieces: Piece[] = [];
    const parts: Span[] = [];
    let batch: { spans: Span[]; here: Promise<void> } | undefined;
    const note = async (from: number, size: number): Promise<Uint8Array> => {
      parts.push([from, from + size]);
      if (!this.known.read(from, from + size)) {
        // All variables of a layer ask at the same moment, and mostly for neighbours: one request gets them.
        batch ??= {
          spans: [],
          here: new Promise((go) => setTimeout(go)).then(async () => {
            const { spans } = batch!;
            batch = undefined;
            pieces.push(...(await this.need(join(spans, Infinity, NEAR), way)));
          }),
        };
        batch.spans.push([from, Math.max(from + size, Math.min(from + AROUND, this.id!.size))]);
        await batch.here;
      }
      return this.known.read(from, from + size)!;
    };
    if (!this.id) pieces.push(...(await this.readEnd(way)));
    const values: Span[] = [];
    await this.contents(
      names,
      note,
      (all) =>
        Promise.all(
          all.map((one) => {
            const [height, width] = one.getDimensions();
            return Promise.all(rangesOf(window(height, width), width).map((ranges) => one.readPrefetch({ ranges, ...IO })));
          }),
        ),
      values,
    );
    pieces.push(...(await this.need(values, way)));
    return { parts: [...parts, ...values], pieces };
  }

  /** Opens the table of contents and hands over the variables. @param wanted hears where the values of a window lie */
  private async contents<T>(names: string[], getBytes: (from: number, size: number) => Promise<Uint8Array>, use: (all: OmFileReader[]) => Promise<T>, wanted?: Span[]): Promise<T> {
    const root = await OmFileReader.create({
      getBytes,
      count: async () => this.id!.size,
      collectPrefetchTasks: async (from, size) => {
        wanted?.push([from, from + size]);
        return [];
      },
      close: async () => {},
    });
    const all: OmFileReader[] = [];
    try {
      for (const name of names) {
        const one = await root.getChildByName(name);
        if (!one) throw new Error(`${name} is missing from ${this.path}`);
        all.push(one);
      }
      return await use(all);
    } finally {
      for (const one of [root, ...all]) one.dispose();
    }
  }

  /** Brings back what the device has kept of this file. */
  private remember(): Promise<void> {
    return (this.recalled ??= this.vault.file(this.path).then((kept) => {
      if (!kept || this.id) return;
      this.id = { size: kept.size, tag: kept.tag };
      for (const { from, bytes } of kept.pieces) this.known.add(from, bytes);
    }));
  }

  /** The end of the file is the first thing everybody needs, so it belongs to nobody and is never given up. */
  private async readEnd({ spent }: Way): Promise<Piece[]> {
    let news: Piece[] = [];
    this.end ??= this.server
      .part(this.path, { last: this.tail }, { spent })
      .then(({ from, bytes, size, tag }) => {
        this.id = { size, tag };
        news = this.known.add(from, bytes);
      })
      .finally(() => (this.end = undefined));
    await this.end;
    return news;
  }

  /** Waits until all these parts are here. Gives back what is new, for the store. */
  private async need(parts: Span[], { most = 4, signal, ...wish }: Way): Promise<Piece[]> {
    signal?.throwIfAborted();
    const gaps = parts.flatMap(([from, to]) => this.known.missing(from, to)).flatMap((gap) => this.notComing(gap));
    const mine = split(join(gaps, most, CHEAP)).map((span) => this.download(span, wish));
    const all = this.downloads.filter((d) => parts.some(([from, to]) => d.from < to && d.to > from));
    for (const d of all) d.wanted++;
    const letGo = (): void => {
      for (const d of all) if (--d.wanted === 0) d.stop.abort();
    };
    let given: (() => void) | undefined;
    const givenUp = new Promise<never>((_, no) => {
      given = () => no(signal!.reason);
      signal?.addEventListener('abort', given);
    });
    try {
      await Promise.race([Promise.all(all.map((d) => d.here)), givenUp]);
      return (await Promise.all(mine.map((d) => d.here))).flat();
    } finally {
      if (given) signal?.removeEventListener('abort', given);
      letGo();
    }
  }

  private download([from, to]: Span, wish: Wish): Download {
    const stop = new AbortController();
    const here = this.server
      .part(this.path, { from, to }, { ...wish, signal: stop.signal })
      .then(({ bytes, size, tag }) => {
        if (size !== this.id!.size || tag !== this.id!.tag) {
          this.known = new Pieces();
          this.id = undefined;
          throw new Changed(`${this.path} changed on the server`);
        }
        return this.known.add(from, bytes);
      })
      .finally(() => (this.downloads = this.downloads.filter((d) => d !== one)));
    // Heard by everyone who waits for it. If they all gave up, nobody needs to know.
    here.catch(() => {});
    const one: Download = { from, to, here, stop, wanted: 0 };
    this.downloads.push(one);
    return one;
  }

  /** The parts of a gap that are not on their way already. */
  private notComing(gap: Span): Span[] {
    let left = [gap];
    for (const d of this.downloads) left = left.flatMap(([from, to]) => (d.to <= from || d.from >= to ? [[from, to] as Span] : ([[from, d.from], [d.to, to]] as Span[]).filter(([a, b]) => a < b)));
    return left;
  }
}

/** The one or two stretches of columns of a window, as the reader wants them. */
function rangesOf({ y0, y1, x0, x1 }: Cells, width: number): { start: number; end: number }[][] {
  const rows = { start: y0, end: y1 };
  if (x0 >= width) return [[rows, { start: x0 - width, end: x1 - width }]];
  if (x1 <= width) return [[rows, { start: x0, end: x1 }]];
  return [[rows, { start: x0, end: width }], [rows, { start: 0, end: x1 - width }]];
}

/** Reads a window of one variable. A window across the last column is read in two parts and put together. */
async function values(one: OmFileReader, cells: Cells, width: number): Promise<Float32Array> {
  const ranges = rangesOf(cells, width);
  const parts: Float32Array[] = [];
  for (const range of ranges) parts.push(await one.read({ type: OmDataType.FloatArray, ranges: range, prefetch: false, ...IO }));
  if (parts.length === 1) return parts[0];
  const [left, right] = ranges.map((r) => r[1].end - r[1].start);
  const rows = cells.y1 - cells.y0;
  const out = new Float32Array(rows * (left + right));
  for (let y = 0; y < rows; y++) {
    out.set(parts[0].subarray(y * left, (y + 1) * left), y * (left + right));
    out.set(parts[1].subarray(y * right, (y + 1) * right), y * (left + right) + left);
  }
  return out;
}

/** Joins what is no further apart than `near`, and then the closest ones until no more than `most` are left. */
function join(spans: Span[], most: number, near: number): Span[] {
  const list: Span[] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = list[list.length - 1];
    if (last && from - last[1] <= near) last[1] = Math.max(last[1], to);
    else list.push([from, to]);
  }
  while (list.length > most) {
    let closest = 1;
    for (let i = 2; i < list.length; i++) if (list[i][0] - list[i - 1][1] < list[closest][0] - list[closest - 1][1]) closest = i;
    list.splice(closest - 1, 2, [list[closest - 1][0], list[closest][1]]);
  }
  return list;
}

function split(spans: Span[]): Span[] {
  return spans.flatMap(([from, to]) => {
    const parts = Math.ceil((to - from) / LARGEST);
    const step = Math.ceil((to - from) / parts);
    return Array.from({ length: parts }, (_, i): Span => [from + i * step, Math.min(to, from + (i + 1) * step)]);
  });
}
