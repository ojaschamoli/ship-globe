import { valuesOf, type Band } from '../data/pack';
import { readPng } from '../data/png';
import type { Frame, LayerId } from './store';

export type Fields = Omit<Frame, 'time'>;

/** What a weather file holds. */
export interface Shape {
  layer: LayerId;
  width: number;
  height: number;
  bands: Band[];
}

/** Opens downloaded weather files and makes the fields of one step out of them. */
export interface Reader {
  /** Hands over a file. The reader keeps it. */
  add(name: string, picture: ArrayBuffer): void;
  /** Fails when the file is damaged or was never added. */
  frame(name: string, shape: Shape, index: number): Promise<Fields>;
}

/** Opened files kept in memory (2 to 8 MB each). The pictures themselves are all kept. */
const KEEP_OPEN = 9;
/** Waves in deep water travel 1.56 metres a second for every second of period. */
const WAVE_SPEED = 1.56;

interface File {
  picture: ArrayBuffer;
  plain?: Promise<Uint8Array>;
  usedAt: number;
}

/** Does the work right here. The page runs it in a worker, so the picture never waits for it. */
export class LocalReader implements Reader {
  private readonly files = new Map<string, File>();
  private uses = 0;

  add(name: string, picture: ArrayBuffer): void {
    this.files.set(name, { picture, usedAt: 0 });
  }

  async frame(name: string, { layer, width, height, bands }: Shape, index: number): Promise<Fields> {
    const file = this.files.get(name);
    if (!file) throw new Error(`${name} has not been downloaded`);
    file.usedAt = ++this.uses;
    file.plain ??= readPng(file.picture).then((grey) => {
      if (grey.width !== width) throw new Error(`${name} is ${grey.width} points wide, not ${width}`);
      return grey.bytes;
    });
    this.closeOldest();
    const plain = await file.plain;
    const cells = width * height;
    const start = index * bands.length * cells;
    if (plain.length < start + bands.length * cells) throw new Error(`${name} is too short`);
    return fields(layer, bands.map((_, b) => plain.subarray(start + b * cells, start + (b + 1) * cells)), bands);
  }

  private closeOldest(): void {
    const open = [...this.files.values()].filter((f) => f.plain).sort((a, b) => b.usedAt - a.usedAt);
    for (const file of open.slice(KEEP_OPEN)) file.plain = undefined;
  }
}

function fields(layer: LayerId, planes: Uint8Array[], bands: Band[]): Fields {
  const values = (b: number): Float32Array => valuesOf(planes[b], bands[b]);
  const cells = planes[0].length;
  switch (layer) {
    case 'wind':
    case 'currents': {
      const [u, v] = [values(0), values(1)];
      const value = new Float32Array(cells);
      for (let i = 0; i < cells; i++) value[i] = Math.sqrt(u[i] * u[i] + v[i] * v[i]);
      return { value, u, v };
    }
    case 'waves':
    case 'swell': {
      const [value, period] = [values(0), values(2)];
      // Only 256 directions exist in the file, so their sines are worked out once.
      const every = valuesOf(Uint8Array.from({ length: 256 }, (_, byte) => byte), bands[1]);
      const east = every.map((from) => Math.sin(((from + 180) * Math.PI) / 180) * WAVE_SPEED);
      const north = every.map((from) => Math.cos(((from + 180) * Math.PI) / 180) * WAVE_SPEED);
      const from = planes[1];
      const u = new Float32Array(cells);
      const v = new Float32Array(cells);
      for (let i = 0; i < cells; i++) {
        // On land the height is missing (NaN), and that must reach the direction too.
        const seconds = value[i] > 0 && period[i] > 0 ? period[i] : value[i] * 0;
        u[i] = east[from[i]] * seconds;
        v[i] = north[from[i]] * seconds;
      }
      return { value, u, v, period };
    }
    case 'clouds':
      return { value: values(0), seen: values(1) };
    case 'pressure': {
      const [whole, part] = [values(0), values(1)];
      for (let i = 0; i < cells; i++) whole[i] += part[i];
      return { value: whole };
    }
    case 'rain':
      return { value: values(0) };
  }
}
