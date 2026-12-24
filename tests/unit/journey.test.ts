import { describe, expect, test } from 'vitest';
import { journeyFor, planetZoom, weatherAmount, zoomFor } from '../../src/map/journey';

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
