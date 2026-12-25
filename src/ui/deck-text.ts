import type { SeaState } from '../ship3d/sea-state';
import { compass } from '../weather/conditions';
import { offBow } from './bow';

/** What Ship view knows about the sea. */
interface Sea {
  sea: SeaState | null;
  note: string;
  waits: boolean;
}

/** The two lines of Ship view: the wind as seen from the bridge, and the waves. @param course null when nobody knows it */
export function deckText({ sea, note, waits }: Sea, course: number | null): { wind: string; waves: string } {
  if (!sea || waits) return { wind: note, waves: '' };
  const { windKn, windFrom, waves: { metres } } = sea;
  const knots = Math.round(windKn);
  const from = course === null ? ` from ${compass(windFrom)}` : `, ${offBow(windFrom, course).text}`;
  return { wind: knots ? `Wind ${knots} kn${from}` : 'No wind', waves: note || `Waves ${metres.toFixed(1)} m` };
}
