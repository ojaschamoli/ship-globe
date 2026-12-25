import { describe, expect, test } from 'vitest';
import { CLOSEST_ZOOM, diving, journeyFor, planetZoom, viewBefore, VIEWS, weatherAmount, zoomFor } from '../../src/map/journey';

describe('the way from planet to weather map', () => {
  test('fits the planet to the shorter side of the screen', () => {
    expect(journeyFor(360, 800).fit).toBeCloseTo(1.11, 1);
    expect(journeyFor(800, 1280).fit).toBeCloseTo(2.27, 1);
  });

  test('changes at the same planet size on a phone and on a tablet', () => {
    const phone = journeyFor(360, 800);
    const tablet = journeyFor(800, 1280);
    expect(phone.fadeStart - phone.fit).toBeCloseTo(tablet.fadeStart - tablet.fit, 6);
    expect(phone.flatEnd - phone.fit).toBeCloseTo(tablet.flatEnd - tablet.fit, 6);
  });

  test('is the same after turning the tablet', () => {
    expect(journeyFor(1280, 800)).toEqual(journeyFor(800, 1280));
  });

  test('goes in order: whole planet, colours appear, map flattens', () => {
    const j = journeyFor(412, 915);
    expect(j.fit).toBeLessThan(j.fadeStart);
    expect(j.fadeStart).toBeLessThan(j.fadeEnd);
    expect(j.fadeEnd).toBeLessThan(j.flatStart);
    expect(j.flatStart).toBeLessThan(j.flatEnd);
  });

  test('fades the weather in smoothly and never backwards', () => {
    const j = journeyFor(412, 915);
    expect(weatherAmount(j.fadeStart, j)).toBe(0);
    expect(weatherAmount(j.fadeEnd, j)).toBe(1);
    expect(weatherAmount((j.fadeStart + j.fadeEnd) / 2, j)).toBeCloseTo(0.5);
    let last = -1;
    for (let z = 0; z <= 9; z += 0.05) {
      const w = weatherAmount(z, j);
      expect(w).toBeGreaterThanOrEqual(last);
      last = w;
    }
  });
});

describe('planet size', () => {
  // The map draws the planet larger towards the poles for the same zoom number.
  test('allows for the latitude in the middle of the screen', () => {
    expect(planetZoom(3, 0)).toBeCloseTo(3);
    expect(planetZoom(3, 60)).toBeCloseTo(4);
    expect(planetZoom(3, -60)).toBeCloseTo(4);
    expect(zoomFor(planetZoom(3, 47), 47)).toBeCloseTo(3);
  });
});

describe('the way down to the ship', () => {
  test('pinching closer than any view leads there, if the ship is on the screen and under way', () => {
    expect(diving(7.1, true, true)).toBe(true);
    expect(diving(6.9, true, true)).toBe(false);
    expect(diving(7.1, false, true)).toBe(false);
  });

  test('in a port the map stays, to look at the berths around the ship', () => {
    expect(diving(7.1, true, false)).toBe(false);
  });

  test('the map can be pinched that close on every screen', () => {
    for (const [width, height] of [[360, 800], [412, 915], [800, 1280], [1280, 800], [960, 1536]]) {
      const zoom = zoomFor(journeyFor(width, height).fit + 7.05, 0);
      expect(zoom).toBeLessThan(CLOSEST_ZOOM);
      expect(diving(planetZoom(zoom, 0) - journeyFor(width, height).fit, true, true)).toBe(true);
    }
  });

  test('Back leads from the ship to the closest map view', () => {
    expect(viewBefore(7.1)).toBe(VIEWS.at(-1));
    expect(viewBefore(6.2)).toBe(4.3);
    expect(viewBefore(0)).toBeNull();
  });
});
