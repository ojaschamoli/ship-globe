import { STILL, type Speed } from '../route/arrival';
import { localTime, shipTime, type WallTime } from '../route/clocks';
import type { Answer, Kept } from '../route/passage';
import type { Place } from '../ship/rhumb';
import { ICONS } from './icons';
import type { Sheets } from './sheets';
import { formatMoment } from './timeline';

const HOUR = 3_600_000;
/** An arrival further ahead than this has no minutes. */
const SOON = 48 * HOUR;
/** Minutes that a tap moves ship time, and how far it can be from UTC. */
const STEP = 30;
const [WEST, EAST] = [-12 * 60, 14 * 60];

type Avoid = Kept['avoid'];

/** Everything there is to know about the route. */
export interface RouteFacts {
  goal: Place & { name: string };
  /** Null while nobody knows where the ship is. */
  miles: number | null;
  /** Null while the ship lies still. */
  arrival: number | null;
  speed: Speed;
  /** Of the last day. Null while there is too little track. */
  average: number | null;
  avoid: Avoid;
  /** Minutes that the clocks on board are ahead of UTC. */
  shipTime: number;
  now: number;
}

export interface RouteActions {
  /** The owner wants to look for a port. */
  port(): void;
  speed(kn: number | null): void;
  shipTime(minutes: number): void;
  /** Resolves with what the owner should know about it, if anything. */
  avoid(change: Partial<Avoid>): Promise<string | null>;
  move(): void;
  remove(): void;
}

export const milesText = (miles: number): string => `${miles < 10 ? miles.toFixed(1) : Math.round(miles).toLocaleString('en')} nm`;

/** Nobody knows an arrival days ahead to the minute. */
const likely = (arrival: number, now: number): number => (arrival - now > SOON ? Math.round(arrival / HOUR) * HOUR : arrival);

/** What the card says about the route, in two parts. */
export function boundText({ name, miles, arrival }: { name: string; miles: number; arrival: number | null }, now: number): { where: string; when: string } {
  return { where: `To ${name}, ${milesText(miles)}`, when: arrival === null ? 'No arrival time while it lies still' : `${formatMoment(likely(arrival, now))} UTC` };
}

/** Reads the speed that the owner typed. Null stands for the average, and a text says what is wrong. */
export function parseSpeed(text: string): number | null | string {
  if (!text.trim()) return null;
  const kn = Number(text.trim().replace(',', '.'));
  return kn >= 1 && kn <= 40 ? kn : 'Speed is between 1 and 40 knots';
}

/** Says where the speed comes from. */
export function speedText({ kn, from }: Speed, average: number | null): string {
  if (from === 'set') return `Typed by you. Clear it to use ${average === null ? 'the speed of the ship' : `the average, ${average.toFixed(1)} kn`}.`;
  if (from === 'average') return 'The average of the last 24 hours';
  return kn < STILL ? 'The ship lies still. Type a speed to see when it would arrive.' : 'The speed now. After an hour it will be the average.';
}

/** What to tell the owner after looking for a route. Null when the map says it all. */
export function answerText(answer: Answer, name: string, { suez, panama }: Avoid): string | null {
  if (answer === 'failed') return 'The route could not be worked out. Try again.';
  if (answer === 'lost') return 'Type the position of your ship first';
  if (answer !== 'none') return null;
  const without = [suez && 'the Red Sea', panama && 'the Panama Canal'].filter(Boolean).join(' and ');
  return `No way by sea was found to ${name}${without && ` without ${without}`}`;
}

const NONE = `
<h2>Route</h2>
<p>Choose the port that your ship is bound for. The app draws a likely way there that keeps off the land, and works out when you arrive.</p>
<p>You can also tap a place on the map, and then <b>Sail here</b>.</p>
<button class="wide" data-do="port">Choose a port</button>
<button class="wide quiet" data-do="closeSheets">Close</button>`;

const row = (id: string, label: string): string => `<dt>${label}</dt><dd class="${id}"><b></b><span></span></dd>`;
const toggle = (name: keyof Avoid, label: string): string => `<label><b>${label}</b><input type="checkbox" name="${name}" /></label>`;

const SHEET = `
<header class="sheet-head"><h2></h2><button data-do="closeSheets" aria-label="Close">${ICONS.close}</button></header>
<p><b class="left"></b> This is a likely way that the app has worked out. The bridge has the real route.</p>
<h3>Arrival</h3>
<dl class="arrival">${row('by-ship', 'Ship time')}${row('by-port', 'Port time')}${row('by-utc', 'UTC')}</dl>
<div class="set"><label for="route-speed">Speed</label><span><input id="route-speed" inputmode="decimal" maxlength="4" /> kn</span></div>
<p class="by"></p>
<div class="set"><span id="ship-time">Ship time</span><span class="stepper" role="group" aria-labelledby="ship-time"><button data-do="back" aria-label="Half an hour back">${ICONS.minus}</button><b role="status"></b><button data-do="ahead" aria-label="Half an hour ahead">${ICONS.plus}</button></span></div>
<p>Set it to the clocks on board.</p>
<div class="toggles">${toggle('suez', 'Avoid Suez and the Red Sea')}${toggle('panama', 'Avoid the Panama Canal')}</div>
<p class="wrong" role="alert"></p>
<button class="wide" data-do="move">Move the route</button>
<button class="wide quiet" data-do="remove">Remove the route</button>`;

function put(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** The sheet with the route: the port, the arrival, and what can be changed about it. */
export class RouteSheet {
  private readonly sheet: HTMLElement;
  private wrong = '';

  /** @param facts null without a route */
  constructor(
    private readonly sheets: Sheets,
    private readonly facts: () => RouteFacts | null,
    private readonly actions: RouteActions,
  ) {
    this.sheet = sheets.add('route', 'Route', '', true);
    this.sheet.addEventListener('click', (event) => this.tapped((event.target as HTMLElement).closest<HTMLElement>('[data-do]')?.dataset.do));
    this.sheet.addEventListener('change', (event) => void this.switched(event.target as HTMLInputElement));
    this.sheet.addEventListener('input', (event) => {
      const { id, value } = event.target as HTMLInputElement;
      if (id !== 'route-speed') return;
      const kn = parseSpeed(value);
      this.wrong = typeof kn === 'string' ? kn : '';
      if (typeof kn !== 'string') actions.speed(kn);
      this.look();
    });
  }

  open(): void {
    const facts = this.facts();
    this.wrong = '';
    this.sheet.innerHTML = facts ? SHEET : NONE;
    if (facts?.speed.from === 'set') this.field.value = String(facts.speed.kn);
    this.look();
    this.sheets.show('route');
  }

  /** Writes the numbers anew. */
  look(): void {
    const facts = this.facts();
    if (!facts || !this.sheet.querySelector('.arrival')) return;
    const { goal, miles, arrival, speed, average, avoid } = facts;
    const at = arrival === null ? null : likely(arrival, facts.now);
    this.write('h2', `To ${goal.name}`);
    this.write('.left', miles === null ? 'Nobody knows where your ship is, so there is no arrival time.' : `${milesText(miles)} to go.`);
    this.time('.by-ship', at === null ? null : shipTime(at, facts.shipTime));
    this.time('.by-port', at === null ? null : localTime(at, goal));
    this.time('.by-utc', at === null ? null : { text: formatMoment(at), zone: '' });
    this.field.placeholder = speed.from === 'set' ? '' : speed.kn.toFixed(1);
    this.write('.by', miles === null ? '' : speedText(speed, average));
    this.write('.stepper b', shipTime(0, facts.shipTime).zone);
    this.write('.wrong', this.wrong);
    for (const box of this.sheet.querySelectorAll<HTMLInputElement>('.toggles input:not(:disabled)')) box.checked = avoid[box.name as keyof Avoid];
  }

  private get field(): HTMLInputElement {
    return this.sheet.querySelector<HTMLInputElement>('#route-speed')!;
  }

  private write(selector: string, text: string): void {
    put(this.sheet.querySelector(selector)!, text);
  }

  private time(row: string, time: WallTime | null): void {
    this.write(`${row} b`, time?.text ?? 'Not yet');
    this.write(`${row} span`, time?.zone ?? '');
  }

  private tapped(what?: string): void {
    const { actions, sheets } = this;
    const facts = this.facts();
    if (what === 'port') actions.port();
    if (!facts) return;
    if (what === 'move' || what === 'remove') {
      sheets.close();
      actions[what]();
    }
    if (what === 'back' || what === 'ahead') {
      actions.shipTime(Math.min(EAST, Math.max(WEST, facts.shipTime + (what === 'back' ? -STEP : STEP))));
      this.look();
    }
  }

  /** Another way is being looked for. If there is none, the switch goes back. */
  private async switched(box: HTMLInputElement): Promise<void> {
    if (box.type !== 'checkbox') return;
    const boxes = [...this.sheet.querySelectorAll<HTMLInputElement>('.toggles input')];
    for (const each of boxes) each.disabled = true;
    this.wrong = '';
    this.wrong = (await this.actions.avoid({ [box.name]: box.checked })) ?? '';
    for (const each of boxes) each.disabled = false;
    this.look();
  }
}
