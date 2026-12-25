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
    expect(settings.former).toEqual([{ ship: 'Example Star', from: 0, until: 5000 }, { ship: 'Example Moon', from: 9000, until: 12_000 }]);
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
