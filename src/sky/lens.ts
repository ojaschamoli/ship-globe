import type { Size } from './look';

const RAD = Math.PI / 180;

/** Degrees over the longer side of the picture of most phones. Used when Android does not know the lens. */
export const USUAL = 66;

/**
 * Degrees of the live picture over the longer side of the screen. It covers the screen, so its edges may be cut off.
 * @param lens degrees over the longer side of the whole picture
 * @param video its size
 * @param zoom how much larger the owner has made it
 */
export function coverFov(lens: number, video: Size, box: Size, zoom = 1): number {
  const focal = Math.max(video.width, video.height) / 2 / Math.tan((lens * RAD) / 2);
  const scale = Math.max(box.width / video.width, box.height / video.height) * zoom;
  return (2 * Math.atan(Math.max(box.width, box.height) / 2 / (focal * scale))) / RAD;
}
