import { describe, expect, test } from 'vitest';
import type { LonLat } from '../../src/route/arc';
import type { Ask, Route } from '../../src/route/find';
import { Passage, type Kept } from '../../src/route/passage';
import { Way } from '../../src/route/way';
import type { Point } from '../../src/ship/track';

const SANTOS = { lon: -46.3, lat: -24, name: 'Santos', country: 'Brazil' };
const ACCRA = { lon: 0, lat: 5, name: 'Accra', country: 'Ghana' };
const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');

/** A ship at 0°, 0° and a finder that goes straight, unless told otherwise. */
function open(kept: Partial<Kept> = {}) {
  const settings: Kept = { route: null, avoid: { suez: false, panama: false }, ...kept };
  const asked: Ask[] = [];
  const waiting: ((answer: Route | null | undefined | Error) => void)[] = [];
  const state = { ship: { lon: 0, lat: 0 } as { lon: number; lat: number; course?: number } | null, byHand: false, answer: 'way' as 'way' | 'none' | 'broken', changes: 0 };
  const way = ({ from, to, via = [] }: Ask): Route => {
    const line: LonLat[] = [[from.lon, from.lat], ...via, [to.lon, to.lat]];
    return { line, miles: new Way(line).miles, passes: [], via };
  };
  const finder = {
    find(ask: Ask): Promise<Route | null | undefined> {
      asked.push(ask);
      if (state.byHand) {
        // As the real one: a newer question makes an older one worthless.
        waiting.splice(0).forEach((answer) => answer(undefined));
        return new Promise((ok, no) => waiting.push((a) => (a instanceof Error ? no(a) : ok(a))));
      }
      if (state.answer === 'broken') return Promise.reject(new Error('worker'));
      return Promise.resolve(state.answer === 'none' || finder.closed(ask) ? null : way(ask));
    },
    closed: (_: Ask): boolean => false,
  };
  /** The ports for which the ship was bound, as the logbook hears of them. */
  const ended: string[] = [];
  const passage = new Passage(finder, () => state.ship, settings, (change) => {
    Object.assign(settings, change);
    state.changes++;
  }, (route) => ended.push(`${route.to.name} since ${(route.since - NOW) / HOUR}`));
  return { passage, settings, asked, state, finder, ended, answer: (a?: Route | null | Error) => waiting.shift()!(a === undefined ? way(asked.at(-1)!) : a) };
}

describe('the way to the next port', () => {
  test('is found from where the ship is, and kept', async () => {
    const { passage, settings, asked } = open();
    expect(await passage.sailTo(SANTOS, NOW)).toBe('found');
    expect(asked[0]).toEqual({ from: { lon: 0, lat: 0 }, to: SANTOS, via: [], avoid: { suez: false, panama: false } });
    expect(settings.route).toEqual({ to: SANTOS, since: NOW, via: [], speedKn: null, line: [[0, 0], [-46.3, -24]] });
    expect(passage.line).toEqual(settings.route!.line);
  });

  test('to another port forgets the moved points and the speed of the last route', async () => {
    const { passage, settings } = open();
    await passage.sailTo(SANTOS, NOW);
    await passage.moveTo([[-20, -20]]);
    passage.setSpeed(11);
    expect(settings.route).toMatchObject({ since: NOW, via: [[-20, -20]], speedKn: 11 });
    await passage.sailTo(ACCRA, NOW + HOUR);
    expect(settings.route).toMatchObject({ to: ACCRA, since: NOW + HOUR, via: [], speedKn: null });
  });

  test('stays as it was when there is none, or when looking for one has failed', async () => {
    const { passage, settings, state } = open();
    await passage.sailTo(SANTOS, NOW);
    const before = settings.route;
    state.answer = 'none';
    expect(await passage.sailTo(ACCRA, NOW)).toBe('none');
    expect(await passage.moveTo([[10, 10]])).toBe('none');
    state.answer = 'broken';
    expect(await passage.sailTo(ACCRA, NOW)).toBe('failed');
    expect(settings.route).toBe(before);
    expect(passage.line).toBe(before!.line);
  });

  test('tells the logbook for which port the ship was bound until now', async () => {
    const { passage, ended } = open();
    await passage.sailTo(SANTOS, NOW);
    await passage.moveTo([[-20, -20]]);
    passage.setSpeed(11);
    await passage.avoid({ suez: true });
    expect(ended).toEqual([]);
    await passage.sailTo(ACCRA, NOW + HOUR);
    expect(ended).toEqual(['Santos since 0']);
    passage.remove();
    passage.remove();
    expect(ended).toEqual(['Santos since 0', 'Accra since 1']);
  });

  test('is not looked for while nobody knows where the ship is', async () => {
    const { passage, asked, state } = open();
    state.ship = null;
    expect(await passage.sailTo(SANTOS, NOW)).toBe('lost');
    expect(asked).toEqual([]);
  });

  test('can be removed', async () => {
    const { passage, settings } = open();
    await passage.sailTo(SANTOS, NOW);
    passage.remove();
    expect([settings.route, passage.line]).toEqual([null, null]);
  });
});

describe('a passage to stay out of', () => {
  test('is kept for this route and for the next ones', async () => {
    const { passage, settings, asked } = open();
    expect(await passage.avoid({ suez: true })).toBe('found');
    expect([settings.avoid, asked]).toEqual([{ suez: true, panama: false }, []]);
    await passage.sailTo(SANTOS, NOW);
    await passage.avoid({ panama: true });
    expect(asked.map(({ avoid }) => avoid)).toEqual([{ suez: true, panama: false }, { suez: true, panama: true }]);
    expect(settings.avoid).toEqual({ suez: true, panama: true });
  });

  test('is not kept when the port can only be reached through it', async () => {
    const { passage, settings, state } = open();
    await passage.sailTo(SANTOS, NOW);
    state.answer = 'none';
    expect(await passage.avoid({ suez: true })).toBe('none');
    expect(settings.avoid).toEqual({ suez: false, panama: false });
  });
});

describe('moving the route', () => {
  test('shows the way under the finger, and keeps it when it is let go', async () => {
    const { passage, settings } = open();
    await passage.sailTo(SANTOS, NOW);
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
    await passage.sailTo(SANTOS, NOW);
    await passage.tryOut([[-20, 0]]);
    state.answer = 'none';
    await passage.tryOut([[-45, 0]]);
    expect(passage.line).toEqual([[0, 0], [-20, 0], [-46.3, -24]]);
    expect(await passage.moveTo([[-45, 0]])).toBe('none');
    expect(passage.line).toBe(settings.route!.line);
  });

  test('can be taken back, one step after the other', async () => {
    const { passage, settings } = open();
    await passage.sailTo(SANTOS, NOW);
    expect(passage.canUndo).toBe(false);
    await passage.moveTo([[-20, 0]]);
    await passage.moveTo([[-20, 0], [-30, -10]]);
    await passage.undo();
    expect(settings.route!.via).toEqual([[-20, 0]]);
    await passage.undo();
    expect([settings.route!.via, passage.canUndo]).toEqual([[], false]);
    // Another port is no step to take back.
    await passage.moveTo([[-20, 0]]);
    await passage.sailTo(ACCRA, NOW);
    expect(passage.canUndo).toBe(false);
  });

  test('a second move before the first one is answered keeps both', async () => {
    const { passage, settings, state, answer } = open();
    await passage.sailTo(SANTOS, NOW);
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
    await passage.sailTo(SANTOS, NOW);
    state.byHand = true;
    const late = passage.moveTo([[-20, 0]]);
    passage.remove();
    answer();
    expect(await late).toBe('dropped');
    expect([settings.route, passage.line]).toEqual([null, null]);
  });
});

describe('a ship on its way', () => {
  const on = (line: LonLat[], via: LonLat[]) => ({ route: { to: SANTOS, since: NOW - 100 * HOUR, via, speedKn: 12, line } });

  test('no longer needs the moved points that it has passed', async () => {
    const { passage, settings, asked, state } = open(on([[0, 0], [-10, 0], [-20, 0], [-46.3, -24]], [[-10, 0], [-20, 0]]));
    state.ship = { lon: -14, lat: 0.1 };
    await passage.avoid({ panama: true });
    expect(asked[0]).toMatchObject({ from: state.ship, via: [[-20, 0]] });
    expect(settings.route).toMatchObject({ via: [[-20, 0]], speedKn: 12 });
  });

  const settled = () => new Promise((go) => setTimeout(go, 2));
  /** The ship comes to a place at 12 knots, and the app sees it there. */
  async function seen({ passage, state }: ReturnType<typeof open>, lon: number, lat: number, course = 240) {
    state.ship = { lon, lat, course };
    const point: Point = { time: NOW, lon, lat, speedKn: 12, course };
    const there = passage.keepUp([point], NOW);
    await settled();
    return there;
  }

  test('gets a new route from where it is when that is more than five miles beside the old one', async () => {
    const ship = open(on([[0, 0], [-20, 0], [-46.3, -24]], []));
    await seen(ship, -10, 4 / 60);
    expect(ship.asked).toEqual([]);
    await seen(ship, -10, 6 / 60);
    expect(ship.asked).toEqual([{ from: ship.state.ship, to: SANTOS, via: [], avoid: { suez: false, panama: false } }]);
    expect(ship.settings.route).toEqual({ to: SANTOS, since: NOW - 100 * HOUR, via: [], speedKn: 12, line: [[-10, 0.1], [-46.3, -24]] });
  });

  test('looks for one again after another five miles, not all the time', async () => {
    const ship = open(on([[0, 0], [-20, 0], [-46.3, -24]], []));
    ship.state.answer = 'none';
    await seen(ship, -10, 1);
    await seen(ship, -10.02, 1);
    expect(ship.asked).toHaveLength(1);
    ship.state.answer = 'broken';
    await seen(ship, -10.1, 1);
    expect(ship.asked).toHaveLength(2);
    expect(ship.settings.route!.line[0]).toEqual([0, 0]);
  });

  test('goes on through a moved point that is still ahead', async () => {
    const ship = open(on([[0, 0], [-10, 20], [-46.3, -24]], [[-10, 20]]));
    // Nearer to the port than the moved point is, but on its way to that.
    await seen(ship, -5, 10.4, 333);
    expect(ship.settings.route).toMatchObject({ via: [[-10, 20]], line: [[-5, 10.4], [-10, 20], [-46.3, -24]] });
  });

  test('is not led back to a moved point that it has gone by far beside it', async () => {
    const ship = open(on([[0, 0], [-10, -8], [-20, -10], [-46.3, -24]], [[-10, -8], [-20, -10]]));
    // Four hundred miles north of it, and heading for the port.
    await seen(ship, -9, -2);
    expect(ship.settings.route!.via).toEqual([[-10, -8], [-20, -10]]);
    await seen(ship, -14, -2);
    expect(ship.settings.route).toMatchObject({ via: [[-20, -10]], line: [[-14, -2], [-20, -10], [-46.3, -24]] });
    await seen(ship, -30, -5);
    expect(ship.settings.route).toMatchObject({ via: [], line: [[-30, -5], [-46.3, -24]] });
  });

  test('that is in the Red Sea cannot stay out of it', async () => {
    const ship = open({ ...on([[0, 0], [-46.3, -24]], []), avoid: { suez: true, panama: false } });
    const { finder } = ship;
    finder.closed = (ask) => !!ask.avoid?.suez;
    await seen(ship, -10, 1);
    expect(ship.settings).toMatchObject({ route: { line: [[-10, 1], [-46.3, -24]] }, avoid: { suez: true, panama: false } });
  });

  test('has no route any more once it has arrived', async () => {
    const ship = open(on([[0, 0], [-46.3, -24]], []));
    const moored: Point[] = [0, 1, 2, 3].map((hours) => ({ time: NOW + hours * HOUR, lon: -46.3, lat: -24.1, speedKn: 0, course: null }));
    expect(ship.passage.keepUp(moored.slice(0, 2), NOW + HOUR)).toBeNull();
    expect(ship.settings.route).not.toBeNull();
    expect(ship.passage.keepUp(moored, NOW + 3 * HOUR)).toEqual(SANTOS);
    expect(ship.settings.route).toBeNull();
    expect(ship.passage.keepUp(moored, NOW + 3 * HOUR)).toBeNull();
  });

  test('has none either when it has called there and sailed on, and nobody has looked at the app', async () => {
    const ship = open(on([[0, 0], [-46.3, -24]], []));
    const called: Point[] = [0, 1, 2, 3, 40].map((hours) => ({ time: NOW + hours * HOUR, lon: -46.3 + (hours > 3 ? 8 : 0), lat: -24.1, speedKn: hours > 3 ? 12 : 0, course: null }));
    expect(ship.passage.keepUp(called, NOW + 40 * HOUR)).toEqual(SANTOS);
    expect(ship.settings.route).toBeNull();
  });

  test('asks nothing more once the owner wants something else', async () => {
    const ship = open({ ...on([[0, 0], [-46.3, -24]], []), avoid: { suez: true, panama: false } });
    ship.state.byHand = true;
    await seen(ship, -10, 5);
    const looking = ship.passage.sailTo(ACCRA, NOW);
    await settled();
    expect(ship.asked.map(({ to }) => to)).toEqual([SANTOS, ACCRA]);
    ship.answer();
    expect(await looking).toBe('found');
    expect(ship.settings.route!.to).toEqual(ACCRA);
  });

  test('is looked after again when the owner has dropped a question', async () => {
    const ship = open(on([[0, 0], [-46.3, -24]], []));
    ship.state.byHand = true;
    const looking = ship.passage.sailTo(ACCRA, NOW);
    ship.passage.forget();
    ship.answer();
    expect(await looking).toBe('dropped');
    await seen(ship, -10, 5);
    expect(ship.asked).toHaveLength(2);
  });

  test('is left alone while the owner looks for another port', async () => {
    const ship = open(on([[0, 0], [-46.3, -24]], []));
    ship.state.byHand = true;
    const looking = ship.passage.sailTo(ACCRA, NOW);
    await seen(ship, -10, 5);
    expect(ship.asked).toHaveLength(1);
    ship.answer();
    expect(await looking).toBe('found');
    expect(ship.settings.route!.to).toEqual(ACCRA);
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
