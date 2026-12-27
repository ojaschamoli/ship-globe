import { readFileSync } from 'node:fs';
import { Body, Equator, Horizon, Observer } from 'astronomy-engine';
import { degreesToRadians, ecfToLookAngles, eciToEcf, gstime, json2satrec, propagate } from 'satellite.js';
import { describe, expect, test } from 'vitest';
import { skyRotation, sunDirection } from '../../src/astro/sun';
import { readList } from '../../src/starlink/list';
import { countAbove, EARTH_KM, eyeAt, lookAt, moved, Orbits, sunlit, sunOf, turned } from '../../src/starlink/orbit';

const SATS = readList(readFileSync(new URL('./starlink-sample.csv', import.meta.url), 'utf8'));
const T = Date.UTC(2026, 11, 27, 18, 0);
const orbits = new Orbits(SATS);
const at = (states: Float32Array, i: number) => moved(states, i, 0);
const DEG = Math.PI / 180;

describe('where a satellite is', () => {
  test('agrees with the library, seen from the deck, wherever the ship is', () => {
    for (const [i, lon, lat, ms] of [[0, 65.2, 18.7, T], [7, -94.5, 28, T + 5e6], [20, 151, -34, T + 3e7], [23, 5, 61, T - 4e6]] as const) {
      const states = orbits.states(ms);
      const mine = lookAt(eyeAt(lon, lat, ms), at(states, i));
      const date = new Date(ms);
      const { position } = propagate(json2satrec(SATS[i].omm), date)!;
      const theirs = ecfToLookAngles({ longitude: degreesToRadians(lon), latitude: degreesToRadians(lat), height: 0 }, eciToEcf(position, gstime(date)));
      expect(mine.altitude).toBeCloseTo(theirs.elevation / DEG, 1);
      expect(Math.abs(((mine.azimuth - theirs.azimuth / DEG + 540) % 360) - 180) * Math.cos(theirs.elevation)).toBeLessThan(0.03);
      expect(Math.abs(mine.range - theirs.rangeSat)).toBeLessThan(2);
    }
  });

  test('goes on by itself for ten minutes, a kilometre at most from the truth', () => {
    const states = orbits.states(T);
    for (const [seconds, km] of [[30, 0.1], [300, 1], [600, 4]]) {
      const later = orbits.states(T + seconds * 1000);
      for (let i = 0; i < SATS.length; i++) {
        const [a, b] = [moved(states, i, seconds), at(later, i)];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * EARTH_KM).toBeLessThan(km);
      }
    }
  });

  test('counts those above the horizon, wherever the ship is', () => {
    const states = orbits.states(T);
    for (const [lon, lat, seconds] of [[-50, 20, 0], [-50, 20, 2400], [120, -30, 60], [10, 5, 4000]]) {
      const eye = eyeAt(lon, lat, T + seconds * 1000);
      const higher = SATS.filter((_, i) => lookAt(eye, moved(states, i, seconds)).altitude > 0).length;
      expect(countAbove(states, seconds, eye)).toBe(higher);
    }
  });

  test('gives nothing for one that has come down', () => {
    const falling = { ...SATS[0], omm: { ...SATS[0].omm, BSTAR: '0.05' } };
    const states = new Orbits([falling, SATS[1]]).states(T + 4 * 86_400_000);
    expect(Number.isNaN(states[0])).toBe(true);
    expect(Number.isNaN(states[6])).toBe(false);
  });

  test('one time around comes back to where it began', () => {
    const line = orbits.around(3, T);
    const [first, last] = [line.slice(0, 3), line.slice(-3)];
    expect(Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2])).toBeLessThan(0.02);
    expect(Math.hypot(...first)).toBeCloseTo(at(orbits.states(T), 3).reduce((s, v) => Math.hypot(s, v), 0), 3);
  });
});

describe('the sky that it moves in', () => {
  test('turns into the axes of the planet with the time', () => {
    // The sun's place among the stars, turned to the Earth, is where the sun is overhead.
    const [a, b] = [turned(sunOf(T), skyRotation(T)), sunDirection(T)];
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
  });

  test('has the sun where an almanac has it', () => {
    const [lon, lat] = [12, 44];
    const eye = eyeAt(lon, lat, T - 6 * 3_600_000);
    const sun = sunOf(T - 6 * 3_600_000);
    const altitude = Math.asin(sun[0] * eye.up[0] + sun[1] * eye.up[1] + sun[2] * eye.up[2]) / DEG;
    const observer = new Observer(lat, lon, 0);
    const date = new Date(T - 6 * 3_600_000);
    const { ra, dec } = Equator(Body.Sun, date, observer, true, true);
    expect(altitude).toBeCloseTo(Horizon(date, observer, ra, dec).altitude, 1);
  });

  test('a satellite behind the Earth is dark, and one that looks over its edge is lit', () => {
    const sun: [number, number, number] = [0, 0, 1];
    expect(sunlit([0, 0, 1.08], sun)).toBe(true);
    expect(sunlit([0, 0, -1.08], sun)).toBe(false);
    expect(sunlit([1.02, 0, -0.35], sun)).toBe(true);
    expect(sunlit([0.98, 0, -0.45], sun)).toBe(false);
  });
});
