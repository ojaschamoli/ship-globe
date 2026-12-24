/**
 * A cloudy pattern that repeats without a seam. The values are spread evenly over
 * 0..255, so "darker than c" covers exactly the share c of the area.
 */
export function cloudNoise(size = 256, seed = 7): Uint8Array {
  let state = seed;
  const random = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const sum = new Float32Array(size * size);
  for (let cells = 4, strength = 1; cells <= size / 4; cells *= 2, strength *= 0.55) {
    const knots = Float32Array.from({ length: cells * cells }, random);
    const at = (x: number, y: number): number => knots[(y % cells) * cells + (x % cells)];
    const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * cells;
      const y0 = Math.floor(gy);
      const fy = ease(gy - y0);
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells;
        const x0 = Math.floor(gx);
        const fx = ease(gx - x0);
        const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
        const low = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
        sum[y * size + x] += (top * (1 - fy) + low * fy) * strength;
      }
    }
  }
  const order = Uint32Array.from(sum.keys()).sort((a, b) => sum[a] - sum[b]);
  const out = new Uint8Array(size * size);
  order.forEach((i, rank) => (out[i] = Math.floor((rank / order.length) * 256)));
  return out;
}
