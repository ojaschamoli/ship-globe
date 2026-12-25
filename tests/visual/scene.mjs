// Measures the sea and the sky of Ship view on the graphics chip, and takes pictures of them.
// Run: node tests/visual/scene.mjs [sea | film | look [name ...]]      Pictures: tests/visual/out/
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const [what = 'sea', ...names] = process.argv.slice(2);
const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0, hmr: false }, optimizeDeps: { include: ['three', 'astronomy-engine'] } });
await server.listen();
const url = `http://localhost:${server.httpServer.address().port}/tests/visual/scene.html`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];

async function page(width, height) {
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(process.env.RATIO ?? 1) });
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|software WebGL|swiftshader/i.test(m.text()) && problems.push(`${m.type()}: ${m.text().slice(0, 1500)}`));
  p.on('pageerror', (e) => problems.push(`crash: ${e.message}`));
  await p.goto(url);
  await p.waitForFunction(() => window.scene, null, { timeout: 30_000 });
  return p;
}

const SEAS = {
  calm: { windKn: 5, windFrom: 90, waves: { metres: 0.4, from: 90, seconds: 4 }, swell: null },
  breeze: { windKn: 18, windFrom: 250, waves: { metres: 2.1, from: 250, seconds: 6.4 }, swell: { metres: 1.2, from: 330, seconds: 11 } },
  swell: { windKn: 6, windFrom: 40, waves: { metres: 2.6, from: 200, seconds: 13 }, swell: { metres: 2.5, from: 200, seconds: 14 } },
  storm: { windKn: 45, windFrom: 300, waves: { metres: 8, from: 300, seconds: 11.5 }, swell: { metres: 3, from: 280, seconds: 15 } },
};

if (what === 'sea') {
  const p = await page(300, 200);
  for (const size of [128, 256]) {
    for (const [name, sea] of Object.entries(SEAS)) {
      const r = await p.evaluate(([sea, size]) => window.scene.sea(sea, size), [sea, size]);
      const number = (v) => v.toFixed(3);
      console.log(`${size} ${name.padEnd(7)} height ${number(r.height)} of ${number(r.asked)}   white ${number(r.foam)} of ${number(r.wanted)}   along ${number(r.along)}   against ${number(r.against)}`);
      if (Math.abs(r.height / r.asked - 1) > 0.05) problems.push(`${size} ${name}: the sea is ${number(r.height)} m high, not ${number(r.asked)} m`);
      if (r.along < 0.6 || r.along < r.against + 0.5) problems.push(`${size} ${name}: the waves do not run where the forecast says`);
      if (Math.abs(r.foam - r.wanted) > 0.01 + 0.4 * r.wanted) problems.push(`${size} ${name}: ${number(r.foam)} of the sea is white, not ${number(r.wanted)}`);
      if (r.error) problems.push(`${size} ${name}: graphics error ${r.error}`);
    }
  }
}

const NOON = Date.UTC(2026, 11, 24, 14, 0);
const AT = { ms: NOON, lon: -40, lat: 25, course: 60, speedKn: 13 };
const sky = (low, mid, high, rain = 0) => ({ clouds: { low, mid, high }, rain });
/** Around the ship in degrees, metres away and up. */
const SIDE = { around: 110, far: 330, up: 45 };
const SHOTS = {
  noon: { moment: { ...AT, sea: SEAS.breeze, ...sky(0.3, 0, 0.4) }, eye: SIDE },
  sunwards: { moment: { ...AT, sea: SEAS.breeze, ...sky(0.35, 0, 0.3) }, eye: { around: 340, far: 200, up: 20 } },
  sunset: { moment: { ...AT, ms: Date.UTC(2026, 11, 24, 19, 45), sea: SEAS.breeze, ...sky(0.3, 0.2, 0.6) }, eye: { around: 60, far: 260, up: 25, at: [0, 20, 0] } },
  dusk: { moment: { ...AT, ms: Date.UTC(2026, 11, 24, 20, 30), sea: SEAS.breeze, ...sky(0.2, 0.1, 0.4) }, eye: { around: 60, far: 260, up: 25, at: [0, 30, 0] } },
  moon: { moment: { ...AT, ms: Date.UTC(2026, 11, 25, 0, 30), sea: SEAS.breeze, ...sky(0.25, 0, 0.1) }, eye: { around: 260, far: 260, up: 25, at: [0, 60, 0] } },
  stars: { moment: { ...AT, ms: Date.UTC(2026, 11, 10, 2, 0), sea: SEAS.calm, ...sky(0.05, 0, 0) }, eye: { around: 330, far: 260, up: 20, at: [0, 110, 0], fov: 60 } },
  overcast: { moment: { ...AT, sea: SEAS.breeze, ...sky(1, 0.8, 0.5, 3) }, eye: SIDE },
  calm: { moment: { ...AT, sea: SEAS.calm, ...sky(0.15, 0, 0.6) }, eye: { around: 40, far: 330, up: 30 } },
  storm: { moment: { ...AT, sea: SEAS.storm, ...sky(0.9, 0.6, 0, 1) }, eye: { around: 200, far: 330, up: 35 } },
  near: { moment: { ...AT, sea: SEAS.breeze, ...sky(0.2, 0, 0.4) }, eye: { around: 250, far: 60, up: 9, at: [40, 0, 40] } },
  gale: { moment: { ...AT, sea: SEAS.storm, ...sky(0.6, 0.3, 0.3) }, eye: { around: 160, far: 90, up: 14, at: [0, 4, 0] } },
  above: { moment: { ...AT, sea: SEAS.breeze, ...sky(0.3, 0, 0.4) }, eye: { around: 110, far: 300, up: 420 } },
};

if (what === 'look') {
  const [width, height] = (process.env.SIZE ?? '960x600').split('x').map(Number);
  const p = await page(width, height);
  for (const name of names.length ? names : Object.keys(SHOTS)) {
    for (const ev of (process.env.EV ?? '0').split(',')) {
      const result = await p.evaluate((shot) => window.scene.look(shot), { ...SHOTS[name], ev: Number(ev), size: Number(process.env.WAVES ?? 128), ratio: Number(process.env.RATIO ?? 1), quick: !!process.env.QUICK });
      if (result.error) problems.push(`${name}: graphics error ${result.error}`);
      await p.screenshot({ path: `${OUT}scene-${name}${ev === '0' ? '' : ev}.png` });
      console.log(name.padEnd(9), ev, JSON.stringify(result, (_, v) => (typeof v === 'number' ? +v.toPrecision(3) : v)));
    }
  }
}

if (what === 'film') {
  // The forecast plays two hours a second. No picture may be much brighter or darker than the one before.
  const [width, height] = [240, 150];
  const SPEED = 2;
  const runs = names.length ? names : ['evening', 'morning', 'moonlight'];
  // At this place it is noon at 14:40 UTC.
  const starts = {
    evening: { ...AT, ms: Date.UTC(2026, 11, 10, 15), sea: SEAS.breeze, ...sky(0.35, 0.1, 0.4) },
    morning: { ...AT, ms: Date.UTC(2026, 11, 10, 3), sea: SEAS.breeze, ...sky(0.35, 0.1, 0.4) },
    moonlight: { ...AT, ms: Date.UTC(2026, 11, 24, 16), sea: SEAS.calm, ...sky(0.1, 0, 0.3) },
  };
  for (const run of runs) {
    const p = await page(width, height);
    const { bright, ms, error, strip } = await p.evaluate(([shot, hours]) => window.scene.film(shot, 12, hours), [{ moment: starts[run], eye: SIDE }, SPEED]);
    const jumps = bright.slice(1).map((v, i) => Math.abs(v - bright[i]));
    const worst = jumps.indexOf(Math.max(...jumps));
    console.log(run.padEnd(9), `brightness ${Math.min(...bright).toFixed(3)} to ${Math.max(...bright).toFixed(3)}, largest jump ${jumps[worst].toFixed(4)} after ${((worst / 30) * SPEED).toFixed(1)} h, ${(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(0)} ms a picture here`);
    console.log('  every 30 minutes:', bright.filter((_, i) => i % 5 === 0).map((v) => Math.round(v * 100)).join(' '));
    writeFileSync(`${OUT}scene-film-${run}.png`, Buffer.from(strip, 'base64'));
    if (jumps[worst] > 0.06) problems.push(`${run}: the light jumps by ${jumps[worst].toFixed(3)}`);
    if (error) problems.push(`${run}: graphics error ${error}`);
  }
}

await browser.close();
await server.close();
console.log(problems.length ? `${problems.length} problem(s):\n${problems.join('\n')}` : 'no problems');
process.exit(problems.length ? 1 : 0);
