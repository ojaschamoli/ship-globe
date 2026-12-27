// Opens the built page at the owner's screen sizes, takes pictures, and fails on any
// error or any request to another site.
// Run: npm run build && npm run shots -- [screen or screen:step ...]      Pictures: tests/visual/out/
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { Body, DefineStar, Equator, Horizon, Observer } from 'astronomy-engine';
import { sunAltitude } from '../../src/astro/sun.ts';
import { LIST, playCelestrak, starlinkList } from './celestrak.mjs';
import { pretendDevice } from './device.mjs';
import { at, isWeather, playMadeUp, playWeather, recorded, SERVER } from './weather.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../dist/', import.meta.url).pathname;
const OUT = new URL('./out/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm' };

/** Drawn at one pixel per point: this machine has no graphics chip, and sharper pictures take minutes. */
export const SCREENS = {
  phone: { width: 360, height: 800, deviceScaleFactor: 1 },
  /** A page of its own, where no layer has been open yet. */
  fresh: { width: 360, height: 800, deviceScaleFactor: 1 },
  /** What is left of a phone's screen between the bars of a browser. */
  short: { width: 360, height: 640, deviceScaleFactor: 1 },
  /** The same, for Ship view at many sizes. */
  small: { width: 360, height: 640, deviceScaleFactor: 1 },
  tall: { width: 412, height: 915, deviceScaleFactor: 1 },
  tablet: { width: 800, height: 1280, deviceScaleFactor: 1 },
  wide: { width: 1280, height: 800, deviceScaleFactor: 1 },
};

export function serve() {
  const server = createServer((req, res) => {
    const file = join(ROOT, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '/index.html'));
    if (!existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    if (!TYPES[extname(file)]) return void res.writeHead(415).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file)] });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

/**
 * A new page that writes down every error and every request to another site.
 * The recorded weather is from an evening: with the light of the sun every picture would be a red one.
 */
export async function blank(browser, url, screen, problems, light = 'day') {
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: screen.deviceScaleFactor, hasTouch: true, reducedMotion: screen.reducedMotion });
  // Longer than anything takes here, and short enough to learn of a failure soon.
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|software WebGL|swiftshader/i.test(m.text()) && problems.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`crash: ${e.message}`));
  page.on('request', (r) => !r.url().startsWith(url) && !isWeather(r.url()) && !LIST.test(r.url()) && !/^(blob|data):/.test(r.url()) && problems.push(`asked another site: ${r.url()}`));
  await playWeather(page);
  await playCelestrak(page);
  await page.addInitScript(() => (window.seen = (selector) => [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((e) => e.textContent).join()));
  await page.addInitScript((light) => localStorage.getItem('ship-globe') ?? localStorage.setItem('ship-globe', JSON.stringify({ light })), light);
  return page;
}

/** Reads what is on the screen. Hidden words do not count. */
const reader = (page) => (selector) => page.evaluate((s) => window.seen(s), selector);

export const opened = (page) => page.waitForFunction(() => window.shipGlobe?.ready(), null, { timeout: 60_000 });
const round = (degrees) => (((degrees % 360) + 540) % 360) - 180;
/** Which way the Sky page looks, and how many degrees it shows over its longer side. */
const skyAim = (page) => page.evaluate(() => {
  const { basis: { back }, wide } = window.shipGlobe.sky;
  return { azimuth: ((Math.atan2(-back[0], back[2]) * 180) / Math.PI + 360) % 360, altitude: (Math.asin(-back[1]) * 180) / Math.PI, wide };
});
/** Turns the dark sky somewhere, as a finger would. */
const skyLook = (page, { azimuth, altitude, wide }) => page.evaluate(([azimuth, altitude, wide]) => {
  const { sky } = window.shipGlobe;
  sky.follows = false;
  sky.aim = { azimuth, altitude, roll: 0 };
  sky.fov = wide;
}, [azimuth, altitude, wide]).then(() => page.waitForTimeout(700));
/** The stars are there, with their names in the right letters. */
const skyDrawn = (page) => page.waitForFunction(() => window.shipGlobe.sky.key && document.fonts.status === 'loaded', null, { timeout: 30_000 }).then(() => page.waitForTimeout(400));
/** Panels have come or gone, also on a busy computer. */
const still = (page) => page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running'), null, { timeout: 10_000 });
/** The words follow the map with the next picture. */
const says = (page, selector, start) => page.waitForFunction(([selector, start]) => window.seen(selector).startsWith(start), [selector, start], { timeout: 10_000 }).then(() => true, () => false);

/** Everything that belongs on the screen has come: the map, its weather and the numbers. */
const settled = (page) =>
  page.waitForFunction(() => {
    const { ready, globe, clock, store } = window.shipGlobe;
    if (!ready() || !globe.shown(clock.time)?.exact) return false;
    if (globe.weather > 0.5 && globe.pressure && !store.pair('pressure', clock.time)?.exact) return false;
    return ![...document.querySelectorAll('.card .cell b, .pin-flag')].some((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.textContent.includes('…'));
  }, null, { timeout: 45_000 })
    // The words follow the map a moment later.
    .then(() => page.waitForTimeout(200));

export async function open(browser, url, screen, problems) {
  const page = await blank(browser, url, screen, problems);
  await page.goto(url);
  await opened(page);
  return page;
}

export const launch = (args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']) => chromium.launch({ args });

mkdirSync(OUT, { recursive: true });

/** Turns the globe to a place, `closer` zoom steps in from the whole planet, and waits until it is drawn. */
export async function look(page, { lon, lat, closer = 0, layer = 'wind', pressure = false }) {
  await page.evaluate(([lon, lat, closer, layer, pressure]) => {
    const { map, journey, setLayer } = window.shipGlobe;
    setLayer(layer, pressure);
    map.jumpTo({ center: [lon, lat], zoom: journey.fit + Math.log2(Math.cos((lat * Math.PI) / 180)) + closer });
  }, [lon, lat, closer, layer, pressure]);
  await page.waitForTimeout(600);
  await settled(page);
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

/** Everything that must fit on the screen, keep clear of the rest and be big enough for a wet thumb. */
const checkLayout = (page) =>
  page.evaluate(() => {
    const found = [];
    const seen = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const panels = ['.card', '.sheet:not([hidden])', '.menu-button', '.find-button', '.weather-buttons', '.planet-button', '.ship-button', '.chart-button', '.console', '.mover', '.film', '.board', '.above', '.starlink .ship-button', '.looks', '.red-light', '.foot', '.tabs', '.hint', '.note:not(:empty)', '.moment'].map((s) => [s, document.querySelector(s)]).filter(([, e]) => e && seen(e));
    const boxes = panels.map(([name, e]) => [name, e.getBoundingClientRect()]);
    const sheet = document.querySelector('.sheet:not([hidden])');
    const place = sheet?.scrollTop;
    if (sheet && sheet.scrollWidth > sheet.clientWidth) found.push(`the sheet is ${sheet.scrollWidth - sheet.clientWidth} pixels too wide`);
    for (const [name, b] of boxes) {
      if (sheet && !name.startsWith('.sheet')) continue;
      if (b.left < 0 || b.top < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5) found.push(`${name} is cut off`);
      if (!sheet) for (const [other, c] of boxes) if (name < other && b.left < c.right - 0.5 && c.left < b.right - 0.5 && b.top < c.bottom - 0.5 && c.top < b.bottom - 0.5) found.push(`${name} covers ${other}`);
    }
    for (const e of document.querySelectorAll(sheet ? '.sheet button, .sheet summary, .sheet input:not([type=radio], [type=checkbox]), .pick label, .choices label, .toggles label' : '#ui button, #ui input, .page button, .page input, .tabs button, .scale')) {
      if (!seen(e)) continue;
      if (sheet || e.closest('.targets, .foot')) e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const b = e.getBoundingClientRect();
      // Feel for the edges, as a thumb would: some targets are larger than they look.
      const target = e.className === 'fold' ? e.closest('.card') : e;
      const reach = (dx, dy) => {
        let n = 0;
        while (n < 60 && target.contains(document.elementFromPoint(b.left + b.width / 2 + dx * n, b.top + b.height / 2 + dy * n))) n++;
        return n;
      };
      const [wide, high] = [reach(1, 0) + reach(-1, 0) - 1, reach(0, 1) + reach(0, -1) - 1];
      const over = wide < 0 && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      if (over) found.push(`${e.className || e.textContent.trim()} lies under ${over.tagName} ${over.id || over.className || over.parentElement.className}`);
      else if (wide < 47 || high < 47) found.push(`${e.className || e.textContent.trim()} is only ${wide} by ${high}`);
    }
    // Every word must lie inside its own button or panel.
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = words.nextNode(); node; node = words.nextNode()) {
      const home = node.parentElement.closest('button, summary, .card, .console, .mover, .film, .board, .foot, .hint, .note, .pick label, .toggles label, .set');
      if (!home || !node.textContent.trim() || !seen(node.parentElement) || node.parentElement.closest('.days, #map')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const [b, c] = [range.getBoundingClientRect(), home.getBoundingClientRect()];
      // What scrolls may go on below its edge.
      const scrolls = /^(board|foot)$/.test(home.className);
      if (b.left < c.left - 1 || b.right > c.right + 1 || (!scrolls && (b.top < c.top - 1 || b.bottom > c.bottom + 1))) found.push(`"${node.textContent.trim()}" sticks out of its panel`);
    }
    // The line about the layer stands beside the time where a screen is low.
    const [time, line] = ['.reading b + span', '.key-head > :is(b, button, .status)'].map((s) => [...document.querySelectorAll(s)].filter((e) => seen(e) && e.textContent).map((e) => e.getBoundingClientRect()));
    if (time[0] && line.some((b) => b.left < time[0].right + 6 && b.top < time[0].bottom && b.bottom > time[0].top)) found.push('the line about the layer runs into the time');
    // The next picture shows the sheet as it opened.
    if (sheet) sheet.scrollTop = place;
    return found;
  });

/** Average brightness of the map, from 0 to 255. Runs in the page. */
const brightness = async () => {
  const { map } = window.shipGlobe;
  const shown = new Promise((ok) => map.once('render', () => createImageBitmap(map.getCanvas(), { resizeWidth: 64, resizeHeight: 64 }).then(ok)));
  map.triggerRepaint();
  const canvas = new OffscreenCanvas(64, 64);
  const c = canvas.getContext('2d');
  c.drawImage(await shown, 0, 0);
  const { data } = c.getImageData(0, 0, 64, 64);
  return data.reduce((sum, v, i) => (i % 4 < 3 ? sum + v : sum), 0) / (64 * 64 * 3);
};

/** The brightest red on the whole page, and the brightest green or blue, from 0 to 255. */
const brightest = async (page) => {
  const picture = await page.screenshot();
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const c = canvas.getContext('2d');
    c.drawImage(image, 0, 0);
    const p = c.getImageData(0, 0, image.width, image.height).data;
    let [red, other] = [0, 0];
    for (let i = 0; i < p.length; i += 4) {
      if (p[i] > red) red = p[i];
      if (p[i + 1] > other) other = p[i + 1];
      if (p[i + 2] > other) other = p[i + 2];
    }
    return { red, other };
  }, picture.toString('base64'));
};

/** Text that is hard to read on the red screen: less red than this, from 0 to 255, on a dark ground. */
const dimText = (page) =>
  page.evaluate(() => {
    const red = (color) => Number(color.match(/[\d.]+/)[0]);
    const words = (el) => [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent.trim()).join('');
    return [...document.querySelectorAll('#screen *:not(#map *)')].filter((el) => words(el) && el.checkVisibility() && red(getComputedStyle(el).color) < 200).map((el) => `"${words(el).slice(0, 30)}" is too dim (${red(getComputedStyle(el).color)})`);
  });

const shipOnScreen = (page) =>
  page.evaluate(() => {
    const { map, watch, clock } = window.shipGlobe;
    const s = watch.at(clock.time);
    const p = map.project([s.lon, s.lat]);
    return { x: p.x + map.getContainer().offsetLeft, y: p.y, lon: s.lon, lat: s.lat };
  });

/** The map has come to rest, and no panel lies over the ship. */
async function uncovered(page, problems, what) {
  await page.waitForTimeout(100);
  await page.waitForFunction(() => window.shipGlobe.ready() && !window.shipGlobe.map.isMoving(), null, { timeout: 20_000 });
  const { x, y } = await shipOnScreen(page);
  const on = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('#map, .card, .console, button')?.className ?? 'nothing', [x, y]);
  if (!on.includes('map')) problems.push(`${what} the ship is at ${x.toFixed()}, ${y.toFixed()}, under ${on}`);
}

/** Fingers on the screen, as many as there are ways from one place to another. */
async function touch(page, ways, { steps = 8, pause = 40 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const points = (share) => ways.map(([[x, y], [toX, toY]], id) => ({ id, x: x + (toX - x) * share, y: y + (toY - y) * share }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(pause);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(i / steps) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
/** Two fingers around the middle of the map, moving apart or together. */
async function pinch(page, from, to) {
  const { x, y, width, height } = await page.locator('#map').boundingBox();
  const [middle, high] = [x + width / 2, y + height * 0.45];
  await touch(page, [-1, 1].map((side) => [[middle + (side * from) / 2, high], [middle + (side * to) / 2, high]]));
}

/** Puts a finger on the time slider. */
const seek = async (page, ms) => {
  const [from, to] = await page.evaluate(() => window.shipGlobe.store.range(Date.now()));
  const { x, y, width, height } = await page.locator('.scale').boundingBox();
  await page.mouse.click(x + (width * (ms - from)) / (to - from), y + height / 2);
};

/** Ship view has been built, in a quiet moment on the weather map. */
const built = (page) => page.waitForFunction(() => window.shipGlobe.view.built || window.shipGlobe.view.failed, null, { timeout: 45_000 });
/** From the closest view of the map to the ship, as a computer without a graphics chip likes it. The step before may have left Ship view open. */
async function enterDeck(page) {
  if (await page.evaluate(() => window.shipGlobe.view.open)) return onDeck(page);
  await closest(page);
  await built(page);
  await page.tap('.ship-button');
  await page.evaluate(() => {
    const { view } = window.shipGlobe;
    view.quality.level = 3;
    view.fit();
  });
  await onDeck(page);
}
/** The flight is over, and the sea is the one of the forecast. */
const onDeck = (page) => page.waitForFunction(() => (({ view, outlook }) => view.stage === 'here' && !outlook.waits)(window.shipGlobe), null, { timeout: 45_000 }).then(() => page.waitForTimeout(600));
const offDeck = (page) => page.waitForFunction(() => !window.shipGlobe.view.active && window.shipGlobe.ready(), null, { timeout: 30_000 });
/** The owner takes the route away again. */
const dropRoute = async (page) => {
  await page.evaluate(() => window.shipGlobe.desk.open());
  await page.locator('#route').evaluate((e) => (e.scrollTop = 1e4));
  await page.tap('#route [data-do=remove]');
};
/** The closest view of the map, with the ship in the middle. */
const closest = async (page) => {
  const { lon, lat } = await shipOnScreen(page);
  await look(page, { lon, lat, closer: 6.2 });
};

const clock = (page) => page.evaluate(() => ({ time: window.shipGlobe.clock.time, live: window.shipGlobe.clock.live, playing: window.shipGlobe.clock.playing }));
const HOUR = 3_600_000;

/**
 * A track for the imitated device, with a position every ten minutes: from place to place at so many knots, or at rest for so many hours.
 * @param end in ms, when the last position was saved
 */
function trackOf(end, [lon, lat], ...legs) {
  const rows = [];
  const save = (speedKn, course) => rows.push([rows.length * 600_000, lat, lon, speedKn, course]);
  save(0, null);
  for (const { to, kn, lie } of legs) {
    if (lie) for (let i = 0; i < lie * 6; i++) save(0, null);
    if (!to) continue;
    const [east, north] = [(to[0] - lon) * Math.cos(((to[1] + lat) * Math.PI) / 360) * 60, (to[1] - lat) * 60];
    const steps = Math.round((Math.hypot(east, north) / kn) * 6);
    const [dx, dy] = [(to[0] - lon) / steps, (to[1] - lat) / steps];
    for (let i = 0; i < steps; i++) {
      [lon, lat] = [lon + dx, lat + dy];
      save(kn, ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360);
    }
  }
  const late = end - rows.at(-1)[0];
  return rows.map(([time, ...rest]) => [time + late, ...rest]);
}

/** Opens the logbook and runs the voyage with these words in its title. */
const runReplay = async (page, voyage) => {
  await page.tap('.menu-button');
  await page.tap('#menu [data-do=log]');
  await page.waitForFunction(() => document.querySelector('#log summary') && seen('#log .looking') === '', null, { timeout: 10_000 });
  const row = page.locator('#log details').filter({ hasText: voyage });
  if (!(await row.evaluate((e) => e.open))) await row.locator('summary').tap();
  await row.locator('[data-do=replayVoyage]').tap();
  await page.waitForFunction(() => (({ replay, globe }) => replay.on && replay.begun && !globe.flying)(window.shipGlobe), null, { timeout: 20_000 });
};
const film = (page) => page.evaluate(() => (({ share, playing }) => ({ share, playing }))(window.shipGlobe.replay.film));
/** The map has caught up with the ship of the replay, in the middle of what the panel leaves free. */
const caughtUp = (page) =>
  page.waitForFunction(() => {
    const { replay: { film }, map } = window.shipGlobe;
    const { lon, lat } = film.at(film.share).ship;
    const [ship, { left, top, width }] = [map.project([lon, lat]), map.getContainer().getBoundingClientRect()];
    const free = document.querySelector('.film').getBoundingClientRect().top - top;
    return Math.hypot(ship.x - width / 2, ship.y - free / 2) < 6 && map.areTilesLoaded();
  }, null, { timeout: 10_000 }).then(() => page.waitForTimeout(300)).then(() => true, () => false);
/** Pulls the slider of a replay from one share to another. @param held what to do with the finger still on it */
const pull = async (page, from, to, held) => {
  const { x, y, width, height } = await page.locator('.film input').boundingBox();
  const at = (share) => x + 10 + (width - 20) * share;
  await page.mouse.move(at(from), y + height / 2);
  await page.mouse.down();
  await page.mouse.move(at(to), y + height / 2, { steps: 4 });
  await held?.();
  await page.mouse.up();
};

/** The voyages in the logbook, as they are written there. */
const logged = (page) => page.$$eval('#log summary', (all) => all.map((e) => [...e.children].map((c) => c.textContent).join(' | ')));

/** Checks and shows what is on the screen, at many sizes. */
const atManySizes = (page, shot, problems) => async (what) => {
  for (const [width, height] of [[360, 740], [360, 640], [360, 560], [412, 700], [600, 700], [800, 1130], [1000, 560], [1280, 700], [1280, 620], [800, 360], [800, 300], [915, 330], [640, 360]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    await still(page);
    problems.push(...(await checkLayout(page)).map((p) => `${what} at ${width} by ${height}: ${p}`));
    if (what !== 'planet') await shot(`${what}-${width}x${height}`);
  }
};

const STEPS = {
  async planet(page, shot, problems) {
    problems.push(...(await checkLayout(page)));
    await shot('planet');
  },
  /** Every panel at many sizes: browsers and split screens take their share of a screen. */
  async layout(page, shot, problems) {
    const check = atManySizes(page, shot, problems);
    await check('planet');
    await page.setViewportSize({ width: 360, height: 640 });
    await page.evaluate(() => window.shipGlobe.globe.toPlace(-52, 42));
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await check('ship');
    await page.setViewportSize({ width: 360, height: 640 });
    await page.waitForTimeout(300);
    await page.touchscreen.tap(60, 340);
    await page.waitForFunction(() => document.querySelector('.card').dataset.kind === 'place', null, { timeout: 5000 });
    await check('place');
    await page.tap('.card .close');
  },
  /** The same for a ship that is bound for a port. Its port has no name, or a long one. */
  async 'layout-bound'(page, shot, problems) {
    const check = atManySizes(page, shot, problems);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: -4.2, lat: 36.1 }));
    await page.waitForFunction(() => window.shipGlobe.settings.route && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await look(page, { lon: -52, lat: 42, closer: 2.4 });
    await check('bound');
    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: -4.2, lat: 36.1, name: 'Puerto de la Luz (Las Palmas) Terminal' }));
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=ahead]');
    await check('ahead');
    await page.evaluate(() => window.shipGlobe.desk.open());
    await check('route');
    await page.locator('#route').evaluate((e) => (e.scrollTop = 1e4));
    await page.tap('#route [data-do=move]');
    await page.waitForFunction(() => document.querySelector('.ring') && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await check('mover');
    // Nothing to take hold of: the panel says what to do.
    await look(page, { lon: 100, lat: -40, closer: 3 });
    await page.waitForFunction(() => /^Zoom in/.test(window.seen('.mover-how')), null, { timeout: 5000 }).catch(() => problems.push('without a ring on the screen the panel does not say where there is one'));
    await page.tap('[data-do=moveDone]');
  },
  /** The camera hole and Android's own bars cover the edges of the screen. Our panels keep clear, the map does not. */
  async edges(page, shot, problems) {
    const cases = [['phone', 360, 800, [32, 0, 48, 0]], ['tall', 412, 915, [40, 0, 24, 0]], ['tall-sideways', 915, 412, [24, 48, 24, 44]], ['sideways', 800, 360, [24, 48, 0, 32]], ['small-tablet', 1280, 800, [32, 0, 48, 0]], ['tablet-upright', 960, 1536, [32, 0, 60, 0]], ['tablet', 1536, 960, [32, 0, 60, 0]]];
    for (const [name, width, height, edges] of cases) {
      await page.setViewportSize({ width, height });
      await page.evaluate((edges) => ['top', 'right', 'bottom', 'left'].forEach((side, i) => document.documentElement.style.setProperty(`--safe-area-inset-${side}`, `${edges[i]}px`)), edges);
      await look(page, { lon: -40, lat: 45, closer: 2.4 });
      problems.push(...(await checkLayout(page)).map((p) => `${name}: ${p}`));
      const under = await page.evaluate(([top, right, bottom, left]) => {
        const words = [...document.querySelectorAll('.card, .square, .weather-buttons, .key, .play, .scale, .now, .tabs button svg, .tabs button span')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
        const covered = words.filter((e) => ((b) => b.top < top || b.left < left || b.right > innerWidth - right || b.bottom > innerHeight - bottom)(e.getBoundingClientRect())).map((e) => e.getAttribute('class') || e.textContent || e.parentElement.textContent);
        const map = document.getElementById('map').getBoundingClientRect();
        if (map.top > 0 || map.right < innerWidth) covered.push('the map leaves an empty strip, and is');
        return covered;
      }, edges);
      problems.push(...under.map((what) => `${name}: ${what} under the edge of the screen`));
      await shot(`edges-${name}`);
    }
    await page.evaluate(() => document.documentElement.removeAttribute('style'));
  },
  /** Android's Back button: a sheet, a tapped place, then one view out at a time, and at last out of the app. */
  async back(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const back = () => page.evaluate(() => window.shipGlobe.back());
    const settled = async () => {
      await page.waitForTimeout(200);
      await page.waitForFunction(() => window.shipGlobe.ready(), null, { timeout: 20_000 });
    };
    const { width, height } = page.viewportSize();
    await look(page, { lon: -40, lat: 45, closer: 6.2 });
    await page.touchscreen.tap(width * 0.4, height * 0.45);
    await page.waitForFunction(() => document.querySelector('.card').dataset.kind === 'place', null, { timeout: 5000 });
    await page.tap('.menu-button');
    expect(await back(), 'Back leaves the app while the menu is open');
    expect(!(await page.isVisible('#menu')), 'Back does not close the menu');
    expect((await page.locator('.pin').count()) === 1, 'Back closes the tapped place together with the menu');
    expect(await back(), 'Back leaves the app while a place is open');
    await page.waitForTimeout(300);
    expect((await page.locator('.pin').count()) === 0, 'Back does not close the tapped place');
    const views = [];
    while (views.length < 6 && (await back())) {
      await settled();
      views.push(await page.evaluate(() => +(window.shipGlobe.map.getZoom() - Math.log2(Math.cos((window.shipGlobe.map.getCenter().lat * Math.PI) / 180)) - window.shipGlobe.journey.fit).toFixed(1)));
    }
    expect(views.join() === '4.3,2.5,0', `Back goes through ${views.join()} instead of 4.3,2.5,0`);
  },
  /** Ship view: down to the ship, around it, and ahead in time. */
  async deck(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const stand = () => page.evaluate(() => JSON.stringify(window.shipGlobe.view.orbit.stand));
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    const { width, height } = page.viewportSize();
    await closest(page);
    await built(page);
    const { x, y } = await shipOnScreen(page);
    await page.touchscreen.tap(x, y);
    await page.waitForFunction(() => window.shipGlobe.view.opacity > 0.9, null, { timeout: 20_000 });
    await shot('deck-flight');
    await onDeck(page);
    await layout('Ship view');
    await shot('deck');
    expect(/^12\.6 kn {2}\d{3}°$/.test(await text('.motion')) && /^Waves \d\.\d m$/.test(await text('.height')) && /^Wind \d+ kn, .+ (bow|beam|ahead|astern|side)$/.test(await text('.off-bow')), `Ship view says "${await text('.motion')}", "${await text('.height')}" and "${await text('.off-bow')}"`);
    expect((await text('.state')) === 'GPS ok', `Ship view says "${await text('.state')}" about the position`);

    // Under Ship view the map neither draws nor loads anything.
    const drawn = await page.evaluate(async () => {
      let n = 0;
      const count = () => n++;
      window.shipGlobe.map.on('render', count);
      await new Promise((go) => setTimeout(go, 1500));
      window.shipGlobe.map.off('render', count);
      return n;
    });
    expect(drawn === 0, `under Ship view the map is drawn ${drawn} times`);

    // One finger walks around the ship. Whoever has done it needs no advice.
    expect((await text('.note')) === 'Drag to walk around your ship', `the words over the picture are "${await text('.note')}"`);
    const before = await stand();
    await touch(page, [[[width * 0.7, height * 0.4], [width * 0.3, height * 0.45]]]);
    await page.waitForTimeout(800);
    expect((await stand()) !== before, 'a finger does not walk around the ship');
    expect((await text('.note')) === '', 'the advice stays after the first walk');
    await shot('deck-walked');

    // Another time has another sea, and playing runs through it.
    const calm = [await text('.off-bow'), await text('.height')].join();
    await seek(page, at + 14 * HOUR);
    await onDeck(page);
    expect([await text('.off-bow'), await text('.height')].join() !== calm, 'hours later wind and waves are the same');
    expect((await text('.state')) === 'If it keeps this course and speed', `hours later Ship view says "${await text('.state')}" about the position`);
    await layout('Ship view later');
    await shot('deck-later');
    const then = (await clock(page)).time;
    await page.tap('.play');
    await page.waitForFunction((then) => window.shipGlobe.clock.time > then + 3 * 3_600_000, then, { timeout: 25_000 }).catch(() => problems.push('Play does not run in Ship view'));
    await page.tap('.play');

    // The card opens and shows everything about this moment.
    await page.tap('.card .fold');
    await page.waitForFunction(() => ![...document.querySelectorAll('.card .cell b')].some((e) => e.textContent.includes('…')), null, { timeout: 20_000 });
    expect((await page.locator('.card .cell:visible').count()) === 9, `the open card has ${await page.locator('.card .cell:visible').count()} values`);
    await layout('Ship view with the open card');
    await shot('deck-open');
    await page.tap('.card .fold');
  },
  /** Ship view: past the end of the estimate, in red, and back to the map. */
  async leave(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    await enterDeck(page);
    // Nobody knows where the ship will be in five days. Its last known place has a forecast, but that is not the ship's sea.
    await seek(page, at + 120 * HOUR);
    await page.waitForFunction(() => seen('.off-bow') === "The ship's position is not known", null, { timeout: 5000 }).catch(async () => problems.push(`in five days Ship view says "${await text('.off-bow')}"`));
    expect((await text('.height')) === '' && (await text('.state')) === 'The estimate ends after 24 hours', `in five days Ship view says "${await text('.height')}" and "${await text('.state')}"`);
    await page.waitForTimeout(500);
    await layout('Ship view without a position');
    await shot('deck-unknown');
    await page.evaluate(() => window.shipGlobe.clock.goLive());
    await onDeck(page);

    // In red there is nothing green or blue.
    await page.tap('.menu-button');
    await page.tap('[data-do=light]');
    await page.tap('#light .choices label:has([value=red])');
    await page.waitForFunction(() => document.body.dataset.light === 'red', null, { timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    const { red, other } = await brightest(page);
    expect(other <= 2 && red > 100, `Ship view in red: the brightest red is ${red}, and the brightest green or blue ${other}`);
    problems.push(...(await dimText(page)));
    await shot('deck-red');
    await page.tap('.menu-button');
    await page.tap('[data-do=light]');
    await page.tap('#light .choices label:has([value=day])');

    // Back closes what lies on top, then leads to the closest view of the map around the ship, and then out as before.
    expect(await page.evaluate(() => window.shipGlobe.back()) && !(await page.isVisible('#light')) && (await page.evaluate(() => window.shipGlobe.view.open)), 'Back does not close the sheet first');
    expect(await page.evaluate(() => window.shipGlobe.back()), 'Back leaves the app from Ship view');
    await offDeck(page);
    const view = await page.evaluate(() => {
      const { map, watch, clock, globe } = window.shipGlobe;
      const { lon, lat } = watch.at(clock.time);
      const c = map.getCenter();
      return { size: +globe.size.toFixed(1), off: Math.hypot(c.lng - lon, c.lat - lat), hidden: map.getContainer().style.visibility };
    });
    expect(view.size === 6.2 && view.off < 0.05 && !view.hidden, `Back leads to ${JSON.stringify(view)}`);
    await settled(page);
    await layout('back on the map');
    await shot('deck-left');

    // Two fingers: closer than the closest view of the map, and out again.
    await pinch(page, 60, 260);
    await page.waitForFunction(() => window.shipGlobe.view.open, null, { timeout: 3000 }).catch(() => problems.push('two fingers do not lead from the map to Ship view'));
    await onDeck(page);
    for (let i = 0; i < 6 && (await page.evaluate(() => window.shipGlobe.view.open)); i++) await pinch(page, 260, 40);
    expect(!(await page.evaluate(() => window.shipGlobe.view.open)), 'two fingers do not lead back to the map');
    await offDeck(page);
    expect(await page.evaluate(() => window.shipGlobe.globe.weather === 1), 'after Ship view the map is not the weather map');
  },
  /** The sheet with the name and the look of the ship, and the ship that comes of it. */
  async paint(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const { width, height } = page.viewportSize();
    const open = async () => {
      await page.tap('.menu-button');
      await page.tap('[data-do=look]');
      await page.waitForSelector('#my-ship:visible');
    };
    const fill = async (fields, paint, cargo) => {
      for (const [name, value] of Object.entries(fields)) await page.fill(`#my-ship [name=${name}]`, value);
      await page.tap(`#my-ship label:has([value=${paint}])`);
      await page.tap(`#my-ship label:has([value=${cargo}])`);
    };
    await open();
    for (const [w, h] of [[360, 640], [800, 360], [width, height]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      problems.push(...(await checkLayout(page)).map((p) => `the look of the ship at ${w} by ${h}: ${p}`));
      await shot(`my-ship-${w}x${h}`);
    }
    const now = await page.evaluate(() => ['ship', 'length', 'beam'].map((n) => document.querySelector(`#my-ship [name=${n}]`).value).concat([...document.querySelectorAll('#my-ship :checked')].map((e) => e.value)).join());
    expect(now === ',183,32,navy,laden', `at first the ship is ${now}`);
    await fill({ ship: 'Example Moon', length: '20', beam: '42' }, 'red', 'empty');
    await page.click('#my-ship .wide:not(.quiet)');
    expect((await page.textContent('#my-ship .wrong')) === 'Length is between 60 and 400 metres' && (await page.isVisible('#my-ship')), 'a ship of 20 metres is taken');
    problems.push(...(await checkLayout(page)).map((p) => `a ship that is too short: ${p}`));
    await fill({ length: '244' }, 'red', 'empty');
    await page.click('#my-ship .wide:not(.quiet)');
    expect(!(await page.isVisible('#my-ship')), 'the sheet stays open after saving');
    await enterDeck(page);
    const look = await page.evaluate(() => `${window.shipGlobe.view.built} ${window.shipGlobe.view.scene.draught < window.shipGlobe.view.scene.tanker.hull.draught.laden}`);
    expect(look === '[244,42,"red","EXAMPLE MOON"] true', `in Ship view the ship is ${look}`);
    await shot('my-ship');

    // The sheet opens over Ship view too, and the new look is there without going back to the map.
    await open();
    await fill({ ship: '', length: '183', beam: '32' }, 'navy', 'laden');
    await page.click('#my-ship .wide:not(.quiet)');
    await page.waitForFunction(() => window.shipGlobe.view.built === '[183,32,"navy",""]', null, { timeout: 30_000 }).catch(async () => problems.push(`after the change the ship is ${await page.evaluate(() => window.shipGlobe.view.built)}`));
    await page.waitForTimeout(500);
    await shot('my-ship-changed');
    await page.tap('.chart-button');
    await offDeck(page);
  },
  /** Ship view at many sizes. */
  async decks(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    await enterDeck(page);
    const sizes = [[360, 740], [360, 560], [412, 700], [600, 700], [1000, 560], [1280, 620], [800, 360], [800, 300], [915, 330], [360, 640]];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      problems.push(...(await checkLayout(page)).map((p) => `Ship view at ${width} by ${height}: ${p}`));
      const { gap, picture } = await page.evaluate(() => {
        const [a, b] = ['#ship-view canvas', '.console'].map((s) => document.querySelector(s).getBoundingClientRect());
        return { gap: b.top - a.bottom, picture: a.height / innerHeight };
      });
      expect(Math.abs(gap) <= 1 && picture > 0.4, `at ${width} by ${height} the picture ends ${gap} above the console and takes ${picture.toFixed(2)} of the screen`);
      await shot(`deck-${width}x${height}`);
    }
  },
  /** The app sleeps for hours, and Android takes the graphics chip away from Ship view, and from the map under it. */
  async resets(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    await enterDeck(page);
    // Nothing is drawn while the app sleeps. The first picture afterwards is hours after the last one.
    await page.evaluate(() => {
      const [draw, now] = [window.requestAnimationFrame.bind(window), performance.now.bind(performance)];
      window.slept = 0;
      window.requestAnimationFrame = (f) => draw((ms) => f(ms + window.slept));
      performance.now = () => now() + window.slept;
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => (window.slept = 5 * 3_600_000));
    await page.waitForTimeout(1500);
    const awake = await page.evaluate(() => {
      const { view, clock } = window.shipGlobe;
      return { stage: view.stage, still: view.scene.stance.every((v) => Math.abs(v) < 12), live: clock.live };
    });
    expect(awake.stage === 'here' && awake.still && awake.live, `after hours in the background Ship view is ${JSON.stringify(awake)}`);
    await shot('deck-awake');
    // The graphics chip is taken away, as after a long time in the background: the picture comes back by itself, from the same side.
    const stand = await page.evaluate(() => JSON.stringify(window.shipGlobe.view.orbit.stand.eye.map(Math.round)));
    await page.evaluate(() => window.shipGlobe.view.scene.renderer.forceContextLoss());
    await page.waitForFunction(() => !window.shipGlobe.view.lit, null, { timeout: 5000 });
    await onDeck(page);
    await shot('deck-again');
    expect((await page.locator('#ship-view canvas').count()) === 1, 'after a reset of the graphics chip there are several pictures');
    const again = await page.evaluate(() => JSON.stringify(window.shipGlobe.view.orbit.stand.eye.map(Math.round)));
    expect(again === stand, `after a reset of the graphics chip the camera is at ${again} instead of ${stand}`);
    problems.splice(0, problems.length, ...problems.filter((p) => !/WebGL.*[Cc]ontext|CONTEXT_LOST/.test(p)));

    // Whoever changes their mind on the way back sees the map, not the last picture standing still.
    await page.tap('.chart-button');
    const turned = await page.evaluate(() => {
      const { view } = window.shipGlobe;
      const { stage } = view;
      document.querySelector('.ship-button').click();
      return [stage, view.stage, getComputedStyle(view.canvas).display].join();
    });
    expect(turned === 'up,down,none', `turning round on the way back to the map gives ${turned}`);
    await onDeck(page);

    // The chip goes just when the first picture is made. That the old picture fails, and says so late, is no reason to give up the new one.
    await page.tap('.chart-button');
    await offDeck(page);
    await page.evaluate(() => {
      const { scene } = window.shipGlobe.view;
      scene.start = () => {
        scene.renderer.forceContextLoss();
        return new Promise((_, no) => setTimeout(() => no(new Error('gone')), 400));
      };
    });
    await page.tap('.ship-button');
    await onDeck(page).catch(() => problems.push('a graphics chip that is reset during the flight closes Ship view for good'));
    problems.splice(0, problems.length, ...problems.filter((p) => !/WebGL.*[Cc]ontext|CONTEXT_LOST/.test(p)));

    // The map loses its chip while nobody sees it, and is whole again afterwards.
    await page.evaluate(() => {
      window.chip = window.shipGlobe.map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');
      window.chip.loseContext();
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.chip.restoreContext());
    await page.waitForTimeout(300);
    await page.tap('.chart-button');
    await offDeck(page);
    await settled(page);
    await page.waitForTimeout(800);
    await shot('deck-map-again');
    const missing = await page.evaluate(() => ['light', 'field', 'flow', 'route'].filter((id) => !window.shipGlobe.map.getLayer(id)));
    if (missing.length) problems.push(`after a reset of the graphics chip under Ship view these are gone: ${missing.join(', ')}`);
    problems.splice(0, problems.length, ...problems.filter((p) => !/WebGL context|CONTEXT_LOST|custom layer/i.test(p)));
  },
  /** Ship view without a forecast, and on a device that cannot draw it. */
  async nothing(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    await enterDeck(page);
    // Without a connection there is no sea for a later day, and Ship view says so instead of showing one.
    page.link.online = false;
    await seek(page, at + 21 * HOUR);
    await page.waitForFunction(() => seen('.off-bow') === 'No forecast for this time' && seen('.height') === '', null, { timeout: 20_000 }).catch(async () => problems.push(`without a forecast Ship view says "${await text('.off-bow')}" and "${await text('.height')}"`));
    await page.waitForTimeout(600);
    problems.push(...(await checkLayout(page)).map((p) => `Ship view without a forecast: ${p}`));
    await shot('deck-no-forecast');
    page.link.online = true;
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await page.waitForFunction(() => /^Wind/.test(seen('.off-bow')), null, { timeout: 30_000 }).catch(() => problems.push('in Ship view the forecast does not come back with the connection'));
    await page.tap('.now');
    problems.splice(0, problems.length, ...problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)));

    // This device cannot draw it after all: the map comes back, and says why.
    await page.tap('.chart-button');
    await offDeck(page);
    await page.evaluate(() => {
      const { view } = window.shipGlobe;
      view.drop();
      const get = HTMLCanvasElement.prototype.getContext;
      window.whole = () => (HTMLCanvasElement.prototype.getContext = get);
      HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
        return /webgl/.test(kind) ? null : get.call(this, kind, ...more);
      };
    });
    await page.tap('.ship-button');
    await page.waitForFunction(() => seen('.note') === 'This device could not draw your ship', null, { timeout: 20_000 }).catch(async () => problems.push(`a device that cannot draw the ship says "${await text('.note')}"`));
    expect(!(await page.evaluate(() => window.shipGlobe.view.open)), 'Ship view stays open although it cannot be drawn');
    problems.push(...(await checkLayout(page)).map((p) => `no Ship view: ${p}`));
    await shot('deck-failed');
    await page.evaluate(() => window.whole());
    await page.tap('.ship-button');
    await onDeck(page);
    problems.splice(0, problems.length, ...problems.filter((p) => !/WebGL context/i.test(p)));
  },
  /** Nothing moves on the resting planet, so it must hardly cost any battery. */
  async rest(page, shot, problems) {
    await page.waitForTimeout(1600);
    const drawn = await page.evaluate(async () => {
      let n = 0;
      const count = () => n++;
      window.shipGlobe.map.on('render', count);
      await new Promise((go) => setTimeout(go, 3000));
      window.shipGlobe.map.off('render', count);
      return n;
    });
    if (drawn > 5) problems.push(`the resting planet is drawn ${drawn} times in 3 seconds`);
  },
  /** The graphics chip forgets everything. Android does this when another app needs the memory. */
  async lost(page, shot, problems) {
    await look(page, { lon: -40, lat: 25 });
    const before = await page.evaluate(brightness);
    await page.evaluate(() => {
      window.chip = window.shipGlobe.map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');
      window.chip.loseContext();
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => window.chip.restoreContext());
    await page.waitForTimeout(400);
    await page.waitForFunction(() => window.shipGlobe.ready(), null, { timeout: 20_000 });
    await page.waitForTimeout(1200);
    await shot('planet-again');
    const missing = await page.evaluate(() => ['light', 'field', 'flow', 'route'].filter((id) => !window.shipGlobe.map.getLayer(id)));
    if (missing.length) problems.push(`after a reset of the graphics chip these are gone: ${missing.join(', ')}`);
    const after = await page.evaluate(brightness);
    if (Math.abs(after - before) > before * 0.1) problems.push(`after a reset of the graphics chip the planet looks different (${before.toFixed(1)} before, ${after.toFixed(1)} after)`);
    await look(page, { lon: -40, lat: 45, closer: 2.4, pressure: true });
    await shot('wind-again');
    if ((await moved(page)) < 0.004) problems.push('after a reset of the graphics chip the wind lines do not move');
    // The browser reports the lost chip, as asked. Our own layers cannot be saved by the map, so the page adds them again.
    problems.splice(0, problems.length, ...problems.filter((p) => !/WebGL context|CONTEXT_LOST|custom layer/i.test(p)));
  },
  /** The weather that the ship will meet: the table fills up, names the worst moment, and takes the map and Ship view there. */
  async ahead(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    const complete = () => page.waitForFunction(() => document.querySelector('#ahead').checkVisibility() && !/^(Loading|$)/.test(seen('#ahead .headline')), null, { timeout: 60_000 });
    const rows = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('#ahead .six')].map((tr) => ({
          ms: Number(tr.querySelector('button').dataset.ms),
          mark: tr.querySelector('th small')?.textContent,
          values: [...tr.querySelectorAll('td b')].map((b) => b.textContent),
          worst: tr.classList.contains('worst'),
        })));
    const show = (ms) => page.locator(`#ahead [data-ms="${ms}"]`).evaluate((b) => b.closest('tr').scrollIntoView({ block: 'center' }));

    // Without a route the way is known for a day.
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=ahead]');
    await layout('the table while it loads');
    await complete();
    await layout('a day');
    await shot('ahead-day');
    expect((await rows()).length === 4 && (await text('#ahead .way')) === 'If your ship keeps its course and speed', `without a route there are ${(await rows()).length} rows, "${await text('#ahead .way')}"`);
    expect(/^ECMWF, 24 Dec \d\d:00 UTC$/.test(await text('#ahead .source-line')), `the table says "${await text('#ahead .source-line')}" about its forecast`);
    await page.locator('#ahead .wide').scrollIntoViewIfNeeded();
    await page.tap('#ahead .wide');
    await page.waitForSelector('#find .hits button');
    await page.fill('#find input', 'rotterdam');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.shipGlobe.settings.route, null, { timeout: 20_000 });
    // It flies to where the whole route can be seen.
    await page.waitForTimeout(300);
    await page.waitForFunction(() => window.shipGlobe.ready(), null, { timeout: 20_000 });

    // From the card, for the whole way.
    await look(page, { lon: -54, lat: 42, closer: 2.5 });
    await shot('ahead-before');
    await page.tap('.card .fold');
    await page.waitForTimeout(300);
    await layout('the open card');
    await shot('ahead-card');
    await page.tap('.to-ahead');
    await complete();
    await shot('ahead');
    const all = await rows();
    const arrival = await page.evaluate(() => window.shipGlobe.watch.arrival);
    expect(all.length > 25 && all.slice(0, -1).every(({ ms }) => ms % (6 * HOUR) === 0) && all.at(-1).mark === 'arrival' && Math.abs(all.at(-1).ms - arrival) <= HOUR / 2 + 120_000 && all.at(-1).ms % HOUR === 0, `the table has ${all.length} rows and ends at ${new Date(all.at(-1).ms).toISOString()}, "${all.at(-1).mark}", the ship arrives at ${new Date(arrival).toISOString()}`);
    // There are no waves in the harbour.
    const open = all.filter(({ values }, i) => !(values.length === 4 && values.every((v, j) => /^\d+(\.\d)?$/.test(v) || (v === '–' && j > 1 && i > all.length - 4))));
    expect(!open.length, `these rows are not complete: ${open.map(({ ms, values }) => `${new Date(ms).toISOString()} ${values}`).join(', ')}`);
    const score = ({ values: [wind, , waves] }) => Math.max((parseFloat(waves) || 0) / 4, wind / 34);
    const [worst, ...more] = all.filter((r) => r.worst);
    const headline = await text('#ahead .headline');
    expect(worst && !more.length && all.every((r) => score(r) <= score(worst)), `the worst row is ${JSON.stringify(worst)}`);
    expect(headline.includes(`waves ${worst.values[2]} m, wind ${worst.values[0]} kn`), `above the table stands "${headline}"`);

    // A tap leads there, and the card says the same.
    await show(worst.ms);
    await shot('ahead-worst');
    const there = await page.locator(`#ahead tr:has([data-ms="${worst.ms}"]) td:nth-child(4) svg`).boundingBox();
    await page.touchscreen.tap(there.x + there.width / 2, there.y + there.height / 2);
    await page.waitForFunction((ms) => window.shipGlobe.clock.time === ms && window.shipGlobe.ready(), worst.ms, { timeout: 20_000 });
    expect(!(await page.isVisible('#ahead')), 'the table stays over the map');
    await settled(page);
    await shot('ahead-there');
    const cells = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.card .cell')].map((e) => [e.querySelector('dt').textContent, e.querySelector('b').textContent])));
    expect(['Wind', 'Gusts', 'Waves', 'Swell'].every((name, i) => cells[name] === worst.values[i]), `the card says ${JSON.stringify(cells)}, and the table ${worst.values}`);
    await uncovered(page, problems, 'after a tap on a row');
    // Also from another place on the map, with the button.
    await look(page, { lon: -54, lat: 20, closer: 2.5 });
    await page.tap('.ship-button');
    await uncovered(page, problems, 'after its button');

    // From Ship view it leads to the sea of that time.
    await enterDeck(page);
    await page.tap('.card .fold');
    await page.waitForTimeout(300);
    await page.tap('.to-ahead');
    await complete();
    await show(all[2].ms);
    await page.tap(`#ahead [data-ms="${all[2].ms}"]`);
    await onDeck(page);
    await shot('ahead-deck');
    expect((await page.evaluate(() => window.shipGlobe.view.open)) && (await text('.height')) === `Waves ${all[2].values[2]} m`, `Ship view says "${await text('.height')}", and the table ${all[2].values}`);
    await page.tap('.card .fold');
    await dropRoute(page);
  },
  /** The ship follows its route on the slider, the route follows a ship that sails another way, and it ends in the port. */
  async sailing(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    /** Where the slider has the ship, and how many degrees that is beside the line on the map. */
    const ship = () =>
      page.evaluate(() => {
        const { watch, clock } = window.shipGlobe;
        const { lon, lat, toGo, speedKn } = watch.at(clock.time);
        const line = watch.line.at(-1).points;
        const beside = line.slice(1).map(([x, y], i) => {
          const [from, to] = [line[i][0], line[i][1]];
          const share = Math.min(1, Math.max(0, ((lon - from) * (x - from) + (lat - to) * (y - to)) / ((x - from) ** 2 + (y - to) ** 2)));
          return Math.hypot(lon - from - share * (x - from), lat - to - share * (y - to));
        });
        return { lon, lat, toGo, speedKn, off: Math.min(...beside) };
      });
    const after = async (days) => {
      await seek(page, at + days * 24 * HOUR);
      await page.waitForTimeout(400);
      await settled(page);
      await page.waitForTimeout(1000);
      await shot(`sailing-${days}`);
      return ship();
    };
    const flown = async () => {
      await page.waitForTimeout(300);
      await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
      await settled(page);
    };
    /** Types a position as the owner would, with the numbers of a display on the bridge. */
    const type = async (place) => {
      await page.tap('.menu-button');
      await page.tap('.sheet [data-do=recorder]');
      await page.tap('#recorder [data-do=type]');
      await page.waitForSelector('#position:visible');
      for (const [name, value] of Object.entries(place)) await page.fill(`#position [name=${name}]`, value);
      await page.locator('#position .wide:not(.quiet)').scrollIntoViewIfNeeded();
      await page.click('#position .wide:not(.quiet)');
      await page.waitForSelector('#position', { state: 'hidden' });
    };

    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: 4.48, lat: 51.9, name: 'Rotterdam', country: 'Netherlands' }));
    await page.waitForFunction(() => window.shipGlobe.settings.route, null, { timeout: 15_000 });
    await page.waitForTimeout(300);
    await page.waitForFunction(() => window.shipGlobe.ready(), null, { timeout: 20_000 });
    await page.tap('.ship-button');
    await flown();
    const start = await after(0);
    expect((await text('.card .state')) === 'GPS ok' && start.toGo > 2300 && start.toGo < 2600, `at first the card says "${await text('.card .state')}", with ${start.toGo?.toFixed(0)} miles to go`);
    const day3 = await after(3);
    const sailed = start.toGo - day3.toGo;
    expect(sailed > 72 * 11 && sailed < 72 * 14 && day3.off < 0.01, `after three days the ship has sailed ${sailed.toFixed(0)} miles, ${day3.off.toFixed(3)} degrees beside its route`);
    expect((await text('.card .state')) === 'If it keeps to the route', `on day 3 the card says "${await text('.card .state')}"`);
    const there = await after(9);
    expect(there.toGo === 0 && there.speedKn === 0 && Math.hypot(there.lon - 4.48, there.lat - 51.9) < 0.01, `after nine days the ship is ${JSON.stringify(there)}`);
    expect((await text('.card .state')) === 'Arrived by then', `after nine days the card says "${await text('.card .state')}"`);
  },
  /** The test the owner runs from the menu, up to copying its result. */
  async smoothness(page, shot, problems) {
    await page.tap('.menu-button');
    await page.tap('[data-do=check]');
    await page.waitForSelector('#check:visible');
    problems.push(...(await checkLayout(page)));
    await page.tap('[data-do=test]');
    const report = await page.waitForFunction(() => /^\d+ pictures.*/s.exec([...document.querySelectorAll('.checks dd')].map((d) => d.textContent).find((t) => /pictures a second/.test(t)) ?? '')?.[0], null, { timeout: 100_000 }).then((h) => h.jsonValue());
    if (!/^\d+ pictures a second on average, \d+ in the slowest moments\nQuality [1-4] of 4\nShip view: \d+ pictures a second on average, \d+ in the slowest moments, quality [1-4] of 4\nScreen \d+ by \d+, drawn at \d+ by \d+\nGraphics: \S/.test(report)) problems.push(`the report of the smoothness test is wrong: ${report}`);
    await shot('report');
    await page.tap('#check [data-do=copy]');
    await page.waitForTimeout(300);
    if (!/Copied|Hold the text/.test(await page.textContent('#check [data-do=copy]'))) problems.push('the copy button says nothing');
    await page.tap('#check [data-do=closeSheets]');
  },
  /** Taps the ship, plays, drags the time, drops a pin, and goes back to the whole planet. */
  async controls(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const { x, y } = await shipOnScreen(page);
    await page.touchscreen.tap(x, y);
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1, null, { timeout: 20_000 });
    await settled(page);
    problems.push(...(await checkLayout(page)));
    await shot('ship');

    // The card opens and closes, wherever it is tapped.
    const values = () => page.evaluate(() => [...document.querySelectorAll('.card .cell')].filter((c) => c.checkVisibility()).map((c) => c.textContent.trim()));
    const few = (await values()).length;
    await page.tap('.card h1');
    await settled(page);
    const all = await values();
    expect(few < 9 && all.length === 9 && all.every((v) => /^\D+[−\d–]/.test(v)), `the open card shows ${all.join(' | ')}`);
    problems.push(...(await checkLayout(page)).map((p) => `open card: ${p}`));
    await uncovered(page, problems, 'beside the open card');
    await shot('card-open');
    await page.tap('.fold');
    expect((await values()).length === few, 'the card does not close again');

    // The layers that a phone keeps behind a button.
    if (await page.isVisible('.more-layers')) {
      await page.tap('.more-layers');
      problems.push(...(await checkLayout(page)).map((p) => `more layers: ${p}`));
      await shot('more');
      await page.tap('.others [data-layer=air]');
      expect(!(await page.isVisible('.others')), 'the other layers stay open after a choice');
      expect((await page.textContent('.more-layers')).trim() === 'Air' && (await page.getAttribute('.more-layers', 'aria-pressed')) === 'true', 'the button does not show the chosen layer');
      await settled(page);
      await shot('air');
      await page.tap('[data-layer=wind]');
      expect((await page.textContent('.more-layers')).trim() === 'More', 'the button keeps the name of the other layer');
      await settled(page);
    }

    // The other forecast, and back.
    const source = () => page.textContent('.source span');
    expect((await source()).startsWith('ECMWF'), `the wind comes from ${await source()}`);
    await page.tap('.source');
    expect(await says(page, '.source span', 'GFS'), `after a tap the wind comes from ${await source()}`);
    await settled(page);
    await shot('second-opinion');
    await page.tap('.source');
    expect(await says(page, '.source span', 'ECMWF'), 'a second tap does not bring the usual forecast back');
    await settled(page);

    const before = await clock(page);
    const at = await shipOnScreen(page);
    expect(before.live, 'does not start with the present');
    await page.tap('.play');
    await page.waitForTimeout(6000);
    const during = await clock(page);
    expect(during.playing && during.time > before.time + 12 * HOUR, `Play moves the time by only ${((during.time - before.time) / HOUR).toFixed(1)} hours in 6 seconds`);
    const sailed = await shipOnScreen(page);
    expect(sailed.lon > at.lon, 'the ship does not sail while playing');
    expect(Math.hypot(sailed.x - at.x, sailed.y - at.y) < 12, 'the map does not sail along with the ship');
    await page.tap('.play');
    expect(!(await clock(page)).playing, 'a second tap does not stop playing');

    const scale = await page.locator('.scale').boundingBox();
    const y2 = scale.y + scale.height / 2;
    await page.mouse.move(scale.x + scale.width * 0.2, y2);
    await page.mouse.down();
    await page.mouse.move(scale.x + scale.width * 0.6, y2, { steps: 4 });
    await page.mouse.up();
    const dragged = await clock(page);
    const range = await page.evaluate(() => window.shipGlobe.store.range(Date.now()));
    expect(Math.abs((dragged.time - range[0]) / (range[1] - range[0]) - 0.6) < 0.02, 'dragging does not set the time');
    await settled(page);

    const { width, height } = page.viewportSize();
    await page.touchscreen.tap(width * 0.4, height * 0.45);
    await page.waitForFunction(() => /\d/.test(document.querySelector('.pin-flag')?.textContent ?? '') && document.querySelector('.card').dataset.kind === 'place', null, { timeout: 10_000 });
    await settled(page);
    problems.push(...(await checkLayout(page)));
    await shot('place');
    await page.tap('.close');
    await page.waitForTimeout(300);
    expect(!(await page.$('.pin')), 'the pin stays after closing');
    expect(!(await page.evaluate(() => String(getSelection()))), 'dragging selects text');

    // Pushing the map away by hand ends the sailing along.
    await page.mouse.move(width * 0.5, height * 0.55);
    await page.mouse.down();
    await page.mouse.move(width * 0.3, height * 0.45, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    const centre = () => page.evaluate(() => window.shipGlobe.map.getCenter().lng);
    const [left, right] = [await centre(), await page.mouse.click(scale.x + scale.width * 0.3, y2).then(() => page.waitForTimeout(400)).then(centre)];
    expect(Math.abs(left - right) < 0.01, 'the map moves although the owner pushed it away from the ship');

    await page.tap('.planet-button');
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 0 && window.shipGlobe.ready(), null, { timeout: 20_000 });
    problems.push(...(await checkLayout(page)));
    await shot('planet-later');
    await page.tap('.moment');
    expect((await clock(page)).live, '"Back to now" does not go back');
  },
  /** Looks for ports: the near ones, one by its name, and none. The map flies to it and says what it is. */
  async find(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const rows = () => page.locator('#find .hits button').evaluateAll((all) => all.map((b) => ['b', 'small', 'i'].map((s) => b.querySelector(s).textContent)));
    const [ship] = [await shipOnScreen(page)];
    await page.tap('.find-button');
    await page.waitForSelector('#find .hits button', { timeout: 5000 });
    const near = await rows();
    const miles = near.map(([, , far]) => parseFloat(far.replace(',', '')));
    expect(near.length === 12 && miles.every((m, i) => m > 0 && (!i || m >= miles[i - 1])), `before anything is typed the list has ${near.map((r) => r.join(' ')).join(' | ')}`);
    expect(await page.evaluate(() => document.activeElement.matches('#find input')), 'the field is not ready for typing');
    problems.push(...(await checkLayout(page)).map((p) => `find: ${p}`));
    await shot('find');
    // A list that is pushed up keeps the field in sight.
    await page.evaluate(() => (document.querySelector('#find').scrollTop = 200));
    const head = await page.evaluate(() => document.querySelector('#find input').getBoundingClientRect().top - document.querySelector('#find').getBoundingClientRect().top);
    expect(head > 0 && head < 30, `after scrolling the field is ${head} below the top of the sheet`);
    await page.keyboard.type('qqqq');
    expect((await rows()).length === 0 && /^No port or city/.test(await page.textContent('.find-note')), 'a name that does not exist gets no answer');
    await page.fill('#find input', 'bomb');
    expect((await rows())[0].slice(0, 2).join() === 'Mumbai,Bombay, India', `"bomb" finds ${(await rows())[0]?.join(' ')}`);
    problems.push(...(await checkLayout(page)).map((p) => `find a name: ${p}`));
    await shot('find-name');
    await page.fill('#find input', 'santos');
    await page.keyboard.press('Enter');
    expect(!(await page.isVisible('#find')), 'the sheet stays open after Enter');
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1, null, { timeout: 20_000 });
    await settled(page);
    const card = () => page.evaluate(() => ['h1', '.position', '.state'].map((s) => document.querySelector(`.card ${s}`)).filter((e) => e.checkVisibility()).map((e) => e.textContent).join(' | '));
    expect(/^Santos \| 23°\d\d\.\d'S {2}046°\d\d\.\d'W \| Brazil$/.test(await card()), `the card says "${await card()}"`);
    const at = await page.evaluate(() => ({ ...window.shipGlobe.map.getCenter(), following: window.shipGlobe.globe.following, pin: document.querySelector('.pin-flag')?.textContent }));
    expect(Math.abs(at.lng + 46.3) < 0.5 && Math.abs(at.lat + 24) < 1 && !at.following, `the map goes to ${at.lng.toFixed(1)}, ${at.lat.toFixed(1)}`);
    expect(/^Santos/.test(at.pin) && /\d/.test(at.pin), `the pin says "${at.pin}"`);
    problems.push(...(await checkLayout(page)).map((p) => `found: ${p}`));
    await shot('found');
    // A tapped place has no name.
    const { width, height } = page.viewportSize();
    await page.touchscreen.tap(width * 0.35, height * 0.6);
    await page.waitForFunction(() => /^\d\d°/.test(document.querySelector('.card h1').textContent), null, { timeout: 5000 });
    expect((await card()).split(' | ').length === 1, `the card of a tapped place says "${await card()}"`);
    // From the weather map to the other side of the world, by hand.
    await page.tap('.find-button');
    expect((await page.inputValue('#find input')) === '', 'the field still has the last name');
    await page.fill('#find input', 'yosu');
    await page.tap('#find .hits button');
    await page.waitForFunction(() => document.querySelector('.card h1').textContent === 'Yeosu' && Math.abs(window.shipGlobe.map.getCenter().lng - 127.7) < 0.5, null, { timeout: 10_000 });
    await settled(page);
    expect((await page.locator('.pin').count()) === 1 && (await card()).endsWith('South Korea'), `on the way around the world the place is lost: "${await card()}"`);
    await page.evaluate(() => window.shipGlobe.back());
    await page.waitForTimeout(300);
    expect((await page.locator('.pin').count()) === 0 && !/Yeosu/.test(await card()), 'Back does not close the found place');
    await page.tap('.planet-button');
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 0 && window.shipGlobe.ready(), null, { timeout: 20_000 });
    expect(Math.abs((await shipOnScreen(page)).lon - ship.lon) < 0.2, 'looking for a port moves the ship');
  },
  /** To a port and back: the line, the arrival, other clocks, another way, and a finger that moves it. */
  async route(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    const route = () => page.evaluate(() => window.shipGlobe.settings.route);
    const miles = async (selector) => Number((await text(selector)).match(/([\d,.]+) nm/)?.[1].replace(',', ''));
    const type = async (name) => {
      await page.waitForSelector('#find .hits button', { timeout: 5000 });
      await page.fill('#find input', name);
    };
    const sailTo = async (typed, name) => {
      await type(typed);
      await page.tap('#find .hits button');
      await page.waitForFunction((name) => window.shipGlobe.settings.route?.to.name === name, name, { timeout: 15_000 });
    };
    const flown = async () => {
      await page.waitForTimeout(300);
      await page.waitForFunction(() => window.shipGlobe.ready(), null, { timeout: 20_000 });
      await page.waitForTimeout(400);
    };
    // Without a route the menu leads to the list of ports.
    await page.tap('.menu-button');
    expect((await text('.bound-for')) === 'None', `the menu says "${await text('.bound-for')}" about the route`);
    await page.tap('.sheet [data-do=route]');
    await layout('no route');
    await shot('route-none');
    await page.tap('#route [data-do=closeSheets]');

    // Found by its name, and sailed to from its card.
    await page.tap('.find-button');
    await type('fujairah');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1, null, { timeout: 20_000 });
    await settled(page);
    await layout('a port to sail to');
    await shot('route-port');
    await page.tap('[data-do=sail]');
    await page.waitForFunction(() => window.shipGlobe.settings.route && window.shipGlobe.globe.weather === 0, null, { timeout: 20_000 });
    await flown();
    expect(/^To Fujairah, \d,\d{3} nm\n\w{3} \d+ \w{3}, \d\d:00 UTC$/.test(await text('.note')), `after Sail here the app says "${await text('.note')}"`);
    expect((await page.locator('.goal').count()) === 1 && (await text('.goal')) === 'Fujairah', 'there is no mark at the port');
    await layout('the route on the planet');
    await shot('route-planet');

    // The card of the ship.
    await page.tap('.ship-button');
    await flown();
    await settled(page);
    const short = await miles('.bound');
    expect(short > 6000 && short < 9000 && /^To Fujairah/.test(await text('.bound')), `the card says "${await text('.bound')}"`);
    await layout('the card with a route');
    await shot('route-card');
    await page.tap('.bound');
    await page.waitForSelector('#route:visible');
    await layout('the route');
    await shot('route-sheet');
    expect((await text('#route h2')) === 'To Fujairah' && Math.abs((await miles('#route .left')) - short) < 3, `the sheet says "${await text('#route h2')}, ${await text('#route .left')}"`);
    expect(/bridge has the real route/.test(await text('#route p')), 'the sheet does not say that the bridge has the real route');
    const times = async () => ({ ship: await text('.by-ship'), port: await text('.by-port'), utc: await text('.by-utc') });
    const before = await times();
    expect(/UTC−\d$/.test(before.ship) && /UTC\+4$/.test(before.port) && /:00$/.test(before.utc), `arrival is ${JSON.stringify(before)}`);
    await page.tap('.stepper [data-do=later]');
    await page.tap('.stepper [data-do=later]');
    const later = await times();
    expect(later.ship !== before.ship && later.port === before.port && (await page.evaluate(() => window.shipGlobe.settings.shipTime)) !== null, `an hour later on board the arrival is ${JSON.stringify(later)}`);
    // The average of the made-up voyage, then one that the owner types.
    expect(/^The average/.test(await text('#route .by')) && /^\d+\.\d$/.test(await page.getAttribute('#route-speed', 'placeholder')), `the speed is "${await page.getAttribute('#route-speed', 'placeholder')}", ${await text('#route .by')}`);
    await page.fill('#route-speed', '99');
    expect(/between 1 and 40/.test(await text('#route .wrong')) && (await route()).speedKn === null, 'a speed of 99 knots is taken');
    await page.fill('#route-speed', '8,5');
    expect((await route()).speedKn === 8.5 && (await times()).utc !== before.utc && (await text('#route .wrong')) === '', 'a typed speed changes nothing');
    await page.fill('#route-speed', '');
    expect((await route()).speedKn === null && (await times()).utc === before.utc, 'without a typed speed the average is not back');

    // Around the Cape instead of through Suez.
    await page.tap('#route label:has([name=suez])');
    await page.waitForFunction((short) => Number(window.seen('#route .left').replace(/[^\d]/g, '')) > short + 1500, short, { timeout: 15_000 }).catch(() => problems.push('without Suez the way is no longer'));
    await page.locator('#route').evaluate((e) => (e.scrollTop = 1e4));
    await shot('route-sheet-end');
    await page.tap('#route [data-do=closeSheets]');
    await flown();
    await shot('route-cape');
    // A port that lies inside of what is avoided: the switch goes back, and the app says why.
    await page.tap('.menu-button');
    expect((await text('.bound-for')) === 'Fujairah', `the menu says "${await text('.bound-for')}" about the route`);
    await page.tap('.sheet [data-do=route]');
    await page.tap('#route label:has([name=suez])');
    await page.waitForFunction(() => !window.shipGlobe.settings.avoid.suez, null, { timeout: 15_000 });
    await page.tap('#route [data-do=closeSheets]');
    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: 39.15, lat: 21.45, name: 'Jeddah', country: 'Saudi Arabia' }));
    await flown();
    await page.tap('.menu-button');
    await page.tap('.sheet [data-do=route]');
    await page.tap('#route label:has([name=suez])');
    await page.waitForFunction(() => /without the Red Sea/.test(window.seen('#route .wrong')), null, { timeout: 15_000 });
    expect(!(await page.isChecked('#route [name=suez]')) && !(await page.evaluate(() => window.shipGlobe.settings.avoid.suez)), 'the switch stays on although there is no such way');
    await layout('no way without Suez');
    await page.tap('#route [data-do=closeSheets]');

    // To Rotterdam, straight from the list of ports.
    await page.tap('.menu-button');
    await page.tap('.sheet [data-do=route]');
    await page.tap('#route [data-do=remove]');
    expect((await route()) === null, 'the route is still there');
    await page.waitForTimeout(300);
    expect((await page.locator('.goal').count()) === 0 && (await text('.bound')) === '', 'the map or the card still has a route that was removed');
    await page.tap('.menu-button');
    await page.tap('.sheet [data-do=route]');
    await page.tap('#route [data-do=port]');
    await page.waitForSelector('#find:visible');
    expect(/bound for/.test(await text('.find-note')), `the list of ports says "${await text('.find-note')}"`);
    await sailTo('rotterd', 'Rotterdam');
    await flown();

    // A finger moves it.
    const rings = () => page.locator('.ring').evaluateAll((all) => all.filter((e) => e.style.opacity !== '0').map((e) => ((b) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2, wide: b.width, moved: e.classList.contains('moved') }))(e.getBoundingClientRect())));
    await page.tap('.menu-button');
    await page.tap('.sheet [data-do=route]');
    await page.tap('#route [data-do=move]');
    await flown();
    const [ring, ...more] = await rings();
    expect(ring && !ring.moved && !more.length && ring.wide >= 48, `the unmoved route has the rings ${JSON.stringify([ring, ...more])}`);
    await layout('moving the route');
    await shot('route-moving');
    const straight = await miles('.mover-now');
    const cdp = await page.context().newCDPSession(page);
    const finger = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const drag = async (from, dx, dy, middle = async () => {}) => {
      await finger('touchStart', from.x, from.y);
      for (let i = 1; i <= 8; i++) {
        await finger('touchMove', from.x + (dx * i) / 8, from.y + (dy * i) / 8);
        await page.waitForTimeout(60);
      }
      await middle();
      await finger('touchEnd');
      await page.waitForTimeout(700);
    };
    const centre = () => page.evaluate(() => window.shipGlobe.map.getCenter());
    const still = await centre();
    await drag(ring, 0, 70, async () => {
      expect((await route()).via.length === 0, 'the route is moved before the finger lets go');
      expect((await miles('.mover-now')) > straight, 'the line does not follow the finger');
      await shot('route-held');
    });
    const { via } = await route();
    expect(via.length === 1 && (await miles('.mover-now')) > straight + 20, `after the drag the route goes through ${JSON.stringify(via)}, ${await text('.mover-now')}`);
    expect((await centre()).lat === still.lat, 'the map moves with the ring');
    const three = await rings();
    expect(three.filter((r) => r.moved).length === 1 && three.length === 3, `after one move there are the rings ${JSON.stringify(three)}`);
    await shot('route-moved');
    // Beside the rings a finger moves the map, and a tap opens nothing.
    const { width, height } = page.viewportSize();
    await touch(page, [[[width * 0.5, height * 0.2], [width * 0.5 - 60, height * 0.2]]]);
    await flown();
    expect(Math.abs((await centre()).lng - still.lng) > 1 && (await route()).via.length === 1, 'beside the rings the map does not move');
    // A tap on the moved point takes it away, and Undo brings it back.
    const point = (await rings()).find((r) => r.moved);
    await finger('touchStart', point.x, point.y);
    await finger('touchEnd');
    await page.waitForTimeout(700);
    expect((await route()).via.length === 0 && Math.abs((await miles('.mover-now')) - straight) <= 2, `a tap on the moved point leaves ${JSON.stringify((await route()).via)}`);
    await page.tap('[data-do=undoMove]');
    await page.waitForTimeout(700);
    expect((await route()).via.length === 1, 'Undo does not bring the point back');
    await page.tap('[data-do=undoMove]');
    await page.waitForTimeout(700);
    expect((await route()).via.length === 0 && (await page.isDisabled('[data-do=undoMove]')), 'Undo does not go back to the beginning');
    // Android's Back button ends it.
    expect((await page.evaluate(() => window.shipGlobe.back())) && !(await page.isVisible('.mover')), 'Back does not end moving the route');
    await page.waitForTimeout(400);
    expect((await rings()).length === 0 && !!(await route()), 'after Back there are rings, or no route');

    // Nobody knows where the ship is.
    await page.evaluate(() => {
      window.shipGlobe.watch.at = () => null;
      window.shipGlobe.desk.open();
    });
    expect(/^Nobody knows where your ship is/.test(await text('#route .left')) && /Not yet/.test(await text('.by-utc')) && (await text('#route .by')) === '', `without a position the sheet says "${await text('#route .left')}, ${await text('.by-utc')}, ${await text('#route .by')}"`);
    await layout('the route of a lost ship');

    // It is still there when the app starts again.
    await page.reload();
    await opened(page);
    expect((await route()).to.name === 'Rotterdam' && (await page.locator('.goal').count()) === 1, 'a new start loses the route');
    await page.evaluate(() => window.shipGlobe.desk.open());
    await page.tap('#route [data-do=remove]');
    await page.waitForTimeout(300);
  },
  /** The day, night and red screens. In red there is nothing green or blue anywhere on the page. */
  async light(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const onlyRed = async (what) => {
      const { red, other } = await brightest(page);
      expect(other <= 2 && red > 100, `${what}: the brightest red is ${red}, and the brightest green or blue ${other}`);
    };
    const pick = async (value) => {
      await page.tap(`#light .choices label:has([value=${value}])`);
      await page.waitForFunction((value) => document.body.dataset.light === value, value, { timeout: 3000 });
      await page.waitForTimeout(300);
    };
    const open = async (now) => {
      await page.tap('.menu-button');
      expect((await page.textContent('.light-now')) === now, `the menu says "${await page.textContent('.light-now')}" instead of "${now}" about the light`);
      await page.tap('[data-do=light]');
      await page.waitForSelector('#light:visible');
    };
    await look(page, { lon: -40, lat: 45, closer: 2.4, pressure: true });
    const day = await page.evaluate(brightness);
    await open('Day');
    problems.push(...(await checkLayout(page)).map((p) => `the light: ${p}`));
    expect(!(await page.isVisible('#light .told')), 'explains the red screen although the owner has asked for the choices');
    await shot('light');
    await pick('night');
    expect((await brightest(page)).other < 170, 'the night screen is as bright as the day');
    await shot('light-night');
    await pick('red');
    await onlyRed('the choices');
    problems.push(...(await dimText(page)));
    await shot('light-red');
    await page.keyboard.press('Escape');
    // With a route, its sheet and its rings.
    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: 4.05, lat: 51.96, name: 'Rotterdam' }));
    await page.evaluate(() => window.shipGlobe.desk.open());
    await page.waitForTimeout(500);
    await onlyRed('the route');
    problems.push(...(await dimText(page)));
    await shot('red-route');
    await page.keyboard.press('Escape');
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=ahead]');
    await page.waitForFunction(() => /^Worst/.test(seen('#ahead .headline')), null, { timeout: 60_000 });
    await page.evaluate(() => document.querySelector('#ahead .worst').scrollIntoView({ block: 'center' }));
    await onlyRed('the weather ahead');
    problems.push(...(await dimText(page)));
    await shot('red-ahead');
    await page.tap('.sheet-head [data-do=closeSheets]:visible');
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=log]');
    await page.tap('#log summary');
    await onlyRed('the logbook');
    problems.push(...(await dimText(page)));
    await shot('red-log');
    await page.keyboard.press('Escape');
    await runReplay(page, 'Galveston');
    await page.tap('.film .play');
    await page.evaluate(() => window.shipGlobe.replay.film.seek(0.6));
    await caughtUp(page);
    await onlyRed('the replay');
    problems.push(...(await dimText(page)));
    await shot('red-replay');
    await page.tap('[data-do=closeReplay]');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.shipGlobe.desk.open());
    await page.locator('#route').evaluate((e) => (e.scrollTop = 1e4));
    await page.tap('#route [data-do=move]');
    await page.waitForFunction(() => document.querySelector('.ring') && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await onlyRed('the rings');
    problems.push(...(await dimText(page)));
    await shot('red-moving');
    await page.tap('[data-do=moveDone]');
    for (const layer of ['wind', 'waves', 'rain', 'clouds', 'air']) {
      await look(page, { lon: -40, lat: 45, closer: 2.4, layer, pressure: layer === 'wind' });
      await onlyRed(layer);
      if (layer === 'wind') problems.push(...(await dimText(page)));
      await shot(`red-${layer}`);
    }
    await page.tap('.menu-button');
    await onlyRed('the menu');
    problems.push(...(await dimText(page)));
    await shot('red-menu');
    await page.keyboard.press('Escape');
    await look(page, { lon: -40, lat: 25 });
    await onlyRed('the planet');
    await shot('red-planet');
    await dropRoute(page);
    await open('Red');
    await pick('day');
    await page.keyboard.press('Escape');
    await look(page, { lon: -40, lat: 45, closer: 2.4, pressure: true });
    const again = await page.evaluate(brightness);
    expect(Math.abs(again - day) < day * 0.05 && (await brightest(page)).other > 240, `after the red screen the day looks different (${day.toFixed(1)} before, ${again.toFixed(1)} after)`);
  },
  /** The logbook of the sample ship, which is on its first voyage. */
  async log(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    const open = async () => {
      await page.tap('.menu-button');
      await page.tap('#menu [data-do=log]');
      await page.waitForFunction(() => document.querySelector('#log summary') && seen('#log .looking') === '', null, { timeout: 10_000 });
    };
    await open();
    const [first, ...more] = await logged(page);
    expect(!more.length && /^From Galveston \| 2,\d{3} nm \| Under way since 16 Dec \| 8\.\d days, 12\.6 kn$/.test(first), `the logbook has ${[first, ...more].join(' and ')}`);
    await layout('the logbook');
    await shot('log');
    await page.tap('#log summary');
    await page.waitForSelector('#log .facts:visible');
    await layout('a voyage');
    await shot('log-voyage');
    await page.tap('#log [data-do=changeVoyage]');
    await page.waitForSelector('#voyage:visible');
    await layout('changing a voyage');
    await shot('log-change');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    // With a port chosen, the voyage leads there.
    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: 4.05, lat: 51.96, name: 'Rotterdam', country: 'Netherlands' }));
    await open();
    expect((await logged(page))[0].startsWith('Galveston to Rotterdam |'), `with a route the voyage is "${(await logged(page))[0]}"`);
    await page.keyboard.press('Escape');
    await dropRoute(page);
  },
  /** In a browser a backup is an ordinary file, that goes out and comes back. */
  async backup(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const open = async () => {
      await page.tap('.menu-button');
      await page.tap('#menu [data-do=backup]');
      await page.waitForSelector('#backup:visible');
    };
    const goal = () => page.evaluate(() => window.shipGlobe.settings.route?.to.name);
    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: 4.05, lat: 51.96, name: 'Rotterdam', country: 'Netherlands' }));
    await page.waitForFunction(() => window.shipGlobe.settings.route, null, { timeout: 20_000 });
    await open();
    const [download] = await Promise.all([page.waitForEvent('download'), page.tap('[data-do=saveBackup]')]);
    expect(download.suggestedFilename() === 'ship-globe-2026-12-24.backup', `the file is called ${download.suggestedFilename()}`);
    const file = await download.path();
    await page.keyboard.press('Escape');
    await dropRoute(page);
    expect(!(await goal()), 'the route is still there');
    await open();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.tap('[data-do=openBackup]')]);
    await chooser.setFiles(file);
    await page.waitForSelector('#restore:visible');
    problems.push(...(await checkLayout(page)));
    await shot('backup');
    await page.tap('[data-do=restoreBackup]');
    await page.waitForFunction(() => window.seen?.('#backup .restarted').startsWith('Restored.'), null, { timeout: 40_000 }).catch(async () => problems.push(`after the restart the sheet says "${await text('#backup .restarted')}"`));
    await opened(page);
    expect((await goal()) === 'Rotterdam', `after the restore the ship is bound for ${await goal()}`);
    await page.keyboard.press('Escape');
    await dropRoute(page);
  },
  /** A voyage of the past runs over the planet. After it, the present is as it was. */
  async replay(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    const present = () => page.evaluate(() => {
      const { map, globe, clock } = window.shipGlobe;
      return JSON.stringify([clock.time, clock.live, globe.layer, globe.following, map.getZoom().toFixed(3), ...map.getCenter().toArray().map((n) => n.toFixed(3)), document.querySelector('#ui').dataset.view]);
    });
    // The owner looks at the waves of another day, away from the ship.
    await look(page, { lon: -20, lat: 30, closer: 3, layer: 'waves' });
    await page.evaluate(() => {
      const { clock, globe } = window.shipGlobe;
      globe.following = false;
      clock.seek(clock.time + 50 * 3_600_000);
    });
    await settled(page);
    const before = await present();

    await runReplay(page, 'From Galveston');
    await still(page);
    expect((await text('.film h2')) === 'From Galveston', `the replay is called "${await text('.film h2')}"`);
    const others = await page.evaluate(() => ['.card', '.console', '.menu-button', '.weather-buttons', '.go', '.hint', '.moment', '.sheet'].filter((s) => window.seen(s)));
    expect(!others.length, `over the replay lie ${others}`);
    await layout('the replay');
    await shot('replay');
    const [one, , two] = [await film(page), await page.waitForTimeout(600), await film(page)];
    expect(one.playing && two.share > one.share && two.share < one.share + 0.2, `the replay went from ${one.share} to ${two.share}`);
    expect(await caughtUp(page), 'the map does not follow the ship');

    // Standing still, a finger on the slider, and on again.
    await page.tap('.film .play');
    const stopped = await film(page);
    expect(!stopped.playing && (await page.waitForSelector('.film [aria-label=Play]').then(() => true, () => false)), 'Pause does not stop the replay');
    await pull(page, stopped.share, 0.6);
    expect(await caughtUp(page), 'the map does not follow the slider');
    const middle = await film(page);
    expect(Math.abs(middle.share - 0.6) < 0.01 && !middle.playing, `pulled to 0.6, the replay is at ${middle.share}${middle.playing ? ' and plays' : ''}`);
    const numbers = await page.evaluate(() => [...document.querySelectorAll('.figures b')].map((e) => e.textContent));
    expect(/^\w{3} 2\d Dec$/.test(numbers[0]) && /^1,[45]\d\d$/.test(numbers[1]) && /^1[23]\.\d$/.test(numbers[2]), `in the middle of the voyage the panel says ${numbers}`);
    await shot('replay-middle');
    await page.tap('.film .play');
    await pull(page, (await film(page)).share, 0.3, async () => {
      const [held, , later] = [await film(page), await page.waitForTimeout(400), await film(page)];
      expect(held.share === later.share && Math.abs(held.share - 0.3) < 0.01, `with a finger on the slider the replay goes from ${held.share} to ${later.share}`);
    });
    await page.waitForTimeout(400);
    const on = await film(page);
    expect(on.playing && on.share > 0.3, `after the finger has gone the replay ${on.playing ? 'plays' : 'stands'} at ${on.share}`);

    // At the end, the whole way.
    await pull(page, on.share, 0.97);
    await page.waitForFunction(() => (({ replay, map }) => replay.film.share === 1 && !map.isMoving())(window.shipGlobe), null, { timeout: 20_000 });
    const ends = await page.evaluate(() => {
      const { map, replay } = window.shipGlobe;
      const panel = document.querySelector('.film').getBoundingClientRect().top;
      return [0, 1].map((share) => replay.film.at(share).ship).map(({ lon, lat }) => map.project([lon, lat])).every(({ x, y }) => x > 0 && y > 0 && x < map.getContainer().clientWidth && y < panel);
    });
    expect(ends && !(await film(page)).playing, 'the end does not show the whole voyage');
    await page.waitForTimeout(500);
    await shot('replay-end');
    await page.tap('.film .play');
    const again = await film(page);
    expect(again.playing && again.share < 0.2, `Play after the end begins at ${again.share}`);

    // Back to the voyage in the logbook, and to the map as it was.
    await page.tap('[data-do=closeReplay]');
    await still(page);
    expect((await page.isVisible('#log .facts')) && !(await page.isVisible('.film')), 'closing the replay does not lead back to the logbook');
    await page.keyboard.press('Escape');
    await settled(page);
    const after = await present();
    expect(after === before, `before the replay it was ${before}, and after it ${after}`);
    expect((await page.isVisible('.card')) && (await page.isVisible('.console')) && !(await text('.note')), 'the panels of the map do not come back');
    await shot('replay-closed');
    await runReplay(page, 'From Galveston');
    await page.evaluate(() => window.shipGlobe.back());
    expect((await page.isVisible('#log')) && !(await page.isVisible('.film')), 'Back does not close the replay');
    await page.keyboard.press('Escape');
  },
  /** Every satellite around the planet, those that the owner can see tonight, and one that is tapped. */
  async starlink(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    // The train comes when the sun is 9° below the horizon of the ship.
    const way = await page.evaluate((from) => Array.from({ length: 144 }, (_, i) => from + i * 600_000).map((ms) => ({ ms, ...(({ lon, lat }) => ({ lon, lat }))(window.shipGlobe.watch.at(ms)) })), at);
    const over = way.find(({ ms, lon, lat }, i) => i && sunAltitude(ms, lon, lat) < -9 && sunAltitude(way[i - 1].ms, way[i - 1].lon, way[i - 1].lat) >= -9);
    await page.unroute(LIST);
    await playCelestrak(page, { over });
    const before = await page.evaluate(() => JSON.stringify([window.shipGlobe.map.getZoom().toFixed(3), ...window.shipGlobe.map.getCenter().toArray().map((n) => n.toFixed(3)), document.querySelector('#ui').dataset.view]));
    await page.tap('[data-tab=starlink]');
    await page.waitForFunction(() => /^\d+$/.test(window.seen('.above b')) && document.querySelectorAll('.passes li').length, null, { timeout: 60_000 });
    await page.waitForFunction(() => !window.shipGlobe.map.isMoving(), null, { timeout: 20_000 });
    // Clouds come from the forecast, a moment later.
    await page.waitForFunction(() => [...document.querySelectorAll('.passes .more')].every((e) => /sky|cloud|cloudy|Overcast/.test(e.textContent)), null, { timeout: 30_000 }).catch(() => problems.push('a pass is without its cloud forecast'));
    await layout('the Starlink page');
    await shot('starlink');
    const above = Number(await text('.above b'));
    expect(above > 250 && above < 800, `${above} satellites are above the horizon`);
    const train = await page.evaluate(() => [...document.querySelectorAll('.passes li')].map((e) => [...e.querySelectorAll('.when, .what b, .what i, .soon, .place, .more')].map((x) => x.textContent)).find((row) => row[1].startsWith('Train')));
    expect(train?.[1] === 'Train of 22' && train[2] === 'Easy' && /^in \d+ (h \d+ )?min/.test(train[3]) && /overhead|up, /.test(train[4]) && /^From \w+ to \w+, about \d0 s apart, until \d\d:\d\d\./.test(train[5]), `the train is listed as ${train}`);
    const soon = Date.parse(`2026-12-24T${train?.[0]}:00Z`);
    expect(Math.abs(soon - over.ms) < 12 * 60_000, `the train comes at ${train?.[0]} and not at ${new Date(over.ms).toISOString()}`);

    // One satellite, with a ring around it and its way.
    const spot = await page.evaluate(() => {
      const { globe, starlink, map } = window.shipGlobe;
      const here = map.project(map.getCenter());
      for (let away = 20; away < 90; away += 5) for (let turn = 0; turn < 6; turn++) {
        const [x, y] = [here.x + away * Math.cos(turn), here.y + away * Math.sin(turn)];
        if (globe.satellites.hit(x, y) !== null) return { x: x + map.getContainer().getBoundingClientRect().left, y, on: starlink.on };
      }
      return null;
    });
    await page.touchscreen.tap(spot.x, spot.y);
    expect(await says(page, '.satellite h2', 'STARLINK-'), 'a tap on a satellite does not show it');
    await page.waitForTimeout(1200);
    const facts = await page.evaluate(() => [...document.querySelectorAll('.satellite .facts div')].map((e) => e.innerText.replace(/\s+/g, ' ')));
    expect(/^Height \d{3} nm \d{3} km$/.test(facts[0]) && /^Speed 1\d,\d{3} kn 2\d,\d{3} km\/h$/.test(facts[1]) && /^Distance [\d,]+ nm [\d,]+ km$/.test(facts[2]), `the satellite has ${facts}`);
    expect(/^Launched (on|about) \d+ \w{3} 20\d\d$/.test(await text('.satellite .launched')), `it says "${await text('.satellite .launched')}"`);
    expect(await page.isVisible('.caught'), 'there is no ring around it');
    await layout('a satellite');
    await shot('starlink-one');
    await page.evaluate(() => window.shipGlobe.back());
    expect((await page.isVisible('.passes')) && !(await page.isVisible('.satellite')) && !(await page.isVisible('.caught')), 'Back does not let go of the satellite');

    // Closer than this it would be a map.
    const closest = await page.evaluate(() => {
      const { map, journey, globe } = window.shipGlobe;
      map.jumpTo({ zoom: 9 });
      return { size: globe.size, fit: journey.fit };
    });
    expect(Math.abs(closest.size - 2) < 0.05, `the page goes ${closest.size.toFixed(2)} closer than the planet`);
    await page.waitForTimeout(1500);
    await shot('starlink-close');
    await page.tap('.starlink .ship-button');
    await page.waitForFunction(() => !window.shipGlobe.map.isMoving() && window.shipGlobe.globe.size < 0.1, null, { timeout: 10_000 }).catch(() => problems.push('the button does not lead back to the whole planet'));

    // Held sideways, if this is a phone.
    const size = page.viewportSize();
    if (size.width < 500) {
      await page.setViewportSize({ width: size.height, height: size.width });
      await page.waitForTimeout(1500);
      await layout('Starlink sideways');
      await shot('starlink-sideways');
      await page.setViewportSize(size);
      await page.waitForTimeout(600);
    }
    await page.evaluate(() => window.shipGlobe.back());
    await settled(page);
    const after = await page.evaluate(() => JSON.stringify([window.shipGlobe.map.getZoom().toFixed(3), ...window.shipGlobe.map.getCenter().toArray().map((n) => n.toFixed(3)), document.querySelector('#ui').dataset.view]));
    expect(before === after, `before it was ${before} and after it ${after}`);
    expect(!(await page.isVisible('.starlink')) && (await page.getAttribute('[data-tab=ship]', 'aria-current')) === 'page', 'Back does not leave the Starlink page');
    expect(page.sky.asked === 1, `CelesTrak was asked ${page.sky.asked} times`);
  },
  /** The dark sky with its constellations, turned by a finger, and what a tap on it tells. */
  async sky(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    const shows = (selector) => page.isVisible(selector);
    await page.tap('[data-tab=sky]');
    await skyDrawn(page);
    await layout('the Sky page');
    await shot('sky');
    expect((await text('.foot .state')) === 'Turn the sky with a finger.', `without sensors it says "${await text('.foot .state')}"`);
    expect(!(await shows('.sky video')) && (await page.getAttribute('[data-do=dark]', 'aria-pressed')) === 'true', 'it does not begin with the dark sky');

    // One finger pulls the sky along, two bring it closer.
    const { x, y, width, height } = await page.locator('.sky .names').boundingBox();
    const [mx, my] = [x + width / 2, y + height * 0.45];
    const before = await skyAim(page);
    await touch(page, [[[mx, my], [mx - 100, my + 40]]]);
    const after = await skyAim(page);
    expect(round(after.azimuth - before.azimuth) > 4 && round(after.azimuth - before.azimuth) < 40 && after.altitude - before.altitude > 1, `a finger turns the sky from ${JSON.stringify(before)} to ${JSON.stringify(after)}`);
    await touch(page, [-1, 1].map((side) => [[mx + side * 40, my], [mx + side * 90, my]]));
    const closer = await skyAim(page);
    expect(closer.wide < before.wide * 0.65, `two fingers go from ${before.wide.toFixed()}° to ${closer.wide.toFixed()}°`);
    await layout('closer');

    // A constellation, the North Star, and nothing at all.
    const find = (kind) => page.evaluate((kind) => {
      const { sky } = window.shipGlobe;
      const box = document.querySelector('.sky .names').getBoundingClientRect();
      for (let y = 90; y < box.height * 0.6; y += 7) for (let x = 20; x < box.width - 20; x += 7) {
        const hit = sky.hit(x, y);
        if (kind === 'nothing' ? !hit : hit && kind in hit) return { x: x + box.left, y: y + box.top, name: hit && 'shape' in hit ? sky.chart.constellations[hit.shape].name : hit && 'star' in hit ? sky.chart.stars[hit.star].name : '' };
      }
      return null;
    }, kind);
    const shape = await find('shape');
    await page.touchscreen.tap(shape.x, shape.y);
    expect(await says(page, '.story h2', shape.name), `a tap on ${shape.name} shows "${await text('.story')}"`);
    const told = await Promise.all(['.tale', '.best', '.seat'].map((s) => text(`.story ${s}`)));
    expect(told[0].length > 50 && /^(Best in|Up every night|Too low|Never up)/.test(told[1]) && /^(\d+° up, |Overhead|Below the horizon)/i.test(told[2]), `${shape.name} is told as ${told}`);
    await layout('a constellation');
    await shot('sky-story');
    const empty = await find('nothing');
    await page.touchscreen.tap(empty.x, empty.y);
    await page.waitForFunction(() => !document.querySelector('.story').checkVisibility(), null, { timeout: 5000 }).catch(() => problems.push('a tap beside everything does not close the story'));
    await skyLook(page, { azimuth: 0, altitude: 30, wide: 60 });
    const star = await find('star');
    expect(star?.name === 'Polaris', `the first star with a name in the north is ${star?.name}`);
    await page.touchscreen.tap(star.x, star.y);
    expect(await says(page, '.story .tale', 'The North Star.'), `Polaris is told as "${await text('.story')}"`);
    await page.evaluate(() => window.shipGlobe.back());
    expect(!(await shows('.story')) && (await shows('.sky')), 'Back does not close the story first');

    // For eyes that are used to the dark.
    await page.tap('.red-light');
    await page.waitForFunction(() => document.body.dataset.light === 'red' && document.querySelector('.red-light').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(() => problems.push('the Red button does not turn the screen red'));
    await page.waitForTimeout(400);
    await shot('sky-red');
    await page.tap('.red-light');
    expect((await page.evaluate(() => document.body.dataset.light)) !== 'red', 'the Red button does not turn the red off');

    // The satellites of a train, at their own time.
    const way = await page.evaluate((from) => Array.from({ length: 144 }, (_, i) => from + i * 600_000).map((ms) => ({ ms, ...(({ lon, lat }) => ({ lon, lat }))(window.shipGlobe.watch.at(ms)) })), at);
    const over = way.find(({ ms, lon, lat }, i) => i && sunAltitude(ms, lon, lat) < -9 && sunAltitude(way[i - 1].ms, way[i - 1].lon, way[i - 1].lat) >= -9);
    if (!page.sky.asked) {
      await page.unroute(LIST);
      await playCelestrak(page, { over });
      await page.tap('[data-tab=starlink]');
      await page.waitForFunction(() => window.shipGlobe.starlink.shown, null, { timeout: 60_000 });
      await page.tap('[data-tab=sky]');
    }
    await page.clock.setFixedTime(new Date(over.ms));
    await page.waitForFunction(() => window.shipGlobe.sky.glints.length > 10, null, { timeout: 30_000 }).catch(() => problems.push('no satellite of the train can be seen'));
    const first = await page.evaluate(() => window.shipGlobe.sky.glints[0]);
    await skyLook(page, { azimuth: first.azimuth, altitude: Math.min(70, first.altitude), wide: 78 });
    await layout('a train');
    await shot('sky-train');
    const satellite = await find('satellite');
    await page.touchscreen.tap(satellite.x, satellite.y);
    expect(await says(page, '.story h2', 'STARLINK-'), `a tap on a satellite shows "${await text('.story')}"`);
    expect(/^Starlink satellite, for (the naked eye|binoculars)$/.test(await text('.story .english')), `the satellite is a "${await text('.story .english')}"`);
    await page.evaluate(() => window.shipGlobe.back());
    await page.clock.setFixedTime(new Date(at));

    // Held sideways, if this is a phone.
    const size = page.viewportSize();
    if (size.width < 500) {
      await page.setViewportSize({ width: size.height, height: size.width });
      await skyLook(page, { azimuth: 90, altitude: 20, wide: 78 });
      await layout('the sky sideways');
      const sideways = await find('shape');
      await page.touchscreen.tap(sideways.x, sideways.y);
      await says(page, '.story h2', sideways.name);
      await layout('a story sideways');
      await shot('sky-sideways');
      await page.evaluate(() => window.shipGlobe.back());
      await page.setViewportSize(size);
      await page.waitForTimeout(600);
    }
    await page.evaluate(() => window.shipGlobe.back());
    await settled(page);
    expect(!(await shows('.sky')) && (await shows('.menu-button')) && (await page.getAttribute('[data-tab=ship]', 'aria-current')) === 'page', 'Back does not leave the Sky page');
  },
  /** The lines are spread evenly, also right after zooming out from the ship and when a layer opens for the first time. */
  async lines(page, shot, problems) {
    /** How many times more lines there are around the middle of the screen than a fair share. */
    const crowd = () => page.evaluate(() => {
      const { map, globe } = window.shipGlobe;
      const { row, count } = globe.flow.points;
      const { clientWidth: width, clientHeight: height } = map.getCanvas();
      const seen = [...Array(count).keys()].filter((i) => row[i * 4 + 2] > 0.3)
        .map((i) => map.project([row[i * 4] * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * row[i * 4 + 1]))) * 180) / Math.PI]))
        .filter(({ x, y }) => x > 0 && y > 0 && x < width && y < height);
      const middle = seen.filter(({ x, y }) => Math.abs(x / width - 0.5) < 1 / 6 && Math.abs(y / height - 0.5) < 1 / 6);
      return seen.length < 20 ? 0 : (middle.length / seen.length) * 9;
    });
    const even = async (what) => {
      const times = await crowd();
      if (!(times > 0.4 && times < 2)) problems.push(`${what}: the middle has ${times.toFixed(1)} times its share of the lines`);
    };
    const [lon, lat] = [-53.87, 42.03];
    await look(page, { lon, lat, closer: 5.2 });
    await even('close to the ship');
    await page.evaluate(() => window.shipGlobe.map.easeTo({ zoom: window.shipGlobe.map.getZoom() - 2.3, duration: 400 }));
    await page.waitForTimeout(1400);
    await shot('lines-zoom');
    await even('one second after zooming out');
    for (const layer of ['swell', 'currents']) {
      await page.evaluate((layer) => window.shipGlobe.setLayer(layer, false), layer);
      await settled(page);
      await page.waitForTimeout(500);
      await shot(`lines-${layer}`);
      await even(`${layer}, opened for the first time`);
    }
  },
  /** Turns the device without loading the page again. */
  async turn(page, shot, problems) {
    const { width, height } = page.viewportSize();
    const view = () => page.evaluate(() => ({ weather: window.shipGlobe.globe.weather, ...window.shipGlobe.map.getCenter() }));
    const before = await view();
    await page.setViewportSize({ width: height, height: width });
    await page.waitForTimeout(1500);
    const after = await view();
    if (before.weather !== after.weather || Math.abs(before.lat - after.lat) > 0.5 || Math.abs(before.lng - after.lng) > 0.5) problems.push('turning the device changes the view');
    problems.push(...(await checkLayout(page)));
    await shot('turned');
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(800);
  },
  /** Loses the weather server while the owner drags the time, and gets it back. */
  async offline(page, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const says = (text) => page.waitForFunction((text) => (([source, status]) => (source.hidden ? status : source).textContent.startsWith(text))([document.querySelector('.source'), document.querySelector('.status')]), text, { timeout: 15_000 });
    await look(page, { lon: -40, lat: 45, closer: 2.4, pressure: true });
    const shown = () => page.evaluate(() => window.shipGlobe.store.pair('wind', window.shipGlobe.clock.time)?.exact);
    page.link.online = false;
    // What is here stays, and the page says how old it is.
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await says('Offline, forecast ');
    expect(await shown(), 'the weather goes away with the connection');
    await shot('offline');
    const scale = await page.locator('.scale').boundingBox();
    await page.mouse.click(scale.x + scale.width * 0.93, scale.y + scale.height / 2);
    await says('No connection');
    await page.waitForTimeout(2500);
    expect(!(await shown()), 'old weather passes as the weather of another day');
    await shot('offline-later');
    page.link.online = true;
    await says('ECMWF');
    expect(await shown(), 'the weather does not come back with the connection');
    await page.tap('.now');
    // The browser writes a line for every refused download. That is expected here.
    problems.splice(0, problems.length, ...problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)));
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
    for (const layer of ['wind', 'gusts', 'waves', 'swell', 'currents', 'rain', 'clouds', 'air', 'sea']) {
      await look(page, { lon: 75, lat: 2, closer: 2.3, layer });
      await shot(layer);
    }
  },
};

/** What can go wrong before the planet is there. Each starts with a page that has not loaded anything. */
const STARTS = {
  /** No connection at first: the page says so and opens by itself once it is back. */
  async 'no-connection'(page, url, shot, problems) {
    let online = false;
    await page.route('**/data/**', (route) => (online ? route.continue() : route.abort('internetdisconnected')));
    await page.goto(url);
    await page.waitForFunction(() => /No connection/.test(document.querySelector('#loading').textContent), null, { timeout: 5000 });
    await shot('no-connection');
    online = true;
    await opened(page);
    await shot('connection-back');
    problems.splice(0, problems.length, ...problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)));
  },
  /** The connection drops while the page itself loads: a button loads it again. */
  async 'half-loaded'(page, url, shot, problems) {
    await page.route('**/*.js', (route) => route.abort('internetdisconnected'));
    await page.goto(url);
    await page.waitForSelector('#loading button:visible', { timeout: 5000 });
    await shot('half-loaded');
    await page.unroute('**/*.js');
    await page.tap('#loading button');
    await opened(page);
    problems.splice(0, problems.length, ...problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)));
  },
  /** No weather server at the first start: the planet opens without clouds, and the weather comes when it can. */
  async 'no-weather'(page, url, shot, problems) {
    page.link.online = false;
    await page.goto(url);
    await opened(page);
    await page.waitForTimeout(2600);
    await shot('no-weather');
    await page.evaluate(() => window.shipGlobe.globe.toPlace(-52, 42));
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && document.querySelector('.status').textContent === 'No connection, trying again', null, { timeout: 20_000 });
    await page.waitForTimeout(1500);
    problems.push(...(await checkLayout(page)));
    await shot('no-weather-close');
    const land = () => page.evaluate(() => window.shipGlobe.map.getLayoutProperty('land', 'visibility'));
    if ((await land()) !== 'visible') problems.push('without weather nobody can tell land from sea');
    page.link.online = true;
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await settled(page);
    if ((await land()) === 'visible') problems.push('land covers the wind');
    await shot('weather-back');
    problems.splice(0, problems.length, ...problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)));
  },
  /** More than two weeks without a connection: the forecast has run out. The page still opens, and says so. */
  async 'days-later'(page, url, shot, problems) {
    await page.goto(url);
    await opened(page);
    await page.evaluate(() => window.shipGlobe.globe.toPlace(-52, 42));
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1, null, { timeout: 20_000 });
    await settled(page);
    page.link.online = false;
    await page.clock.setFixedTime(new Date(at + 16 * 24 * HOUR));
    await page.reload();
    await opened(page);
    await page.evaluate(() => window.shipGlobe.globe.toPlace(-52, 42));
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && /^Saved forecast ended/.test(document.querySelector('.status').textContent), null, { timeout: 20_000 });
    await page.waitForTimeout(500);
    problems.push(...(await checkLayout(page)));
    await shot('days-later');
    const { time, live } = await clock(page);
    if (!live || time !== at + 16 * 24 * HOUR) problems.push('without a forecast the page does not show the present');
    problems.splice(0, problems.length, ...problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)));
  },
  async 'no-graphics'(page, url, shot) {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
        return /webgl/.test(kind) ? null : get.call(this, kind, ...more);
      };
    });
    await page.goto(url);
    await page.waitForFunction(() => /cannot draw/.test(document.querySelector('#loading').textContent), null, { timeout: 5000 });
    await shot('no-graphics');
  },
};

/** Opens the page without a screen, as the app's scheduled job does. page.report is what it answers. */
async function openHidden(page, url, order) {
  await page.exposeFunction('reported', (text) => (page.report = JSON.parse(text)));
  await page.addInitScript((order) => (window.host = { order: () => JSON.stringify(order), get: () => JSON.stringify(window.sky ?? { status: 0, text: '' }), alerts: (text) => (window.alertsSet = JSON.parse(text)), done: (text) => window.reported(text) }), order);
  await page.goto(`${url}saver.html`);
}

const until = async (test, what, seconds = 40) => {
  const end = Date.now() + seconds * 1000;
  while (!(await test())) {
    if (Date.now() > end) throw new Error(`waited in vain until ${what}`);
    await new Promise((go) => setTimeout(go, 50));
  }
};

/** The page inside the app: what the owner sees depends on what the device tells. */
/** The imitated device lies on board and tells how it is held. Its sensors have a north of their own. */
async function aboard(page, shot, problems, fix) {
  const expect = (ok, what) => ok || problems.push(what);
  await page.tap('#welcome .wide');
  if (fix) await page.evaluate(() => device.tell({ gps: 'ok', heading: 284, ship: device.fix() }));
  await page.evaluate(() => {
    window.hold = { azimuth: 200, altitude: 30, whole: true };
    setInterval(() => window.hold && dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: (1080 - hold.azimuth - 57) % 360, beta: 90 + hold.altitude, gamma: 0, absolute: !hold.whole })), 30);
  });
  return {
    expect,
    text: reader(page),
    async layout(what) {
      problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
      await shot(what);
    },
    target: (name) => page.locator('.targets button', { hasText: name }),
    awake: () => page.evaluate(() => device.calls.filter(([name]) => name === 'Device.awake').map(([, { on }]) => on).join()),
    async hold(change) {
      await page.evaluate((change) => Object.assign(window.hold, change), change);
      await page.waitForTimeout(900);
    },
  };
}

const APP = {
  /** The app has been closed for a day. Its hidden page saves, and then the app opens without internet. */
  async 'hidden-save'(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const sailing = await page.evaluate(() => ({ ...device.status, gps: 'ok', heading: 284, ship: device.fix() }));
    // Its ship heads west, but the owner has said that it is bound for Colombo.
    await page.evaluate(() => {
      const route = { to: { lon: 79.85, lat: 6.95, name: 'Colombo', country: 'Sri Lanka' }, since: 0, via: [], speedKn: null, line: [[65.2, 18.7], [71.8, 14], [77.5, 7.6], [79.85, 6.95]] };
      localStorage.setItem('ship-globe', JSON.stringify({ ...JSON.parse(localStorage.getItem('ship-globe')), route, alert: true }));
    });
    const hidden = await page.context().newPage();
    hidden.on('pageerror', (e) => problems.push(`crash of the hidden page: ${e.message}`));
    await hidden.clock.setFixedTime(new Date(at));
    const server = await playMadeUp(hidden);
    // A train comes over the ship after dark on the next evening, when it will be east of here.
    const comes = { ms: at + 17.8 * HOUR, lon: 68.6, lat: 16.7 };
    await hidden.addInitScript((text) => (window.sky = { status: 200, text }), starlinkList(comes));
    await openHidden(hidden, url, { status: sailing, level: 'low', again: false });
    await until(() => hidden.report, 'the hidden page has saved', 60);
    expect(hidden.report.trouble === null && hidden.report.bytes > 1e6, `the hidden page says ${JSON.stringify(hidden.report)}`);
    const alerts = await hidden.evaluate(() => window.alertsSet);
    expect(alerts?.some(({ at, title }) => /^Starlink train at \d\d:\d\d UTC$/.test(title) && Math.abs(at + 600_000 - comes.ms) < 12 * 60_000), `the hidden page sets the alerts ${JSON.stringify(alerts)}, and the train comes at ${new Date(comes.ms).toISOString()}`);
    expect(alerts?.every(({ text }) => !/Example|18\.7|65\.2/.test(text)), `an alert gives the ship away: ${JSON.stringify(alerts)}`);

    // Without a connection it says so, and does not pretend.
    server.online = false;
    const second = await page.context().newPage();
    await second.clock.setFixedTime(new Date(at));
    (await playMadeUp(second)).online = false;
    await openHidden(second, url, { status: sailing, level: 'low', again: true });
    await until(() => second.report, 'the hidden page has given up');
    expect(second.report.trouble === 'cut off', `without a connection the hidden page says ${JSON.stringify(second.report)}`);

    page.link.online = false;
    await page.addInitScript((ship) => {
      const known = setInterval(() => window.device && (clearInterval(known), window.device.tell({ gps: 'ok', heading: 284, ship })), 5);
    }, sailing.ship);
    await page.reload();
    await opened(page);
    await page.tap('#welcome .wide');
    const { box } = await page.evaluate(() => window.shipGlobe.keeper.saved);
    expect(box.east >= 80 && box.south <= 5 && box.west <= 57.2 && box.north >= 26.7, `the hidden page has saved ${JSON.stringify(box)} for a ship on its way to Colombo`);
    await page.evaluate(() => window.shipGlobe.globe.toPlace(65.2, 18.7));
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await page.waitForFunction(() => /^Offline, forecast \d+ h old$/.test(document.querySelector('.console .key-head :is(.source span, .status):not(:empty)').textContent), null, { timeout: 15_000 });
    // Made-up wind blows with the degrees of its own place: 65 to the east and 19 to the north.
    await page.waitForFunction(() => document.querySelector('.card .cell b').textContent === '132', null, { timeout: 10_000 }).catch(() => problems.push('the card does not show the saved wind'));
    await page.tap('.menu-button');
    expect(/^until \w{3} \d+ \w{3}$/.test(await text('.reach')), `the menu says "${await text('.reach')}" about the saved forecast`);
    await page.keyboard.press('Escape');
    // Four days ahead is on the device, and seven are not.
    for (const [days, line] of [[4, /^Offline/], [7, /^Nothing saved after/]]) {
      await page.evaluate((ms) => window.shipGlobe.clock.seek(ms), at + days * 86_400_000);
      await page.waitForFunction((line) => new RegExp(line).test([...document.querySelectorAll('.key-head .source span, .key-head .status')].find((e) => e.checkVisibility())?.textContent), line.source, { timeout: 10_000 }).catch(() => problems.push(`${days} days ahead the status is not ${line}`));
      await page.waitForTimeout(400);
      await shot(`offline-${days}-days`);
    }
  },
  /** Save, cut the connection, start again: the planet, the ship, every layer and Find are there and tell their age. */
  async airplane(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    await page.tap('#welcome .wide');
    const sailing = await page.evaluate(() => ({ gps: 'ok', heading: 284, ship: device.fix() }));
    await page.evaluate((sailing) => ((device.wifi = true), device.tell(sailing)), sailing);
    // Almost seven days away.
    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: 39.66, lat: -4.05, name: 'Mombasa', country: 'Kenya' }));
    await page.tap('.menu-button');
    await page.tap('[data-do=saved]');
    // A save asks for some thousand small pieces. As slowly as over a ship's link that takes minutes.
    page.link.delay = 0;
    const before = page.link.bytes;
    await page.tap('[data-do=save]');
    // Near its limit a save leaves out the last hours of the layers that matter less, and says so.
    await page.waitForFunction(() => /^Saved .* (It lasts|pressure last) until/.test(document.querySelector('#saved .saved').textContent) && window.shipGlobe.keeper.share === null, null, { timeout: 100_000 });
    const { until, restUntil } = await page.evaluate(() => window.shipGlobe.keeper.saved);
    expect(until > at + 6.5 * 24 * HOUR && restUntil > at + 4 * 24 * HOUR, `the save lasts ${((until - at) / 24 / HOUR).toFixed(1)} days, and ${((restUntil - at) / 24 / HOUR).toFixed(1)} for the other layers`);
    const megabytes = (page.link.bytes - before) / 1e6;
    expect(megabytes > 10 && megabytes <= 25, `one save takes ${megabytes.toFixed(1)} MB`);
    await shot('saved');

    page.link.online = false;
    await page.addInitScript((sailing) => {
      const known = setInterval(() => window.device && (clearInterval(known), window.device.tell(sailing)), 5);
    }, sailing);
    await page.reload();
    await opened(page);
    expect(await page.evaluate(() => document.querySelector('.ship').checkVisibility() && document.querySelector('.ship').style.opacity !== '0'), 'the ship is not on the planet');
    await shot('planet');
    await page.evaluate(() => window.shipGlobe.globe.toPlace(65.2, 18.7));
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await page.tap('.card .fold');
    const line = () => page.evaluate(() => [...document.querySelectorAll('.key-head .source span, .key-head .status')].filter((e) => e.checkVisibility()).map((e) => e.textContent).join());
    /** Everything on the screen comes from the device, and says so. @param none values that this place does not have */
    const complete = async (what, none = []) => {
      await settled(page).catch(() => problems.push(`${what}: something is still missing`));
      expect(/^Offline, forecast \d+ h old$/.test(await line()), `${what}: the map says "${await line()}"`);
      const cells = await page.evaluate(() => [...document.querySelectorAll('.card .cell')].map((e) => `${e.querySelector('dt').textContent} ${e.querySelector('b').textContent}`));
      expect(cells.length === 9 && cells.every((c) => (none.includes(c.split(' ')[0]) ? /–$/ : /\d$/).test(c)), `${what}: the card says ${cells.join(', ')}`);
    };
    for (const layer of ['wind', 'gusts', 'waves', 'swell', 'currents', 'rain', 'clouds', 'air', 'sea']) {
      await page.evaluate((layer) => window.shipGlobe.setLayer(layer, layer === 'wind'), layer);
      await complete(layer);
      await shot(layer);
    }
    // With a route the box is large, and what matters less ends sooner. The card does not wait for it.
    await page.evaluate((ms) => (window.shipGlobe.setLayer('waves', false), window.shipGlobe.clock.seek(ms)), at + 6 * 86_400_000);
    await complete('after six days', ['Current', 'Air', 'Sea']);
    await uncovered(page, problems, 'after six days, with the card open');
    await shot('later');
    await page.tap('.now');
    await page.tap('.find-button');
    await page.fill('#find input', 'fujairah');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /^Al Fujayrah|^Fujairah/.test(document.querySelector('.card h1').textContent) && window.shipGlobe.ready(), null, { timeout: 10_000 });
    // The boxes of the wave forecast are 25 km wide, and this one is land.
    await complete('a port that was looked for', ['Waves', 'Swell']);
    await shot('found');
    // The weather of the whole way comes from the device as well.
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=ahead]');
    await page.waitForFunction(() => /^(Worst|Waves stay|Part|No)/.test(seen('#ahead .headline')), null, { timeout: 30_000 }).catch(async () => problems.push(`above the table stands "${await text('#ahead .headline')}"`));
    expect(/^Offline, forecast \d+ h old$/.test(await text('#ahead .source-line')), `the table says "${await text('#ahead .source-line')}"`);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#ahead .six')].map((tr) => `${tr.querySelector('button').textContent} ${[...tr.querySelectorAll('td b')].map((b) => b.textContent).join(' ')}`));
    // Only a harbour has no waves.
    const open = rows.slice(0, -2).filter((row) => !/^\d\d:00( \d+(\.\d)?){4}$/.test(row));
    expect(rows.length > 26 && /arrival/.test(rows.at(-1)) && !open.length, `offline the table has ${rows.length} rows, the last is "${rows.at(-1)}", and these are not complete: ${open.join(', ')}`);
    await shot('ahead');
    problems.splice(0, problems.length, ...problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)));
  },
  /** A dark night at sea: the screen turns red by itself, says why once, and turns back in the morning. */
  async light(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const becomes = (screen) => page.waitForFunction((screen) => document.body.dataset.light === screen, screen, { timeout: 6000 }).catch(async () => problems.push(`the screen is ${await page.evaluate(() => document.body.dataset.light)} instead of ${screen}`));
    const bars = () => page.evaluate(() => device.calls.findLast(([name]) => name.startsWith('SystemBars'))?.[0]);
    // At 20 h UTC it is after midnight here.
    await page.evaluate(() => device.tell({ gps: 'ok', heading: 284, ship: device.fix() }));
    await becomes('red');
    expect((await bars()) === 'SystemBars.hide', "Android's white bars stay on the red screen");
    expect(await page.isVisible('#welcome'), 'the first question gives way to the explanation');
    await page.tap('#welcome .wide');
    await page.waitForSelector('#light .told:visible', { timeout: 6000 });
    problems.push(...(await checkLayout(page)));
    const { red, other } = await brightest(page);
    expect(other <= 2 && red > 100, `the brightest red is ${red}, and the brightest green or blue ${other}`);
    await shot('told');
    await page.tap('#light .choices label:has([value=night])');
    await becomes('night');
    expect((await bars()) === 'SystemBars.show', "Android's bars do not come back");
    await page.tap('#light .choices label:has([value=auto])');
    await becomes('red');
    await page.tap('#light [data-do=closeSheets]');
    await page.waitForTimeout(2600);
    expect(!(await page.isVisible('#light')), 'explains the red screen again');
    // The other side of the world, where it is ten in the morning.
    await page.evaluate(() => device.tell({ ship: device.fix({ lon: -150 }) }));
    await becomes('day');
    expect((await bars()) === 'SystemBars.show', "Android's bars do not come back in the morning");
    await page.addInitScript(() => Object.assign(window.device.status, { gps: 'ok', ship: window.device.fix() }));
    await page.reload();
    await opened(page);
    await becomes('red');
    await page.waitForTimeout(2600);
    expect(!(await page.isVisible('#light')), 'explains the red screen again after a restart');
  },
  /** What the ship's WiFi lets through, the report that goes with a fault, and the credits. */
  async sources(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = () => page.innerText('#sources');
    const says = (what) => page.waitForFunction((what) => document.querySelector('#sources').innerText.includes(what), what, { timeout: 15_000 }).catch(async () => problems.push(`Data sources do not say "${what}" but "${(await text()).slice(0, 700)}"`));
    const check = async (name) => {
      problems.push(...(await checkLayout(page)).map((p) => `${name}: ${p}`));
      await shot(name);
    };
    await page.evaluate(() => device.tell({ gps: 'ok', heading: 284, ship: device.fix() }));
    await page.tap('#welcome .wide');
    await page.evaluate(() => (device.wifi = true));
    await page.tap('.menu-button');
    await page.tap('[data-do=sources]');
    await says('Open-Meteo answers');
    await says('Works, over WiFi');
    await says('CelesTrak gave the list');
    expect((await text()).match(/\d\d Dec, \d\d:00 UTC/g)?.length === 8, 'not every forecast has a time');
    await check('sources');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
    // Not from a timer: the clock of these tests keeps such errors to itself.
    await page.evaluate(() => queueMicrotask(() => { throw new Error('made up at 18.70171, 65.17331'); }));
    await page.tap('#sources [data-do=copy]');
    await page.waitForFunction(() => document.querySelector('#sources [data-do=copy]').textContent === 'Copied', null, { timeout: 5000 });
    const report = await page.evaluate(() => navigator.clipboard.readText());
    // This one was made up.
    problems.splice(0, problems.length, ...problems.filter((p) => !p.includes('made up')));
    for (const part of ['Ship Globe 0.1.0 (17)', 'Device: samsung SM-X510', 'Weather: Open-Meteo answers', 'Error: made up at #, #']) expect(report.includes(part), `the problem report lacks "${part}": ${report}`);
    expect(!/18\D?[47]|65\D?1|65\D?2|284|12\.6|Example/.test(report), `the problem report gives the ship away: ${report}`);
    await page.route(SERVER, (route) => route.abort('blockedbyclient'));
    await page.tap('#sources [data-do=again]');
    await says('to allow openmeteo.s3.amazonaws.com');
    await check('sources-blocked');
    await page.evaluate(() => (device.net = { by: 'wifi', internet: false }));
    await page.waitForFunction(() => !document.querySelector('#sources [data-do=again]').disabled, null, { timeout: 90_000 });
    await page.tap('#sources [data-do=again]');
    await says('log in first');
    await says('Open-Meteo cannot be reached');
    await page.tap('#sources [data-do=closeSheets]');
    await page.tap('.menu-button');
    await page.tap('[data-do=credits]');
    await page.waitForSelector('#credits:visible');
    await check('credits');
  },
  /** The sky follows the device as soon as the owner has aligned it, by a star or by the ship. */
  async sky(page, url, shot, problems) {
    const { expect, text, layout, target, awake, hold } = await aboard(page, shot, problems, false);
    await page.tap('[data-tab=sky]');
    await still(page);
    expect(await says(page, '.lost', 'The sky looks different from every place'), `without a position it says "${await text('.lost')}"`);
    await layout('no-place');
    await page.evaluate(() => device.tell({ gps: 'ok', heading: 284, ship: device.fix() }));
    await skyDrawn(page);
    expect(await says(page, '.foot .state', 'Direction not set'), `at first it says "${await text('.foot .state')}"`);
    const names = await page.evaluate(() => [...document.querySelectorAll('.targets b')].map((e) => e.textContent));
    expect(names.includes('Sirius') && names.at(-1) === "Ship's side", `one can align with ${names}`);
    await layout('not-aligned');
    expect((await awake()) === 'true', 'the screen does not stay on');

    // Sirius, as the almanac has it.
    DefineStar(Body.Star1, 6.7525, -16.7161, 8.6);
    const [date, there] = [new Date(at), new Observer(18.7, 65.2, 0)];
    const { ra, dec } = Equator(Body.Star1, date, there, true, true);
    const sirius = Horizon(date, there, ra, dec, 'normal');
    await hold({ azimuth: 20, altitude: sirius.altitude + 1.5 });
    expect((await target('Sirius').getAttribute('class')) === 'near', 'Sirius is not marked although the height fits');
    await target('Sirius').tap();
    expect(await says(page, '.foot .state', 'Aligned by Sirius just now'), `after Align it says "${await text('.foot .state')}"`);
    await page.waitForTimeout(500);
    const aligned = await skyAim(page);
    expect(Math.abs(round(aligned.azimuth - sirius.azimuth)) < 0.2, `aligned with Sirius at ${sirius.azimuth.toFixed(1)}° the sky looks to ${aligned.azimuth.toFixed(1)}°`);
    await layout('aligned');
    await hold({ azimuth: 55, altitude: 12 });
    const later = await skyAim(page);
    expect(Math.abs(round(later.azimuth - aligned.azimuth) - 35) < 0.3 && Math.abs(later.altitude - 12) < 0.3, `turned by 35° the sky goes from ${JSON.stringify(aligned)} to ${JSON.stringify(later)}`);

    // At another height it cannot be Sirius.
    await page.tap('[data-do=align]');
    await target('Sirius').tap();
    expect(await says(page, '.refused', `Sirius stands ${Math.round(sirius.altitude)}° up, but the cross is 12° up.`), `at the wrong height it says "${await text('.refused')}"`);
    await layout('refused');
    await page.tap('[data-do=align]');
    expect(await says(page, '.foot .state', 'Aligned by Sirius'), 'Cancel does not lead back to the last Align');

    // Along the ship's side, by day or under clouds.
    await page.tap('[data-do=align]');
    await hold({ altitude: 2 });
    await target("Ship's side").tap();
    expect(await says(page, '.foot .state', "Aligned by the ship's side just now. This can be 10° out"), `along the ship it says "${await text('.foot .state')}"`);
    expect(Math.abs(round((await skyAim(page)).azimuth - 284)) < 0.3, 'along the ship it does not look to the bow');
    await layout('ship-side');

    // A finger looks around freely, and one tap follows the device again.
    await touch(page, [[[180, 400], [80, 400]]]);
    await page.waitForTimeout(400);
    expect(Math.abs(round((await skyAim(page)).azimuth - 284)) > 4, 'a finger does not turn the sky');
    await page.tap('[data-do=follow]');
    await page.waitForTimeout(500);
    expect(Math.abs(round((await skyAim(page)).azimuth - 284)) < 0.3, 'the sky does not follow the device again');

    await page.evaluate(() => device.back());
    expect(!(await page.isVisible('.sky')) && (await page.isVisible('.menu-button')), 'Back does not leave the Sky page');
    expect((await awake()) === 'true,false', `the screen is kept on: ${await awake()}`);
  },
  /** The picture of the camera behind the lines, and what happens without a camera, without news from the sensors and without a gyroscope. */
  async 'sky-camera'(page, url, shot, problems) {
    const { expect, text, layout, target, hold } = await aboard(page, shot, problems, true);
    await page.tap('[data-tab=sky]');
    await skyDrawn(page);
    await hold({ altitude: 54 });
    await target('Sirius').tap();
    expect(await says(page, '.foot .state', 'Aligned by Sirius'), 'the sky is not aligned');

    // Over the picture of the camera.
    await page.tap('[data-do=camera]');
    await page.waitForFunction(() => document.querySelector('.sky video').videoWidth && !document.querySelector('.sky video').hidden, null, { timeout: 15_000 }).catch(() => problems.push('the camera shows no picture'));
    await hold({ azimuth: 25, altitude: 40 });
    await layout('camera');
    const wide = (await skyAim(page)).wide;
    expect(wide > 40 && wide < 80, `the camera sees ${wide.toFixed()}° over the longer side of the screen`);
    await touch(page, [-1, 1].map((side) => [[180 + side * 40, 350], [180 + side * 80, 350]]));
    await page.waitForTimeout(300);
    const zoomed = await page.evaluate(() => document.querySelector('.sky video').style.transform);
    expect(/^scale\((1\.[5-9]|2)/.test(zoomed) && (await skyAim(page)).wide < wide * 0.7, `two fingers bring the camera ${zoomed} closer`);
    const straight = await skyAim(page);
    await touch(page, [[[180, 400], [80, 400]]]);
    await page.waitForTimeout(400);
    expect(Math.abs(round((await skyAim(page)).azimuth - straight.azimuth)) < 0.5, 'a finger moves the lines away from the picture');

    // A quarter of an hour later.
    await page.clock.setFixedTime(new Date(at + 16 * 60_000));
    await page.evaluate(() => device.tell({ ship: device.fix() }));
    expect(await says(page, '.foot .state', 'Align again'), `after 16 minutes it says "${await text('.foot .state')}"`);
    await layout('drifted');

    // The owner says no to the camera, or the sensors stop.
    await page.tap('[data-do=dark]');
    expect(await page.evaluate(() => document.querySelector('.sky video').srcObject === null), 'the camera stays on');
    await page.evaluate(() => (navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError'))));
    await page.tap('[data-do=camera]');
    expect(await says(page, '.refused', 'Android does not let this app use the camera'), `after a no it says "${await text('.refused')}"`);
    expect((await page.getAttribute('[data-do=dark]', 'aria-pressed')) === 'true', 'without a camera there is no dark sky');
    await page.evaluate(() => (window.last = window.hold, window.hold = null));
    await page.waitForFunction(() => !window.seen('.foot .state').startsWith('Align'), null, { timeout: 8000 }).catch(() => problems.push('the page does not notice that the sensors have stopped'));
    await page.evaluate(() => (window.hold = window.last));
    expect(await says(page, '.foot .state', 'Direction not set'), 'after a pause of the sensors the old direction still counts');
    // Without a gyroscope only the tilt follows.
    await hold({ whole: false, altitude: 25 });
    expect(await says(page, '.foot .state', 'This device has no gyroscope'), `without a gyroscope it says "${await text('.foot .state')}"`);
    const tilted = await skyAim(page);
    await hold({ azimuth: 200, altitude: 45 });
    const level = await skyAim(page);
    expect(Math.abs(round(level.azimuth - tilted.azimuth)) < 0.3 && Math.abs(level.altitude - 45) < 0.5, `without a gyroscope the sky goes from ${JSON.stringify(tilted)} to ${JSON.stringify(level)}`);
    await touch(page, [[[180, 400], [80, 300]]]);
    await page.waitForTimeout(400);
    const pulled = await skyAim(page);
    expect(round(pulled.azimuth - level.azimuth) > 4 && Math.abs(pulled.altitude - 45) < 0.5, 'without a gyroscope a finger does not turn the sky sideways');

  },
  /** Without a list of satellites the page says why and what helps. With an old one it goes on, and says how old it is. */
  async starlink(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => {
      problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
      await shot(what);
    };
    const start = async () => {
      await page.reload();
      await opened(page);
      await page.tap('[data-tab=starlink]');
    };
    await page.evaluate(() => device.tell({ gps: 'ok', heading: 284, ship: device.fix() }));
    await page.tap('#welcome .wide');
    await page.tap('[data-tab=starlink]');
    expect(await says(page, '.why', 'The list of satellites comes over WiFi'), `without a WiFi the page says "${await text('.why')}"`);
    await layout('no-list');
    expect(page.sky.asked === 0, 'the list is asked for without a WiFi');

    // From here on every start has a WiFi, and the ship is at sea.
    await page.addInitScript(() => {
      const known = setInterval(() => window.device && (clearInterval(known), (window.device.wifi = true), window.device.tell({ gps: 'ok', heading: 284, ship: window.device.fix() })), 5);
    });
    page.sky.broken = true;
    await start();
    expect(await says(page, '.why', 'CelesTrak, which makes the list of satellites, cannot be reached'), `behind a WiFi that blocks CelesTrak the page says "${await text('.why')}"`);
    await page.evaluate(() => window.shipGlobe.back());
    page.sky.broken = false;
    await page.tap('.menu-button');
    await page.tap('[data-do=sources]');
    await page.waitForFunction(() => /CelesTrak gave the list/.test(document.querySelector('#sources').innerText), null, { timeout: 15_000 }).catch(() => problems.push('Data sources do not ask CelesTrak again'));
    await page.tap('#sources [data-do=closeSheets]');
    await page.tap('[data-tab=starlink]');
    await page.waitForFunction(() => document.querySelectorAll('.passes li').length, null, { timeout: 60_000 });
    // Notices before the easy ones, if the owner lets the app show any.
    const set = () => page.evaluate(() => device.calls.findLast(([name]) => name === 'Alert.set')?.[1].alerts);
    expect(!(await text('.told')) && (await text('.bell')) === 'Alert me', 'alerts are not off at first');
    await page.evaluate(() => (device.notices = false));
    await page.tap('.bell');
    expect(await says(page, '.told', 'Android does not let this app show notices'), `after a no the page says "${await text('.told')}"`);
    expect((await text('.bell')) === 'Alert me', 'after a no the alerts are on');
    await page.evaluate(() => (device.notices = true));
    await page.tap('.bell');
    expect(await says(page, '.bell', 'Alerts on'), 'the alerts do not go on');
    expect((await text('.told')) === 'You get a notice 10 minutes before a train or a bright one.', `the alerts say "${await text('.told')}"`);
    expect(Array.isArray(await set()), 'Android does not hear of the alerts');
    await layout('alerts-on');
    await page.tap('.bell');
    expect(await says(page, '.bell', 'Alert me'), 'the alerts do not go off');
    expect((await set())?.length === 0, 'Android keeps the alerts');
    expect(/^Satellite list from today$/.test(await text('.age')), `today's list is from "${await text('.age')}"`);

    // Six days later, without internet.
    await page.clock.setFixedTime(new Date(at + 6 * 24 * HOUR));
    page.sky.broken = true;
    page.link.online = false;
    await start();
    await page.waitForFunction(() => document.querySelectorAll('.passes li').length, null, { timeout: 60_000 });
    expect((await text('.age')) === 'Satellite list from 24 Dec, 6 days old', `an old list is from "${await text('.age')}"`);
    expect((await text('.passes li:first-child .soon')).startsWith('Approximate, in '), `with an old list a time is "${await text('.passes li:first-child .soon')}"`);
    await page.waitForFunction(() => !window.shipGlobe.map.isMoving(), null, { timeout: 20_000 });
    await page.waitForTimeout(600);
    await layout('old-list');
    // Everything on a red screen is red.
    await page.evaluate(() => window.shipGlobe.back());
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=light]');
    await page.tap('#light .choices label:has([value=red])');
    await page.tap('#light [data-do=closeSheets]');
    await page.tap('[data-tab=starlink]');
    await page.waitForFunction(() => document.querySelectorAll('.passes li').length, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const { red, other } = await brightest(page);
    expect(other <= 2 && red > 100, `on the red screen the brightest red is ${red}, and the brightest green or blue ${other}`);
    problems.push(...(await dimText(page)));
    await layout('starlink-red');
    problems.splice(0, problems.length, ...problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)));
  },
  /** The owner chooses how much to save, and watches it. */
  async saved(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    await playMadeUp(page);
    await page.tap('#welcome .wide');
    await page.evaluate(() => device.tell({ gps: 'searching' }));
    await page.tap('.menu-button');
    expect((await text('.reach')) === 'None yet', `the menu says "${await text('.reach')}" before the first save`);
    await page.tap('[data-do=saved]');
    await page.waitForSelector('#saved:visible');
    expect(await page.isChecked('#saved [value=normal]'), 'saving by itself is not on from the start');
    expect(/^About 25 MB/.test(await text('#saved .size')), `the sheet says "${await text('#saved .size')}" about a normal save`);
    expect(await page.evaluate(() => device.calls.some(([name, o]) => name === 'Saver.plan' && o.saving === 'normal')), 'Android does not hear at the start that it shall save');
    problems.push(...(await checkLayout(page)));
    await shot('none');
    await page.tap('[data-do=save]');
    await page.waitForFunction(() => /needs the position/.test(document.querySelector('#saved .trouble').textContent), null, { timeout: 3000 });
    await page.evaluate(() => device.tell({ gps: 'ok', heading: 284, ship: device.fix() }));
    await page.tap('[data-do=save]');
    await page.waitForFunction(() => /Connect to WiFi/.test(document.querySelector('#saved .trouble').textContent), null, { timeout: 3000 });
    problems.push(...(await checkLayout(page)));
    await page.evaluate(() => (device.wifi = true));
    await page.tap('#saved .choices label:has([value=low])');
    expect(await page.evaluate(() => device.calls.findLast(([name]) => name === 'Saver.plan')[1].saving === 'low'), 'Android does not hear of the choice');
    expect(/^About 10 MB/.test(await text('#saved .size')), `the sheet says "${await text('#saved .size')}" about a low save`);
    // The choice begins to save at once, because nothing is on the device yet.
    await page.waitForFunction(() => /^Saving, [1-9]\d?%$/.test(document.querySelector('[data-do=save]').textContent), null, { timeout: 10_000 });
    expect(await page.isDisabled('[data-do=save]'), 'the button can be pressed while it saves');
    // The scheduled job comes at the same moment: it waits, and then has nothing to do.
    const hidden = await page.context().newPage();
    await hidden.clock.setFixedTime(new Date(at));
    await playMadeUp(hidden);
    await openHidden(hidden, url, { status: await page.evaluate(() => device.status), level: 'low', again: false });
    await page.bringToFront();
    await shot('saving');
    await page.waitForFunction(() => document.querySelector('[data-do=save]').textContent === 'Save now' && /^Saved .* It lasts until/.test(document.querySelector('#saved .saved').textContent), null, { timeout: 60_000 });
    expect(/^Used this month: [1-9]\d* MB/.test(await text('#saved .month')), `the sheet says "${await text('#saved .month')}"`);
    problems.push(...(await checkLayout(page)));
    await shot('done');
    await until(() => hidden.report, 'the waiting page has answered');
    expect(hidden.report.trouble === null && hidden.report.bytes === 0, `the waiting page says ${JSON.stringify(hidden.report)}`);

    await page.evaluate(() => (device.closed = { at: Date.now() - 7 * 3_600_000, trouble: 'too slow', bytes: 0, seconds: 540 }));
    await page.keyboard.press('Escape');
    await page.tap('.menu-button');
    expect(/^until /.test(await text('.reach')), `the menu says "${await text('.reach')}" after the save`);
    await page.tap('[data-do=saved]');
    await page.waitForFunction(() => /With the app closed: Failed .* it was not done after 9 minutes/.test(document.querySelector('#saved .closed').textContent), null, { timeout: 3000 });
    problems.push(...(await checkLayout(page)));
    await page.reload();
    await opened(page);
    await page.waitForTimeout(300);
    expect(!(await page.isVisible('#welcome')), 'asks again for the name that the owner did not want to give');
    await page.tap('.menu-button');
    await page.tap('[data-do=saved]');
    await page.waitForSelector('#saved:visible');
    expect(await page.isChecked('#saved [value=low]'), 'the choice is forgotten after a restart');
    await page.keyboard.press('Escape');
    await page.tap('.menu-button');
    await page.tap('[data-do=check]');
    await page.waitForFunction(() => /Saving while closed/.test(document.querySelector('.checks').textContent), null, { timeout: 3000 });
    await page.tap('#check [data-do=closed]');
    expect(await page.evaluate(() => device.calls.at(-1)[0] === 'Saver.test' || device.calls.some(([name]) => name === 'Saver.test')), 'the test with the app closed is not asked for');
    problems.push(...(await checkLayout(page)));
    await shot('check-saving');
  },
  /** The first start, from the ship's name over Android's question to the ship on the map. */
  async 'first-start'(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    await page.evaluate(() => device.tell({ gps: 'denied' }));
    await page.waitForSelector('#welcome:visible', { timeout: 5000 });
    problems.push(...(await checkLayout(page)));
    await shot('welcome');
    await page.fill('[name=ship]', '  Example Star ');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    expect(!(await page.isVisible('#welcome')), 'the first sheet stays open');
    expect(await page.evaluate(() => device.calls.at(-1)[0] === 'Position.allow'), 'the app does not ask for GPS after the name');
    await page.waitForFunction(() => seen('.state') === 'This app may not use GPS yet', null, { timeout: 3000 });
    problems.push(...(await checkLayout(page)));
    await shot('not-allowed');
    await page.tap('.offers [data-do=allow]');
    expect(await page.evaluate(() => device.calls.filter(([name]) => name === 'Position.allow').length === 2), 'the button does not ask for GPS');

    await page.evaluate(() => device.tell({ gps: 'searching', satellites: { seen: 14, used: 3 } }));
    await page.waitForFunction(() => seen('.state') === 'Searching for GPS, 3 of 14 satellites', null, { timeout: 3000 });
    expect((await page.locator('.offers button:visible').allTextContents()).join() === 'Type position', 'offers the wrong buttons while searching');
    expect((await text('.card h1')) === 'Example Star', 'the card does not show the name');
    expect((await page.locator('.ship').count()) === 0, 'a ship is on the map before its first position');
    await shot('searching');

    await page.evaluate(() => device.tell({ gps: 'ok', ship: device.fix() }));
    await page.waitForTimeout(2200);
    await opened(page);
    const [lon, lat] = await page.evaluate(() => window.shipGlobe.map.getCenter().toArray());
    expect(Math.hypot(lon - 65.2, lat - 18.7) < 1, `the planet does not turn to the ship, but to ${lon.toFixed()}, ${lat.toFixed()}`);
    expect((await text('.ship-name')) === 'Example Star', 'the ship on the map has no name');
    expect(!(await page.isVisible('.card')), 'the card stays on the planet although the ship has been found');
    problems.push(...(await checkLayout(page)));
    await shot('found');
    await page.reload();
    await opened(page);
    await page.waitForTimeout(300);
    expect(!(await page.isVisible('#welcome')), 'asks for the name again at the second start');
  },
  /** Below deck: hours without GPS, then more than a day. */
  async estimate(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    await page.tap('#welcome .wide');
    await page.evaluate(() => device.tell({ gps: 'searching', heading: 284, ship: device.fix({}, 130) }));
    await page.waitForTimeout(2200);
    const close = (closer) => page.evaluate((closer) => {
      const { map, journey, watch, clock } = window.shipGlobe;
      const { lon, lat } = watch.at(clock.time);
      map.jumpTo({ center: [lon, lat], zoom: journey.fit + Math.log2(Math.cos((lat * Math.PI) / 180)) + closer });
    }, closer);
    await close(8.4);
    await opened(page);
    await page.waitForTimeout(800);
    expect((await text('.state')) === 'Estimated, no GPS for 2 h 10 min', `the card says "${await text('.state')}"`);
    expect((await text('.motion')).startsWith('12.6 kn'), 'the card does not show the last speed');
    const { classes, wide } = await page.evaluate(() => ({ classes: document.querySelector('.ship').className, wide: document.querySelector('.ship-range').offsetWidth }));
    expect(/unsure/.test(classes) && /doubt/.test(classes), 'an estimated ship looks like a sure one');
    const perMile = await page.evaluate(() => (512 * 2 ** window.shipGlobe.map.getZoom()) / 21600 / Math.cos((window.shipGlobe.watch.at(Date.now()).lat * Math.PI) / 180));
    expect(Math.abs(wide / 2 / perMile - 4.4) < 0.2, `the circle is ${(wide / 2 / perMile).toFixed(1)} miles wide instead of 4.4`);
    problems.push(...(await checkLayout(page)));
    await shot('estimated');
    await close(4);
    await page.waitForTimeout(1200);
    await shot('way-ahead');
    // Forward in time the ship sails along the line, for a day.
    await page.evaluate(() => window.shipGlobe.clock.seek(Date.now() + 60 * 3_600_000));
    await page.waitForFunction(() => seen('.state') === 'The estimate ends after 24 hours', null, { timeout: 5000 });
    await page.evaluate(() => (window.shipGlobe.clock.goLive(), device.tell({ ship: device.fix({}, 26 * 60) })));
    await page.waitForFunction(() => seen('.state') === 'Estimate stopped, no GPS for 26 h', null, { timeout: 5000 });
    problems.push(...(await checkLayout(page)));
    await page.waitForTimeout(500);
    await shot('stopped');
  },
  /** Turns the recorder on, sails for two days with a gap, and looks at the line and at the check. */
  async recorder(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    await page.fill('[name=ship]', 'Example Star');
    await page.tap('#welcome .wide');
    // A tablet without GPS has nothing to record. It says so, and offers what helps.
    await page.evaluate(() => device.tell({ gps: 'missing' }));
    await page.waitForFunction(() => seen('.state') === 'This device has no GPS', null, { timeout: 3000 });
    await page.tap('.menu-button');
    await page.tap('[data-do=recorder]');
    await page.waitForSelector('#recorder:visible');
    expect(/This device has no GPS/.test(await text('#recorder')), 'the recorder does not say that it needs GPS');
    expect(!(await page.locator('#recorder [data-do=start]').count()), 'without GPS the recorder can be started, and then does nothing');
    problems.push(...(await checkLayout(page)));
    await shot('no-gps');
    await page.tap('#recorder [data-do=type]', { timeout: 3000 });
    await page.waitForSelector('#position:visible', { timeout: 3000 });
    await page.keyboard.press('Escape');

    await page.evaluate(() => device.tell({ gps: 'ok', heading: 284, ship: device.fix() }));
    await page.tap('.menu-button');
    expect((await text('.recording')) === 'Off', 'the menu says that the recorder is on');
    problems.push(...(await checkLayout(page)));
    await shot('menu');
    await page.tap('[data-do=recorder]');
    await page.waitForSelector('#recorder:visible');
    problems.push(...(await checkLayout(page)));
    await shot('off');
    await page.tap('[data-do=start]');
    await page.waitForFunction(() => window.device.status.recording && !document.querySelector('.sheet:not([hidden])'), null, { timeout: 3000 });

    // Two days at 12.6 knots, with ten hours of which nobody knows anything.
    await page.evaluate(() => {
      const HOUR = 3_600_000;
      const now = Math.floor(Date.now() / 300_000) * 300_000;
      const [east, north] = [Math.sin((284 * Math.PI) / 180), Math.cos((284 * Math.PI) / 180)].map((x) => (x * 12.6) / 60);
      for (let hours = -48; hours <= 0; hours += 1 / 12) {
        if (hours > -30 && hours < -20) continue;
        const bend = hours < -30 ? (hours + 30) * 0.1 : 0;
        device.track.push([now + hours * HOUR, 18.7 + north * hours + bend, 65.2 + (east * hours) / Math.cos((18.7 * Math.PI) / 180), 12.6, 284]);
      }
      device.tell({ saved: now });
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.shipGlobe.globe.toPlace(66, 18));
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await page.waitForTimeout(1200);
    const known = await page.evaluate(() => window.shipGlobe.watch.line.map((piece) => piece.known));
    expect(known.join() === 'true,false,true,true,true' || known.join() === 'true,false,true,true', `the line has the pieces ${known.join()}`);
    await shot('track');
    const start = await page.evaluate(() => window.shipGlobe.store.range(Date.now())[0]);
    await page.evaluate((ms) => window.shipGlobe.clock.seek(ms), start);
    await page.waitForFunction(() => ['Recorded', 'Estimated, nothing was recorded'].includes(seen('.state')), null, { timeout: 5000 });
    await shot('past');
    await page.evaluate(() => window.shipGlobe.clock.goLive());

    await page.tap('.menu-button');
    expect((await text('.recording')) === 'On', 'the menu does not say that the recorder is on');
    await page.tap('[data-do=recorder]');
    await page.waitForSelector('#recorder:visible');
    expect(/281 of 288 tries.*1 h 35 min/s.test(await text('#recorder')), `the recorder says ${await text('#recorder')}`);
    problems.push(...(await checkLayout(page)));
    await shot('on');
    await page.tap('#recorder [data-do=unrestrict]');
    await page.tap('.menu-button');
    await page.tap('[data-do=check]');
    await page.waitForSelector('#check:visible');
    await page.evaluate(() => dispatchEvent(Object.assign(new Event('devicemotion'), { rotationRate: { alpha: 30, beta: 40, gamma: 0 } })));
    await page.waitForFunction(() => /turning 50°/.test(document.querySelector('.checks').textContent), null, { timeout: 3000 });
    expect(/May always run/.test(await text('.checks')), 'the check does not know that the recorder may always run');
    expect(/after \d+\.\d s/.test(await text('.checks')), 'the check does not know how long the start took');
    problems.push(...(await checkLayout(page)));
    await shot('check');
  },
  /** Voyages with everything that can happen to one: the date line, days at anchor, no GPS, a short hop. */
  async replay(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    await page.fill('[name=ship]', 'Example Star');
    await page.tap('#welcome .wide');
    const now = await page.evaluate(() => Date.now());
    const rows = trackOf(now, [139.67, 35.43], { lie: 20 }, ...[[139.8, 34.9], [160, 42], [185, 46], [200, 45]].map((to) => ({ to, kn: 13 })), { lie: 55 }, ...[[220, 41], [237.2, 37.7], [237.6, 37.8]].map((to) => ({ to, kn: 13 })), { lie: 40 }, ...[[237.2, 37.7], [238.6, 35], [241.5, 33.6], [241.8, 33.74]].map((to) => ({ to, kn: 11 })), { lie: 30 });
    // For more than a day in the middle of the ocean the tablet is in a drawer.
    const [lost, found] = [2, 3.4].map((days) => rows[0][0] + (days * 24 + 20) * HOUR);
    await page.evaluate((rows) => {
      device.track = rows;
      const [time, lat, lon] = rows.at(-1);
      device.tell({ gps: 'ok', saved: time, ship: device.fix({ lat, lon, speedKn: 0, course: null }) });
    }, rows.filter(([time]) => time < lost || time > found).map(([time, lat, lon, ...more]) => [time, lat, ((lon + 540) % 360) - 180, ...more]));
    await opened(page);

    // From Ship view, across the Pacific.
    await enterDeck(page);
    await runReplay(page, 'Negishi to San Francisco');
    expect(!(await page.evaluate(() => window.shipGlobe.view.active)) && (await text('.film h2')) === 'Negishi to San Francisco', `from Ship view the replay is "${await text('.film h2')}"`);
    await page.tap('.film .play');
    const way = await page.evaluate(() => {
      const { replay: { film } } = window.shipGlobe;
      const scenes = Array.from({ length: 501 }, (_, i) => film.at(i / 500));
      const line = film.pieces.flatMap(({ points }) => points);
      const widest = (lons) => Math.max(...lons.slice(1).map((lon, i) => Math.abs(lon - lons[i])));
      return { step: widest(scenes.map(({ ship }) => ship.lon)), line: widest(line.map(([lon]) => lon)), miles: scenes.at(-1).miles, notes: [...new Set(scenes.map(({ note }) => note))].join() };
    });
    expect(way.step < 1.5 && way.line < 1.5 && way.miles > 4300 && way.miles < 4700, `across 180 degrees: ${JSON.stringify(way)}`);
    expect(way.notes === ',No GPS for 1 day 9 h,Crossed the date line,Lay still for 2 days 7 h', `the words over the Pacific are "${way.notes}"`);
    const at = async (share, name, wanted) => {
      await page.evaluate((share) => window.shipGlobe.replay.film.seek(share), share);
      expect(await caughtUp(page), `the map does not follow to ${share}`);
      if (wanted) expect((await text('.note')).startsWith(wanted), `at ${share} the note is "${await text('.note')}"`);
      await layout(`the replay at ${share}`);
      await shot(`replay-${name}`);
    };
    const moment = (words) => page.evaluate((words) => Array.from({ length: 1001 }, (_, i) => i / 1000).find((share) => window.shipGlobe.replay.film.at(share).note.startsWith(words)) + 0.012, words);
    await at(await moment('No GPS'), 'gap', 'No GPS for 1 day');
    await at(await moment('Crossed'), 'date-line', 'Crossed the date line');
    await at(await moment('Lay'), 'stop', 'Lay still for 2 days');

    // A sheet over it holds the replay, and Back leads to it again.
    await page.tap('.film .play');
    await page.evaluate(() => {
      const { time, lat, lon } = device.status.ship;
      device.tell({ doubt: { why: 'jump', since: time, miles: 140, lat, lon } });
    });
    await page.tap('.alarm');
    const [held, , later] = [await film(page), await page.waitForTimeout(400), await film(page)];
    expect(held.playing && held.share === later.share, `under a sheet the replay goes from ${held.share} to ${later.share}`);
    await page.evaluate(() => device.back());
    expect(await page.isVisible('.film'), 'Back from a sheet closes the replay as well');
    await page.evaluate(() => device.tell({ doubt: null }));
    await page.waitForFunction((share) => window.shipGlobe.replay.film.share > share, held.share, { timeout: 3000 }).catch(() => problems.push('the replay does not go on after a sheet'));
    await pull(page, (await film(page)).share, 0.98);
    await page.waitForFunction(() => (({ replay, map }) => replay.film.share === 1 && !map.isMoving())(window.shipGlobe), null, { timeout: 20_000 });
    await page.waitForTimeout(500);
    await shot('replay-pacific');
    await page.evaluate(() => device.back());
    expect((await page.isVisible('#log')) && !(await page.isVisible('.film')), 'Back does not lead to the logbook');
    await page.keyboard.press('Escape');

    // A short hop is seen from close by, on the photos with their names. The owner is ashore, and the forecast stays away.
    await page.evaluate(() => device.tell({ mode: 'ashore', me: device.fix({ lat: 33.8, lon: -118.1, speedKn: 0, course: null }) }));
    await runReplay(page, 'San Francisco to Long Beach');
    await page.tap('.film .play');
    await page.evaluate(() => window.shipGlobe.replay.film.seek(0.6));
    expect(await caughtUp(page), 'the map does not follow the ship on the short hop');
    const map = await page.evaluate(() => (({ globe }) => ({ size: globe.size, weather: globe.weather, field: globe.field.weather, flow: globe.flow.weather }))(window.shipGlobe));
    expect(map.size > 3 && map.weather === 1 && !map.field && !map.flow, `on the short hop the map is ${JSON.stringify(map)}`);
    expect(!(await text('.me')) && !(await text('.pin')), 'the owner of today stands on the map of the past');
    await shot('replay-hop');
    for (const [width, height] of [[360, 640], [800, 360], [1280, 800], [412, 915]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction((height) => document.querySelector('#screen').clientHeight === height, height, { timeout: 5000 });
      expect(await caughtUp(page), `at ${width} by ${height} the ship is not in the middle`);
      await layout(`the replay at ${width} by ${height}`);
      const clear = await page.evaluate(() => {
        const [ship, panel, map] = ['.ship', '.film', '#map'].map((s) => document.querySelector(s).getBoundingClientRect());
        return { above: panel.top - (ship.top + ship.bottom) / 2, below: map.bottom - panel.bottom };
      });
      expect(clear.above > 24 && Math.abs(clear.below) < 1, `at ${width} by ${height} the ship is ${clear.above} above the panel, with ${clear.below} below it`);
      await shot(`replay-${width}x${height}`);
    }
    await page.evaluate(() => device.back());
    // What the device no longer has cannot be shown.
    await page.evaluate(() => (device.track = []));
    await page.locator('#log details').filter({ hasText: 'San Francisco to Long Beach' }).locator('[data-do=replayVoyage]').tap();
    await page.waitForFunction(() => /No track to replay/.test(seen('#log .pair')), null, { timeout: 3000 }).catch(() => problems.push('without a track the button says nothing'));
    const contrast = await page.evaluate(() => {
      const button = [...document.querySelectorAll('[data-do=replayVoyage]')].find((b) => /No track/.test(b.textContent));
      const light = (color) => (color.match(/[\d.]+/g) ?? [0, 0, 0]).slice(0, 3).reduce((sum, n) => sum + Number(n), 0);
      const { backgroundImage, backgroundColor, color } = getComputedStyle(button);
      return Math.abs(light(backgroundImage === 'none' ? (backgroundColor === 'rgba(0, 0, 0, 0)' ? 'rgb(12, 34, 48)' : backgroundColor) : backgroundImage.slice(backgroundImage.lastIndexOf('rgb'))) - light(color));
    });
    expect(contrast > 250, `the words on that button differ from their ground by only ${contrast}`);
    await shot('replay-none');
    expect(!(await page.isVisible('.film')) && (await page.isVisible('#log')), 'without a track there is a replay');
    await page.keyboard.press('Escape');
    await settled(page);
    expect((await text('.me')) === 'You', 'after the replay the owner is gone from the map');
  },
  /** Two months on board: the logbook has the voyages, the owner corrects them, and takes the book along to the next ship. */
  /** A reminder on the card, a file, the owner's new phone, and a restore that is taken back. */
  async backup(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    const says = (selector, words) => page.waitForFunction(([selector, words]) => window.seen(selector)?.startsWith(words), [selector, words], { timeout: 8000 }).catch(async () => problems.push(`${selector} says "${await text(selector)}" instead of "${words}"`));
    const table = () => page.evaluate(() => [...document.querySelectorAll('.compare tr')].map((tr) => [...tr.children].map((cell) => cell.textContent)));
    const open = async () => {
      await page.tap('.menu-button');
      await page.tap('#menu [data-do=backup]');
      await page.waitForSelector('#backup:visible');
    };
    const toShip = async () => {
      await page.evaluate(() => window.shipGlobe.globe.toPlace(window.shipGlobe.watch.status.ship.lon, window.shipGlobe.watch.status.ship.lat));
      await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
      await settled(page);
    };
    const small = async (what, ...sizes) => {
      const size = page.viewportSize();
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction((height) => document.querySelector('#screen').clientHeight === height, height);
        await settled(page);
        await layout(`${what} on ${width}×${height}`);
        await shot(`${what.replaceAll(' ', '-')}-${width}`);
      }
      await page.setViewportSize(size);
      await page.waitForFunction((height) => document.querySelector('#screen').clientHeight === height, size.height);
    };

    // Five weeks on this ship, and never a backup.
    const now = await page.evaluate(() => Date.now());
    const rows = trackOf(now, [-46.33, -23.93], { lie: 260 }, ...[[-40, -24.5], [-34, -9], [-29, 0], [-18, 20], [-11, 44], [-6, 48.7], [1.4, 50.9], [3.6, 52], [4.1, 51.95]].map((to) => ({ to, kn: 12 })), { lie: 55 }, ...[[3.5, 52.5], [4, 58], [4.6, 60.7], [5.03, 60.81]].map((to) => ({ to, kn: 11 })), { lie: 40 }, ...[[4.6, 60.7], [0, 61], [-6, 59.6]].map((to) => ({ to, kn: 12.6 })));
    await page.evaluate((rows) => {
      const [, lat, lon] = rows.at(-1);
      sessionStorage.setItem('device', JSON.stringify({ track: rows, status: { ...device.status, gps: 'ok', heading: 250, saved: rows.at(-1)[0], ship: device.fix({ lat, lon, course: 250 }) } }));
    }, rows);
    await page.reload();
    await page.waitForSelector('#welcome:visible', { timeout: 30_000 });
    await page.fill('[name=ship]', 'Example Star');
    await page.tap('#welcome .wide');
    await opened(page);
    await toShip();
    await says('.card .state', 'GPS ok. There is no backup of your voyages yet.');
    await layout('the reminder');
    await shot('backup-reminder');
    await small('the reminder', [360, 640], [640, 360]);
    await page.tap('.offers [data-do=later]');
    await page.waitForFunction(() => window.seen('.card .state') === 'GPS ok' && !document.querySelector('.offers button'), null, { timeout: 5000 }).catch(() => problems.push('Later does not put the reminder off'));
    await page.evaluate(() => void (window.shipGlobe.settings.backupLater = 0));

    // The owner goes back, there is no room, and then it works.
    await page.tap('.offers [data-do=backup]');
    await page.waitForSelector('#backup:visible');
    await says('#backup .latest', 'There is no backup of this device yet.');
    expect(!(await page.isVisible('[data-do=undoRestore]')), 'Undo is there before the first restore');
    await layout('the sheet');
    await shot('backup');
    await page.evaluate(() => void (device.goesBack = true));
    await page.tap('[data-do=saveBackup]');
    await page.waitForFunction(() => device.calls.at(-1)[0] === 'Backup.choose' && !document.querySelector('[data-do=saveBackup]').disabled);
    await says('#backup .latest', 'There is no backup of this device yet.');
    await page.evaluate(() => Object.assign(device, { goesBack: false, fault: 'lost' }));
    await page.tap('[data-do=saveBackup]');
    await says('#backup .trouble', 'The backup could not be saved there.');
    await page.evaluate(() => void (device.fault = null));
    await page.tap('[data-do=saveBackup]');
    await says('#backup .latest', 'Last backup: Thu 24 Dec, 20:02 UTC.');
    expect(!(await text('#backup .trouble')), 'the sheet still speaks of the trouble');
    const { page: words, track } = await page.evaluate(() => device.file);
    const { settings, log } = JSON.parse(words);
    expect(settings.ship === 'Example Star' && track.length === rows.length, `the file is about ${settings.ship} with ${track.length} positions`);
    expect(Object.values(JSON.parse(log)).flatMap(({ entries }) => entries).length === 3, `the file has the logbook ${log}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.seen('.card .state') === 'GPS ok', null, { timeout: 5000 }).catch(() => problems.push('after a backup the card still reminds'));

    // A new phone knows nothing. Its owner has the file.
    const file = await page.evaluate(() => device.file);
    const newPhone = async (more) => {
      await page.evaluate(([file, more]) => {
        localStorage.clear();
        sessionStorage.setItem('device', JSON.stringify({ file, ...more }));
      }, [file, more]);
      await page.reload();
      await page.waitForSelector('#welcome:visible', { timeout: 30_000 });
      await opened(page);
    };
    await newPhone({ goesBack: true });
    await layout('the first sheet');
    await shot('backup-first-start');
    await page.tap('[data-do=fromBackup]');
    await page.waitForFunction(() => device.calls.at(-1)[0] === 'Backup.open');
    expect(await page.isVisible('#welcome'), 'going back in the window for files leaves the first sheet');
    for (const [fault, words] of [['foreign', 'This is not a backup of Ship Globe.'], ['broken', 'This backup is damaged or not complete.'], ['newer', 'This backup comes from a newer version'], ['lost', 'This file could not be read.']]) {
      await page.evaluate((fault) => Object.assign(device, { goesBack: false, fault }), fault);
      await page.tap(await page.isVisible('#welcome') ? '[data-do=fromBackup]' : '[data-do=restoreBackup]');
      await says('#restore .then', words);
    }
    await layout('a file with a fault');
    await shot('backup-fault');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#welcome:visible', { timeout: 3000 }).catch(() => problems.push('Cancel does not lead back to the first sheet'));
    await page.evaluate(() => void (device.fault = null));
    await page.tap('[data-do=fromBackup]');
    await page.waitForSelector('#restore:visible');
    const [heads, saved, ship, , voyages] = await table();
    expect(heads.join() === ',In the file' && saved[1] === '24 Dec 2026' && ship.join() === 'Ship,Example Star' && voyages.join() === 'Voyages,3', `the new phone shows ${JSON.stringify(await table())}`);
    await says('#restore .then', 'There is nothing on this device yet.');
    await layout('the file on a new phone');
    await shot('backup-new-phone');
    const restore = async (words) => {
      await page.tap('[data-do=restoreBackup]');
      await page.waitForFunction((words) => window.seen?.('#backup .restarted') === words, words, { timeout: 40_000 }).catch(async () => problems.push(`after the restart the sheet says "${await text('#backup .restarted')}" instead of "${words}"`));
      await opened(page);
    };
    await restore('Restored. Everything in the file is on this device now.');
    await says('#backup .latest', 'Last backup: Thu 24 Dec, 20:02 UTC.');
    await layout('after the restore');
    await shot('backup-restored');
    await page.keyboard.press('Escape');
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=log]');
    await page.waitForFunction(() => document.querySelectorAll('#log summary').length === 3 && seen('#log .looking') === '', null, { timeout: 10_000 }).catch(async () => problems.push(`the logbook has ${await logged(page)}`));
    expect((await text('#log .whose'))?.includes('Example Star'), `the logbook is of ${await text('#log .whose')}`);

    // Another ship is on this device now, with newer positions. Its owner looks first, restores, and takes it back.
    await page.evaluate(() => {
      const { settings } = window.shipGlobe;
      localStorage.setItem('ship-globe', JSON.stringify({ ...settings, ship: 'Other Star', joined: device.track.at(-20)[0], backedUp: null, light: 'day' }));
      localStorage.removeItem('ship-globe-log');
      sessionStorage.setItem('device', JSON.stringify({ file: device.file, track: device.track.slice(-20).map(([time, ...rest]) => [time + 600_000, ...rest]), status: device.status }));
    });
    await page.reload();
    await opened(page);
    await open();
    await page.tap('[data-do=openBackup]');
    await page.waitForSelector('#restore:visible');
    const both = await table();
    expect(both[0].join() === ',In the file,On this device' && both[2].join() === 'Ship,Example Star,Other Star' && both[4].join() === 'Voyages,3,1', `beside each other stand ${JSON.stringify(both)}`);
    await says('#restore .newer', 'The track on this device is newer than the file. It goes on until');
    await layout('the file and the device');
    await shot('backup-compare');
    await small('the file and the device', [360, 640], [640, 360]);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#backup:visible', { timeout: 3000 }).catch(() => problems.push('Cancel does not lead back to the sheet'));
    expect((await text('[data-do=openBackup]')) === 'Open a backup file', `the button says "${await text('[data-do=openBackup]')}"`);
    await page.tap('[data-do=openBackup]');
    await page.waitForSelector('#restore:visible');
    await restore('Restored. Everything in the file is on this device now.');
    const names = () => page.evaluate(() => ((s) => `${s.ship}, ${s.light}, ${s.backedUp}`)(JSON.parse(localStorage.getItem('ship-globe'))));
    expect((await names()) === `Example Star, day, ${now}`, `restored are ${await names()}`);
    await page.tap('[data-do=undoRestore]');
    await page.waitForSelector('#restore:visible');
    expect((await table())[0].join() === ',Before it,Now' && (await table())[1].join() === 'Ship,Other Star,Example Star', `before the undo stand ${JSON.stringify(await table())}`);
    await layout('the undo');
    await shot('backup-undo');
    await restore('Undone. Everything is as it was before.');
    expect((await names()) === 'Other Star, day, null', `after the undo there are ${await names()}`);
    await page.keyboard.press('Escape');
  },
  async log(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
    const open = async (voyages) => {
      await page.tap('.menu-button');
      await page.tap('#menu [data-do=log]');
      await page.waitForFunction((n) => document.querySelectorAll('#log summary').length === n && seen('#log .looking') === '', voyages, { timeout: 10_000 }).catch(async () => problems.push(`the logbook has ${await logged(page)} instead of ${voyages} voyages`));
    };
    const names = async () => (await logged(page)).map((v) => v.split(' | ')[0]).join();
    const change = async (voyage) => {
      const row = page.locator('#log details').filter({ hasText: voyage });
      if (!(await row.evaluate((e) => e.open))) await row.locator('summary').tap();
      await row.locator('[data-do=changeVoyage]').tap();
      await page.waitForSelector('#voyage:visible');
    };

    await page.fill('[name=ship]', 'Example Star');
    await page.tap('#welcome .wide');
    const now = await page.evaluate(() => Date.now());
    const rows = trackOf(now, [-46.33, -23.93], { lie: 30 }, ...[[-40, -24.5], [-34, -9], [-29, 0], [-18, 20], [-11, 44], [-6, 48.7], [1.4, 50.9], [3.6, 52], [4.1, 51.95]].map((to) => ({ to, kn: 12 })), { lie: 55 }, ...[[3.5, 52.5], [4, 58], [4.6, 60.7], [5.03, 60.81]].map((to) => ({ to, kn: 11 })), { lie: 40 }, ...[[4.6, 60.7], [0, 61], [-6, 59.6]].map((to) => ({ to, kn: 12.6 })));
    await page.evaluate((rows) => {
      device.track = rows;
      const [, lat, lon] = rows.at(-1);
      device.tell({ gps: 'ok', heading: 250, saved: rows.at(-1)[0], ship: device.fix({ lat, lon, course: 250 }) });
    }, rows);
    await opened(page);
    await open(3);
    const all = await logged(page);
    const wanted = [/^From Mongstad \| \d{3} nm \| Under way since \d\d Dec \| 1\.\d days, 12\.\d kn$/, /^Europoort to Mongstad \| \d{3} nm \| \d\d Dec to \d\d Dec \| 2(\.\d)? days, 11\.0 kn$/, /^Santos to Europoort \| 5,\d{3} nm \| \d\d Nov to \d\d Dec \| 1\d days, 12\.0 kn$/];
    expect(wanted.every((line, i) => line.test(all[i])), `the logbook has ${all.join(' and ')}`);
    expect(/^\d,\d{3}sea miles\d\d(\.\d)?days under way3voyages$/.test(await text('#log .totals')) && /Crossed the equator once\.$/.test(await text('#log .more')), `the totals are "${await text('#log .totals')}" and "${await text('#log .more')}"`);
    await layout('the logbook');
    await shot('log');

    // Nobody has turned the recorder on.
    expect(/recorder is off/.test(await text('#log .unrecorded')), 'the logbook does not say that the recorder is off');
    await page.tap('#log [data-do=recorder]');
    await page.waitForSelector('#recorder:visible');
    await page.keyboard.press('Escape');
    await page.evaluate(() => device.tell({ recording: true }));
    await open(3);
    expect(!(await page.isVisible('#log .unrecorded')), 'the logbook still speaks of the recorder');

    // Another name and another time.
    await change('Santos to Europoort');
    const before = await page.evaluate(() => Object.fromEntries(new FormData(document.querySelector('#voyage form'))));
    expect(before.from === 'Santos' && before.to === 'Europoort' && /^2026-11-\d\dT\d\d:\d\d$/.test(before.departed), `the form begins with ${JSON.stringify(before)}`);
    await layout('changing a voyage');
    await shot('log-change');
    await page.fill('#voyage [name=arrived]', '2026-11-01T00:00');
    await page.tap('#voyage .wide:not(.quiet)');
    expect((await text('#voyage .wrong')) === 'It arrived before it departed', `arriving first is answered with "${await text('#voyage .wrong')}"`);
    await page.fill('#voyage [name=arrived]', before.arrived);
    await page.fill('#voyage [name=from]', 'Alemoa');
    await page.fill('#voyage [name=departed]', before.departed.replace(/T.*/, 'T03:15'));
    await page.tap('#voyage .wide:not(.quiet)');
    await page.waitForSelector('#log:visible');
    expect((await names()) === 'From Mongstad,Europoort to Mongstad,Alemoa to Europoort' && /, 03:15 UTC/.test(await text('#log .facts')), `after the change the logbook has ${await names()} and says ${await text('#log .facts')}`);
    await shot('log-changed');

    // Europoort was only for bunkers.
    await change('Alemoa to Europoort');
    await page.locator('#voyage [data-do=joinVoyage]').tap();
    await page.waitForSelector('#log:visible');
    expect((await names()) === 'From Mongstad,Alemoa to Mongstad' && /StopEuropoort/.test(await text('#log .facts')), `after joining two voyages the logbook has ${await names()} and says ${await text('#log .facts')}`);
    await layout('two voyages in one');
    await shot('log-joined');
    await change('Alemoa to Mongstad');
    await layout('changing two voyages in one');
    await page.locator('#voyage [data-do=splitVoyage]').tap();
    await page.waitForSelector('#log:visible');
    expect((await names()) === 'From Mongstad,Europoort to Mongstad,Alemoa to Europoort', `after taking them apart the logbook has ${await names()}`);

    // Taking one away needs two taps, and can be taken back.
    await change('Europoort to Mongstad');
    const remove = page.locator('#voyage [data-do=removeVoyage]');
    await remove.tap();
    expect((await page.isVisible('#voyage')) && /^Tap again/.test(await remove.textContent()), `one tap has already removed the voyage, or says "${await remove.textContent()}"`);
    await remove.tap();
    await page.waitForSelector('#log:visible');
    expect((await names()) === 'From Mongstad,Alemoa to Europoort', `after removing one the logbook has ${await names()}`);
    await page.locator('#log [data-do=restoreVoyages]').scrollIntoViewIfNeeded();
    await shot('log-removed');
    await page.tap('#log [data-do=restoreVoyages]');
    expect((await names()) === 'From Mongstad,Europoort to Mongstad,Alemoa to Europoort' && !(await page.isVisible('#log [data-do=restoreVoyages]')), `after bringing it back the logbook has ${await names()}`);

    // Back leads from the form to the book, and from there to the map.
    await change('Europoort to Mongstad');
    await page.evaluate(() => device.back());
    expect((await page.isVisible('#log')) && !(await page.isVisible('#voyage')), 'Back does not lead from the form to the logbook');
    for (const [width, height] of [[360, 640], [800, 360], [1280, 800], [412, 915]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction((height) => document.querySelector('#screen').clientHeight === height, height, { timeout: 5000 });
      await layout(`the logbook at ${width} by ${height}`);
      await shot(`log-${width}x${height}`);
    }
    await page.evaluate(() => device.back());
    expect(!(await page.isVisible('#log')), 'Back does not close the logbook');

    // The next ship begins a new book, and the old one stays.
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=leave]');
    await page.tap('#leave [data-do=left]');
    await page.waitForFunction(() => window.shipGlobe.watch.status.mode === 'left' && !window.shipGlobe.watch.track.length, null, { timeout: 3000 });
    await open(3);
    // Where the owner has left it, the last voyage ends.
    expect((await text('#log .whose')) === 'Example Star' && (await names()) === 'From Mongstad,Europoort to Mongstad,Alemoa to Europoort' && /^\d\d Dec to \d\d Dec$/.test((await logged(page))[0].split(' | ')[2]), `without a ship the logbook has ${await logged(page)}`);
    await shot('log-left');
    await page.keyboard.press('Escape');
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=join]');
    await page.fill('[name=ship]', 'Example Moon');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.shipGlobe.watch.status.mode === 'aboard', null, { timeout: 3000 });
    await open(0);
    expect((await text('#log .whose')) === 'Example Moon' && (await page.isVisible('#log .none')) && !(await page.isVisible('#log .totals')), `on the new ship the logbook says ${await text('#log')}`);
    await layout('the logbook of a new ship');
    await shot('log-new-ship');
    await page.locator('#log [data-ship]').tap();
    expect((await text('#log .whose')) === 'Example Star' && /Alemoa to Europoort/.test(await names()) && !(await page.isVisible('#log .none')), `the book of the old ship has ${await names()}`);
    await layout('the logbook of the old ship');
    await shot('log-old-ship');
    // Everything is still there after a restart.
    await page.reload();
    await opened(page);
    const kept = await page.evaluate(() => localStorage.getItem('ship-globe-log'));
    expect(/Alemoa/.test(kept), 'the changes are gone after a restart');
  },
  /** A taxi, a launch and a doubt: the card says what the app has decided, and one tap corrects it. At last the owner leaves the ship. */
  /** A red strip over every page while GPS looks fake. The ship goes on by estimate. */
  async doubt(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const called = (name, options) => page.evaluate(([name, options]) => device.calls.some(([n, o]) => n === name && JSON.stringify(o) === options), [name, JSON.stringify(options)]);
    const strip = 'GPS looks fake: the ship would have jumped 140 nm';
    /** GPS was right for the last time twenty minutes ago. */
    const fake = () =>
      page.evaluate(() => {
        const { lat, lon } = device.status.ship;
        const time = Date.now() - 20 * 60_000;
        device.tell({ mode: 'aboard', me: null, ship: { ...device.status.ship, time }, doubt: { why: 'jump', since: time, miles: 140, lat: lat - 1, lon: lon - 2 } });
      });
    const look = async (what) => {
      await page.waitForTimeout(300);
      await still(page);
      expect((await text('.alarm b')) === strip && (await page.isVisible('.alarm')), `${what}: the strip says "${await text('.alarm b')}"`);
      problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));
      await shot(`doubt-${what}`);
    };

    await page.fill('[name=ship]', 'Example Star');
    await page.tap('#welcome .wide');
    await page.evaluate(() => device.tell({ gps: 'ok', heading: 284, recording: true, ship: device.fix() }));
    await opened(page);
    expect(!(await page.isVisible('.alarm')), 'there is a strip although GPS is fine');
    await fake();
    await look('planet');
    await page.tap('.ship-button');
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await settled(page);
    expect((await text('.state')) === 'Estimated, last good GPS 20 min ago', `the card says "${await text('.state')}"`);
    await look('map');
    for (const [width, height] of [[360, 640], [640, 360], [800, 360], [915, 412], [800, 1280], [1280, 800], [360, 800]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction((height) => document.querySelector('#screen').clientHeight === height, height, { timeout: 5000 });
      await look(`${width}x${height}`);
    }
    for (const tab of ['starlink', 'sky']) {
      await page.tap(`[data-tab=${tab}]`);
      await look(tab);
    }
    await page.tap('[data-tab=ship]');
    const light = async (value) => {
      await page.tap('.menu-button');
      await page.tap('#menu [data-do=light]');
      await page.tap(`#light .choices label:has([value=${value}])`);
      await page.tap('#light [data-do=closeSheets]');
    };
    await light('red');
    await look('red');
    problems.push(...(await dimText(page)));
    await page.tap('.alarm');
    await look('sheet-red');
    await page.tap('.veil', { position: { x: 20, y: 120 } });
    await light('day');
    await page.tap('.alarm');
    await look('sheet');
    expect((await text('.doubt-more')).startsWith("Since Thu 24 Dec, 19:42 UTC. GPS now gives 17°42.0'N 063°12.0'E."), `the sheet says "${await text('.doubt-more')}"`);

    await page.tap('#doubt [data-do=trust]');
    await page.waitForTimeout(300);
    expect((await called('Position.trust')) && !(await page.isVisible('.alarm')) && !(await page.isVisible('#doubt')), 'after Trust GPS the strip or the sheet is still there');
    await fake();
    await page.tap('.alarm');
    await page.tap('#doubt [data-do=ashore]');
    await page.waitForTimeout(300);
    expect((await called('Position.choose', { mode: 'ashore' })) && !(await page.isVisible('.alarm')), "after I'm ashore the strip is still there");
    await page.evaluate(() => device.tell({ mode: 'aboard', me: null, ship: device.fix() }));
    await fake();
    await page.tap('.alarm');
    await page.evaluate(() => device.tell({ doubt: null, ship: device.fix() }));
    await page.waitForTimeout(300);
    expect(!(await page.isVisible('#doubt')) && !(await page.isVisible('.veil')), 'the sheet stays although GPS makes sense again');
    await fake();
    await enterDeck(page);
    await look('deck');
  },
  async ashore(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const says = async (words) => {
      await page.waitForFunction((words) => seen('.state').startsWith(words), words, { timeout: 5000 }).catch(async () => problems.push(`the card says "${await text('.state')}" instead of "${words}"`));
      // The card slides in.
      await page.waitForTimeout(400);
    };
    const buttons = async (...labels) => expect((await page.locator('.offers button:visible').allTextContents()).join() === labels.join(), `the card offers ${(await page.locator('.offers button:visible').allTextContents()).join()} instead of ${labels.join()}`);
    const called = async (name, options) => expect(await page.evaluate(([name, options]) => device.calls.some(([n, o]) => n === name && JSON.stringify(o) === JSON.stringify(options)), [name, options]), `the device does not hear ${name} ${JSON.stringify(options) ?? ''}`);
    const entries = async () => (await page.locator('#menu .list button:visible').evaluateAll((all) => all.map((b) => b.firstChild.textContent))).join();
    const layout = async (what) => problems.push(...(await checkLayout(page)).map((p) => `${what}: ${p}`));

    await page.fill('[name=ship]', 'Example Star');
    await page.tap('#welcome .wide');
    await page.evaluate(() => {
      device.berth = device.fix({ lat: 25.17, lon: 56.37, speedKn: 0, course: null }, 20);
      device.tell({ gps: 'ok', heading: 200, recording: true, ship: { ...device.berth, time: Date.now() } });
    });
    await page.waitForTimeout(2200);
    await opened(page);
    expect((await page.locator('.me').count()) === 0, 'the owner has a dot of their own on board');

    // The app has noticed the taxi.
    await page.evaluate(() => device.tell({ mode: 'ashore', since: device.berth.time, open: 'wentAshore', ship: device.berth, me: device.fix({ lat: 25.1, lon: 56.24, speedKn: 0, course: null }) }));
    await says("You've gone ashore");
    await buttons('OK', "I'm on board");
    await layout('gone ashore, on the planet');
    await shot('gone-planet');
    await page.evaluate(() => window.shipGlobe.globe.toPlace(56.37, 25.17));
    await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
    await settled(page);
    await page.evaluate(() => window.shipGlobe.map.jumpTo({ center: [56.31, 25.14], zoom: window.shipGlobe.map.getMaxZoom() }));
    await settled(page);
    const { ship, me, name } = await page.evaluate(() => {
      const middle = (e) => ((b) => [b.left + b.width / 2, b.top + b.height / 2])(e.getBoundingClientRect());
      return { ship: middle(document.querySelector('.ship')), me: middle(document.querySelector('.me-dot')), name: document.querySelector('.me').textContent };
    });
    expect(me[0] < ship[0] - 15 && me[1] > ship[1] + 5 && name === 'You', `the owner's dot "${name}" is at ${me.map(Math.round)} and the ship at ${ship.map(Math.round)}`);
    expect(!/unsure|doubt/.test(await page.getAttribute('.ship', 'class')), 'the ship at its berth looks like a guess');
    for (const [width, height] of [[360, 640], [800, 360], [800, 300], [1280, 800], [360, 800]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      await layout(`gone ashore at ${width} by ${height}`);
      const over = await page.evaluate(() => ((b) => document.elementsFromPoint(b.left + b.width / 2, b.top + b.height / 2).map((e) => e.closest('#map, #ui, .tabs')?.id))(document.querySelector('.me').getBoundingClientRect()));
      expect(!over.includes('ui') || over.indexOf('ui') < over.indexOf('map'), `at ${width} by ${height} the owner's dot covers a panel`);
      if (height !== 640) await shot(`gone-${width}x${height}`);
    }
    await page.tap('.offers [data-do=fine]');
    await called('Position.dismiss');
    await says("You've been ashore since ");
    await buttons("I'm on board");

    // Ahead of now nobody has to answer anything.
    await page.evaluate(() => window.shipGlobe.clock.seek(Date.now() + 5 * 3_600_000));
    await says('If it stays here');
    expect((await page.locator('.offers button:visible').count()) === 0 && (await page.locator('.me').count()) === 0, 'ahead of now the card still asks, or the owner is on the map');
    await page.evaluate(() => window.shipGlobe.clock.goLive());

    await page.tap('.menu-button');
    expect((await text('.recording')) === 'Paused', `the menu says that the recorder is "${await text('.recording')}"`);
    expect((await entries()) === "Route,Weather ahead,Logbook,Backup,Record voyage,Saved forecast,Type position,I'm on board,I've left this ship,Name and look of the ship,Light,Device check,Data sources,Credits", `ashore the menu has ${await entries()}`);
    await layout('the menu ashore');
    await shot('menu-ashore');
    await page.tap('[data-do=recorder]');
    await page.waitForFunction(() => /Recording is paused/.test(document.querySelector('#recorder').textContent) && document.querySelector('#recorder').checkVisibility(), null, { timeout: 3000 });
    await layout('the paused recorder');
    await shot('paused');
    await page.keyboard.press('Escape');
    await page.tap('.menu-button');
    await page.tap('#menu [data-do=aboard]');
    await called('Position.choose', { mode: 'aboard' });
    expect(!(await page.isVisible('#menu')), 'the menu stays open after the choice');

    // A launch: the app takes it for the ship, and the owner knows better.
    await page.evaluate(() => device.tell({ open: 'sailed', ship: device.fix({ lat: 25.2, lon: 56.45 }) }));
    await says('The ship has sailed with you');
    await buttons('OK', "I'm ashore");
    await layout('sailed');
    await shot('sailed');
    await page.tap('.offers [data-do=notSailed]');
    await called('Position.notSailed');
    await says("You've been ashore since ");

    // Nobody can tell on a jetty.
    await page.evaluate(() => device.tell({ mode: 'aboard', open: 'notSure' }));
    await says('Are you still on board?');
    await buttons("I'm on board", "I'm ashore");
    await layout('not sure');
    await shot('not-sure');
    await page.tap('.offers [data-do=ashore]');
    await called('Position.choose', { mode: 'ashore' });

    await page.evaluate(() => device.tell({ mode: 'ashore', open: 'stillAway' }));
    await says('Have you left this ship?');
    await buttons("I've left it", 'Not yet');
    await page.tap('.offers [data-do=leave]');
    await page.waitForSelector('#leave:visible');
    await layout('leaving');
    await shot('leaving');
    await page.tap('#leave .quiet');
    expect(!(await page.isVisible('#leave')) && (await page.evaluate(() => !device.calls.some(([name, o]) => name === 'Position.choose' && o.mode === 'left'))), 'Cancel leaves the ship');
    await page.tap('.offers [data-do=leave]');
    await page.tap('#leave [data-do=left]');
    await called('Position.choose', { mode: 'left' });
    await says("You're not on a ship now");
    await buttons("I've joined a ship");
    expect((await text('.card h1')) === 'No ship' && (await page.locator('.ship').count()) === 0, 'the ship is still there after its owner has left it');
    expect((await page.locator('.me').count()) === 1, 'the owner is not on the map without a ship');
    await layout('without a ship');
    await shot('left');
    await page.tap('.menu-button');
    expect((await entries()) === "Logbook,Backup,Saved forecast,I've joined a ship,Light,Device check,Data sources,Credits", `without a ship the menu has ${await entries()}`);
    await layout('the menu without a ship');
    await page.keyboard.press('Escape');
    // The device remembers it.
    await page.addInitScript(() => Object.assign(window.device.status, { gps: 'ok', mode: 'left', me: window.device.fix({ lat: 25.1, lon: 56.24 }) }));
    await page.reload();
    await opened(page);
    await says("You're not on a ship now");

    await page.tap('.offers [data-do=join]');
    await page.waitForSelector('#welcome:visible');
    expect((await page.inputValue('[name=ship]')) === '' && !(await page.isVisible('#welcome [data-do=none]')), 'the form for the next ship still has the old one, or offers to have none');
    await page.fill('[name=ship]', 'Example Moon');
    await page.keyboard.press('Enter');
    await called('Position.choose', { mode: 'aboard' });
    await called('Position.record', { on: true });
    await page.evaluate(() => device.tell({ ship: device.fix({ lat: 25.2, lon: 56.45 }) }));
    await says('GPS ok');
    expect((await text('.ship-name')) === 'Example Moon', 'the next ship has no name');
    const former = await page.evaluate(() => JSON.parse(localStorage.getItem('ship-globe')).former);
    expect(former.length === 1 && former[0].ship === 'Example Star' && former[0].until > former[0].from, `the ships before are ${JSON.stringify(former)}`);
  },
  /** Somebody at home starts the app for the first time. */
  async 'at-home'(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    await page.waitForSelector('#welcome:visible', { timeout: 5000 });
    await page.tap('#welcome [data-do=none]');
    await page.waitForFunction(() => seen('.state') === "You're not on a ship now", null, { timeout: 3000 });
    expect(await page.evaluate(() => device.calls.some(([name, o]) => name === 'Position.choose' && o.mode === 'left')), 'the device does not hear that there is no ship');
    problems.push(...(await checkLayout(page)));
    await shot('at-home');
    // The device remembers it.
    await page.addInitScript(() => (window.device.status.mode = 'left'));
    await page.reload();
    await opened(page);
    await page.waitForTimeout(300);
    expect(!(await page.isVisible('#welcome')), 'asks for the ship again although there is none');
    await page.tap('.ship-button');
    expect(await page.isVisible('#welcome'), 'the ship button does nothing without a ship');
  },
  /** The owner reads the position from a display on the ship and types it. */
  async typed(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    await page.evaluate(() => device.tell({ gps: 'searching' }));
    await page.tap('#welcome .wide');
    await page.tap('.offers [data-do=type]');
    await page.waitForSelector('#position:visible');
    problems.push(...(await checkLayout(page)));
    await shot('typing');
    await page.click('#position .wide:not(.quiet)');
    expect((await page.textContent('.wrong')) === 'Type the degrees of latitude', 'an empty form gives no advice');
    problems.push(...(await checkLayout(page)));
    for (const [name, value] of Object.entries({ latDeg: '8', latMin: '42,1', lonDeg: '95', lonMin: '10.4', speed: '13', course: '98' })) await page.fill(`#position [name=${name}]`, value);
    expect((await page.textContent('.wrong')) === '', 'the advice stays although the owner has typed on');
    await page.tap('#position .pick:has([value=S]) label:last-child');
    const rows = await page.evaluate(() => [...document.querySelectorAll('#position fieldset')].map((f) => new Set([...f.querySelectorAll('input:not([type=radio]), .pick')].map((e) => Math.round(e.getBoundingClientRect().top))).size));
    expect(rows.every((n) => n === 1), `the fields of one value stand in ${rows.join()} rows`);
    // The keyboard takes the lower half: the map keeps its size, and the form can still be read to its end.
    const { width, height } = page.viewportSize();
    const before = await page.evaluate(() => document.getElementById('map').clientHeight);
    await page.setViewportSize({ width, height: Math.round(height * 0.55) });
    await page.waitForTimeout(300);
    expect((await page.evaluate(() => document.getElementById('map').clientHeight)) === before, 'the keyboard squeezes the map');
    problems.push(...(await checkLayout(page)));
    await shot('keyboard');
    await page.locator('#position .wide:not(.quiet)').scrollIntoViewIfNeeded();
    await page.click('#position .wide:not(.quiet)');
    await page.setViewportSize({ width, height });
    const fix = await page.evaluate(() => device.calls.findLast(([name]) => name === 'Position.type')[1]);
    expect(Math.abs(fix.lat + 8.7017) < 0.001 && Math.abs(fix.lon - 95.1733) < 0.001 && fix.speedKn === 13 && fix.course === 98 && fix.source === 'typed', `the device hears ${JSON.stringify(fix)}`);
    await page.waitForTimeout(2500);
    await opened(page);
    expect((await says(page, '.state', 'Typed ')) && /^Typed \d\d:\d\d UTC$/.test(await reader(page)('.state')), 'the card does not say that the position was typed');
    expect((await page.textContent('.position')).startsWith("08°42.1'S  095°10.4'E"), `the ship is at ${await page.textContent('.position')}`);
    expect(await page.evaluate(() => document.getElementById('screen').style.height === ''), 'the page keeps the size it had with the keyboard');
    problems.push(...(await checkLayout(page)));
    await shot('typed');
  },
};

Object.assign(APP, {
  /** A route on the device: the estimate goes along it, it follows a ship that sails another way, and it ends in the port. */
  async bound(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    const says = (words, selector = '.state') => page.waitForFunction(([selector, words]) => window.seen(selector).startsWith(words), [selector, words], { timeout: 5000 }).catch(async () => problems.push(`${selector} says "${await text(selector)}" instead of "${words}"`));
    const ship = () => page.evaluate(() => window.shipGlobe.watch.at(window.shipGlobe.watch.now()));
    const line = () => page.evaluate(() => window.shipGlobe.settings.route?.line);
    const toShip = async () => {
      await page.waitForTimeout(300);
      await page.tap('.ship-button');
      await page.waitForFunction(() => window.shipGlobe.globe.weather === 1 && window.shipGlobe.ready(), null, { timeout: 20_000 });
      await page.waitForTimeout(1200);
    };
    await page.tap('#welcome .wide');
    await page.evaluate(() => device.tell({ gps: 'ok', heading: 110, ship: device.fix({ course: 110 }) }));
    await page.evaluate(() => window.shipGlobe.desk.sailTo({ lon: 79.85, lat: 6.95, name: 'Colombo', country: 'Sri Lanka' }));
    await page.waitForFunction(() => window.shipGlobe.settings.route, null, { timeout: 15_000 });
    const { toGo } = await ship();
    expect(toGo > 1000 && toGo < 1300, `the way to Colombo is ${toGo} miles`);
    await toShip();

    // Two days in the cabin: without a route the estimate would have stopped.
    await page.evaluate(() => device.tell({ gps: 'searching', ship: device.fix({ course: 110 }, 48 * 60) }));
    await says('Estimated, no GPS for 48 h');
    const cabin = await ship();
    expect(Math.abs(toGo - cabin.toGo - 48 * 12.6) < 2, `after two days without GPS ${cabin.toGo} of ${toGo} miles are left`);
    await toShip();
    await shot('cabin');
    await page.evaluate(() => device.tell({ gps: 'searching', ship: device.fix({ course: 110 }, 80 * 60) }));
    await says('Estimate stopped, no GPS for 80 h');

    // The ship sails sixty miles west of that line.
    const before = await line();
    await page.evaluate(() => device.tell({ gps: 'ok', heading: 160, ship: device.fix({ lat: 12, lon: 71.8, course: 160 }) }));
    await page.waitForFunction((lon) => window.shipGlobe.settings.route.line[0][0] !== lon, before[0][0], { timeout: 15_000 }).catch(() => problems.push('the route stays where it was although the ship sails another way'));
    const [first] = await line();
    expect(Math.hypot(first[0] - 71.8, first[1] - 12) < 0.01, `the new route begins at ${first}`);
    await toShip();
    await shot('another-way');

    // It has been in the port for a night, and nobody has looked at the app.
    await page.evaluate(() => {
      const now = Math.floor(Date.now() / 300_000) * 300_000;
      for (let minutes = 600; minutes >= 0; minutes -= 5) device.track.push([now - minutes * 60_000, 6.952, 79.846, 0, null]);
      window.shipGlobe.settings.route.since = now - 90 * 3_600_000;
      device.tell({ saved: now, ship: device.fix({ lat: 6.952, lon: 79.846, speedKn: 0, course: null }) });
    });
    await says('Your ship has reached Colombo.', '.note');
    await shot('reached');
    expect((await line()) === undefined && (await text('.bound')) === '', 'the route goes on in the port');
    await page.waitForTimeout(300);
    expect((await page.locator('.goal').count()) === 0, 'the mark of the port is still there');
  },
  /** Ship view in the app: the ship lies in a port, and then its owner has left it. */
  async berth(page, url, shot, problems) {
    const expect = (ok, what) => ok || problems.push(what);
    const text = reader(page);
    await page.fill('[name=ship]', 'Example Star');
    await page.tap('#welcome .wide');
    await page.evaluate(() => {
      const berth = device.fix({ lat: 51.885, lon: 4.29, speedKn: 0, course: null }, 5);
      device.tell({ gps: 'ok', heading: 200, recording: true, ship: { ...berth, time: Date.now() } });
    });
    await page.waitForTimeout(2200);
    await opened(page);
    await page.tap('.menu-button');
    await page.tap('[data-do=look]');
    expect((await page.inputValue('#my-ship [name=ship]')) === 'Example Star', `the sheet has the name "${await page.inputValue('#my-ship [name=ship]')}"`);
    await page.fill('#my-ship [name=ship]', ' Example Moon ');
    await page.click('#my-ship .wide:not(.quiet)');
    await page.waitForFunction(() => document.querySelector('.card h1').textContent === 'Example Moon', null, { timeout: 2000 }).catch(async () => problems.push(`after the change the ship is called "${await page.textContent('.card h1')}"`));
    await closest(page);
    await built(page);
    // Two fingers look closer at the port, not at the ship.
    await pinch(page, 60, 200);
    await page.waitForTimeout(600);
    expect(!(await page.evaluate(() => window.shipGlobe.view.open)), 'in port two fingers lead to Ship view');
    await enterDeck(page);
    expect((await text('.height')) === 'No wave forecast' && /^Wind \d+ kn, /.test(await text('.off-bow')), `in a port Ship view says "${await text('.height')}" and "${await text('.off-bow')}"`);
    problems.push(...(await checkLayout(page)).map((p) => `in a port: ${p}`));
    await shot('berth');

    await page.tap('.menu-button');
    await page.tap('#menu [data-do=leave]');
    await page.waitForTimeout(400);
    problems.push(...(await checkLayout(page)).map((p) => `leaving over Ship view: ${p}`));
    await page.tap('[data-do=left]:visible');
    await page.evaluate(() => device.tell({ mode: 'left', ship: null, me: device.fix({ lat: 51.92, lon: 4.48, speedKn: 0, course: null }) }));
    await offDeck(page).catch(() => problems.push('Ship view stays open without a ship'));
    await settled(page);
    expect((await page.textContent('.card h1')) === 'No ship' && (await page.locator('.ship:visible').count()) === 0, `without a ship the card says "${await page.textContent('.card h1')}"`);
    problems.push(...(await checkLayout(page)).map((p) => `after leaving the ship: ${p}`));
    await shot('berth-left');
  },
});

/** Which steps run on which screen, the longest first. Together they cover every step and every screen. */
const PLAN = {
  phone: ['planet', 'rest', 'controls', 'starlink', 'sky', 'smoothness', 'deck', 'leave', 'paint'],
  fresh: ['lines'],
  wide: ['planet', 'weather', 'find', 'route', 'ahead', 'log', 'replay', 'starlink', 'sky', 'light', 'turn', 'offline', 'layers', 'deck', 'leave', 'paint'],
  short: ['layout', 'layout-bound'],
  small: ['decks', 'resets', 'nothing'],
  tablet: ['planet', 'controls', 'starlink', 'sky', 'deck', 'leave'],
  tall: ['planet', 'find', 'route', 'ahead', 'log', 'backup', 'replay', 'starlink', 'sky', 'sailing', 'light', 'back', 'edges', 'dateline', 'turn', 'lost', 'deck', 'leave'],
  start: Object.keys(STARTS),
  app: Object.keys(APP),
};

async function run(only) {
  const unknown = only.filter((asked) => !(asked in PLAN) && !PLAN[asked.split(':')[0]]?.includes(asked.split(':')[1]));
  if (unknown.length) throw new Error(`There is no ${unknown.join(', ')}`);
  const { server, url } = await serve();
  const failed = [];
  // The steps of a screen share one page, in this order. Those of 'start' and 'app' each open their own.
  const queue = Object.entries(PLAN).flatMap(([name, all]) => {
    const steps = all.filter((step) => only.includes(`${name}:${step}`) || only.includes(name) || !only.length);
    if (name in SCREENS) return steps.length ? [{ name, steps }] : [];
    return steps.map((step) => ({ name, steps: [step] }));
  });
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { name, steps } = job;
      const problems = [];
      const times = [];
      let last = Date.now();
      const lap = (what) => times.push(`${what} ${((Date.now() - last) / 1000).toFixed(0)}s`) && (last = Date.now());
      const browser = await launch();
      try {
        const picture = (page) => (what) => page.screenshot({ path: `${OUT}${name}-${what}.png` });
        let page;
        if (name === 'start') {
          page = await blank(browser, url, SCREENS.phone, problems);
          await STARTS[steps[0]](page, url, picture(page), problems);
          lap(steps[0]);
        } else if (name === 'app') {
          page = await blank(browser, url, SCREENS.phone, problems, steps[0] === 'light' ? 'auto' : 'day');
          await page.addInitScript(pretendDevice);
          await page.goto(url);
          await opened(page);
          await APP[steps[0]](page, url, picture(page), problems);
          lap(steps[0]);
        } else {
          page = await open(browser, url, SCREENS[name], problems);
          lap('open');
          for (const step of steps) {
            await STEPS[step](page, picture(page), problems);
            lap(step);
          }
        }
        problems.push(...page.link.wrong.map((w) => `weather: ${w}`));
      } catch (error) {
        problems.push(`stopped: ${error.message.split('\n')[0]} (line ${error.stack.match(/Object\.\S+ \(.*shots\.mjs:(\d+)/)?.[1] ?? '?'})`);
      }
      await browser.close();
      console.log(`${name in SCREENS ? name : `${name}:${steps[0]}`}: ${problems.length ? problems.join('\n  ') : 'fine'}   (${times.join(', ')})`);
      failed.push(...problems);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  server.close();
  if (recorded.fetched) console.log(`recorded ${recorded.fetched} answers of the weather server`);
  process.exitCode = failed.length ? 1 : 0;
}

if (process.argv[1] === new URL(import.meta.url).pathname) await run(process.argv.slice(2));
