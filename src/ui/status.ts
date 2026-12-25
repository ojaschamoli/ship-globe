import { formatMoment } from './timeline';

const HOUR = 3_600_000;
/** From this age on, the owner is told plainly. */
const OLD = 48 * HOUR;

export interface Status {
  /** The weather server did not answer when it was last asked. */
  lost: boolean;
  /** Something that belongs on the screen is still on its way. */
  loading: boolean;
  now: number;
  /** The time shown on the map. */
  time: number;
  /** Who calculated what is on the screen, and from which hour. Missing while there is nothing. */
  from?: { name: string; run: number };
  /** The last moment this layer has a forecast for. */
  layerEnd: number;
  /** What is saved of this layer for times without a connection goes up to here. */
  savedUntil?: number;
}

/** @prop source true when the text names the forecast, so that it can be tapped for another */
export interface Line {
  text: string;
  warn: boolean;
  source: boolean;
}

const dayAndMonth = (ms: number): string => formatMoment(ms).split(',')[0];
const age = (ms: number): string => (ms > OLD ? `${Math.floor(ms / (24 * HOUR))} days` : `${Math.max(0, Math.round(ms / HOUR))} h`);

/** What stands next to the colour key: the source and its age, or what the owner should know first. */
export function statusLine({ lost, loading, now, time, from, layerEnd, savedUntil }: Status): Line {
  const say = (text: string, warn = true, source = false): Line => ({ text, warn, source });
  if (lost && now > layerEnd) return say(`Saved forecast ended ${dayAndMonth(layerEnd)}`);
  if (loading || !from) {
    if (!lost) return say('Loading weather', false);
    return say(savedUntil && time > savedUntil ? `Nothing saved after ${dayAndMonth(savedUntil)}` : 'No connection, trying again');
  }
  if (time > layerEnd + HOUR) return say(`Forecast ends ${dayAndMonth(layerEnd)}`);
  if (lost) return say(`Offline, forecast ${age(now - from.run)} old`, true, true);
  if (now - from.run > OLD) return say(`Forecast is ${age(now - from.run)} old`, true, true);
  const [day, clock] = formatMoment(from.run).split(', ');
  return say(`${from.name}, ${day.slice(4)} ${clock} UTC`, false, true);
}
