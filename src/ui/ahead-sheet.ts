import { STILL } from '../route/arrival';
import type { ShipNow } from '../ship/estimate';
import { IN_TABLE, RowReader, worst, type Reading, type Row, type Table } from '../weather/ahead';
import { compass, type Conditions } from '../weather/conditions';
import { colorAt, LAYERS, placeOn } from '../weather/layers';
import type { NearSource } from '../weather/store';
import { sideOf } from './bow';
import { ICONS } from './icons';
import { readings } from './readings';
import type { Sheets } from './sheets';
import type { Line } from './status';
import { formatMoment } from './timeline';

const MINUTE = 60_000;

type Column = (typeof IN_TABLE)[number];

/** One value of the table. */
export interface Cell {
  value: string;
  /** Below it: the side that the wind comes from, or the seconds between waves. */
  more: string;
  /** Degrees to turn an arrow that points up. */
  turn?: number;
  colors?: Colors;
}

export interface Colors {
  fill: string;
  /** Of the number on it. */
  ink: string;
  /** What takes the place of the fill on the red screen. */
  red: string;
}

/** Red goes no higher than this, so that the number on it can still be read. */
const REDS = [14, 84];

/** The colours of the map for a value as the table shows it, in knots or metres. */
export function colorsOf(id: Column, shown: number): Colors {
  const stored = shown / LAYERS[id].toUnit;
  const [r, g, b] = colorAt(id, stored).map(Math.round);
  const [red, green, blue] = [r, g, b].map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4);
  // Black and white are as easy to read as each other on a colour of this brightness.
  const ink = 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? '#000' : '#fff';
  return { fill: `rgb(${r} ${g} ${b})`, ink, red: `rgb(${Math.round(REDS[0] + placeOn(id)(stored) * (REDS[1] - REDS[0]))} 0 0)` };
}

const sails = (place: ShipNow): boolean => place.speedKn >= STILL && place.course !== null;

/** Wind, gusts, waves and swell of one row. Empty when there is no forecast for it. @param loading what is missing is still on its way */
export function cellsOf(place: ShipNow, weather: Conditions, loading = false): Cell[] {
  if (!loading && IN_TABLE.every((id) => weather[id] === undefined)) return [];
  const all = readings(weather);
  const { wind, gusts, waves, swell } = weather;
  const shown = { wind: wind && wind.knots, gusts, waves: waves && waves.metres, swell: swell && swell.metres };
  return IN_TABLE.map((id) => {
    const known = shown[id];
    if (known == null) return { value: known === null || !loading ? '–' : '…', more: '' };
    const { value, towards } = all[id];
    const sea = id === 'waves' ? waves : id === 'swell' ? swell : undefined;
    const side = !wind || id !== 'wind' ? '' : sails(place) ? sideOf(wind.from, place.course!) : compass(wind.from);
    const turn = towards === undefined ? undefined : Math.round(towards - (sails(place) ? place.course! : 0) + 360) % 360;
    return { value, more: sea?.seconds === undefined ? side : `${Math.round(sea.seconds)} s`, turn, colors: colorsOf(id, known) };
  });
}

/** What the table comes down to, and which of its rows that is about. */
export function headline(rows: Row[], read: Reading[], lost: boolean): { text: string; worst: number | null } {
  const done = read.filter((r) => !r.loading).length;
  if (done < rows.length) return { text: `Loading, ${done} of ${rows.length}`, worst: null };
  const all = read.map((r) => r.weather);
  if (all.every(({ wind, waves }) => wind === undefined && waves === undefined)) return { text: lost ? 'No connection, and no forecast is saved for these days' : 'The forecast could not be loaded. The app tries again.', worst: null };
  const part = all.some(({ wind, waves }) => wind === undefined || waves === undefined);
  const missing = part ? 'Part of the forecast is missing. ' : '';
  const at = worst(all);
  if (at === null) {
    const what = all.some((w) => w.waves) ? 'waves stay below 2 m and wind below 17 kn' : 'wind stays below 17 kn';
    return { text: part ? `${missing}In the rest, ${what}.` : what[0].toUpperCase() + what.slice(1), worst: null };
  }
  const { waves, wind } = all[at];
  const what = [waves && `waves ${waves.metres.toFixed(1)} m`, wind && `wind ${Math.round(wind.knots)} kn`].filter(Boolean).join(', ');
  return { text: `${missing}Worst ${part ? 'in the rest ' : ''}on ${formatMoment(rows[at].ms)} UTC: ${what}`, worst: at };
}

const moves = ({ rows, end }: Table): boolean => end === 'port' || rows.some((r) => sails(r.place));

/** For which way the table is. @param goal name of the port @param rests the ship lies still at this moment */
export function wayText(table: Table, goal: string | null, rests: boolean): string {
  if (!moves(table)) return `Where your ship is now${goal ? `. To see the way to ${goal}, set a speed in Route.` : ''}`;
  if (!goal) return 'If your ship keeps its course and speed';
  return `The way to ${goal}${rests ? ', if your ship leaves now' : ''}`;
}

/** Why the table ends, and what the owner can do about it. */
export function endText(table: Table, goal: string | null): { text: string; offer?: 'route' | 'port' | 'type' } {
  const { rows, end } = table;
  if (end === 'port') return { text: `Then your ship is in ${goal}.` };
  if (end === 'unknown') {
    return rows.length
      ? { text: 'Without a route nobody knows the way for longer than 24 hours.', offer: 'port' }
      : { text: 'Nobody knows where your ship will be. Type its position, or go where GPS works.', offer: 'type' };
  }
  if (!goal) return { text: 'The forecast ends here.' };
  return moves(table) ? { text: `The forecast ends before your ship is in ${goal}.` } : { text: 'The forecast ends here.', offer: 'route' };
}

export function arrowsText(rows: Row[]): string {
  const moving = rows.filter((r) => sails(r.place)).length;
  if (!moving) return 'Arrows: up is north.';
  return `Arrows: up is the bow.${moving < rows.length ? ' When the ship lies still, up is north.' : ''}`;
}

/** What the sheet asks the app for. */
export interface AheadRoom {
  /** The ship from now on. */
  table(): Table;
  /** Name of the port that the ship is bound for, and whether it lies still at this moment. */
  goal(): string | null;
  rests(): boolean;
  near(lon: number, lat: number): NearSource;
  lost(): boolean;
  /** Whose forecast it is and how old. @param run when the oldest one in the table began */
  source(run: number): Line;
  /** Takes the map to the ship at that time. */
  show(ms: number): void;
  /** The owner wants to look for a port. */
  port(): void;
}

const OFFERS = { route: 'Open the route', port: 'Choose a port', type: 'Type position' };
/** With new positions the ship will be a little elsewhere. */
const AGAIN = MINUTE;

const heads: Record<Column, string> = { wind: 'Wind', gusts: 'Gusts', waves: 'Waves', swell: 'Swell' };

const SHEET = `
<header class="sheet-head"><h2>Weather ahead</h2><button data-do="closeSheets" aria-label="Close">${ICONS.close}</button></header>
<p class="way"></p>
<p class="source-line"></p>
<p class="headline" role="status"></p>
<p class="arrows"></p>
<table>
  <thead><tr><th scope="col">UTC</th>${IN_TABLE.map((id) => `<th scope="col">${heads[id]} <span>${LAYERS[id].unit}</span></th>`).join('')}</tr></thead>
  <tbody></tbody>
</table>
<p class="end"></p>
<button class="wide" hidden></button>`;

const cellHtml = ({ value, more, turn, colors }: Cell): string => {
  const style = colors && ` style="--fill:${colors.fill};--ink:${colors.ink};--red:${colors.red}"`;
  const arrow = turn === undefined ? '' : `<i style="transform:rotate(${turn}deg)">${ICONS.arrow}</i>`;
  return `<td${style ?? ''}>${arrow}<b>${value}</b><small>${more}</small></td>`;
};

function rowHtml({ ms, place }: Row, { weather, loading }: Reading, last: boolean): string {
  const [day, time] = formatMoment(ms).split(', ');
  const cells = cellsOf(place, weather, loading).map(cellHtml).join('') || '<td colspan="4">No forecast</td>';
  return `<th scope="row"><button data-ms="${ms}" aria-label="${day}, ${time} UTC, show on the map">${time}${last ? '<small>arrival</small>' : ''}</button></th>${cells}`;
}

function put(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** The sheet with the weather that the ship will meet, every six hours. */
export class AheadSheet {
  private readonly sheet: HTMLElement;
  private readonly body: HTMLElement;
  private table: Table = { rows: [], end: 'unknown' };
  private reader?: RowReader;
  private madeAt = -Infinity;
  /** What stands in every row. */
  private written: string[] = [];

  constructor(
    private readonly sheets: Sheets,
    private readonly room: AheadRoom,
  ) {
    this.sheet = sheets.add('ahead', 'Weather ahead', SHEET);
    this.body = this.sheet.querySelector('tbody')!;
    this.sheet.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('[data-do=port]')) room.port();
      // The whole row can be tapped.
      const button = target.closest('.six')?.querySelector<HTMLElement>('[data-ms]');
      if (!button) return;
      sheets.close();
      room.show(Number(button.dataset.ms));
    });
  }

  open(): void {
    this.madeAt = -Infinity;
    this.look();
    this.sheets.show('ahead');
  }

  /** Reads on. To be called several times a second while the sheet is open. */
  look(): void {
    const { room } = this;
    const now = performance.now();
    if (now - this.madeAt > AGAIN) {
      this.madeAt = now;
      this.table = room.table();
      this.reader = new RowReader(this.table.rows, room.near);
      this.lay();
    }
    this.reader!.read(room.lost());
    this.write();
  }

  /** Puts a row there for every time, and a heading above every day. */
  private lay(): void {
    const { rows } = this.table;
    const times = rows.map((r) => String(r.ms)).join();
    if (this.body.dataset.times === times) return;
    this.body.dataset.times = times;
    this.written = [];
    this.body.innerHTML = rows
      .map(({ ms }, i) => {
        const day = formatMoment(ms).split(',')[0];
        const head = !i || formatMoment(rows[i - 1].ms).split(',')[0] !== day ? `<tr class="day"><th colspan="5" scope="colgroup">${day}</th></tr>` : '';
        return `${head}<tr class="six"></tr>`;
      })
      .join('');
  }

  private write(): void {
    const { room, table, sheet } = this;
    const { rows, end } = table;
    const { readings: read, oldest } = this.reader!;
    const goal = room.goal();
    const top = headline(rows, read, room.lost());
    const lines = this.body.querySelectorAll<HTMLElement>('.six');
    rows.forEach((row, i) => {
      const html = rowHtml(row, read[i], end === 'port' && i === rows.length - 1);
      if (html !== this.written[i]) lines[i].innerHTML = this.written[i] = html;
      lines[i].classList.toggle('worst', i === top.worst);
    });
    const say = (selector: string, text: string): void => put(sheet.querySelector(selector)!, text);
    const { text, warn } = oldest < Infinity ? room.source(oldest) : { text: '', warn: false };
    say('.source-line', text);
    sheet.querySelector('.source-line')!.classList.toggle('warn', warn);
    say('.headline', rows.length ? top.text : '');
    say('.way', rows.length ? wayText(table, goal, room.rests()) : '');
    say('.arrows', rows.length ? arrowsText(rows) : '');
    sheet.querySelector<HTMLElement>('table')!.hidden = !rows.length;
    const last = endText(table, goal);
    say('.end', last.text);
    const offer = sheet.querySelector<HTMLElement>('.wide')!;
    offer.hidden = !last.offer;
    if (last.offer) {
      offer.dataset.do = last.offer;
      put(offer, OFFERS[last.offer]);
    }
  }
}
