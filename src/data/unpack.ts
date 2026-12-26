/** Newer browsers have this. It is much faster than a loop, so the picture does not stop. */
const { fromBase64 } = Uint8Array as { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> };

/** Page hosts serve common file types only, so other data travels as text inside JSON. */
export function bytesOf(file: ArrayBuffer): Uint8Array<ArrayBuffer> {
  const { data } = JSON.parse(new TextDecoder().decode(file)) as { data: string };
  if (fromBase64) return fromBase64(data);
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** The same, for data that is compressed as well. */
export const unpack = async (file: ArrayBuffer): Promise<ArrayBuffer> => new Response(new Blob([bytesOf(file)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
