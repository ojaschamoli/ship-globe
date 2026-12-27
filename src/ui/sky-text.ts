import type { Seen } from '../ship3d/heavens';
import { compass } from '../weather/conditions';
import { sideOf } from './bow';

const MINUTE = 60_000;
/** After so long, the direction may be some degrees out. */
export const DRIFTED = 15 * MINUTE;

/** The last Align. */
export interface Aligned {
  /** In the middle of a sentence, such as 'the Moon'. */
  by: string;
  at: number;
  /** Several degrees out, at best. */
  rough: boolean;
}

export interface Follow {
  /** The sky moves with the device. */
  follows: boolean;
  /** The gyroscope knows the turns too, not only the tilt. */
  whole: boolean;
  /** There are sensors that say how the device is held. */
  sensed: boolean;
  aligned: Aligned | null;
  /** There is something to align with. */
  choices: boolean;
}

export interface StateText {
  title: string;
  text: string;
  warn: boolean;
}

export function stateText({ follows, whole, sensed, aligned, choices }: Follow, now: number): StateText {
  const plain = (text: string): StateText => ({ title: '', text, warn: false });
  if (!follows) return plain(sensed ? '' : 'Turn the sky with a finger.');
  if (!whole) return plain('This device has no gyroscope, so the sky only follows its tilt. Turn it sideways with a finger.');
  if (!aligned) {
    const text = choices ? 'Put one of these in the cross, then tap it.' : 'Nothing bright is up now that could show it. Turn the sky with a finger until it fits.';
    return { title: 'Direction not set', text, warn: true };
  }
  const minutes = Math.floor((now - aligned.at) / MINUTE);
  if (now - aligned.at >= DRIFTED) return { title: 'Align again', text: `The last time was ${minutes} min ago, and the sky slowly drifts away from the real one.`, warn: true };
  const ago = minutes < 1 ? 'just now' : `${minutes} min ago`;
  return plain(`Aligned by ${aligned.by} ${ago}${aligned.rough ? '. This can be 10° out: the Moon or a star does better.' : ''}`);
}

/** Short enough for a button. @param course of the ship, or null when the owner is not on a ship under way */
export const targetText = ({ azimuth, altitude }: Seen, course: number | null): string => `${Math.round(altitude)}° up, ${course === null ? compass(azimuth) : sideOf(azimuth, course)}`;

/** Why an Align was refused. @param height where the cross is, in degrees */
export function misfitText(name: string, altitude: number, height: number): string {
  const cross = Math.round(height) < 0 ? 'below the horizon' : `${Math.round(height)}° up`;
  return `${name} stands ${Math.round(altitude)}° up, but the cross is ${cross}. Put it in the cross, then tap again.`;
}

export const TILTED = "Hold the device upright along the ship's side, so that the cross is close to the horizon, then tap again.";

export const NO_PLACE = 'The sky looks different from every place, and the app does not know where you are yet. The Ship page helps with that.';
export const NO_DRAWING = 'This device cannot draw the sky.';

/** Why there is no live picture. @param error as the browser gives it */
export function cameraText(error: unknown): string {
  const { name } = error as { name?: string };
  if (name === 'NotAllowedError') return "Android does not let this app use the camera. Allow it in Android's settings, under Apps and Ship Globe.";
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'This device has no camera in its back.';
  return 'The camera does not start. Another app may be using it.';
}

export const PLANETS: Record<string, string> = {
  Mercury: 'The closest to the sun, so it only shows low in the twilight.',
  Venus: 'The brightest light in the night after the Moon, as the evening star or the morning star.',
  Mars: 'Its red colour is rust. Every two years it comes close to us and shines as bright as Jupiter.',
  Jupiter: 'The largest planet. Steady binoculars show up to four of its moons beside it.',
  Saturn: 'A small telescope shows its rings.',
};
export const SUN = 'Never look at it through binoculars, or through a sextant without its shades.';
export const NAVIGATION = 'One of the 57 stars that navigators measure with a sextant.';
export const NORTH = { name: 'Polaris', text: 'The North Star. It always stands almost exactly north, and as high as your latitude.' };

/** @param lit the part of its face that the sun lights */
export function moonText(lit: number): string {
  const name = lit < 0.04 ? 'New moon, ' : lit < 0.42 ? 'Crescent, ' : lit < 0.58 ? 'Half moon, ' : lit > 0.97 ? 'Full moon, ' : '';
  return `${name}${Math.round(lit * 100)}% lit`;
}
