import { describe, expect, test } from 'vitest';
import type { ShipNow } from '../../src/ship/estimate';
import { arrowsText, cellsOf, colorsOf, endText, headline, wayText } from '../../src/ui/ahead-sheet';
import type { Reading, Row } from '../../src/weather/ahead';
import type { Conditions } from '../../src/weather/conditions';
import { LAYERS } from '../../src/weather/layers';

const HOUR = 3_600_000;
const START = Date.parse('2026-12-25T00:00:00Z');

const place = (change: Partial<ShipNow> = {}): ShipNow => ({ lon: 0, lat: 0, course: 90, speedKn: 12, sure: 'estimated', since: START, radiusNm: 1, miles: 0, ...change });
const row = (i = 0, change: Partial<ShipNow> = {}): Row => ({ ms: START + i * 6 * HOUR, place: place(change) });
const wind = (knots: number, from = 0) => ({ knots, from, force: 0 });
const GALE: Conditions = { wind: wind(38.2, 135), gusts: 51.4, waves: { metres: 5.24, from: 45, seconds: 9.7 }, swell: { metres: 0.04 } };
const reading = (weather: Conditions, loading = false): Reading => ({ weather, loading, run: START });

describe('one row', () => {
  test('shows wind and waves as they come at the bow', () => {
    const [w, gusts, waves, swell] = cellsOf(place({ course: 90 }), GALE);
    // From the south-east, 45° to the right of a ship that sails east: towards the lower left.
    expect(w).toMatchObject({ value: '38', more: 'stbd bow', turn: 225 });
    expect(gusts).toMatchObject({ value: '51', more: '', turn: undefined });
    expect(waves).toMatchObject({ value: '5.2', more: '10 s', turn: 135 });
    expect(swell).toMatchObject({ value: '0.0', more: '', turn: undefined });
  });

  test.each([
    [0, 'ahead'], [22, 'ahead'], [23, 'stbd bow'], [67, 'stbd bow'], [68, 'stbd beam'], [112, 'stbd beam'], [113, 'stbd quarter'], [157, 'stbd quarter'], [158, 'astern'], [180, 'astern'],
    [359, 'ahead'], [337, 'port bow'], [292, 'port beam'], [270, 'port beam'], [247, 'port quarter'], [202, 'astern'],
  ])('wind from %i° to the right of the bow comes from %s', (off, side) => {
    expect(cellsOf(place({ course: 200 }), { wind: wind(20, (200 + off) % 360) })[0].more).toBe(side);
  });

  test('of a ship that lies still, or whose bow nobody knows, is like the map', () => {
    for (const change of [{ speedKn: 0 }, { course: null }]) {
      expect(cellsOf(place(change), GALE)[0]).toMatchObject({ more: 'SE', turn: 315 });
      expect(cellsOf(place(change), GALE)[2]).toMatchObject({ more: '10 s', turn: 225 });
    }
  });

  test('tells what is on its way from what is not there', () => {
    expect(cellsOf(place(), {}, true).map((c) => c.value)).toEqual(['…', '…', '…', '…']);
    expect(cellsOf(place(), { wind: wind(12) }).map((c) => c.value)).toEqual(['12', '–', '–', '–']);
    expect(cellsOf(place(), {}), 'there is no forecast at all').toEqual([]);
    expect(cellsOf(place(), { wind: wind(12), waves: null }, true).map((c) => c.value)).toEqual(['12', '…', '–', '…']);
    expect(cellsOf(place(), {}, true)[0].colors).toBeUndefined();
  });
});

describe('the colours', () => {
  const light = (css: string): number => {
    const parts = css === '#fff' ? [255, 255, 255] : css === '#000' ? [0, 0, 0] : css.match(/\d+/g)!.map(Number);
    const [r, g, b] = parts.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string): number => ((x, y) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05))(light(a), light(b));

  test.each(['wind', 'gusts', 'waves', 'swell'] as const)('of %s are those of the map, and the number on each can be read', (id) => {
    const most = LAYERS[id].ramp.at(-1)![0];
    let worst = Infinity;
    for (let i = 0; i <= 400; i++) {
      const { fill, ink } = colorsOf(id, (most * 1.2 * i) / 400);
      worst = Math.min(worst, contrast(fill, ink));
    }
    expect(worst).toBeGreaterThan(4.5);
    expect(colorsOf(id, LAYERS[id].ramp[3][0]).fill).toBe(`rgb(${[1, 3, 5].map((i) => parseInt(LAYERS[id].ramp[3][1].slice(i, i + 2), 16)).join(' ')})`);
  });

  test('on the red screen go from dark to light, and white can be read on all of them', () => {
    const reds = [0, 5, 10, 20, 40, 70, 90].map((knots) => Number(/rgb\((\d+) 0 0\)/.exec(colorsOf('wind', knots).red)![1]));
    expect(reds).toEqual([...reds].sort((a, b) => a - b));
    expect(new Set(reds).size).toBe(6);
    expect(contrast(`rgb(${Math.max(...reds)} 0 0)`, 'rgb(241 0 0)')).toBeGreaterThan(3);
  });
});

describe('the line above the table', () => {
  const rows = [row(0), row(1), row(2)];
  const calm = reading({ wind: wind(9), waves: { metres: 1.1 } });

  test('names the worst moment', () => {
    expect(headline(rows, [calm, reading(GALE), calm], false)).toEqual({ text: 'Worst on Fri 25 Dec, 06:00 UTC: waves 5.2 m, wind 38 kn', worst: 1 });
  });

  test('says so only when everything has been looked at', () => {
    expect(headline(rows, [reading(GALE), reading({}, true), reading({ wind: wind(9) }, true)], false)).toEqual({ text: 'Loading, 1 of 3', worst: null });
  });

  test('says when there is nothing to fear', () => {
    expect(headline(rows, [calm, calm, calm], false)).toEqual({ text: 'Waves stay below 2 m and wind below 17 kn', worst: null });
    const port = reading({ wind: wind(9), waves: null });
    expect(headline(rows, [calm, calm, port], false).text).toBe('Waves stay below 2 m and wind below 17 kn');
    expect(headline(rows, [port, port, port], false).text).toBe('Wind stays below 17 kn');
  });

  test('does not call calm what nobody knows', () => {
    const half = reading({ wind: wind(9) });
    expect(headline(rows, [calm, half, calm], false)).toEqual({ text: 'Part of the forecast is missing. In the rest, waves stay below 2 m and wind below 17 kn.', worst: null });
    expect(headline(rows, [calm, half, reading(GALE)], false)).toEqual({ text: 'Part of the forecast is missing. Worst in the rest on Fri 25 Dec, 12:00 UTC: waves 5.2 m, wind 38 kn', worst: 2 });
  });

  test('says why there is nothing at all', () => {
    const none = [reading({}), reading({}), reading({})];
    expect(headline(rows, none, true)).toEqual({ text: 'No connection, and no forecast is saved for these days', worst: null });
    expect(headline(rows, none, false)).toEqual({ text: 'The forecast could not be loaded. The app tries again.', worst: null });
  });

  test('counts what the table shows', () => {
    expect(headline([row()], [reading({ wind: wind(9), waves: { metres: 1.96 } })], false)).toEqual({ text: 'Worst on Fri 25 Dec, 00:00 UTC: waves 2.0 m, wind 9 kn', worst: 0 });
    expect(headline([row()], [reading({ wind: wind(16.6), waves: null })], false)).toEqual({ text: 'Worst on Fri 25 Dec, 00:00 UTC: wind 17 kn', worst: 0 });
  });
});

describe('the words around the table', () => {
  const still = [row(0, { speedKn: 0 }), row(1, { speedKn: 0 })];
  const sailing = [row(0), row(1)];

  test('say for which way it is', () => {
    expect(wayText({ rows: sailing, end: 'forecast' }, 'Fujairah', false)).toBe('The way to Fujairah');
    expect(wayText({ rows: sailing, end: 'port' }, 'Fujairah', true)).toBe('The way to Fujairah, if your ship leaves now');
    expect(wayText({ rows: [row(0, { speedKn: 0, toGo: 0 })], end: 'port' }, 'Fujairah', false)).toBe('The way to Fujairah');
    expect(wayText({ rows: still, end: 'forecast' }, 'Fujairah', true)).toBe('Where your ship is now. To see the way to Fujairah, set a speed in Route.');
    expect(wayText({ rows: still, end: 'forecast' }, null, true)).toBe('Where your ship is now');
    expect(wayText({ rows: sailing, end: 'unknown' }, null, false)).toBe('If your ship keeps its course and speed');
  });

  test('say why it ends', () => {
    expect(endText({ rows: sailing, end: 'port' }, 'Fujairah')).toEqual({ text: 'Then your ship is in Fujairah.' });
    expect(endText({ rows: sailing, end: 'forecast' }, 'Fujairah')).toEqual({ text: 'The forecast ends before your ship is in Fujairah.' });
    expect(endText({ rows: still, end: 'forecast' }, 'Fujairah')).toEqual({ text: 'The forecast ends here.', offer: 'route' });
    expect(endText({ rows: still, end: 'forecast' }, null)).toEqual({ text: 'The forecast ends here.' });
    expect(endText({ rows: sailing, end: 'unknown' }, null)).toEqual({ text: 'Without a route nobody knows the way for longer than 24 hours.', offer: 'port' });
    expect(endText({ rows: [], end: 'unknown' }, null)).toEqual({ text: 'Nobody knows where your ship will be. Type its position, or go where GPS works.', offer: 'type' });
  });

  test('say how to read the arrows', () => {
    expect(arrowsText(sailing)).toBe('Arrows: up is the bow.');
    expect(arrowsText(still)).toBe('Arrows: up is north.');
    expect(arrowsText([...sailing, ...still])).toBe('Arrows: up is the bow. When the ship lies still, up is north.');
  });
});
