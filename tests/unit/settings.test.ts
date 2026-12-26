import { beforeEach, describe, expect, test, vi } from 'vitest';

describe('the ships the owner has worked on', () => {
  const saved = new Map<string, string>();
  /** The app starts anew, with what the last one saved. */
  const start = async () => {
    vi.resetModules();
    return import('../../src/settings');
  };

  beforeEach(() => {
    saved.clear();
    vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) });
  });

  test('a ship that was left keeps its name and its time, for its logbook', async () => {
    const { choose, joinShip, leaveShip } = await start();
    choose({ ship: 'Example Star' });
    leaveShip(5000, true);
    joinShip('Example Moon', 9000);
    expect((await start()).settings).toMatchObject({ ship: 'Example Moon', joined: 9000, former: [{ ship: 'Example Star', from: 0, until: 5000 }] });
    leaveShip(12_000, false);
    const { settings } = await start();
    expect(settings.ship).toBeNull();
    expect(settings.former).toMatchObject([{ ship: 'Example Star', from: 0, until: 5000 }, { ship: 'Example Moon', from: 9000, until: 12_000 }]);
  });

  test('a new ship starts with a look of its own, and the former one keeps its own', async () => {
    const { settings: first, choose, joinShip, leaveShip } = await start();
    expect(first).toMatchObject({ size: { length: 183, beam: 32 }, paint: 'navy', laden: true });
    choose({ ship: 'Example Star', size: { length: 120, beam: 20 }, paint: 'red', laden: false });
    leaveShip(5000, false);
    joinShip('Example Moon', 9000);
    const { settings } = await start();
    expect(settings).toMatchObject({ size: { length: 183, beam: 32 }, paint: 'navy', laden: true });
    expect(settings.former).toEqual([{ ship: 'Example Star', from: 0, until: 5000, size: { length: 120, beam: 20 }, paint: 'red' }]);
  });

  test('the route goes with the ship, and what to avoid stays', async () => {
    const { settings, choose, leaveShip } = await start();
    expect(settings).toMatchObject({ route: null, avoid: { suez: false, panama: false }, shipTime: null });
    choose({ ship: 'Example Star', route: { to: { lon: 0, lat: 5, name: 'Accra', country: 'Ghana' }, since: 5, via: [], speedKn: null, line: [[0, 0], [0, 5]] }, avoid: { suez: true, panama: false }, shipTime: 60 });
    expect((await start()).settings.route!.to.name).toBe('Accra');
    leaveShip(5000, false);
    expect((await start()).settings).toMatchObject({ route: null, avoid: { suez: true, panama: false } });
  });

  test('who starts the app at home has left no ship', async () => {
    const { settings, leaveShip } = await start();
    leaveShip(5000, false);
    expect(settings).toMatchObject({ ship: null, former: [] });
  });

  test('remembers whether the recorder was on, for the next ship', async () => {
    const { settings, choose, leaveShip } = await start();
    expect(settings.record).toBe(false);
    choose({ ship: 'Example Star' });
    leaveShip(5000, true);
    expect((await start()).settings.record).toBe(true);
    leaveShip(6000, false);
    expect((await start()).settings.record).toBe(false);
  });
});
