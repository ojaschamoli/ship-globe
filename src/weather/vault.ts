import type { Piece } from './pieces';

/** Which file on the server: its size, and a tag that changes when the file does. */
export interface FileId {
  size: number;
  tag: string;
}

export interface Kept extends FileId {
  pieces: Piece[];
}

/**
 * What was read of the forecast files, kept on the device. Nothing here ever fails:
 * without room or without a store the weather is still read, only not kept.
 */
export interface Vault {
  /** All that is kept of a file. */
  file(path: string): Promise<Kept | null>;
  /**
   * Keeps parts of a file. False if that did not work.
   * @param saved belongs to a save, so it is not dropped to make room
   */
  add(path: string, id: FileId, pieces: Piece[], saved: boolean): Promise<boolean>;
  /** From now on these files are the save. Those of the save before are dropped. */
  keep(paths: string[]): Promise<void>;
  /** Every file of which something is kept. */
  files(): Promise<{ path: string; saved: boolean }[]>;
  forget(paths: string[]): Promise<void>;
  note<T>(name: string): Promise<T | undefined>;
  setNote(name: string, value: unknown): Promise<void>;
  /** Adds to a number and gives the new one, right also when two pages do it at once. */
  addUp(name: string, by: number): Promise<number>;
}

/** Room for weather that was only looked at, in bytes. Ten days of wind for the whole planet take 50 MB. */
const ROOM = 150_000_000;

interface Entry extends FileId {
  path: string;
  bytes: number;
  saved: boolean;
  /** When something was last added. */
  at: number;
}

const sizeOf = (pieces: Piece[]): number => pieces.reduce((sum, p) => sum + p.bytes.length, 0);

/** The files that were only looked at and have to go, the oldest first, until the rest fits. */
function tooMany(entries: Entry[], room: number): string[] {
  const seen = entries.filter((e) => !e.saved).sort((a, b) => b.at - a.at);
  let sum = 0;
  return seen.filter((e) => (sum += e.bytes) > room).map((e) => e.path);
}

/** The files of the save before that are not in the new one. */
function replaced(files: { path: string; saved: boolean }[], kept: string[]): string[] {
  const wanted = new Set(kept);
  return files.filter((f) => f.saved && !wanted.has(f.path)).map((f) => f.path);
}

let latest = 0;
/** The time, never the same twice. */
const now = (): number => (latest = Math.max(latest + 1, Date.now()));

/** For tests, and for a page that may not keep anything. */
export class MemoryVault implements Vault {
  private readonly entries = new Map<string, Entry & { pieces: Piece[] }>();
  private readonly notes = new Map<string, unknown>();

  constructor(private readonly room = ROOM) {}

  async file(path: string): Promise<Kept | null> {
    const entry = this.entries.get(path);
    return entry ? { size: entry.size, tag: entry.tag, pieces: [...entry.pieces] } : null;
  }

  async add(path: string, { size, tag }: FileId, pieces: Piece[], saved: boolean): Promise<boolean> {
    const had = this.entries.get(path);
    const same = had && had.tag === tag && had.size === size ? had.pieces : [];
    const all = [...same, ...pieces].sort((a, b) => a.from - b.from);
    this.entries.set(path, { path, size, tag, bytes: sizeOf(all), saved: saved || !!had?.saved, at: now(), pieces: all });
    await this.forget(tooMany([...this.entries.values()], this.room));
    return true;
  }

  async keep(paths: string[]): Promise<void> {
    await this.forget(replaced(await this.files(), paths));
  }

  async files(): Promise<{ path: string; saved: boolean }[]> {
    return [...this.entries.values()].map(({ path, saved }) => ({ path, saved }));
  }

  async forget(paths: string[]): Promise<void> {
    for (const path of paths) this.entries.delete(path);
  }

  async note<T>(name: string): Promise<T | undefined> {
    return structuredClone(this.notes.get(name)) as T | undefined;
  }

  async setNote(name: string, value: unknown): Promise<void> {
    this.notes.set(name, structuredClone(value));
  }

  async addUp(name: string, by: number): Promise<number> {
    const sum = ((this.notes.get(name) as number) ?? 0) + by;
    this.notes.set(name, sum);
    return sum;
  }
}

const answer = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((yes, no) => {
    request.onsuccess = () => yes(request.result);
    request.onerror = () => no(request.error);
  });

const finished = (work: IDBTransaction): Promise<void> =>
  new Promise((yes, no) => {
    work.oncomplete = () => yes();
    work.onabort = work.onerror = () => no(work.error);
  });

/** All parts of one file. Lists sort after numbers, so an empty list is behind every place in the file. */
const partsOf = (path: string): IDBKeyRange => IDBKeyRange.bound([path], [path, []]);

/** Keeps everything in the browser's own store, IndexedDB. */
export class DiskVault implements Vault {
  private db?: Promise<IDBDatabase | null>;

  constructor(
    private readonly factory: IDBFactory,
    private readonly room = ROOM,
  ) {}

  private async open(): Promise<IDBDatabase | null> {
    this.db ??= (async () => {
      try {
        const request = this.factory.open('weather', 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore('parts');
          request.result.createObjectStore('files', { keyPath: 'path' });
          request.result.createObjectStore('notes');
        };
        return await answer(request);
      } catch {
        return null;
      }
    })();
    return this.db;
  }

  /** Does some work on the store. Without a store, or if it fails, the answer is the one given. */
  private async work<T>(mode: IDBTransactionMode, otherwise: T, work: (stores: (name: 'parts' | 'files' | 'notes') => IDBObjectStore) => Promise<T>): Promise<T> {
    const db = await this.open();
    if (!db) return otherwise;
    try {
      const tx = db.transaction(['parts', 'files', 'notes'], mode);
      const end = finished(tx);
      // Heard below, also when the work itself fails first.
      end.catch(() => {});
      try {
        const result = await work((name) => tx.objectStore(name));
        await end;
        return result;
      } catch (error) {
        try {
          tx.abort();
        } catch {
          /* it has ended by itself */
        }
        throw error;
      }
    } catch {
      return otherwise;
    }
  }

  file(path: string): Promise<Kept | null> {
    return this.work<Kept | null>('readonly', null, async (store) => {
      const [entry, keys, parts] = await Promise.all([
        answer<Entry | undefined>(store('files').get(path)),
        answer(store('parts').getAllKeys(partsOf(path))),
        answer<Uint8Array[]>(store('parts').getAll(partsOf(path))),
      ]);
      if (!entry) return null;
      return { size: entry.size, tag: entry.tag, pieces: parts.map((bytes, i) => ({ from: (keys[i] as [string, number])[1], bytes })) };
    });
  }

  async add(path: string, id: FileId, pieces: Piece[], saved: boolean): Promise<boolean> {
    if (await this.write(path, id, pieces, saved)) return true;
    // Perhaps the phone is full: let go of what was only looked at, and try once more.
    await this.forget(tooMany(await this.entries(), 0));
    return this.write(path, id, pieces, saved);
  }

  private async write(path: string, { size, tag }: FileId, pieces: Piece[], saved: boolean): Promise<boolean> {
    const extra = await this.work<string[] | null>('readwrite', null, async (store) => {
      const had = await answer<Entry | undefined>(store('files').get(path));
      const same = had?.tag === tag && had.size === size;
      if (had && !same) store('parts').delete(partsOf(path));
      // A part of a large download would drag all of it along, so it is copied out.
      for (const { from, bytes } of pieces) store('parts').put(bytes.length === bytes.buffer.byteLength ? bytes : bytes.slice(), [path, from]);
      const entry: Entry = { path, size, tag, bytes: (same ? had.bytes : 0) + sizeOf(pieces), saved: saved || !!had?.saved, at: now() };
      store('files').put(entry);
      return tooMany(await answer<Entry[]>(store('files').getAll()), this.room);
    });
    if (extra?.length) await this.forget(extra);
    return extra !== null;
  }

  private entries(): Promise<Entry[]> {
    return this.work<Entry[]>('readonly', [], (store) => answer(store('files').getAll()));
  }

  async keep(paths: string[]): Promise<void> {
    await this.forget(replaced(await this.files(), paths));
  }

  async files(): Promise<{ path: string; saved: boolean }[]> {
    return (await this.entries()).map(({ path, saved }) => ({ path, saved }));
  }

  forget(paths: string[]): Promise<void> {
    return this.work('readwrite', undefined, async (store) => {
      for (const path of paths) {
        store('parts').delete(partsOf(path));
        store('files').delete(path);
      }
    });
  }

  note<T>(name: string): Promise<T | undefined> {
    return this.work<T | undefined>('readonly', undefined, (store) => answer(store('notes').get(name)));
  }

  setNote(name: string, value: unknown): Promise<void> {
    return this.work('readwrite', undefined, async (store) => {
      store('notes').put(value, name);
    });
  }

  addUp(name: string, by: number): Promise<number> {
    return this.work('readwrite', by, async (store) => {
      const sum = ((await answer<number | undefined>(store('notes').get(name))) ?? 0) + by;
      store('notes').put(sum, name);
      return sum;
    });
  }
}
