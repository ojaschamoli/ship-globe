import type { Fix, PositionSource } from '../native/position';
import type { Voyage } from './voyage';

/** Stands in for the device's GPS when the page runs in a browser: a made-up ship on its way. */
export function samplePosition(voyage: Voyage): PositionSource {
  let typed: Fix | null = null;
  let say = (): void => {};
  const byGps = (): Fix => {
    const time = Date.now();
    const { lon, lat, course, speedKn } = voyage.at(time);
    return { time, lat, lon, accuracy: 5, speedKn, course: speedKn ? course : null, source: 'gps' };
  };
  return {
    watch(tell) {
      say = () => tell({ mode: 'aboard', ship: typed ?? byGps(), me: null, heading: voyage.at(Date.now()).course, recording: false, clockOffset: 0, gps: typed ? 'searching' : 'ok', satellites: { seen: 24, used: typed ? 0 : 15 } });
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
  };
}
