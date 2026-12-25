/** Tells sea from land, about ten miles fine, from the picture that also makes the water shine. */
export function seaFrom(picture: ImageBitmap): (lon: number, lat: number) => boolean {
  const { width, height } = picture;
  const page = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  page.drawImage(picture, 0, 0);
  const { data } = page.getImageData(0, 0, width, height);
  // A plain loop: this runs while the app starts, and Uint8Array.from() takes ten times as long.
  const wet = new Uint8Array(width * height);
  for (let i = 0; i < wet.length; i++) wet[i] = data[i * 4];
  return (lon, lat) => {
    const x = Math.floor(((((lon + 180) % 360) + 360) % 360) * (width / 360));
    const y = Math.min(height - 1, Math.max(0, Math.floor((90 - lat) * (height / 180))));
    return wet[y * width + x] > 127;
  };
}
