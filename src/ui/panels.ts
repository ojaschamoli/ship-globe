import './ui.css';
import type { Strip } from '../map/view';
import type { Mode } from '../native/position';
import type { ShipNow } from '../ship/estimate';
import { formatPosition } from '../ship/voyage';
import type { Conditions } from '../weather/conditions';
import { LAYERS, placeOn, rampColors, type ColorLayerId } from '../weather/layers';
import { ICONS } from './icons';
import { ON_CARD, readings, WHEN_OPEN } from './readings';
import { Sheets } from './sheets';
import { OFFERS, type Offer, type ShipText } from './ship-text';
import type { Line } from './status';
import { dayTicks, formatMoment, timeToX, xToTime, type Range } from './timeline';

/** The three pages behind the tabs. */
export type Page = 'ship' | 'starlink' | 'sky';

/** What the owner can do. The page carries it out. */
export interface Actions {
  /** Turns to another page, or back to where the page that is open begins. */
  page(page: Page): void;
  layer(id: ColorLayerId): void;
  pressure(on: boolean): void;
  /** Changes between the usual forecast and the second one. */
  opinion(): void;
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
  /** The owner says where they are. */
  aboard(): void;
  ashore(): void;
  /** They have gone on another boat, and the ship has not sailed. */
  notSailed(): void;
  /** They have read what the app has decided. */
  dismiss(): void;
  /** GPS is right, although it looks fake. */
  trust(): void;
  /** They no longer work on this ship. */
  left(): void;
  /** Opens the sheet for the name of the next one. */
  join(): void;
  /** Opens the sheet with the ship's name, its size and its colour. */
  look(): void;
  /** Leaves Ship view. */
  chart(): void;
  /** The card shows all its values now, and covers more of the map. */
  opened(): void;
  /** Opens the sheet with the route. */
  route(): void;
  /** Opens the sheet with the weather that the ship will meet. */
  ahead(): void;
  /** Opens the logbook. */
  log(): void;
  /** Opens the sheet that saves everything to a file and brings it back. */
  backup(): void;
  /** The reminder of a backup rests for a week. */
  later(): void;
  /** The ship is bound for the place on the card. */
  sail(): void;
  /** Takes back the last move of the route. */
  undoMove(): void;
  /** The route is where the owner wants it. */
  moveDone(): void;
  /** Opens the sheet that turns the recorder on and off. */
  recorder(): void;
  /** Opens the sheet with the forecast for times without internet. */
  saved(): void;
  /** Opens the sheet that looks for ports and cities. */
  find(): void;
  /** Opens the sheet with the day, night and red screens. */
  light(): void;
  /** Opens the sheet with what the internet lets through. */
  sources(): void;
  credits(): void;
  /** Opens the sheet with what this device can do. */
  check(): void;
}

export interface Place {
  lon: number;
  lat: number;
  /** Known when the owner has looked for it by name. */
  name?: string;
  country?: string;
}

const HOUR = 3_600_000;
/** A phone shows the first ones, and the others behind a button. A tablet has room for all. */
const FIRST: ColorLayerId[] = ['wind', 'waves', 'swell', 'currents', 'rain'];
const OTHERS: ColorLayerId[] = ['gusts', 'clouds', 'air', 'sea'];
const CELLS = [...ON_CARD, ...WHEN_OPEN];

/** Writes only when the text is new, so the browser has nothing to lay out again. */
function put(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

const cell = `<div class="cell"><dt></dt><dd><i class="arrow">${ICONS.arrow}</i><b></b><span class="unit"></span><span class="more"></span></dd></div>`;
const button = (name: string, icon: string, label: string, more = ''): string => `<button data-do="${name}" ${more}>${icon}<span>${label}</span></button>`;

const layerButtons = (ids: ColorLayerId[]): string => ids.map((id) => button('layer', ICONS[id], LAYERS[id].label, `data-layer="${id}"`)).join('');

const LAYOUT = `
<div class="top">
  <section class="card" aria-label="Ship" data-do="card">
    <header><h1></h1><p class="motion"></p><p class="height"></p><button class="close" data-do="closePlace" aria-label="Close this place">${ICONS.close}</button></header>
    <div class="where"><p class="position"></p><p class="state" role="status"></p></div>
    <button class="bound" data-do="route" hidden><span></span><span></span></button>
    <div class="offers"></div>
    <dl class="cells">${cell.repeat(CELLS.length)}</dl>
    <button class="to-ahead" data-do="ahead">Weather ahead</button>
    <button class="fold" data-do="card" aria-expanded="false" aria-label="More weather values">${ICONS.fold}</button>
  </section>
  <button class="moment" data-do="now"><b></b><span>Back to now</span></button>
</div>
<div class="side">
  <button class="menu-button square" data-do="menu" aria-label="Menu" aria-expanded="false">${ICONS.menu}</button>
  <button class="find-button square" data-do="find" aria-label="Find a port or a city">${ICONS.find}</button>
  <div class="weather-buttons">
    <div class="layers first" role="group" aria-label="Weather layer">${layerButtons(FIRST)}${button('more', ICONS.more, 'More', 'class="more-layers" aria-expanded="false" aria-controls="others"')}</div>
    <div class="layers others" id="others" role="group" aria-label="More weather layers">${layerButtons(OTHERS)}</div>
    <div class="layers switch">${button('pressure', ICONS.pressure, 'Pressure')}</div>
  </div>
  <div class="go">
    <button class="square planet-button" data-do="planet" aria-label="Whole planet">${ICONS.planet}</button>
    <button class="square ship-button" data-do="ship" aria-label="My ship">${ICONS.ship}</button>
    <button class="square chart-button" data-do="chart" aria-label="Back to the map">${ICONS.chart}</button>
  </div>
</div>
<p class="hint">Zoom in to see the weather</p>
<p class="note" role="status"></p>
<section class="console" aria-label="Time and colours">
  <div class="key-head"><b class="unit-name"></b><b class="off-bow"></b><button class="source" data-do="opinion" hidden><span></span>${ICONS.swap}</button><span class="status" role="status"></span></div>
  <div class="key" aria-hidden="true"></div>
  <div class="time">
    <button class="play" data-do="play" aria-label="Play">${ICONS.play}</button>
    <div class="reading"><b></b><span>UTC</span><button class="now" data-do="now">Now</button></div>
    <div class="scale" role="slider" tabindex="0" aria-label="Forecast time">
      <div class="hours"></div><div class="daylight"></div><i class="now-mark"></i><div class="days"></div><i class="thumb"></i>
    </div>
  </div>
</section>
<section class="mover" aria-label="Move the route">
  <div><p class="mover-now"><b></b><span></span></p><p class="mover-how"></p></div>
  <button data-do="undoMove">Undo</button><button data-do="moveDone">Done</button>
</section>`;

const TABS = `
${button('tab', ICONS.ship, 'Ship', 'data-tab="ship" aria-current="page"')}
${button('tab', ICONS.satellite, 'Starlink', 'data-tab="starlink"')}
${button('tab', ICONS.stars, 'Sky', 'data-tab="sky"')}`;

/** Every entry says for whom it is: on board, ashore, without a ship, or in a browser with the sample ship. */
const MENU = `
<div class="list">
  <button data-do="route" data-for="aboard ashore sample">Route<span class="bound-for"></span></button>
  <button data-do="ahead" data-for="aboard ashore sample">Weather ahead</button>
  <button data-do="log">Logbook</button>
  <button data-do="backup">Backup</button>
  <button data-do="recorder" data-for="aboard ashore sample">Record voyage<span class="recording"></span></button>
  <button data-do="saved">Saved forecast<span class="reach"></span></button>
  <button data-do="type" data-for="aboard ashore sample">Type position</button>
  <button data-do="ashore" data-for="aboard">I'm ashore</button>
  <button data-do="aboard" data-for="ashore">I'm on board</button>
  <button data-do="leave" data-for="aboard ashore">I've left this ship</button>
  <button data-do="join" data-for="left">I've joined a ship</button>
  <button data-do="look" data-for="aboard ashore sample">Name and look of the ship</button>
  <button data-do="light">Light<span class="light-now"></span></button>
  <button data-do="check">Device check</button>
  <button data-do="sources">Data sources</button>
  <button data-do="credits">Credits</button>
</div>`;

const LEAVE = `
<h2>Have you left this ship?</h2>
<p>The map then shows no ship, and nothing is recorded, until you join the next one. The track of this ship stays on this device.</p>
<button class="wide" data-do="left">I've left this ship</button>
<button class="wide quiet" data-do="closeSheets">Cancel</button>`;

const DOUBT = `
<h2>GPS looks fake</h2>
<p class="doubt-more"></p>
<p>Until GPS makes sense again, the app estimates where the ship is and records nothing. The bridge can tell you the real position.</p>
<button class="wide" data-do="type">Type position</button>
<button class="wide quiet" data-do="trust">Trust GPS</button>
<button class="wide quiet" data-do="ashore">I'm ashore</button>
<p>A careful fake that moves the ship slowly can go unnoticed.</p>`;

const COMING: Record<string, [string, string]> = {
  sky: ['Sky comes in step 5', 'You will point your phone or tablet at the sky and see the names and shapes of the constellations.'],
};

/** The planet, the weather map, or the ship in its sea. */
export type View = 'planet' | 'weather' | 'ship';

export class Ui {
  readonly sheets: Sheets;
  /** The red screen shows every layer in one red scale. Holds from the next setLayer() on. */
  red = false;
  private readonly root: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly doubt: HTMLElement;
  private readonly alarm: HTMLElement;
  private readonly scale: HTMLElement;
  private readonly thumb: HTMLElement;
  private view: View = 'planet';
  private open: Page = 'ship';

  constructor(
    private readonly host: HTMLElement,
    private range: Range,
    private readonly actions: Actions,
    about: string,
  ) {
    host.insertAdjacentHTML('beforeend', `<div id="ui" data-view="planet">${LAYOUT}</div><nav class="tabs" aria-label="Pages">${TABS}</nav>`);
    this.root = host.querySelector<HTMLElement>('#ui')!;
    host.dataset.page = this.open;
    this.sheets = new Sheets(host, (open) => this.sheetChanged(open));
    this.menu = this.sheets.add('menu', 'Menu', `${MENU}${about}<button class="wide" data-do="closeSheets">Close</button>`);
    this.sheets.add('leave', 'Leave this ship', LEAVE);
    this.doubt = this.sheets.add('doubt', 'GPS looks fake', DOUBT);
    host.insertAdjacentHTML('beforeend', '<button class="alarm" data-do="doubt" hidden><b role="alert"></b><span>Options</span></button>');
    this.alarm = host.querySelector<HTMLElement>('.alarm')!;
    for (const [name, [title, text]] of Object.entries(COMING)) this.sheets.add(name, title, `<h2>${title}</h2><p>${text}</p><button class="wide" data-do="closeSheets">Back to the ship</button>`);
    // The picture of Ship view ends where the panel with the time begins.
    new ResizeObserver(([{ target }]) => host.style.setProperty('--console', `${(target as HTMLElement).offsetHeight}px`)).observe(this.find('.console'));
    this.scale = this.find('.scale');
    this.thumb = this.find('.thumb');
    this.drawScale();
    host.addEventListener('click', (event) => this.tapped(event));
    this.scale.addEventListener('pointerdown', (event) => this.drag(event));
    this.scale.addEventListener('keydown', (event) => this.key(event));
  }

  /** Which page is open. */
  get page(): Page {
    return this.open;
  }

  setPage(page: Page): void {
    this.host.dataset.page = this.open = page;
    this.markTab(page);
  }

  setView(view: View): void {
    if (view === this.view) return;
    // The hint has done its work once the weather has been seen.
    if (view === 'weather') this.root.classList.add('seen-weather');
    // Ship view begins with a small card, so that the ship can be seen.
    if (view === 'ship') this.openCard(false);
    this.root.dataset.view = this.view = view;
  }

  /** What Ship view says about the sea. */
  setSea({ wind, waves }: { wind: string; waves: string }): void {
    put(this.find('.off-bow'), wind);
    put(this.find('.height'), waves);
  }

  /** A few words over the picture. Empty for none. */
  setNote(text: string): void {
    put(this.find('.note'), text);
  }

  /** True while the card shows all its values. */
  get opened(): boolean {
    return this.root.classList.contains('opened');
  }

  /** What the open card leaves free of the map below it. Null when it is small, or beside the middle of the screen. */
  get free(): Strip | null {
    const card = this.find('.card');
    const middle = this.root.offsetWidth / 2;
    if (!this.opened || card.offsetLeft > middle || card.offsetLeft + card.offsetWidth < middle) return null;
    return { top: card.offsetTop + card.offsetHeight, bottom: this.find('.console').offsetTop };
  }

  setLayer(id: ColorLayerId, pressure: boolean): void {
    this.showOthers(false);
    const more = this.find('.more-layers');
    const other = OTHERS.includes(id);
    more.setAttribute('aria-pressed', String(other));
    put(more.querySelector('span')!, other ? LAYERS[id].label : 'More');
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-layer]')) b.setAttribute('aria-pressed', String(b.dataset.layer === id));
    this.find('[data-do=pressure]').setAttribute('aria-pressed', String(pressure));
    const { title, unit, toUnit, ticks } = LAYERS[id];
    put(this.find('.unit-name'), `${title}, ${unit}`);
    const { red } = this;
    const [colors, place] = [rampColors(id, red), placeOn(id)];
    const css = (i: number): string => `rgb(${colors[i * 4]} ${colors[i * 4 + 1]} ${colors[i * 4 + 2]} / ${(colors[i * 4 + 3] / 255).toFixed(2)})`;
    const key = this.find('.key');
    key.style.backgroundImage = `linear-gradient(to right, ${Array.from({ length: 33 }, (_, i) => css(Math.min(255, i * 8))).join(', ')})`;
    key.innerHTML = ticks
      .map((tick) => {
        const at = place(tick / toUnit);
        const i = Math.round(at * 255) * 4;
        const light = !red && ((0.3 * colors[i] + 0.59 * colors[i + 1] + 0.11 * colors[i + 2]) * colors[i + 3]) / 255 > 150;
        const side = at < 0.02 ? 'first' : at > 0.98 ? 'last' : '';
        return `<span style="left:${(at * 100).toFixed(1)}%" class="${side} ${light ? 'on-light' : ''}">${String(tick).replace('-', '−')}</span>`;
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

  /** @param other the name of the forecast to change to, if there is one */
  setStatus({ text, warn, source }: Line, other?: string): void {
    const [button, status] = [this.find('.source'), this.find('.status')];
    const tap = source && !!other;
    button.hidden = !tap;
    status.hidden = tap;
    put(tap ? button.querySelector('span')! : status, text);
    if (tap) button.setAttribute('aria-label', `Forecast: ${text}. Change to ${other}`);
    for (const e of [button, status]) e.classList.toggle('warn', warn);
  }

  /**
   * @param ship null while nobody knows where it is
   * @param asks the owner should read or answer something, so the card shows on the planet as well
   */
  setShip(name: string, ship: ShipNow | null, { text, warn, offer = [] }: ShipText, asks: boolean, weather: Conditions | null): void {
    const course = ship?.course === null || !ship ? '' : `  ${String(Math.round(ship.course) % 360).padStart(3, '0')}°`;
    this.card('ship', name, ship ? `${ship.speedKn.toFixed(1)} kn${ship.speedKn ? course : ''}` : '', ship ? formatPosition(ship.lat, ship.lon).join('  ') : '', weather);
    this.root.classList.toggle('lost', !ship);
    this.root.classList.toggle('asks', asks);
    this.say(text, warn);
    this.offer(offer);
  }

  /** @param sail the ship can be bound for this place */
  setPlace({ lon, lat, name, country = '' }: Place, weather: Conditions, sail: boolean): void {
    const position = formatPosition(lat, lon).join('  ');
    this.card('place', name ?? position, '', name ? position : '', weather);
    this.say(country, false);
    this.offer(sail ? ['sail'] : []);
  }

  /**
   * What the card of the ship and the menu say about the route. Null without one.
   * @param text missing while nobody knows where the ship is
   */
  setRoute(route: { name: string; text?: { where: string; when: string } } | null): void {
    const { text } = route ?? {};
    const line = this.find('.bound');
    line.hidden = !text;
    put(line.children[0], text?.where ?? '');
    put(line.children[1], text?.when ?? '');
    put(this.menu.querySelector('.bound-for')!, route?.name ?? 'None');
  }

  /**
   * The panel for moving the route takes the place of all others.
   * @param undo there is a step to take back
   * @param rings there are rings on the screen
   */
  setMoving(on: boolean, undo = false, rings = true, text = { where: '', when: '' }): void {
    this.root.classList.toggle('moving', on);
    if (!on) return;
    put(this.find('.mover-now b'), text.where);
    put(this.find('.mover-now span'), text.when);
    put(this.find('.mover-how'), rings ? 'Drag a ring to move the route. Tap a filled one to take it away.' : 'Zoom in on a part of the route. A ring to drag will show on it.');
    this.find<HTMLButtonElement>('[data-do=undoMove]').disabled = !undo;
  }

  /** How many pixels at the bottom of the map lie under a panel while the route is being moved. */
  get moverHeight(): number {
    return this.find('.mover').offsetHeight;
  }

  setRecording(on: boolean): void {
    put(this.menu.querySelector('.recording')!, !on ? 'Off' : this.menu.dataset.mode === 'ashore' ? 'Paused' : 'On');
  }

  /** The red strip over every page, and the sheet behind it. Null while GPS makes sense. */
  setDoubt(text: { strip: string; more: string } | null): void {
    if (!text && this.sheets.shown === 'doubt') this.sheets.close();
    this.alarm.hidden = !text;
    // Everything else moves down by the height of the strip.
    this.alarm.parentElement!.classList.toggle('alarmed', !!text);
    if (!text) return;
    put(this.alarm.firstElementChild!, text.strip);
    put(this.doubt.querySelector('.doubt-more')!, text.more);
  }

  /** The menu has other entries on board than ashore or without a ship. */
  setMode(mode: Mode | 'sample'): void {
    if (this.menu.dataset.mode === mode) return;
    this.menu.dataset.mode = mode;
    for (const b of this.menu.querySelectorAll<HTMLElement>('[data-for]')) b.hidden = !b.dataset.for!.split(' ').includes(mode);
  }

  /** @param text what the menu says about the light */
  setLight(text: string): void {
    put(this.menu.querySelector('.light-now')!, text);
  }

  /** @param text what the menu says about the saved forecast */
  setSaved(text: string): void {
    put(this.menu.querySelector('.reach')!, text);
  }

  /** The time that the slider covers, with its hours of daylight. */
  setRange(range: Range, days: Range[]): void {
    this.range = range;
    this.drawScale();
    const at = (ms: number): string => `${timeToX(ms, this.range, 100).toFixed(2)}%`;
    const whole = this.range[1] - this.range[0];
    this.find('.daylight').innerHTML = days.map(([a, b]) => `<i style="left:${at(a)};width:${(((b - a) / whole) * 100).toFixed(2)}%"></i>`).join('');
  }

  /** Closes the other layers. Says whether they were open. */
  closeOthers(): boolean {
    const open = this.root.classList.contains('others-open');
    this.showOthers(false);
    return open;
  }

  private showOthers(on: boolean): void {
    this.root.classList.toggle('others-open', on);
    this.find('.more-layers').setAttribute('aria-expanded', String(on));
  }

  private openCard(on: boolean): void {
    this.root.classList.toggle('opened', on);
    const fold = this.find('.fold');
    fold.setAttribute('aria-expanded', String(on));
    fold.setAttribute('aria-label', on ? 'Fewer weather values' : 'More weather values');
  }

  private sheetChanged(open: string | null): void {
    this.find('.menu-button').setAttribute('aria-expanded', String(open === 'menu'));
    this.markTab(open && open in COMING ? open : this.open);
  }

  private markTab(name: string): void {
    for (const tab of document.querySelectorAll<HTMLElement>('[data-tab]')) {
      if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
  }

  /** Beside the position. */
  private say(text: string, warn: boolean): void {
    const state = this.find('.state');
    put(state, text);
    state.classList.toggle('warn', warn);
  }

  /** One tap on the card can do these things. */
  private offer(offer: Offer[]): void {
    const offers = this.find('.offers');
    if (offers.dataset.offer === offer.join(' ')) return;
    offers.dataset.offer = offer.join(' ');
    offers.innerHTML = offer.map((what) => `<button data-do="${what}">${OFFERS[what]}</button>`).join('');
  }

  private find<E extends HTMLElement = HTMLElement>(selector: string): E {
    return this.root.querySelector<E>(selector)!;
  }

  private card(kind: 'ship' | 'place', title: string, motion: string, position: string, weather: Conditions | null): void {
    const card = this.find('.card');
    if (card.dataset.kind !== kind) card.dataset.kind = kind;
    put(card.querySelector('h1')!, title);
    put(card.querySelector('.motion')!, motion);
    put(card.querySelector('.position')!, position);
    if (!weather) return;
    const cells = card.querySelectorAll<HTMLElement>('.cell');
    const all = readings(weather);
    CELLS.forEach((id, i) => {
      const r = all[id];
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
    if (b?.dataset.do === 'more') return this.showOthers(!this.root.classList.contains('others-open'));
    this.showOthers(false);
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
        return b.dataset.tab! in COMING ? this.sheets.show(b.dataset.tab!) : actions.page(b.dataset.tab as Page);
      case 'card':
        this.openCard(!this.opened);
        return this.opened ? actions.opened() : undefined;
      case 'leave':
      case 'doubt':
        return this.sheets.show(b.dataset.do);
      case 'aboard':
      case 'ashore':
      case 'left':
      case 'trust':
        this.sheets.close();
        return actions[b.dataset.do]();
      case 'switchOn':
        return actions.allow();
      case 'fine':
      case 'notYet':
        return actions.dismiss();
      case 'opinion':
      case 'play':
      case 'now':
      case 'planet':
      case 'ship':
      case 'closePlace':
      case 'allow':
      case 'type':
      case 'notSailed':
      case 'join':
      case 'look':
      case 'chart':
      case 'route':
      case 'ahead':
      case 'log':
      case 'sail':
      case 'undoMove':
      case 'moveDone':
      case 'recorder':
      case 'backup':
      case 'later':
      case 'saved':
      case 'find':
      case 'light':
      case 'sources':
      case 'credits':
      case 'check':
        return actions[b.dataset.do]();
    }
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
