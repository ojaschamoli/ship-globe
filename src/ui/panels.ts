import './ui.css';
import type { ShipNow } from '../ship/estimate';
import { formatPosition } from '../ship/voyage';
import type { Conditions } from '../weather/conditions';
import { LAYERS, rampColors, rampPlace, type ColorLayerId } from '../weather/layers';
import { ICONS } from './icons';
import { readings } from './readings';
import { Sheets } from './sheets';
import type { Offer, ShipText } from './ship-text';
import { dayTicks, formatMoment, timeToX, xToTime, type Range } from './timeline';

/** What the owner can do. The page carries it out. */
export interface Actions {
  layer(id: ColorLayerId): void;
  pressure(on: boolean): void;
  play(): void;
  seek(ms: number): void;
  now(): void;
  planet(): void;
  ship(): void;
  closePlace(): void;
  /** Lets GPS work: Android's own question, or its settings. */
  allow(): void;
  /** Opens the sheet for typing the position. */
  type(): void;
  /** Opens the sheet with the ship's name. */
  rename(): void;
  /** Runs the smoothness test and gives its report. */
  test(): Promise<string>;
}

export interface Place {
  lon: number;
  lat: number;
}

const HOUR = 3_600_000;
const layerIds = Object.keys(LAYERS) as ColorLayerId[];

/** Writes only when the text is new, so the browser has nothing to lay out again. */
function put(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

const cell = `<div class="cell"><dt></dt><dd><i class="arrow">${ICONS.arrow}</i><b></b><span class="unit"></span><span class="more"></span></dd></div>`;
const button = (name: string, icon: string, label: string, more = ''): string => `<button data-do="${name}" ${more}>${icon}<span>${label}</span></button>`;

const LAYOUT = `
<div class="top">
  <section class="card" aria-label="Ship">
    <header><h1></h1><p class="motion"></p><button class="close" data-do="closePlace" aria-label="Close this place">${ICONS.close}</button></header>
    <div class="where"><p class="position"></p><p class="state" role="status"></p></div>
    <div class="offers"><button data-do="allow"></button><button data-do="type">Type position</button></div>
    <dl class="cells">${cell.repeat(6)}</dl>
  </section>
  <button class="moment" data-do="now"><b></b><span>Back to now</span></button>
</div>
<div class="side">
  <button class="menu-button square" data-do="menu" aria-label="Menu" aria-expanded="false">${ICONS.menu}</button>
  <div class="weather-buttons">
    <div class="layers" role="group" aria-label="Weather layer">
      ${layerIds.map((id) => button('layer', ICONS[id], LAYERS[id].label, `data-layer="${id}"`)).join('')}
    </div>
    <div class="layers switch">${button('pressure', ICONS.pressure, 'Pressure')}</div>
  </div>
  <div class="go">
    <button class="square planet-button" data-do="planet" aria-label="Whole planet">${ICONS.planet}</button>
    <button class="square ship-button" data-do="ship" aria-label="My ship">${ICONS.ship}</button>
  </div>
</div>
<p class="hint">Zoom in to see the weather</p>
<section class="console" aria-label="Time and colours">
  <div class="key-head"><b></b><span class="status" role="status"></span></div>
  <div class="key" aria-hidden="true"></div>
  <div class="time">
    <button class="play" data-do="play" aria-label="Play">${ICONS.play}</button>
    <div class="reading"><b></b><span>UTC</span><button class="now" data-do="now">Now</button></div>
    <div class="scale" role="slider" tabindex="0" aria-label="Forecast time">
      <div class="hours"></div><div class="daylight"></div><i class="now-mark"></i><div class="days"></div><i class="thumb"></i>
    </div>
  </div>
</section>`;

const TABS = `
${button('tab', ICONS.ship, 'Ship', 'data-tab="ship" aria-current="page"')}
${button('tab', ICONS.satellite, 'Starlink', 'data-tab="starlink"')}
${button('tab', ICONS.stars, 'Sky', 'data-tab="sky"')}`;

const COMING: Record<string, [string, string]> = {
  starlink: ['Starlink comes in step 4', 'You will see every Starlink satellite moving around the planet, and the next times you can spot one from the deck.'],
  sky: ['Sky comes in step 5', 'You will point your phone or tablet at the sky and see the names and shapes of the constellations.'],
};

export class Ui {
  readonly sheets: Sheets;
  private readonly menu: HTMLElement;
  private readonly root: HTMLElement;
  private readonly scale: HTMLElement;
  private readonly thumb: HTMLElement;
  private view = '';

  constructor(
    host: HTMLElement,
    private readonly range: Range,
    private readonly actions: Actions,
    about: string,
  ) {
    host.insertAdjacentHTML('beforeend', `<div id="ui">${LAYOUT}</div><nav class="tabs" aria-label="Pages">${TABS}</nav>`);
    this.root = host.querySelector<HTMLElement>('#ui')!;
    this.sheets = new Sheets(host, (open) => this.sheetChanged(open));
    this.menu = this.sheets.add('menu', 'Menu', `<div class="list"><button data-do="type">Type position</button><button data-do="rename">Name of the ship</button></div>
      <h2>Smoothness test</h2><p>Flies around for 15 seconds and measures how smoothly this device draws the map.</p><p class="result" hidden></p>
      <button class="wide" data-do="test">Start the test</button><button class="wide quiet" data-do="copy" hidden>Copy the result</button>${about}<button class="wide" data-do="closeSheets">Close</button>`);
    for (const [name, [title, text]] of Object.entries(COMING)) this.sheets.add(name, title, `<h2>${title}</h2><p>${text}</p><button class="wide" data-do="closeSheets">Back to the ship</button>`);
    this.scale = this.find('.scale');
    this.thumb = this.find('.thumb');
    this.drawScale();
    host.addEventListener('click', (event) => this.tapped(event));
    this.scale.addEventListener('pointerdown', (event) => this.drag(event));
    this.scale.addEventListener('keydown', (event) => this.key(event));
  }

  setView(view: 'planet' | 'weather'): void {
    if (view === this.view) return;
    // The hint has done its work once the weather has been seen.
    if (view === 'weather') this.root.classList.add('seen-weather');
    this.view = this.root.dataset.view = view;
  }

  setLayer(id: ColorLayerId, pressure: boolean): void {
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-layer]')) b.setAttribute('aria-pressed', String(b.dataset.layer === id));
    this.find('[data-do=pressure]').setAttribute('aria-pressed', String(pressure));
    const { title, unit, toUnit, ticks } = LAYERS[id];
    put(this.find('.key-head b'), `${title}, ${unit}`);
    const colors = rampColors(id);
    const css = (i: number): string => `rgb(${colors[i * 4]} ${colors[i * 4 + 1]} ${colors[i * 4 + 2]} / ${(colors[i * 4 + 3] / 255).toFixed(2)})`;
    const key = this.find('.key');
    key.style.backgroundImage = `linear-gradient(to right, ${Array.from({ length: 33 }, (_, i) => css(Math.min(255, i * 8))).join(', ')})`;
    key.innerHTML = ticks
      .map((tick) => {
        const at = rampPlace(id, tick / toUnit);
        const i = Math.round(at * 255) * 4;
        const light = ((0.3 * colors[i] + 0.59 * colors[i + 1] + 0.11 * colors[i + 2]) * colors[i + 3]) / 255 > 150;
        return `<span style="left:${(at * 100).toFixed(1)}%" class="${light ? 'on-light' : ''}">${tick}</span>`;
      })
      .join('');
  }

  setTime(ms: number, live: boolean, playing: boolean, now: number): void {
    const text = formatMoment(ms);
    put(this.find('.reading b'), text);
    put(this.find('.moment b'), `${text} UTC`);
    this.root.classList.toggle('live', live);
    this.find('.now').setAttribute('aria-pressed', String(live));
    const play = this.find('.play');
    if (play.classList.toggle('playing', playing) !== (play.getAttribute('aria-label') === 'Pause')) {
      play.innerHTML = playing ? ICONS.pause : ICONS.play;
      play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    }
    this.thumb.style.left = `${timeToX(ms, this.range, 100).toFixed(2)}%`;
    this.scale.setAttribute('aria-valuenow', String(Math.round((ms - this.range[0]) / HOUR)));
    this.scale.setAttribute('aria-valuetext', `${text} UTC`);
    const mark = this.find('.now-mark');
    mark.style.left = `${timeToX(now, this.range, 100).toFixed(2)}%`;
    mark.hidden = now > this.range[1];
  }

  setFollowing(on: boolean): void {
    this.find('.ship-button').setAttribute('aria-pressed', String(on));
  }

  setStatus({ text, warn }: { text: string; warn: boolean }): void {
    const status = this.find('.status');
    put(status, text);
    status.classList.toggle('warn', warn);
  }

  /** @param ship null while nobody knows where it is */
  setShip(name: string, ship: ShipNow | null, { text, warn, offer = [] }: ShipText, gpsOff: boolean, weather: Conditions | null): void {
    const course = ship?.course === null || !ship ? '' : `  ${String(Math.round(ship.course) % 360).padStart(3, '0')}°`;
    this.card('ship', name, ship ? `${ship.speedKn.toFixed(1)} kn${ship.speedKn ? course : ''}` : '', ship ? formatPosition(ship.lat, ship.lon).join('  ') : '', weather);
    this.root.classList.toggle('lost', !ship);
    const state = this.find('.state');
    put(state, text);
    state.classList.toggle('warn', warn);
    const offers = this.find('.offers');
    offers.hidden = !offer.length;
    for (const b of offers.querySelectorAll<HTMLElement>('button')) b.hidden = !offer.includes(b.dataset.do as Offer);
    put(offers.querySelector('[data-do=allow]')!, gpsOff ? 'Switch it on' : 'Allow GPS');
  }

  setPlace({ lon, lat }: Place, weather: Conditions): void {
    this.card('place', formatPosition(lat, lon).join('  '), '', '', weather);
  }

  /** Marks the hours of daylight on the time slider. */
  setDays(days: Range[]): void {
    const at = (ms: number): string => `${timeToX(ms, this.range, 100).toFixed(2)}%`;
    const whole = this.range[1] - this.range[0];
    this.find('.daylight').innerHTML = days.map(([a, b]) => `<i style="left:${at(a)};width:${(((b - a) / whole) * 100).toFixed(2)}%"></i>`).join('');
  }

  private sheetChanged(open: string | null): void {
    this.find('.menu-button').setAttribute('aria-expanded', String(open === 'menu'));
    this.markTab(open && open in COMING ? open : 'ship');
  }

  private markTab(name: string): void {
    for (const tab of document.querySelectorAll<HTMLElement>('[data-tab]')) {
      if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
  }

  private find(selector: string): HTMLElement {
    return this.root.querySelector<HTMLElement>(selector)!;
  }

  private card(kind: 'ship' | 'place', title: string, motion: string, position: string, weather: Conditions | null): void {
    const card = this.find('.card');
    if (card.dataset.kind !== kind) card.dataset.kind = kind;
    put(card.querySelector('h1')!, title);
    put(card.querySelector('.motion')!, motion);
    put(card.querySelector('.position')!, position);
    if (!weather) return;
    const cells = card.querySelectorAll<HTMLElement>('.cell');
    readings(weather).forEach((r, i) => {
      const [dt, arrow, b, unit, more] = ['dt', '.arrow', 'b', '.unit', '.more'].map((s) => cells[i].querySelector<HTMLElement>(s)!);
      put(dt, r.label);
      put(b, r.value);
      put(unit, r.unit);
      put(more, r.more);
      arrow.hidden = r.towards === undefined;
      if (r.towards !== undefined) arrow.style.transform = `rotate(${Math.round(r.towards)}deg)`;
    });
  }

  private tapped(event: MouseEvent): void {
    const b = (event.target as HTMLElement).closest<HTMLElement>('[data-do]');
    if (!b) return;
    const { actions } = this;
    switch (b.dataset.do) {
      case 'layer':
        return actions.layer(b.dataset.layer as ColorLayerId);
      case 'pressure':
        return actions.pressure(b.getAttribute('aria-pressed') !== 'true');
      case 'menu':
        return this.sheets.show('menu');
      case 'tab':
        this.sheets.close();
        return b.dataset.tab! in COMING ? this.sheets.show(b.dataset.tab!) : undefined;
      case 'test':
        return void this.runTest();
      case 'copy':
        return void this.copyResult(b);
      case 'play':
      case 'now':
      case 'planet':
      case 'ship':
      case 'closePlace':
      case 'allow':
      case 'type':
      case 'rename':
        return actions[b.dataset.do]();
    }
  }

  private async runTest(): Promise<void> {
    this.sheets.close();
    document.body.classList.add('testing');
    const report = await this.actions.test();
    document.body.classList.remove('testing');
    const result = this.menu.querySelector<HTMLElement>('.result')!;
    result.textContent = report;
    result.hidden = this.menu.querySelector<HTMLElement>('[data-do=copy]')!.hidden = false;
    this.sheets.show('menu');
    result.scrollIntoView({ block: 'center' });
  }

  private async copyResult(button: HTMLElement): Promise<void> {
    const result = this.menu.querySelector<HTMLElement>('.result')!;
    getSelection()?.selectAllChildren(result);
    // Inside some frames only the older way of copying is allowed.
    const copied = await navigator.clipboard?.writeText(result.textContent ?? '').then(() => true, () => document.execCommand('copy'));
    put(button.querySelector('span') ?? button, copied ? 'Copied' : 'Hold the text above to copy it');
  }

  /** The border of a chart. The days are light and the nights dark, where the ship will be. */
  private drawScale(): void {
    const at = (ms: number): string => `${timeToX(ms, this.range, 100).toFixed(2)}%`;
    const whole = this.range[1] - this.range[0];
    const hours = whole / HOUR;
    this.find('.hours').style.setProperty('--step', `${600 / hours}%`);
    this.find('.days').innerHTML = dayTicks(this.range)
      .map(({ ms, label }) => `<span style="left:${at(ms)};width:${2400 / hours}%">${label.slice(0, 2)}<em>${label.slice(2)}</em></span>`)
      .join('');
    this.scale.setAttribute('aria-valuemin', '0');
    this.scale.setAttribute('aria-valuemax', String(hours));
  }

  private drag(event: PointerEvent): void {
    const { scale } = this;
    const box = scale.getBoundingClientRect();
    const move = (e: PointerEvent): void => this.actions.seek(xToTime(e.clientX - box.left, this.range, box.width));
    scale.setPointerCapture(event.pointerId);
    move(event);
    const stop = (): void => {
      scale.removeEventListener('pointermove', move);
      scale.removeEventListener('pointerup', stop);
      scale.removeEventListener('pointercancel', stop);
    };
    scale.addEventListener('pointermove', move);
    scale.addEventListener('pointerup', stop);
    scale.addEventListener('pointercancel', stop);
  }

  private key(event: KeyboardEvent): void {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -6, PageUp: 6 }[event.key];
    if (!step) return;
    event.preventDefault();
    this.actions.seek(this.range[0] + (Number(this.scale.getAttribute('aria-valuenow')) + step) * HOUR);
  }
}
