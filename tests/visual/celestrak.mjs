// A made-up list of Starlink satellites, as CelesTrak would send it: about as many as there are,
// and a train that comes over the ship on the evening of the pretend day.
import { at } from './weather.mjs';

const RAD = Math.PI / 180;
export const LIST = /^https:\/\/celestrak\.org\/NORAD\/elements\/gp\.php\?/;
const HEAD = 'OBJECT_NAME,OBJECT_ID,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,NORAD_CAT_ID,REV_AT_EPOCH,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT';
/** Planes, satellites in each, inclination, times around in a day, first name, launch. */
const SHELLS = [
  [72, 60, 53.05, 15.3, 30100, '2024-101'],
  [48, 60, 43, 15.3, 32100, '2025-053'],
  [36, 50, 70, 15.3, 3100, '2021-082'],
  [24, 60, 97.6, 15.3, 11100, '2025-037'],
  [30, 25, 53.16, 15.12, 1500, '2020-073'],
];

const turn = (degrees) => ((degrees % 360) + 360) % 360;
/** How far the Earth has turned under the stars, in degrees. */
const sidereal = (ms) => turn(280.46062 + 360.98564736629 * (ms / 86_400_000 + 2440587.5 - 2451545));

function row(name, id, launch, number, motion, inclination, node, anomaly) {
  const epoch = new Date(at).toISOString().slice(0, 23);
  return [name, `${launch}A`, `${epoch}000`, motion.toFixed(8), '0.00010000', inclination.toFixed(4), turn(node).toFixed(4), '0.0000', turn(anomaly).toFixed(4), number, 1, '0.0001', '0.00001', 0].join(',');
}

/** @param over where and when a train of 22 is highest */
export function starlinkList(over) {
  const rows = [HEAD];
  let number = 60000;
  for (const [planes, each, inclination, motion, first, launch] of SHELLS)
    for (let p = 0; p < planes; p++)
      for (let k = 0; k < each; k++) rows.push(row(`STARLINK-${first + p * each + k}`, 0, launch, ++number, motion, inclination, (p * 360) / planes, (k * 360) / each + p * 7));
  if (over) {
    const [inclination, motion] = [43, 15.93];
    // On its way north over that place.
    const u = Math.asin(Math.sin(over.lat * RAD) / Math.sin(inclination * RAD)) / RAD;
    const east = Math.atan2(Math.cos(inclination * RAD) * Math.sin(u * RAD), Math.cos(u * RAD)) / RAD;
    const node = sidereal(over.ms) + over.lon - east;
    const days = (over.ms - at) / 86_400_000;
    // The Earth is flat, which turns the orbit backwards by some degrees a day and lets the satellite run ahead a little.
    for (let k = 0; k < 22; k++) rows.push(row(`STARLINK-${40106 + k}`, 0, '2026-292', 101753 + k, motion, inclination, node + 6.2 * days, u - 360 * motion * days - k * 1.4 + 11 * (Math.cos(inclination * RAD) ** 2) * days));
  }
  return rows.join('\r\n');
}

/** Stands between a page and CelesTrak. @param how.status the server refuses with this. how.broken it cannot be reached */
export async function playCelestrak(page, { over, status = 200, broken = false } = {}) {
  const sky = (page.sky = { asked: 0, status, broken });
  await page.route(LIST, async (route) => {
    sky.asked++;
    if (sky.broken) return route.abort('internetdisconnected');
    if (sky.status !== 200) return route.fulfill({ status: sky.status, headers: { 'access-control-allow-origin': '*' }, body: 'GP data has not updated since your last successful download' });
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'text/csv' }, body: starlinkList(over) });
  });
}
