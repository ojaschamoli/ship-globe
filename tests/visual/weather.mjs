// Real forecast files for the picture tests: recorded on the first run, and played back after
// that as slowly as over a ship's link. To record new ones, delete tests/visual/recorded/.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { weatherServer } from '../unit/weather-server.ts';

const { request } = createRequire(import.meta.url)('playwright');
const FILES = new URL('./recorded/', import.meta.url).pathname;
export const SERVER = /^https:\/\/openmeteo\.s3(\.us-west-2)?\.amazonaws\.com\/(data_spatial\/[^?]+)$/;
/** Milliseconds before an answer comes. */
const DELAY = 300;

mkdirSync(FILES, { recursive: true });
if (!existsSync(`${FILES}at.json`)) writeFileSync(`${FILES}at.json`, JSON.stringify({ at: Date.now() }));
/** The server deletes files after a week, so for the tests it is always the moment of the recording. */
export const at = JSON.parse(readFileSync(`${FILES}at.json`, 'utf8')).at;

export const isWeather = (url) => SERVER.test(url);

let server;
const answers = new Map();
export const recorded = { fetched: 0 };

/** One answer of the server, from the recording if there is one. */
async function answer(url, range) {
  const path = SERVER.exec(url)[2];
  const name = `${FILES}${createHash('sha256').update(`${path} ${range}`).digest('hex').slice(0, 24)}`;
  if (existsSync(`${name}.json`)) return { ...JSON.parse(readFileSync(`${name}.json`, 'utf8')), body: readFileSync(`${name}.bin`) };
  server ??= await request.newContext({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined });
  // Only a page from another site gets the headers that let it read the answer.
  const res = await server.get(url, { headers: { origin: 'https://localhost', ...(range && { range }) }, maxRetries: 3 });
  const body = await res.body();
  if (!res.ok()) throw new Error(`${res.status()} for ${path}. If the recording is older than a week, delete ${FILES}`);
  const all = res.headers();
  const headers = Object.fromEntries(['content-type', 'content-range', 'etag', 'access-control-allow-origin', 'access-control-expose-headers'].flatMap((h) => (all[h] ? [[h, all[h]]] : [])));
  writeFileSync(`${name}.bin`, body);
  writeFileSync(`${name}.json`, JSON.stringify({ path, range, status: res.status(), headers }));
  recorded.fetched++;
  return { status: res.status(), headers, body };
}

/** Stands between a page and the weather server. The test can cut the connection (page.link.online = false), or make it faster. */
export async function playWeather(page) {
  const link = (page.link = { online: true, delay: DELAY, asked: 0, bytes: 0, wrong: [] });
  await page.clock.setFixedTime(new Date(at));
  await page.route(SERVER, async (route) => {
    const url = route.request().url();
    const range = route.request().headers().range ?? '';
    const key = `${url} ${range}`;
    link.asked++;
    try {
      if (!link.online) {
        await new Promise((go) => setTimeout(go, link.delay));
        return await route.abort('internetdisconnected');
      }
      if (!answers.has(key)) answers.set(key, answer(url, range));
      const [{ status, headers, body }] = await Promise.all([answers.get(key), new Promise((go) => setTimeout(go, link.delay))]);
      // The connection may break while an answer is on its way.
      if (!link.online) return await route.abort('internetdisconnected');
      link.bytes += body.length;
      await route.fulfill({ status, headers, body });
    } catch (error) {
      answers.delete(key);
      // A page may give up a request, or be closed, while the answer is on its way.
      if (!/already handled|closed|Invalid InterceptionId/i.test(error.message)) link.wrong.push(error.message.split('\n')[0]);
      await route.abort().catch(() => {});
    }
  });
}

/** The same server with made-up files, for tests that need thousands of them. Every cell tells its own place. */
export async function playMadeUp(page) {
  const run = Math.floor((at - 8 * 3_600_000) / 21_600_000) * 21_600_000;
  const { fetcher, state } = (page.made = weatherServer(run));
  await page.route(SERVER, async (route) => {
    try {
      const res = await fetcher(route.request().url(), { headers: route.request().headers() });
      const headers = { ...Object.fromEntries(res.headers), 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, Content-Range' };
      await route.fulfill({ status: res.status, headers, body: Buffer.from(await res.arrayBuffer()) });
    } catch {
      await route.abort('internetdisconnected').catch(() => {});
    }
  });
  return state;
}
