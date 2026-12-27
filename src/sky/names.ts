import type { Size } from './look';

/** How a name is written. */
export type LabelLook = 'chosen' | 'body' | 'compass' | 'bow' | 'shape' | 'star';

export interface Label {
  text: string;
  /** Its middle, or the star that it belongs to. */
  x: number;
  y: number;
  look: LabelLook;
  /** Written to the right of its place. */
  side: boolean;
}

interface Box extends Size {
  x: number;
  y: number;
}

const FONTS: Record<LabelLook, string> = {
  chosen: "700 17px 'B612', sans-serif",
  body: "700 15px 'B612', sans-serif",
  compass: "700 17px 'B612', sans-serif",
  bow: "700 15px 'B612', sans-serif",
  shape: "400 15px 'B612', sans-serif",
  star: "400 14px 'B612', sans-serif",
};
const INKS: Record<LabelLook, string> = { chosen: '#ffb43b', body: '#fff3d6', compass: '#f1f6f7', bow: '#ffb43b', shape: '#a9cfe6', star: '#cbd8de' };
const HIGH = 20;
/** From a star to the first letter of its name. */
const BESIDE = 11;

const apart = (a: Box, b: Box): boolean => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

/**
 * Leaves out the names that have no room, the last ones first.
 * @param wide pixels that a text needs
 * @param covered by buttons and panels
 */
export function placed(labels: Label[], wide: (text: string, look: LabelLook) => number, { width, height }: Size, covered: Box[] = []): Label[] {
  const taken: Box[] = [...covered];
  const list: Label[] = [];
  for (const label of labels) {
    const { text, look, y, side } = label;
    if (label.x < 0 || label.x > width || y < 0 || y > height) continue;
    const long = wide(text, look);
    const x = Math.min(width - long / 2 - 2, Math.max(long / 2 + 2, side ? label.x + BESIDE + long / 2 : label.x));
    const box = { x: x - long / 2, y: y - HIGH / 2, width: long, height: HIGH };
    if (!taken.every((other) => apart(box, other))) continue;
    taken.push(box);
    list.push({ ...label, x });
  }
  return list;
}

/** Writes the names over the sky. */
export class Names {
  private readonly pen: CanvasRenderingContext2D;
  private readonly widths = new Map<string, number>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.pen = canvas.getContext('2d')!;
  }

  /** @returns an empty page to draw on, in pixels of the page */
  clean({ width, height }: Size, ratio: number): CanvasRenderingContext2D {
    const { canvas, pen } = this;
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    return pen;
  }

  write(labels: Label[], size: Size, covered: Box[]): void {
    const { pen } = this;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    pen.lineWidth = 3.5;
    pen.strokeStyle = 'rgb(2 6 10 / 0.75)';
    for (const { text, x, y, look } of placed(labels, (text, look) => this.wide(text, look), size, covered)) {
      pen.font = FONTS[look];
      pen.fillStyle = INKS[look];
      pen.strokeText(text, x, y);
      pen.fillText(text, x, y);
    }
  }

  private wide(text: string, look: LabelLook): number {
    const key = look + text;
    let known = this.widths.get(key);
    if (known === undefined) {
      this.pen.font = FONTS[look];
      this.widths.set(key, (known = this.pen.measureText(text).width));
    }
    return known;
  }

  /** Measures again: the right letters have come. */
  forget(): void {
    this.widths.clear();
  }
}
