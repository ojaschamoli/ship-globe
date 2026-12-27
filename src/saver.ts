import type { Status } from './native/position';
import type { ClosedRun } from './native/saver';
import { Way } from './route/way';
import { settings } from './settings';
import { ownerAt } from './ship/owner';
import { ShipWatch } from './ship/watch';
import { alertsFor } from './starlink/alerts';
import { Fleet } from './starlink/fleet';
import { Lookout } from './starlink/lookout';
import { type Get, Supply } from './starlink/supply';
import { LiveWeather, startWorker } from './weather/live';
import { sailing, type Level } from './weather/plan';
import { DiskVault } from './weather/vault';

/** The app's scheduled job, which has opened this page without a screen. */
declare const host: {
  order(): string;
  /** Gets a text from the internet. Status 0 without a connection. */
  get(url: string): string;
  /** When to tell the owner of a satellite. */
  alerts(list: string): void;
  done(report: string): void;
};

/** @prop again saves also when the last save is still good */
const { status, level, again } = JSON.parse(host.order()) as { status: Status; level: Level; again: boolean };

/** Knows the ship as the open app does, except for the way it has come. */
const watch = new ShipWatch({ watch: (tell) => tell(status), track: async () => [] });
const { route } = settings;
if (route) watch.route = { way: new Way(route.line), speedKn: route.speedKn };
const now = (): number => watch.now();

const get: Get = async (url) => {
  const answer = JSON.parse(host.get(url)) as Awaited<ReturnType<Get>>;
  if (!answer.status) throw new Error('no connection');
  return answer;
};

/** The list of satellites goes on being new, and with it the alerts. The job only runs on a WiFi. */
async function lookOut(): Promise<void> {
  const supply = new Supply(new DiskVault(indexedDB), get, async () => true, now);
  await supply.look();
  if (!settings.alert) return;
  const lookout = new Lookout(new Fleet(), supply, (ms) => ownerAt(watch, ms), now);
  if (!(await lookout.look())) return;
  host.alerts(JSON.stringify(alertsFor(lookout.chances!.passes, (ms) => ownerAt(watch, ms)?.course ?? null, settings.shipTime, now())));
}

/** Saves in the same way as the open app. */
async function save(): Promise<Pick<ClosedRun, 'trouble' | 'bytes'>> {
  const ship = sailing((ms) => watch.at(ms), now());
  if (!ship) return { trouble: 'no position', bytes: 0 };
  const saved = await new LiveWeather(startWorker(), now).save({ ship, level, again });
  return { trouble: saved && !saved.complete ? 'cut off' : null, bytes: saved?.bytes ?? 0 };
}

// What goes wrong with the satellites must not stop the forecast.
await lookOut().catch(console.error);
host.done(JSON.stringify(await save()));
