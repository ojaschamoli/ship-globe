import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb';
import { describe, expect, test, vi } from 'vitest';
import { Pieces } from '../../src/weather/pieces';
import { DiskVault, MemoryVault, type Vault } from '../../src/weather/vault';

// Every browser has this one; Node has not.
vi.stubGlobal('IDBKeyRange', IDBKeyRange);

const bytes = (...values: number[]) => Uint8Array.from(values);

describe('the known parts of a file', () => {
  test('part of a kept range is found, also when it lies over two', () => {
    const pieces = new Pieces();
    pieces.add(10, bytes(10, 11, 12, 13));
    pieces.add(14, bytes(14, 15));
    expect([...pieces.read(11, 13)!]).toEqual([11, 12]);
    expect([...pieces.read(12, 16)!]).toEqual([12, 13, 14, 15]);
    expect(pieces.read(12, 17)).toBeNull();
    expect(pieces.read(9, 11)).toBeNull();
  });

  test('tells what is missing', () => {
    const pieces = new Pieces();
    pieces.add(10, bytes(10, 11, 12, 13));
    pieces.add(20, bytes(20, 21));
    expect(pieces.missing(0, 30)).toEqual([[0, 10], [14, 20], [22, 30]]);
    expect(pieces.missing(11, 13)).toEqual([]);
    expect(pieces.missing(12, 21)).toEqual([[14, 20]]);
  });

  test('keeps nothing twice when a larger range comes over a smaller one', () => {
    const pieces = new Pieces();
    pieces.add(12, bytes(12, 13));
    const news = pieces.add(10, bytes(10, 11, 12, 13, 14));
    expect(news.map((p) => [p.from, p.bytes.length])).toEqual([[10, 2], [14, 1]]);
    expect(pieces.size).toBe(5);
    expect([...pieces.read(10, 15)!]).toEqual([10, 11, 12, 13, 14]);
  });
});

describe.each<[string, (room?: number) => Vault]>([
  ['in memory', (room) => new MemoryVault(room)],
  ['on the disk', (room) => new DiskVault(new IDBFactory(), room)],
])('the store %s', (_, open) => {
  const file = async (vault: Vault, path: string) => {
    const kept = await vault.file(path);
    return kept && { size: kept.size, tag: kept.tag, pieces: kept.pieces.map((p) => [p.from, ...p.bytes]) };
  };

  test('gives back the parts of a file in order', async () => {
    const vault = open();
    expect(await vault.file('a')).toBeNull();
    await vault.add('a', { size: 100, tag: 't' }, [{ from: 50, bytes: bytes(5, 6) }], false);
    await vault.add('a', { size: 100, tag: 't' }, [{ from: 8, bytes: bytes(1, 2, 3) }], false);
    expect(await file(vault, 'a')).toEqual({ size: 100, tag: 't', pieces: [[8, 1, 2, 3], [50, 5, 6]] });
  });

  test('forgets one file and leaves the others alone, also those whose name begins the same', async () => {
    const vault = open();
    for (const path of ['m/1', 'm/10', 'm/2']) await vault.add(path, { size: 9, tag: '' }, [{ from: 0, bytes: bytes(7) }], false);
    await vault.forget(['m/1']);
    expect(await vault.file('m/1')).toBeNull();
    expect(await vault.file('m/10')).not.toBeNull();
    expect(await vault.file('m/2')).not.toBeNull();
  });

  test('makes room by dropping what was seen longest ago, never what was saved', async () => {
    const vault = open(10);
    const four = () => [{ from: 0, bytes: bytes(1, 2, 3, 4) }];
    await vault.add('saved', { size: 9, tag: '' }, four(), true);
    await vault.add('old', { size: 9, tag: '' }, four(), false);
    await vault.add('newer', { size: 9, tag: '' }, four(), false);
    await vault.add('newest', { size: 9, tag: '' }, four(), false);
    expect(await vault.file('old')).toBeNull();
    expect(await vault.file('newer')).not.toBeNull();
    expect(await vault.file('newest')).not.toBeNull();
    expect(await vault.file('saved')).not.toBeNull();
  });

  test('a new save takes the place of the one before', async () => {
    const vault = open();
    const one = [{ from: 0, bytes: bytes(1) }];
    await vault.add('first', { size: 9, tag: '' }, one, true);
    await vault.add('both', { size: 9, tag: '' }, one, true);
    await vault.add('viewed', { size: 9, tag: '' }, one, false);
    // Seen before and now part of the save: nothing new to write, only a promise to keep it.
    await vault.add('seen', { size: 9, tag: '' }, one, false);
    await vault.add('seen', { size: 9, tag: '' }, [], true);
    await vault.keep(['both', 'seen']);
    expect(await vault.file('first')).toBeNull();
    for (const path of ['both', 'viewed', 'seen']) expect(await vault.file(path)).not.toBeNull();
    expect((await vault.files()).filter((f) => f.saved).map((f) => f.path).sort()).toEqual(['both', 'seen']);
  });

  test('notes are kept, and sums are added up', async () => {
    const vault = open();
    expect(await vault.note('last')).toBeUndefined();
    await vault.setNote('last', { at: 5, box: [1, 2] });
    expect(await vault.note('last')).toEqual({ at: 5, box: [1, 2] });
    expect(await vault.addUp('used', 5)).toBe(5);
    expect((await Promise.all([vault.addUp('used', 10), vault.addUp('used', 100)])).at(-1)).toBe(115);
  });
});

describe('the store on the disk', () => {
  test('survives a restart of the app, and still knows what to drop first', async () => {
    const factory = new IDBFactory();
    const four = [{ from: 0, bytes: bytes(1, 2, 3, 4) }];
    const before = new DiskVault(factory, 10);
    await before.add('old', { size: 9, tag: '' }, four, false);
    await before.add('newer', { size: 9, tag: '' }, four, false);
    const after = new DiskVault(factory, 10);
    await after.add('newest', { size: 9, tag: '' }, four, false);
    expect(await after.file('old')).toBeNull();
    expect(await after.file('newer')).not.toBeNull();
  });

  test('writes a small part of a large download without the rest of it', async () => {
    const vault = new DiskVault(new IDBFactory());
    await vault.add('a', { size: 9000, tag: '' }, [{ from: 3, bytes: new Uint8Array(9000).subarray(3, 5) }], false);
    expect((await vault.file('a'))!.pieces[0].bytes.buffer.byteLength).toBe(2);
  });

  test('a file that changed on the server starts again', async () => {
    const vault = new DiskVault(new IDBFactory());
    await vault.add('a', { size: 9, tag: 'one' }, [{ from: 0, bytes: bytes(1) }], false);
    await vault.add('a', { size: 8, tag: 'two' }, [{ from: 4, bytes: bytes(2) }], false);
    expect(await vault.file('a')).toMatchObject({ size: 8, tag: 'two', pieces: [{ from: 4 }] });
  });
});

describe('a phone that is full', () => {
  test('the weather is still read, only not kept', async () => {
    const factory = new IDBFactory();
    const vault = new DiskVault(factory);
    await vault.add('a', { size: 9, tag: '' }, [{ from: 0, bytes: bytes(1) }], false);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('no room', 'QuotaExceededError');
    });
    expect(await vault.add('b', { size: 9, tag: '' }, [{ from: 0, bytes: bytes(1) }], true)).toBe(false);
    put.mockRestore();
    expect(await vault.file('b')).toBeNull();
    expect(await vault.add('b', { size: 9, tag: '' }, [{ from: 0, bytes: bytes(1) }], true)).toBe(true);
  });

  test('a store that cannot be opened at all is an empty one', async () => {
    const broken = { open: () => { throw new Error('no storage here'); } } as unknown as IDBFactory;
    const vault = new DiskVault(broken);
    expect(await vault.file('a')).toBeNull();
    expect(await vault.add('a', { size: 9, tag: '' }, [{ from: 0, bytes: bytes(1) }], true)).toBe(false);
    expect(await vault.note('last')).toBeUndefined();
    expect(await vault.addUp('used', 5)).toBe(5);
    await vault.setNote('last', 1);
    await vault.forget(['a']);
    await vault.keep([]);
  });
});
