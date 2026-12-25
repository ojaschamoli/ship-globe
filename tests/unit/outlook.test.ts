import { describe, expect, test } from 'vitest';
import { Outlook } from '../../src/ship3d/outlook';
import type { LayerId } from '../../src/weather/sources';
import type { Frame, NearSource, Pair } from '../../src/weather/store';

const HOUR = 3_600_000;
const GRID = { width: 4, height: 3, lat0: -90, latStep: 90, lon0: -180, lonStep: 90 };
const flat = (v: number) => new Float32Array(12).fill(v);
const RAD = Math.PI / 180;
/** Moves at a speed, coming from a direction. */
const from = (deg: number, speed: number, value = speed) => ({ u: flat(-Math.sin(deg * RAD) * speed), v: flat(-Math.cos(deg * RAD) * speed), value: flat(value) });

type Fields = Partial<Frame> | 'failing' | 'none' | undefined;
const LAST = 100 * HOUR;

/** 'failing': no answer from the server, and nothing saved. 'none': the forecast has no value here. Left out: on its way. */
function weather(layers: Partial<Record<LayerId, Fields>>): NearSource {
  const pair = (id: LayerId): Pair | null => {
    const fields = layers[id];
    if (!fields || fields === 'failing') return null;
    const none = { value: flat(NaN), u: flat(NaN), v: flat(NaN), period: flat(NaN), own: new Uint8Array(12) };
    const frame: Frame = { time: 0, value: flat(0), grid: GRID, model: 'ecmwf_ifs025', run: 0, saved: false, ...(fields === 'none' ? none : fields) };
    return { a: frame, b: frame, mix: 0, exact: true, off: 0 };
  };
  return { last: () => LAST, pair, ahead: () => {}, failing: (id) => layers[id] === 'failing' };
}

const KN = 1 / 1.943844;
const FULL = {
  wind: from(254, 18 * KN),
  waves: { ...from(250, 10, 2.1), period: flat(6.4) },
  swell: { ...from(330, 17, 1.2), period: flat(11) },
  rain: { value: flat(0.4) },
  sky: { value: flat(60), mid: flat(20), high: flat(10) },
  clouds: { value: flat(70) },
} satisfies Partial<Record<LayerId, Fields>>;

const read = (layers: Partial<Record<LayerId, Fields>>, ms = 0, outlook = new Outlook()) => {
  outlook.read(weather(layers), { lon: 0, lat: 0 }, ms);
  return outlook;
};

describe('the forecast that Ship view draws', () => {
  test('has the wind, both kinds of waves, the rain and the clouds of the place', () => {
    const { sea, clouds, rain, note, waits } = read(FULL);
    expect(sea!.windKn).toBeCloseTo(18, 3);
    expect(sea!.windFrom).toBeCloseTo(254, 3);
    expect(sea!.waves.metres).toBeCloseTo(2.1);
    expect(sea!.waves.from).toBeCloseTo(250, 3);
    expect(sea!.waves.seconds).toBeCloseTo(6.4);
    expect(sea!.swell!.metres).toBeCloseTo(1.2);
    expect(rain).toBeCloseTo(0.4);
    expect([clouds.low, clouds.mid, clouds.high].map((v) => +v.toFixed(3))).toEqual([0.6, 0.2, 0.1]);
    expect([note, waits]).toEqual(['', false]);
  });

  test('says so when there is none for this time, and shows no made-up sea', () => {
    const late = read(FULL, LAST + 2 * HOUR);
    expect([late.sea, late.note, late.waits]).toEqual([null, 'No forecast for this time', false]);
    const offline = read({ wind: 'failing', waves: 'failing', swell: 'failing', rain: 'failing', sky: 'failing', clouds: 'failing' });
    expect([offline.sea, offline.note, offline.waits]).toEqual([null, 'No forecast for this time', false]);
  });

  test('a ship whose place nobody knows does not lie in the sea of its last one', () => {
    const outlook = read(FULL);
    outlook.read(weather(FULL), null, 0);
    expect([outlook.sea, outlook.rain, outlook.note, outlook.waits]).toEqual([null, 0, "The ship's position is not known", false]);
    outlook.read(weather(FULL), { lon: 0, lat: 0 }, 0);
    expect([outlook.sea!.windKn, outlook.note]).toEqual([expect.closeTo(18, 3), '']);
  });

  test('keeps the last sea while the next is still loading, and says so', () => {
    const outlook = read(FULL);
    read({ ...FULL, waves: undefined }, HOUR, outlook);
    expect(outlook.sea!.waves.metres).toBeCloseTo(2.1);
    expect([outlook.note, outlook.waits]).toEqual(['Loading the forecast', true]);
    read(FULL, HOUR, outlook);
    expect([outlook.note, outlook.waits]).toEqual(['', false]);
  });

  test('at the very start there is no sea yet to keep', () => {
    const { sea, note, waits } = read({});
    expect([sea, note, waits]).toEqual([null, 'Loading the forecast', true]);
  });

  test('in a port, where no model has waves, the wind raises small ones', () => {
    const { sea, note, waits } = read({ ...FULL, waves: 'none', swell: 'none' });
    expect(sea!.windKn).toBeCloseTo(18, 3);
    expect(sea!.waves.metres).toBeGreaterThan(0.15);
    expect(sea!.waves.metres).toBeLessThan(0.6);
    expect(sea!.waves.seconds).toBeLessThan(3);
    expect(sea!.waves.from).toBeCloseTo(254, 3);
    expect([sea!.swell, note, waits]).toEqual([null, 'No wave forecast', false]);
  });

  test('a swell that cannot be had does not hide the rest', () => {
    const { sea, note } = read({ ...FULL, swell: 'failing' });
    expect(sea!.waves.metres).toBeCloseTo(2.1);
    expect([sea!.swell, note]).toEqual([null, '']);
  });

  test('without the heights of the clouds, as from the saved forecast, all of them together are as thick as the forecast says', () => {
    const { clouds: { low, mid, high } } = read({ ...FULL, sky: 'failing' });
    expect(1 - (1 - low) * (1 - mid) * (1 - high)).toBeCloseTo(0.7);
    expect(low).toBeGreaterThan(mid);
  });

  test('clouds and rain that are late do not hold up the sea', () => {
    const outlook = read(FULL);
    read({ ...FULL, sky: undefined, clouds: undefined, rain: undefined }, HOUR, outlook);
    expect([outlook.note, outlook.waits]).toEqual(['', false]);
    expect(outlook.clouds.low).toBeCloseTo(0.6);
    expect(outlook.rain).toBeCloseTo(0.4);
  });
});
