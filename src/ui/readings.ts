import { compass, type Conditions, type Sea } from '../weather/conditions';

/** One value on a card, ready to print. */
export interface Reading {
  label: string;
  value: string;
  unit: string;
  more: string;
  /** Degrees from north in which the wind or the water is going. */
  towards?: number;
}

const LOADING = '…';
const NOTHING = '–';

/** The six values of a card, always in the same order. */
export function readings(c: Conditions): Reading[] {
  const reading = <T>(label: string, from: T | null | undefined, write: (value: T) => Omit<Reading, 'label'>): Reading =>
    from == null ? { label, value: from === null ? NOTHING : LOADING, unit: '', more: '' } : { label, ...write(from) };
  const sea = (s: Sea): Omit<Reading, 'label'> => ({ value: s.metres.toFixed(1), unit: 'm', more: `${compass(s.from)}, ${Math.round(s.seconds)} s`, towards: (s.from + 180) % 360 });
  return [
    reading('Wind', c.wind, (w) => ({ value: String(Math.round(w.knots)), unit: 'kn', more: `${compass(w.from)}, force ${w.force}`, towards: (w.from + 180) % 360 })),
    reading('Waves', c.waves, sea),
    reading('Swell', c.swell, sea),
    reading('Current', c.current, (s) => ({ value: s.knots.toFixed(1), unit: 'kn', more: `to ${compass(s.towards)}`, towards: s.towards })),
    reading('Rain', c.rain, (mm) => ({ value: mm.toFixed(1), unit: 'mm/h', more: c.clouds == null ? '' : `${Math.round(c.clouds)}% cloud` })),
    reading('Pressure', c.pressure, (p) => ({ value: String(Math.round(p)), unit: 'hPa', more: '' })),
  ];
}
