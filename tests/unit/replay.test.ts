import { describe, expect, it } from 'vitest';
import { Replay } from '../../src/log/replay';
import { voyagesIn, type Voyage } from '../../src/log/voyages';
import type { Point } from '../../src/ship/track';
import { HOUR, portsAt, T0, Trip } from './trip';

const DAY = 24 * HOUR;
const EAST = 90;
const near = portsAt({ Westport: [-30, 20], Eastport: [-24, 20] });

/** Half a day in Westport. */
const westport = (): Trip => new Trip(-30, 20).lie(12);

/** The last voyage of a trip, with what the owner says about it. */
function replayed({ points }: Trip, change: Partial<Voyage> = {}): { film: Replay; voyage: Voyage } {
  const voyage = { ...voyagesIn(points, near).at(-1)!, ...change };
  const [first, last] = voyage.span;
  return { voyage, film: Replay.of(points.filter(({ time }) => time >= first && time <= last), voyage)! };
}

/** The whole replay in steps. */
const steps = (film: Replay, count = 400): ReturnType<Replay['at']>[] => Array.from({ length: count + 1 }, (_, i) => film.at(i / count));
/** The part of the replay that passes between two times. */
const shareOf = (film: Replay, from: number, until: number): number => steps(film, 2000).filter(({ ms }) => ms > from && ms < until).length / 2000;

describe('the time that a replay takes', () => {
  it('is 15 to 40 seconds for a voyage of any length', () => {
    const lengths = [1, 24, 5 * 24, 12 * 24, 20 * 24, 70 * 24].map((hours) => replayed(new Trip(-170, -30).sail(EAST, 12, hours)).film.seconds);
    expect(lengths[0]).toBeGreaterThanOrEqual(15);
    expect(lengths[0]).toBeLessThan(16);
    expect(lengths[4]).toBeCloseTo(40, 0);
    expect(lengths[5]).toBe(40);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
  });

  it('passes evenly while the ship sails', () => {
    const { film, voyage } = replayed(westport().sail(EAST, 12, 100));
    const middle = film.at(0.5);
    expect((middle.ms - voyage.departed) / HOUR).toBeCloseTo(50, 0);
    expect(middle.miles).toBeCloseTo(600, -1);
    expect(middle.speedKn).toBeCloseTo(12, 1);
    expect(middle.ship.course).toBeCloseTo(EAST, 0);
  });

  it('hardly passes in days at anchor', () => {
    const trip = westport().sail(EAST, 12, 100);
    const stopped = trip.now;
    trip.lie(9 * 24, 0.4);
    const sailed = trip.now;
    const { film } = replayed(trip.sail(EAST, 12, 100));
    expect(shareOf(film, stopped + HOUR, sailed - HOUR)).toBeLessThan(0.05);
    expect(film.at(0.2).miles).toBeCloseTo(480, -2);
    const resting = steps(film).filter(({ ms }) => ms > stopped + 5 * HOUR && ms < sailed - 5 * HOUR);
    expect(resting.length).toBeGreaterThan(3);
    // The ship swings around its anchor for days. In a second, that would look like a spinning top.
    for (const { speedKn, ship } of resting) expect([speedKn, Math.round(ship.course!)]).toEqual([0, EAST]);
  });

  it('never goes back', () => {
    const { film } = replayed(westport().sail(EAST, 12, 30).lie(40, 0.3).sail(EAST, 12, 5).unseen(30, EAST, 11).sail(EAST, 12, 20));
    const all = steps(film);
    for (let i = 1; i < all.length; i++) {
      expect(all[i].ms).toBeGreaterThan(all[i - 1].ms);
      expect(all[i].miles).toBeGreaterThanOrEqual(all[i - 1].miles);
    }
  });
});

describe('a replay', () => {
  it('goes from port to port, with the miles of the logbook', () => {
    const { film, voyage } = replayed(westport().to(-24, 20, 12).lie(12));
    const [first, last] = [film.at(0), film.at(1)];
    expect(first).toMatchObject({ ms: voyage.departed, miles: 0 });
    expect([first.ship.lon, first.ship.lat]).toEqual([expect.closeTo(-30, 1), expect.closeTo(20, 1)]);
    expect(first.ship.course).toBeCloseTo(EAST, 0);
    expect(last.ms).toBe(voyage.arrived);
    expect(last.miles).toBeCloseTo(voyage.miles, 6);
    expect([last.ship.lon, last.ship.lat]).toEqual([expect.closeTo(-24, 1), expect.closeTo(20, 1)]);
  });

  it('ends at the newest position while the ship is under way', () => {
    const trip = westport().sail(EAST, 12, 30);
    const { film, voyage } = replayed(trip);
    expect(voyage.arrived).toBeNull();
    expect(film.at(1)).toMatchObject({ ms: trip.now, miles: expect.closeTo(voyage.miles, 6) });
  });

  it('goes across 180 degrees the short way', () => {
    for (const course of [EAST, 270]) {
      const { film, voyage } = replayed(new Trip(course === EAST ? 176 : -176, 10).lie(5).sail(course, 12, 60));
      const all = steps(film);
      for (let i = 1; i < all.length; i++) expect(Math.abs(all[i].ship.lon - all[i - 1].ship.lon)).toBeLessThan(0.1);
      expect(all.at(-1)!.miles).toBeCloseTo(voyage.miles, 6);
      expect(voyage.miles).toBeCloseTo(720, -1);
      const line = film.pieces.flatMap(({ points }) => points);
      for (let i = 1; i < line.length; i++) expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(1.1);
      // The line on the map ends at the ship.
      expect(line.at(-1)![2]).toBeCloseTo(all.at(-1)!.ship.miles, 6);
    }
  });

  it('goes straight ahead where nobody has seen the ship, and says so', () => {
    const trip = westport().sail(0, 12, 20);
    const lost = trip.now;
    trip.unseen(30, 135, 12);
    const back = trip.now;
    const { film } = replayed(trip.sail(0, 12, 20));
    const blind = steps(film).filter(({ ms }) => ms > lost + 4 * HOUR && ms < back - 4 * HOUR);
    expect(blind.length).toBeGreaterThan(50);
    for (const { ship, note, speedKn } of blind) {
      expect(ship.sure).toBe('estimated');
      expect(ship.course).toBeCloseTo(135, 0);
      expect(speedKn).toBeCloseTo(12, 0);
      expect(note).toBe('No GPS for 1 day 6 h');
    }
    expect(film.pieces.map(({ known }) => known)).toEqual([true, false, true]);
    expect(film.at(0.05)).toMatchObject({ note: '', ship: { sure: 'recorded' } });
  });

  it('leaves out a position at which the ship cannot have been', () => {
    const trip = westport().sail(EAST, 12, 40);
    trip.points[trip.points.length - 200].lat = 35;
    const { film, voyage } = replayed(trip);
    expect(voyage.miles).toBeCloseTo(480, -1);
    expect(steps(film, 2000).every(({ ship }) => ship.lat < 21)).toBe(true);
  });

  it('has the ship in port until it left, however long nobody has seen it there', () => {
    // GPS was off for two days before the departure and one day after it.
    const trip = westport().unseen(48).unseen(24, EAST, 12);
    const { film, voyage } = replayed(trip.sail(EAST, 12, 48));
    expect((voyage.departed - T0) / HOUR).toBeCloseTo(60, 0);
    expect(film.at(0)).toMatchObject({ ms: voyage.departed, miles: 0, ship: { lon: expect.closeTo(-30, 1) } });
    const [, hour] = [film.at(0).ms, film.at(0.02)];
    expect(hour.speedKn).toBeCloseTo(12, 0);
  });

  it('begins and ends when the owner says that the ship did', () => {
    const trip = westport().to(-24, 20, 12).lie(12);
    const { voyage } = replayed(trip);
    const [departed, arrived] = [voyage.departed + 5 * HOUR, voyage.arrived! - 5 * HOUR];
    const { film } = replayed(trip, { departed, arrived });
    expect(film.at(0)).toMatchObject({ ms: departed, miles: 0, ship: { lon: expect.closeTo(-29, 0) } });
    expect(film.at(1)).toMatchObject({ ms: arrived, miles: voyage.miles });
    // The recorder knows nothing of the time before it was on.
    const longer = replayed(trip, { departed: voyage.departed - 2 * DAY, arrived: voyage.arrived! + 2 * DAY }).film;
    expect(longer.at(0).ms).toBe(voyage.span[0]);
    expect(longer.at(1).ms).toBe(voyage.span[1]);
  });

  it('is not there without a track', () => {
    const trip = westport().to(-24, 20, 12).lie(12);
    const { voyage } = replayed(trip);
    const track = trip.points.filter(({ time }) => time >= voyage.span[0]);
    expect(Replay.of([], voyage)).toBeNull();
    expect(Replay.of(track.slice(0, 1), voyage)).toBeNull();
    expect(Replay.of(track, { ...voyage, departed: voyage.span[1] + DAY, arrived: null })).toBeNull();
    expect(Replay.of(track.slice(0, 2), voyage)).not.toBeNull();
  });

  it('takes a year of positions without a pause', () => {
    const track: Point[] = Array.from({ length: 105_000 }, (_, i) => ({ time: T0 + i * 300_000, lon: ((i / 60) % 360) - 180, lat: Math.sin(i / 4000) * 40, speedKn: 12, course: 90 }));
    const before = performance.now();
    const film = Replay.of(track, { departed: T0, arrived: null, miles: 100_000, crossings: [] })!;
    for (let i = 0; i < 600; i++) film.at(i / 600);
    expect(performance.now() - before).toBeLessThan(1500);
  });
});

describe('the words over a replay', () => {
  it('say when the ship crosses a line, for long enough to read them', () => {
    const { film, voyage } = replayed(new Trip(-30, -20).sail(0, 12, 200));
    const { ms } = voyage.crossings[0];
    const said = steps(film, 2000).filter(({ note }) => note);
    expect(new Set(said.map(({ note }) => note))).toEqual(new Set(['Crossed the equator']));
    expect(Math.abs(said[0].ms - ms)).toBeLessThan(HOUR);
    expect((said.length / 2000) * film.seconds).toBeCloseTo(2.5, 1);
    const far = replayed(new Trip(176, 10).sail(EAST, 12, 60)).film;
    expect(steps(far).map(({ note }) => note)).toContain('Crossed the date line');
  });

  it('say for how long the ship lay still', () => {
    const { film } = replayed(westport().sail(EAST, 12, 100).lie(55, 0.3).sail(EAST, 12, 100));
    const said = steps(film, 2000).filter(({ note }) => note);
    expect(said[0].note).toMatch(/^Lay still for 2 days [67] h$/);
    expect((said.length / 2000) * film.seconds).toBeCloseTo(2.5, 1);
  });

  it('are the newest when there is more than one thing to say', () => {
    // It stops for three hours, and sails across the equator half an hour later.
    const { film, voyage } = replayed(new Trip(-30, -20).sail(0, 12, 99.5).lie(3).sail(0, 12, 100));
    const { ms } = voyage.crossings[0];
    const said = steps(film, 4000);
    expect(said.find(({ note }) => note)!.note).toBe('Lay still for 3 h');
    expect(said.find((scene) => scene.ms > ms + HOUR / 2)!.note).toBe('Crossed the equator');
  });
});

describe('playing', () => {
  const film = (): Replay => replayed(westport().sail(EAST, 12, 100)).film;

  it('begins by itself and stops at the end', () => {
    const f = film();
    expect([f.share, f.playing]).toEqual([0, true]);
    let seconds = 0;
    for (; f.playing && seconds < 100; seconds += 1 / 30) f.tick(1 / 30);
    expect(f.share).toBe(1);
    expect(seconds).toBeCloseTo(f.seconds, 0);
    f.tick(1);
    expect(f.share).toBe(1);
  });

  it('can be stopped and goes on from there', () => {
    const f = film();
    f.tick(0.1);
    f.play(false);
    const { share } = f;
    f.tick(0.1);
    expect(f.share).toBe(share);
    f.play(true);
    f.tick(0.1);
    expect(f.share).toBeCloseTo(share * 2);
  });

  it('begins again after the end', () => {
    const f = film();
    f.seek(1);
    f.play(false);
    f.play(true);
    expect([f.share, f.playing]).toEqual([0, true]);
  });

  it('goes where the owner drags it, and on from there', () => {
    const f = film();
    f.seek(0.7);
    f.tick(0.1);
    expect(f.share).toBeGreaterThan(0.7);
    f.play(false);
    f.seek(0.2);
    f.tick(0.1);
    expect([f.share, f.playing]).toEqual([0.2, false]);
    f.seek(7);
    expect(f.share).toBe(1);
    f.seek(-1);
    expect(f.share).toBe(0);
  });

  it('does not run on while the screen is off', () => {
    const f = film();
    f.tick(600);
    expect(f.share).toBeLessThan(0.02);
  });
});
