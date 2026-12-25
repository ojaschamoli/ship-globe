import { describe, expect, test } from 'vitest';
import type { Saving } from '../../src/native/saver';
import { Keeper } from '../../src/weather/keeper';
import { monthNote } from '../../src/weather/meter';
import type { Order, Outcome } from '../../src/weather/save';
import type { Saved } from '../../src/weather/source';
import { MemoryVault } from '../../src/weather/vault';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-24T19:06:00Z');
const SHIP = { lon: 65.2, lat: 18.7, speedKn: 12, course: 284 };
const saved = (at: number): Saved => ({ at, bytes: 24e6, complete: true, until: at + 167 * HOUR, restUntil: at + 160 * HOUR, box: { west: 36, south: -2, east: 84, north: 46 } });

async function open(start: { saved?: Saved; saving?: Saving; wifi?: boolean; ship?: typeof SHIP | null } = {}) {
  const phone = { wifi: start.wifi ?? true, saving: start.saving ?? ('normal' as Saving), ship: start.ship === undefined ? SHIP : start.ship, now: NOW };
  const vault = new MemoryVault();
  if (start.saved) await vault.setNote('saved', start.saved);
  const orders: Order[] = [];
  let answer: { tell: (share: number) => void; done: (saved: Outcome | null) => void; failed: (error: Error) => void };
  const weather = {
    save: (order: Order, { tell }: { tell: (share: number) => void }) => {
      orders.push(order);
      return new Promise<Outcome | null>((done, failed) => (answer = { tell, done, failed }));
    },
  };
  const keeper = new Keeper(weather, vault, async () => phone.wifi, { saving: () => phone.saving, ship: () => phone.ship, now: () => phone.now });
  /** Lets everything happen that is due now. */
  const settle = () => new Promise((go) => setTimeout(go, 2));
  return { keeper, vault, orders, phone, settle, answer: () => answer };
}

describe('keeping a forecast on the device', () => {
  test('saves by itself when it is due, and shows how far it is', async () => {
    const { keeper, vault, orders, answer, settle } = await open();
    void keeper.look();
    await settle();
    expect(orders).toEqual([{ ship: SHIP, level: 'normal' }]);
    expect(keeper).toMatchObject({ share: 0, saved: undefined });
    answer().tell(0.43);
    expect(keeper.share).toBe(0.43);
    await vault.setNote('saved', saved(NOW));
    await vault.addUp(monthNote(NOW), 25e6);
    answer().done(saved(NOW));
    await settle();
    expect(keeper).toMatchObject({ share: null, trouble: null, saved: saved(NOW), used: 25e6 });
  });

  test('not while the last one is good, and not before the ship has a position', async () => {
    const good = await open({ saved: saved(NOW - 9 * HOUR) });
    await good.keeper.look();
    expect(good.keeper.saved).toEqual(saved(NOW - 9 * HOUR));
    const nowhere = await open({ ship: null });
    await nowhere.keeper.look();
    expect([...good.orders, ...nowhere.orders]).toEqual([]);
  });

  test('not over a SIM card, and not when the owner wants to press Save', async () => {
    const sim = await open({ wifi: false });
    await sim.keeper.look();
    const asked = await open({ saving: 'asked' });
    await asked.keeper.look();
    expect([...sim.orders, ...asked.orders]).toEqual([]);
    expect([sim.keeper.trouble, asked.keeper.trouble]).toEqual([null, null]);
  });

  test('only one at a time', async () => {
    const { keeper, orders, settle } = await open();
    void keeper.look();
    void keeper.look();
    await settle();
    void keeper.save();
    await settle();
    expect(orders).toHaveLength(1);
  });

  test('Save now saves also when the last one is good, as much as was last chosen', async () => {
    const { keeper, orders, settle } = await open({ saved: saved(NOW - HOUR), saving: 'low' });
    void keeper.save();
    await settle();
    expect(orders).toEqual([{ ship: SHIP, level: 'low', again: true }]);
    const asked = await open({ saving: 'asked' });
    void asked.keeper.save();
    await settle();
    expect(asked.orders[0].level).toBe('normal');
  });

  test('Save now says what is in the way', async () => {
    const sim = await open({ wifi: false });
    await sim.keeper.save();
    expect(sim.keeper.trouble).toBe('no wifi');
    const nowhere = await open({ ship: null });
    await nowhere.keeper.save();
    expect(nowhere.keeper.trouble).toBe('no position');
    expect([...sim.orders, ...nowhere.orders]).toEqual([]);
    sim.phone.wifi = true;
    void sim.keeper.save();
    await sim.settle();
    expect(sim.keeper.trouble).toBeNull();
  });

  test('a save that was cut off says so, and a crash is one too', async () => {
    const { keeper, answer, settle } = await open();
    void keeper.look();
    await settle();
    answer().done({ ...saved(NOW), complete: false });
    await settle();
    expect(keeper).toMatchObject({ share: null, trouble: 'cut off', saved: undefined });
    void keeper.save();
    await settle();
    expect(keeper.trouble).toBeNull();
    answer().failed(new Error('out of memory'));
    await settle();
    expect(keeper).toMatchObject({ share: null, trouble: 'cut off' });
    void keeper.look();
    await settle();
    expect(keeper).toMatchObject({ share: 0, trouble: null });
  });

  test('sees what was saved while the app was closed', async () => {
    const { keeper, vault, orders, phone } = await open({ saved: saved(NOW - 9 * HOUR) });
    await keeper.look();
    await vault.setNote('saved', saved(NOW + 3 * HOUR));
    phone.now += 3 * HOUR;
    await keeper.look();
    expect(keeper.saved?.at).toBe(NOW + 3 * HOUR);
    expect(orders).toEqual([]);
  });
});
