// Opens the built page at the owner's screen sizes, takes pictures, and fails on any
// error or any request to another site.
// Run: npm run build && npm run shots -- [name ...]      Pictures: tests/visual/out/
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../dist/', import.meta.url).pathname;
const OUT = new URL('./out/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png' };

/** Drawn at one pixel per point: this machine has no graphics chip, and sharper pictures take minutes. */
export const SCREENS = {
  phone: { width: 360, height: 800, deviceScaleFactor: 1 },
  tall: { width: 412, height: 915, deviceScaleFactor: 1 },
  tablet: { width: 800, height: 1280, deviceScaleFactor: 1 },
  wide: { width: 1280, height: 800, deviceScaleFactor: 1 },
};

export function serve() {
  const server = createServer((req, res) => {
    const file = join(ROOT, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '/index.html'));
    if (!existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

export async function open(browser, url, screen, problems) {
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: screen.deviceScaleFactor, hasTouch: true, reducedMotion: screen.reducedMotion });
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|software WebGL|swiftshader/i.test(m.text()) && problems.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`crash: ${e.message}`));
  page.on('request', (r) => !r.url().startsWith(url) && !/^(blob|data):/.test(r.url()) && problems.push(`asked another site: ${r.url()}`));
  await page.goto(url);
  await page.waitForFunction(() => window.shipGlobe?.ready(), null, { timeout: 60_000 });
  return page;
}

export const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

mkdirSync(OUT, { recursive: true });

/** Turns the globe to a place, `closer` zoom steps in from the whole planet, and waits until it is drawn. */
export async function look(page, { lon, lat, closer = 0, layer = 'wind', pressure = false }) {
  await page.evaluate(([lon, lat, closer, layer, pressure]) => {
    const { map, journey, setLayer } = window.shipGlobe;
    setLayer(layer, pressure);
    map.jumpTo({ center: [lon, lat], zoom: journey.fit + Math.log2(Math.cos((lat * Math.PI) / 180)) + closer });
  }, [lon, lat, closer, layer, pressure]);
  await page.waitForTimeout(600);
  await page.waitForFunction(() => window.shipGlobe.ready(), null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
}

/** Share of the picture that changed between two moments, from 0 to 1. */
export async function moved(page) {
  const box = await page.evaluate(() => ({ x: innerWidth * 0.2, y: innerHeight * 0.3, width: innerWidth * 0.6, height: innerHeight * 0.3 }));
  const one = await page.screenshot({ clip: box });
  await page.waitForTimeout(500);
  const two = await page.screenshot({ clip: box });
  return page.evaluate(async ([a, b]) => {
    const pixels = async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      const c = canvas.getContext('2d');
      c.drawImage(image, 0, 0);
      return c.getImageData(0, 0, image.width, image.height).data;
    };
    const [p, q] = [await pixels(a), await pixels(b)];
    let different = 0;
    for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 40) different++;
    return different / (p.length / 4);
  }, [one.toString('base64'), two.toString('base64')]);
}

const STEPS = {
  async planet(page, shot) {
    await shot('planet');
  },
  async weather(page, shot, problems) {
    await look(page, { lon: -40, lat: 45, closer: 2.4, pressure: true });
    await shot('wind');
    if ((await moved(page)) < 0.004) problems.push('the wind lines do not move');
  },
  async dateline(page, shot) {
    await look(page, { lon: 180, lat: 40, closer: 2.4 });
    await shot('dateline');
    await look(page, { lon: 180, lat: 10, closer: 4.6, layer: 'waves' });
    await shot('dateline-close');
  },
  async layers(page, shot) {
    for (const layer of ['waves', 'swell', 'currents', 'rain', 'clouds']) {
      await look(page, { lon: 75, lat: 2, closer: 2.3, layer });
      await shot(layer);
    }
  },
};

/** Which steps run on which screen. Together they cover every step and every screen. */
const PLAN = { phone: ['planet', 'layers'], tall: ['planet', 'dateline'], tablet: ['planet', 'weather'], wide: ['planet', 'weather'] };

async function run(only) {
  const { server, url } = await serve();
  const failed = [];
  const queue = Object.keys(PLAN).filter((name) => !only.length || only.includes(name));
  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const problems = [];
      const times = [];
      let last = Date.now();
      const lap = (what) => times.push(`${what} ${((Date.now() - last) / 1000).toFixed(0)}s`) && (last = Date.now());
      const browser = await launch();
      try {
        const page = await open(browser, url, SCREENS[name], problems);
        const shot = (what) => page.screenshot({ path: `${OUT}${name}-${what}.png` });
        lap('open');
        for (const step of PLAN[name]) {
          await STEPS[step](page, shot, problems);
          lap(step);
        }
      } catch (error) {
        problems.push(`stopped: ${error.message.split('\n')[0]}`);
      }
      await browser.close();
      console.log(`${name}: ${problems.length ? problems.join('\n  ') : 'fine'}   (${times.join(', ')})`);
      failed.push(...problems);
    }
  };
  await Promise.all([worker(), worker()]);
  server.close();
  process.exitCode = failed.length ? 1 : 0;
}

if (process.argv[1] === new URL(import.meta.url).pathname) await run(process.argv.slice(2));
