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

export const SCREENS = {
  phone: { width: 360, height: 800, deviceScaleFactor: 2 },
  tall: { width: 412, height: 915, deviceScaleFactor: 2 },
  tablet: { width: 800, height: 1280, deviceScaleFactor: 1.5 },
  wide: { width: 1280, height: 800, deviceScaleFactor: 1.5 },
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
