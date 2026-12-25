// Measures the sea and the sky of Ship view on the graphics chip, and takes pictures of them.
// Run: node tests/visual/scene.mjs [sea | look [name ...]]      Pictures: tests/visual/out/
import { mkdirSync } from 'node:fs';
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
  const p = await browser.newPage({ viewport: { width, height } });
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

await browser.close();
await server.close();
console.log(problems.length ? `${problems.length} problem(s):\n${problems.join('\n')}` : 'no problems');
process.exit(problems.length ? 1 : 0);
