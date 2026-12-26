import type { Fix, PositionSource } from '../native/position';
import type { Point } from './track';
import type { Voyage } from './voyage';

/** The recorder saves a position this often. */
const EVERY = 5 * 60_000;
/** It was on for this long before the ship left its berth. */
const BERTH = 6 * 3_600_000;

/** Stands in for the device's GPS when the page runs in a browser: a made-up ship on its way. */
export function samplePosition(voyage: Voyage): PositionSource {
  let typed: Fix | null = null;
  let recording = true;
  let say = (): void => {};
  const byGps = (): Fix => {
    const time = Date.now();
    const { lon, lat, course, speedKn } = voyage.at(time);
    return { time, lat, lon, accuracy: 5, speedKn, course: speedKn ? course : null, source: 'gps' };
  };
  return {
    watch(tell) {
      say = () => tell({ mode: 'aboard', since: 0, ship: typed ?? byGps(), me: null, open: null, doubt: null, heading: voyage.at(Date.now()).course, saved: typed ? typed.time : Math.floor(Date.now() / EVERY) * EVERY, recording, clockOffset: 0, gps: typed ? 'searching' : 'ok', satellites: { seen: 24, used: typed ? 0 : 15, firstFixMs: 1000 } });
      say();
      setInterval(say, 1000);
    },
    allow: async () => {
      typed = null;
      say();
    },
    type: async (fix) => {
      typed = fix;
      say();
    },
    // This ship has no owner who could go ashore.
    choose: async () => {},
    notSailed: async () => {},
    dismiss: async () => {},
    trust: async () => {},
    record: async (on) => {
      recording = on;
      say();
    },
    async track(since, until = Infinity) {
      const points: Point[] = [];
      for (let time = Math.ceil(Math.max(since, voyage.departed - BERTH) / EVERY) * EVERY; time <= Math.min(until, Date.now()); time += EVERY) {
        const { lon, lat, speedKn, course } = voyage.at(time);
        points.push({ time, lon, lat, speedKn, course: speedKn ? course : null });
      }
      return points;
    },
    cabin: async () => ({ tries: 288, found: 281, longestGapMin: 15 }),
  };
}
