import { registerPlugin } from '@capacitor/core';

/** The ship's track, on this device or in a file. */
export interface Extent {
  /** Positions. */
  rows: number;
  /** Times of the oldest one and the newest one. */
  first: number | null;
  last: number | null;
}

export interface Held extends Extent {
  /** What the last restore has replaced is still there. */
  replaced: boolean;
}

/** A file that was opened. Nothing of it is used yet. */
export interface Found extends Extent {
  made: number;
  /** What the page had put into it. */
  page: string;
}

/** Not a backup, not whole, from a newer version of the app, or out of reach. */
export type Fault = 'foreign' | 'broken' | 'newer' | 'lost';

/** Saves and brings back what this device knows about the ships. The page adds what only it knows. */
export interface BackupSource {
  held(): Promise<Held>;
  /** Lets the owner choose a place for a new file. False when they went back. */
  choose(): Promise<boolean>;
  /** Writes the file there. */
  write(page: string): Promise<void>;
  /** Lets the owner choose a file. Null when they went back. */
  open(): Promise<Found | null>;
  /** Opens what the last restore has replaced. */
  reopen(): Promise<Found>;
  /** What was opened last takes the place of everything on this device. @param page what the page knows until now */
  restore(page: string): Promise<void>;
}

interface BackupPlugin {
  held(): Promise<Held>;
  choose(): Promise<{ chosen: true } | undefined>;
  write(options: { page: string }): Promise<void>;
  open(): Promise<Found | undefined>;
  reopen(): Promise<Found>;
  restore(options: { page: string }): Promise<void>;
}

export function openBackup(): BackupSource {
  const plugin = registerPlugin<BackupPlugin>('Backup');
  return {
    held: () => plugin.held(),
    choose: async () => !!(await plugin.choose()),
    write: (page) => plugin.write({ page }),
    open: async () => (await plugin.open()) ?? null,
    reopen: () => plugin.reopen(),
    restore: (page) => plugin.restore({ page }),
  };
}

class Flawed extends Error {
  constructor(readonly code: Fault) {
    super(code);
  }
}

export function faultOf(error: unknown): Fault {
  const code = (error as Partial<Flawed> | null)?.code;
  return code === 'foreign' || code === 'broken' || code === 'newer' ? code : 'lost';
}

const MAGIC = 'ship-globe backup ';
const VERSION = 1;

/** A file like that of the Android app, which has a line for every position at its end. The ship in a browser has none. */
export const toFile = (page: string, made: number): Promise<Blob> =>
  new Response(new Blob([`${MAGIC}${VERSION}\n${JSON.stringify({ made, rows: 0, log: {}, page })}\n`]).stream().pipeThrough(new CompressionStream('gzip'))).blob();

export async function fromFile(file: Blob): Promise<Found> {
  const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (b === undefined) throw new Flawed('broken');
  if (a !== 0x1f || b !== 0x8b) throw new Flawed('foreign');
  const text = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text().catch(() => {
    throw new Flawed('broken');
  });
  if (!text.startsWith(MAGIC)) throw new Flawed('foreign');
  const [start, head, ...track] = text.trimEnd().split('\n');
  if (Number(start.slice(MAGIC.length)) > VERSION) throw new Flawed('newer');
  try {
    const { made, rows, page } = JSON.parse(head) as Found;
    if (rows !== track.length) throw new Flawed('broken');
    const time = (line?: string): number | null => (line ? parseInt(line, 10) : null);
    return { made, rows, first: time(track[0]), last: time(track.at(-1)), page };
  } catch {
    throw new Flawed('broken');
  }
}

/** In a browser there are ordinary downloads and uploads. They bring back what the page knows. */
export const browserBackup = (): BackupSource => ({
  held: async () => ({ rows: 0, first: null, last: null, replaced: false }),
  choose: async () => true,
  async write(page) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await toFile(page, Date.now()));
    link.download = `ship-globe-${new Date().toISOString().slice(0, 10)}.backup`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  },
  open: () =>
    new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.onchange = () => fromFile(input.files![0]).then(resolve, reject);
      input.oncancel = () => resolve(null);
      input.click();
    }),
  reopen: () => Promise.reject(new Flawed('lost')),
  restore: async () => {},
});
