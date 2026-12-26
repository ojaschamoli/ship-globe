import type { Status } from './native/position';
import type { ClosedRun } from './native/saver';
import { Way } from './route/way';
import { settings } from './settings';
import { ShipWatch } from './ship/watch';
import { LiveWeather, startWorker } from './weather/live';
import { sailing, type Level } from './weather/plan';

/** The app's scheduled job, which has opened this page without a screen. */
declare const host: {
  order(): string;
  done(report: string): void;
};

/** @prop again saves also when the last save is still good */
const { status, level, again } = JSON.parse(host.order()) as { status: Status; level: Level; again: boolean };

/** Knows the ship as the open app does, except for the way it has come. */
const watch = new ShipWatch({ watch: (tell) => tell(status), track: async () => [] });
const { route } = settings;
if (route) watch.route = { way: new Way(route.line), speedKn: route.speedKn };
const now = (): number => watch.now();

/** Saves in the same way as the open app. */
async function save(): Promise<Pick<ClosedRun, 'trouble' | 'bytes'>> {
  const ship = sailing((ms) => watch.at(ms), now());
  if (!ship) return { trouble: 'no position', bytes: 0 };
  const saved = await new LiveWeather(startWorker(), now).save({ ship, level, again });
  return { trouble: saved && !saved.complete ? 'cut off' : null, bytes: saved?.bytes ?? 0 };
}

host.done(JSON.stringify(await save()));
