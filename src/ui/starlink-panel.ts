import { ICONS } from './icons';
import type { SatelliteText } from './starlink-text';

/** One line of the list. */
export interface Row {
  title: string;
  easy: boolean;
  time: string;
  more: string;
  where: string;
  facts: string;
}

const PAGE = `
<p class="above"><b></b><span></span></p>
<button class="square ship-button" data-do="ship" aria-label="Back to where you are">${ICONS.ship}</button>
<i class="caught" hidden></i>
<div class="board">
  <div class="next">
    <header><h2>Next you can see</h2><button class="bell" data-do="alert" aria-pressed="false" hidden>${ICONS.bell}<span></span></button></header>
    <p class="told" role="status"></p>
    <p class="why" role="status"></p>
    <ol class="passes"></ol>
    <p class="tip">A fist at arm's length covers 10° of the sky. New satellites change their path every day, so look a few minutes early.</p>
    <p class="age"></p>
  </div>
  <div class="satellite" hidden>
    <header><h2></h2><button data-do="closeSatellite" aria-label="Close this satellite">${ICONS.close}</button></header>
    <p class="launched"></p>
    <dl class="facts"></dl>
    <p class="seat"></p>
  </div>
</div>`;

const ROW = '<b class="when"></b><div><p class="what"><b></b><i></i></p><p class="soon"></p><p class="place"></p><p class="more"></p></div>';

const put = (element: Element, text: string): void => {
  if (element.textContent !== text) element.textContent = text;
};

/** Keeps as many elements in a list as there are entries. */
function fill(list: HTMLElement, tag: string, html: string, count: number): HTMLElement[] {
  while (list.children.length > count) list.lastElementChild!.remove();
  while (list.children.length < count) {
    const element = document.createElement(tag);
    element.innerHTML = html;
    list.append(element);
  }
  return [...list.children] as HTMLElement[];
}

/** Everything on the Starlink page but the planet. */
export class StarlinkPanel {
  private readonly page: HTMLElement;

  /** @param sized hears how much of the planet the panel covers */
  constructor(screen: HTMLElement, { back, close, alert, sized }: { back(): void; close(): void; alert(): void; sized(covered: { bottom: number; right: number }): void }) {
    this.page = document.createElement('section');
    this.page.className = 'page starlink';
    this.page.setAttribute('aria-label', 'Starlink');
    this.page.innerHTML = PAGE;
    screen.querySelector('#ui')!.after(this.page);
    this.find('[data-do=ship]').addEventListener('click', (event) => (event.stopPropagation(), back()));
    this.find('[data-do=closeSatellite]').addEventListener('click', close);
    this.find('[data-do=alert]').addEventListener('click', alert);
    const board = this.find('.board');
    new ResizeObserver(() => {
      const { offsetWidth: width, offsetHeight: height } = board;
      if (!height) return;
      // The panel is below the planet, or beside it.
      const beside = width < this.page.offsetWidth * 0.8;
      sized(beside ? { bottom: 0, right: width } : { bottom: height, right: 0 });
    }).observe(board);
  }

  /** @param text such as '412 above your horizon now' */
  setAbove(text: string): void {
    const [number, ...words] = text.split(' ');
    put(this.find('.above b'), number);
    put(this.find('.above span'), words.join(' '));
  }

  /** Whether the owner gets a notice before the easy ones. Null where the device cannot give any. */
  setAlert(state: { on: boolean; text: string } | null): void {
    const button = this.find('[data-do=alert]');
    button.hidden = !state;
    if (!state) return;
    button.setAttribute('aria-pressed', String(state.on));
    put(button.querySelector('span')!, state.on ? 'Alerts on' : 'Alert me');
    put(this.find('.told'), state.text);
  }

  /** @param why what to say when there are none, or before they are known */
  setRows(rows: Row[], why: string, { text, warn }: { text: string; warn: boolean }): void {
    put(this.find('.why'), why);
    this.find('.tip').hidden = !rows.length;
    fill(this.find('.passes'), 'li', ROW, rows.length).forEach((li, i) => {
      const { title, easy, time, more, where, facts } = rows[i];
      const [when, what, soon, place, about] = ['.when', '.what b', '.soon', '.place', '.more'].map((name) => li.querySelector(name)!);
      put(when, time);
      put(what, title);
      put(soon, more);
      put(place, where);
      put(about, facts);
      const badge = li.querySelector('i')!;
      put(badge, easy ? 'Easy' : 'Binoculars');
      badge.classList.toggle('easy', easy);
    });
    const age = this.find('.age');
    put(age, text);
    age.classList.toggle('warn', warn);
  }

  /** The satellite that was tapped, in place of the list. */
  setSatellite(text: SatelliteText | null): void {
    const [next, satellite] = [this.find('.next'), this.find('.satellite')];
    if (next.hidden !== !!text) this.find('.board').scrollTop = 0;
    next.hidden = !!text;
    satellite.hidden = !text;
    if (!text) return;
    put(satellite.querySelector('h2')!, text.name);
    put(satellite.querySelector('.launched')!, text.launched);
    fill(satellite.querySelector<HTMLElement>('.facts')!, 'div', '<dt></dt><dd><b></b><span></span></dd>', text.figures.length).forEach((div, i) => {
      const { label, value, more } = text.figures[i];
      put(div.querySelector('dt')!, label);
      put(div.querySelector('b')!, value);
      put(div.querySelector('span')!, more);
    });
    put(satellite.querySelector('.seat')!, text.where);
  }

  /** A ring around the one that was tapped. Null while it is behind the planet. */
  setRing(at: { x: number; y: number } | null): void {
    const ring = this.find('.caught');
    ring.hidden = !at;
    if (at) ring.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
  }

  private find(selector: string): HTMLElement {
    return this.page.querySelector<HTMLElement>(selector)!;
  }
}
