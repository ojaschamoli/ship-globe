import type { Vec3 } from '../astro/sun';
import { launchDay } from '../starlink/launches';
import type { Sat } from '../starlink/list';
import { type Eye, heightKm, lookAt } from '../starlink/orbit';
import type { Found, Pass, Spot } from '../starlink/passes';
import type { Trouble } from '../starlink/supply';
import { compass } from '../weather/conditions';
import { offBow } from './bow';
import { formatDay, formatMinute } from './timeline';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Hours and minutes in UTC. */
const clock = (ms: number): string => formatMinute(ms).slice(-5);

export function passTitle({ satellites: { length }, train }: Pass): string {
  return train ? `Train of ${length}` : length > 1 ? `${length} in a row` : 'One satellite';
}

/** In how long something happens. */
export function inTime(ms: number): string {
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 1) return 'now';
  return minutes < 60 ? `in ${minutes} min` : `in ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** @param minutes that the clocks on board are ahead of UTC, if the owner has set them */
export function passTime(at: number, now: number, minutes: number | null): { time: string; more: string } {
  const when = at - now >= DAY ? formatMinute(at).slice(0, -7) : inTime(at - now);
  return { time: clock(at), more: minutes === null ? when : `${when}, ${clock(at + minutes * MINUTE)} ship time` };
}

/** Higher up, nobody can tell a direction. */
const OVERHEAD = 80;

const degrees = (azimuth: number): string => `${String(Math.round(azimuth) % 360).padStart(3, '0')}°`;

/** Where to look. @param course of the ship, or null when the owner is not on a ship under way */
export function whereText({ azimuth, altitude }: Omit<Spot, 'ms'>, course: number | null): string {
  if (altitude >= OVERHEAD) return 'Right overhead';
  const up = `${Math.round(altitude)}° up`;
  return `${course === null ? `${up} in the ${compass(azimuth)}` : `${up}, ${offBow(azimuth, course).text}`}, bearing ${degrees(azimuth)}`;
}

export const wayText = ({ from, to }: Pass): string => `From ${compass(from.azimuth)} to ${compass(to.azimuth)}`;

/** How long one waits for the next one of a row. */
function apart({ satellites, every }: Pass): string {
  if (satellites.length < 2) return '';
  if (every < 8 * SECOND) return ', close together';
  return every < 45 * SECOND ? `, about ${Math.round(every / SECOND / 10) * 10} s apart` : `, about ${Math.round(every / MINUTE)} min apart`;
}

const CLOUDS: [below: number, text: string][] = [[12, 'Clear sky'], [37, 'A few clouds'], [63, 'Half cloudy'], [88, 'Mostly cloudy'], [Infinity, 'Overcast']];

/** @param percent of the sky */
export const cloudText = (percent: number): string => CLOUDS.find(([below]) => percent < below)![1];

/** Longer than this, a row goes on for a while after its time. */
const LONG = 8 * MINUTE;

/** @param clouds percent of the sky, null when nobody knows, undefined while the forecast is loading */
export function passFacts(pass: Pass, clouds: number | null | undefined): string {
  const end = pass.until - pass.at > LONG ? `, until ${clock(pass.until)}` : '';
  const sky = clouds === undefined ? '' : clouds === null ? ' No cloud forecast.' : ` ${cloudText(clouds)}.`;
  return `${wayText(pass)}${apart(pass)}${end}.${sky}`;
}

export const aboveText = (count: number | null): string => (count === null ? '' : `${count} above your horizon now`);

/** Why the list is empty. @param next the next chance after the 24 hours of the list */
export function emptyText({ dark, next }: Pick<Found, 'dark'> & { next: number | null }): string {
  if (next !== null) return `None in the next 24 hours${dark ? '' : ': the sky does not get dark enough'}. The next chance is on ${formatMinute(next)} UTC.`;
  return `None can be seen in the next 5 days: ${dark ? 'they are all in the shadow of the Earth when the sky is dark here' : 'the sky does not get dark enough here'}.`;
}

/** @param closed the device goes on with it while the app is closed. @param refused by the owner, when Android asked them */
export function alertText({ on, closed }: { on: boolean; closed: boolean }, refused: boolean): string {
  if (refused) return "Android does not let this app show notices. Allow them in Android's settings, under Apps and Ship Globe.";
  return on ? `You get a notice 10 minutes before a train or a bright one${closed ? '' : ', up to 24 hours after you last opened the app'}.` : '';
}

const TROUBLE: Record<Trouble, string> = {
  'no wifi': 'The list of satellites comes over WiFi, once a day. After the first time, this page also works without internet.',
  refused: 'CelesTrak, which makes the list of satellites, does not give it out right now. The app asks again in a few hours.',
  unreachable: 'CelesTrak, which makes the list of satellites, cannot be reached. The app tries again every half hour.',
};

/** Why there is no list of satellites. @param trouble null while it is on its way */
export const troubleText = (trouble: Trouble | null): string => (trouble ? TROUBLE[trouble] : 'Getting the list of satellites');

const KM_PER_MILE = 1.852;
const whole = (n: number): string => Math.round(n).toLocaleString('en');
/** To the next ten: more would only flicker. */
const tens = (n: number): string => whole(Math.round(n / 10) * 10);

export interface Figure {
  label: string;
  value: string;
  more: string;
}

export interface SatelliteText {
  name: string;
  launched: string;
  figures: Figure[];
  where: string;
}

/**
 * What there is to know about a satellite.
 * @param place in the axes of the planet
 * @param speed in km a second
 * @param eye the owner in the same axes, or null when nobody knows where they are
 */
export function satelliteText({ name, launch, epoch }: Pick<Sat, 'name' | 'launch' | 'epoch'>, place: Vec3, speed: number, eye: Eye | null, { lit, course }: { lit: boolean; course: number | null }): SatelliteText {
  const { ms, about } = launchDay(launch, epoch);
  const height = heightKm(place);
  const far = (km: number): Pick<Figure, 'value' | 'more'> => ({ value: `${whole(km / KM_PER_MILE)} nm`, more: `${whole(km)} km` });
  const sight = eye && lookAt(eye, place);
  const figures = [
    { label: 'Height', ...far(height) },
    { label: 'Speed', value: `${tens((speed * 3600) / KM_PER_MILE)} kn`, more: `${tens(speed * 3600)} km/h` },
    ...(sight ? [{ label: 'Distance', ...far(sight.range) }] : []),
  ];
  const seat = !sight ? '' : sight.altitude > 0 ? `${whereText(sight, course)}. ` : 'Below your horizon. ';
  return { name, launched: `Launched ${about ? 'about' : 'on'} ${formatDay(ms)}`, figures, where: `${seat}${lit ? 'In sunlight.' : 'In the shadow of the Earth.'}` };
}
