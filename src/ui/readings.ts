import { compass, type Conditions, type Waves } from '../weather/conditions';

/** One value on a card, ready to print. */
export interface Reading {
  label: string;
  value: string;
  unit: string;
  more: string;
  /** Degrees from north in which the wind or the water is going. */
  towards?: number;
}

export type ReadingId = keyof Conditions;

/** The values of a card in the order they stand there, and the ones it shows when it is opened. */
export const ON_CARD: readonly ReadingId[] = ['wind', 'waves', 'swell', 'currents', 'rain', 'pressure'];
export const WHEN_OPEN: readonly ReadingId[] = ['gusts', 'air', 'sea'];

const LOADING = '…';
const NOTHING = '–';

/** A whole number, with a real minus sign and without a sign on zero. */
const whole = (value: number): string => String(Math.round(value) + 0).replace('-', '−');

export function readings(c: Conditions): Record<ReadingId, Reading> {
  const reading = <T>(label: string, from: T | null | undefined, write: (value: T) => Partial<Reading>): Reading => {
    const empty = { label, value: from === null ? NOTHING : LOADING, unit: '', more: '' };
    return from == null ? empty : { ...empty, ...write(from) };
  };
  const waves = ({ metres, from, seconds }: Waves): Partial<Reading> => {
    const height = { value: metres.toFixed(1), unit: 'm' };
    if (from === undefined || seconds === undefined) return height;
    return { ...height, more: `${compass(from)}, ${Math.round(seconds)} s`, towards: (from + 180) % 360 };
  };
  const plain = (unit: string) => (value: number) => ({ value: whole(value), unit });
  return {
    wind: reading('Wind', c.wind, (w) => ({ value: whole(w.knots), unit: 'kn', more: `${compass(w.from)}, force ${w.force}`, towards: (w.from + 180) % 360 })),
    gusts: reading('Gusts', c.gusts, plain('kn')),
    waves: reading('Waves', c.waves, waves),
    swell: reading('Swell', c.swell, waves),
    currents: reading('Current', c.currents, (s) => ({ value: s.knots.toFixed(1), unit: 'kn', more: `to ${compass(s.towards)}`, towards: s.towards })),
    rain: reading('Rain', c.rain, (mm) => ({ value: mm.toFixed(1), unit: 'mm/h', more: c.clouds == null ? '' : `${whole(c.clouds)}% cloud` })),
    clouds: reading('Clouds', c.clouds, plain('%')),
    pressure: reading('Pressure', c.pressure, plain('hPa')),
    air: reading('Air', c.air, plain('°C')),
    sea: reading('Sea', c.sea, plain('°C')),
  };
}
