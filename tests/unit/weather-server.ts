import { readFileSync } from 'node:fs';
import type { Runs } from '../../src/weather/catalogue';

const HOUR = 3_600_000;
const file = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../fixtures/weather/${name}.om`, import.meta.url)));
const FILES = { regular: file('regular'), ocean: file('ocean'), fine: file('fine') };
const FILE_OF: Record<string, keyof typeof FILES> = { meteofrance_currents: 'ocean', meteofrance_sea_surface_temperature: 'ocean', ncep_gfs013: 'fine' };

/** A stand-in for the public weather server, with ranges and lists, and some ways to misbehave. */
export function weatherServer(run = Date.parse('2026-12-24T06:00:00Z')) {
  const state = {
    online: true,
    /** The address answers, but with the login page of the WiFi. */
    login: false,
    /** The WiFi lets nothing through, for example because the crew's data is used up. */
    blocked: false,
    /** The files are not there any more. */
    gone: false,
    /** This many answers from now on are cut short. */
    cut: 0,
    /** Every model has a new run from here. */
    run,
    days: 16,
    tag: 'one',
    delay: 0,
  };
  const asked: { path: string; range: string | null; bytes: number }[] = [];
  const open: Record<string, number> = {};
  /** The most requests there were at one time, by the name of the server. */
  const busy: Record<string, number> = {};
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const range = new Headers(init.headers).get('range');
    const path = String(url).split('/data_spatial/')[1];
    const entry = { path, range, bytes: 0 };
    asked.push(entry);
    const { host } = new URL(String(url));
    open[host] = (open[host] ?? 0) + 1;
    busy[host] = Math.max(busy[host] ?? 0, open[host]);
    try {
      await new Promise((go) => setTimeout(go, state.delay));
      init.signal?.throwIfAborted();
      if (!state.online) throw new TypeError('network down');
      if (state.login) return new Response('<html>Welcome aboard. Please log in.</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
      if (state.blocked) return new Response('Your data is used up', { status: 403 });
      if (path.endsWith('.json')) return Response.json(list(state.run, state.days));
      const [model, ...rest] = path.split('/');
      const time = /T(\d\d)(\d\d)\.om$/.exec(rest.at(-1)!);
      if (!time || state.gone) return new Response(null, { status: 404 });
      const whole = FILES[FILE_OF[model] ?? 'regular'];
      const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '')!;
      const start = from === '' ? Math.max(0, whole.length - Number(to)) : Number(from);
      const end = from === '' || to === '' ? whole.length : Math.min(whole.length, Number(to) + 1);
      let body = whole.slice(start, end);
      if (state.cut > 0) {
        state.cut--;
        body = body.slice(0, body.length >> 1);
      }
      entry.bytes = body.length;
      return new Response(body as BodyInit, { status: 206, headers: { 'Content-Range': `bytes ${start}-${end - 1}/${whole.length}`, ETag: `"${state.tag}"` } });
    } finally {
      open[host]--;
    }
  }) as typeof fetch;
  return { fetcher, state, asked, busy, bytes: () => asked.reduce((sum, a) => sum + a.bytes, 0), parts: () => asked.filter((a) => a.path.endsWith('.om')) };
}

const list = (run: number, days: number) => ({
  completed: true,
  reference_time: new Date(run).toISOString(),
  valid_times: Array.from({ length: days * 8 + 1 }, (_, i) => new Date(run + i * 3 * HOUR).toISOString()),
  variables: [],
});

/** The same run for every model, without asking a server. */
export function runsFrom(run: number, days = 16): Runs {
  const one = [{ at: run, times: Array.from({ length: days * 8 + 1 }, (_, i) => run + i * 3 * HOUR) }];
  return {
    ecmwf_ifs025: one, ecmwf_wam025: one, ncep_gfs013: one, ncep_gfs025: one, ncep_gfswave025: one,
    meteofrance_currents: one, meteofrance_sea_surface_temperature: one, jma_gsm: one,
  };
}
