import { describe, expect, test } from 'vitest';
import type { LonLat } from '../../src/route/arc';
import type { Ask, Route } from '../../src/route/find';
import { Passage, type Kept } from '../../src/route/passage';

const SANTOS = { lon: -46.3, lat: -24, name: 'Santos', country: 'Brazil' };
const ACCRA = { lon: 0, lat: 5, name: 'Accra', country: 'Ghana' };

/** A ship at 0°, 0° and a finder that goes straight, unless told otherwise. */
function open(kept: Partial<Kept> = {}) {
  const settings: Kept = { route: null, avoid: { suez: false, panama: false }, ...kept };
  const asked: Ask[] = [];
  const waiting: ((answer: Route | null | undefined | Error) => void)[] = [];
  const state = { ship: { lon: 0, lat: 0 } as { lon: number; lat: number } | null, byHand: false, answer: 'way' as 'way' | 'none' | 'broken', changes: 0 };
  const way = ({ from, to, via = [] }: Ask): Route => ({ line: [[from.lon, from.lat], ...via, [to.lon, to.lat]], miles: 100, passes: [], via });
  const finder = {
    find(ask: Ask): Promise<Route | null | undefined> {
      asked.push(ask);
      if (state.byHand) {
        // As the real one: a newer question makes an older one worthless.
        waiting.splice(0).forEach((answer) => answer(undefined));
        return new Promise((ok, no) => waiting.push((a) => (a instanceof Error ? no(a) : ok(a))));
      }
      if (state.answer === 'broken') return Promise.reject(new Error('worker'));
      return Promise.resolve(state.answer === 'none' ? null : way(ask));
    },
  };
  const passage = new Passage(finder, () => state.ship, settings, (change) => {
    Object.assign(settings, change);
    state.changes++;
  });
  return { passage, settings, asked, state, answer: (a?: Route | null | Error) => waiting.shift()!(a === undefined ? way(asked.at(-1)!) : a) };
}

describe('the way to the next port', () => {
  test('is found from where the ship is, and kept', async () => {
    const { passage, settings, asked } = open();
    expect(await passage.sailTo(SANTOS)).toBe('found');
    expect(asked[0]).toEqual({ from: { lon: 0, lat: 0 }, to: SANTOS, via: [], avoid: { suez: false, panama: false } });
    expect(settings.route).toEqual({ to: SANTOS, via: [], speedKn: null, line: [[0, 0], [-46.3, -24]] });
    expect(passage.line).toEqual(settings.route!.line);
  });

  test('to another port forgets the moved points and the speed of the last route', async () => {
    const { passage, settings } = open();
    await passage.sailTo(SANTOS);
    await passage.moveTo([[-20, -20]]);
    passage.setSpeed(11);
    expect(settings.route).toMatchObject({ via: [[-20, -20]], speedKn: 11 });
    await passage.sailTo(ACCRA);
    expect(settings.route).toMatchObject({ to: ACCRA, via: [], speedKn: null });
  });

  test('stays as it was when there is none, or when looking for one has failed', async () => {
    const { passage, settings, state } = open();
    await passage.sailTo(SANTOS);
    const before = settings.route;
    state.answer = 'none';
    expect(await passage.sailTo(ACCRA)).toBe('none');
    expect(await passage.moveTo([[10, 10]])).toBe('none');
    state.answer = 'broken';
    expect(await passage.sailTo(ACCRA)).toBe('failed');
    expect(settings.route).toBe(before);
    expect(passage.line).toBe(before!.line);
  });

  test('is not looked for while nobody knows where the ship is', async () => {
    const { passage, asked, state } = open();
    state.ship = null;
    expect(await passage.sailTo(SANTOS)).toBe('lost');
    expect(asked).toEqual([]);
  });

  test('can be removed', async () => {
    const { passage, settings } = open();
    await passage.sailTo(SANTOS);
    passage.remove();
    expect([settings.route, passage.line]).toEqual([null, null]);
  });
});

describe('a passage to stay out of', () => {
  test('is kept for this route and for the next ones', async () => {
    const { passage, settings, asked } = open();
    expect(await passage.avoid({ suez: true })).toBe('found');
    expect([settings.avoid, asked]).toEqual([{ suez: true, panama: false }, []]);
    await passage.sailTo(SANTOS);
    await passage.avoid({ panama: true });
    expect(asked.map(({ avoid }) => avoid)).toEqual([{ suez: true, panama: false }, { suez: true, panama: true }]);
    expect(settings.avoid).toEqual({ suez: true, panama: true });
  });

  test('is not kept when the port can only be reached through it', async () => {
    const { passage, settings, state } = open();
    await passage.sailTo(SANTOS);
    state.answer = 'none';
    expect(await passage.avoid({ suez: true })).toBe('none');
    expect(settings.avoid).toEqual({ suez: false, panama: false });
  });
});

describe('moving the route', () => {
  test('shows the way under the finger, and keeps it when it is let go', async () => {
    const { passage, settings } = open();
    await passage.sailTo(SANTOS);
    const before = settings.route;
    await passage.tryOut([[-20, 0]]);
    expect(passage.line).toEqual([[0, 0], [-20, 0], [-46.3, -24]]);
    expect(settings.route).toBe(before);
    expect(await passage.moveTo([[-20, 1]])).toBe('found');
    expect(settings.route!.via).toEqual([[-20, 1]]);
    expect(passage.line).toBe(settings.route!.line);
  });

  test('a finger over land changes nothing', async () => {
    const { passage, settings, state } = open();
    await passage.sailTo(SANTOS);
    await passage.tryOut([[-20, 0]]);
    state.answer = 'none';
    await passage.tryOut([[-45, 0]]);
    expect(passage.line).toEqual([[0, 0], [-20, 0], [-46.3, -24]]);
    expect(await passage.moveTo([[-45, 0]])).toBe('none');
    expect(passage.line).toBe(settings.route!.line);
  });

  test('can be taken back, one step after the other', async () => {
    const { passage, settings } = open();
    await passage.sailTo(SANTOS);
    expect(passage.canUndo).toBe(false);
    await passage.moveTo([[-20, 0]]);
    await passage.moveTo([[-20, 0], [-30, -10]]);
    await passage.undo();
    expect(settings.route!.via).toEqual([[-20, 0]]);
    await passage.undo();
    expect([settings.route!.via, passage.canUndo]).toEqual([[], false]);
    // Another port is no step to take back.
    await passage.moveTo([[-20, 0]]);
    await passage.sailTo(ACCRA);
    expect(passage.canUndo).toBe(false);
  });

  test('a second move before the first one is answered keeps both', async () => {
    const { passage, settings, state, answer } = open();
    await passage.sailTo(SANTOS);
    state.byHand = true;
    const first = passage.moveTo([[-20, 0]]);
    const second = passage.moveTo([[-20, 0], [-30, -10]]);
    answer();
    expect([await first, await second]).toEqual(['dropped', 'found']);
    expect(settings.route!.via).toEqual([[-20, 0], [-30, -10]]);
    state.byHand = false;
    await passage.undo();
    expect(settings.route!.via).toEqual([]);
  });

  test('an answer that comes after the route was removed does not bring it back', async () => {
    const { passage, settings, state, answer } = open();
    await passage.sailTo(SANTOS);
    state.byHand = true;
    const late = passage.moveTo([[-20, 0]]);
    passage.remove();
    answer();
    expect(await late).toBe('dropped');
    expect([settings.route, passage.line]).toEqual([null, null]);
  });
});

describe('a ship on its way', () => {
  const on = (line: LonLat[], via: LonLat[]) => ({ route: { to: SANTOS, via, speedKn: 12, line } });

  test('no longer needs the moved points that it has passed', async () => {
    const { passage, settings, asked, state } = open(on([[0, 0], [-10, 0], [-20, 0], [-46.3, -24]], [[-10, 0], [-20, 0]]));
    state.ship = { lon: -14, lat: 0.1 };
    await passage.avoid({ panama: true });
    expect(asked[0]).toMatchObject({ from: state.ship, via: [[-20, 0]] });
    expect(settings.route).toMatchObject({ via: [[-20, 0]], speedKn: 12 });
  });

  test('offers only those ahead for moving', () => {
    const { passage, state } = open(on([[0, 0], [-10, 0], [-20, 0], [-46.3, -24]], [[-10, 0], [-20, 0]]));
    expect(passage.via).toEqual([[-10, 0], [-20, 0]]);
    state.ship = { lon: -14, lat: 0.1 };
    expect(passage.via).toEqual([[-20, 0]]);
    state.ship = { lon: -21, lat: -1 };
    expect(passage.via).toEqual([]);
  });
});
