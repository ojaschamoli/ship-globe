import { formatMoment } from './timeline';

const HOUR = 3_600_000;
/** From this age on, the owner is told plainly. */
const OLD = 48 * HOUR;

export interface Status {
  /** The last download failed. */
  failing: boolean;
  /** The weather for the shown time is not here yet. */
  loading: boolean;
  now: number;
  /** The time shown on the map. */
  time: number;
  /** When the forecast was calculated. */
  run: number;
  source: string;
  layer: string;
  layerEnd: number;
  forecastEnd: number;
}

const dayAndMonth = (ms: number): string => formatMoment(ms).split(',')[0];

/** What stands next to the colour key: the source and its age, or what the owner should know first. */
export function statusLine(s: Status): { text: string; warn: boolean } {
  if (s.loading && s.failing) return { text: 'No connection, trying again', warn: true };
  if (s.loading) return { text: 'Loading weather', warn: false };
  if (s.now > s.forecastEnd) return { text: `This forecast ended ${dayAndMonth(s.forecastEnd)}`, warn: true };
  if (s.time > s.layerEnd + HOUR) return { text: `${s.layer} end ${dayAndMonth(s.layerEnd)}`, warn: true };
  if (s.now - s.run > OLD) return { text: `Forecast is ${Math.floor((s.now - s.run) / (24 * HOUR))} days old`, warn: true };
  const [day, time] = formatMoment(s.run).split(', ');
  return { text: `${s.source.split(' (')[0]}, ${day.slice(4)} ${time} UTC`, warn: false };
}

