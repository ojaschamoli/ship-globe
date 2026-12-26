import type { Book, Shown } from '../log/book';
import type { Replay } from '../log/replay';
import { ICONS } from './icons';
import { byYear, changesIn, facts, fieldsOf, summary, title, totalsText, type VoyageFields } from './log-text';
import type { Sheets } from './sheets';

/** A ship with a logbook. */
export interface LogShip {
  /** When the owner joined it. */
  id: number;
  name: string;
  /** They work on it now. */
  present: boolean;
}

/** What the sheets ask the app for. */
export interface LogRoom {
  /** The present ship first, if there is one, then those before it. */
  ships(): LogShip[];
  /** Writes what is new in the track into the book. */
  catchUp(): Promise<void>;
  /** Name of the port that the ship is bound for. */
  goal(): string | null;
  /** A voyage that can run over the planet. Null when there is no track of it. */
  film(voyage: Shown): Promise<Replay | null>;
  /** Runs it, in place of the logbook. */
  run(film: Replay, title: string, voyage: Shown): void;
  recording(): boolean;
  now(): number;
}

const SHEET = `
<header class="sheet-head"><h2>Logbook</h2><button data-do="closeSheets" aria-label="Close">${ICONS.close}</button></header>
<p class="whose"></p>
<div class="totals"></div>
<p class="more"></p>
<p class="looking" role="status"></p>
<p class="none">No voyages yet. One begins by itself when your ship has sailed for half an hour at more than 3 knots.</p>
<div class="unrecorded">
  <p class="warn">The recorder is off. The logbook only knows where your ship was while the app was open.</p>
  <button class="wide" data-do="recorder">Record the voyage</button>
</div>
<div class="voyages"></div>
<button class="wide quiet" data-do="restoreVoyages"></button>
<div class="ships"><h3>Other ships</h3><div class="list"></div></div>`;

const ROW = `<summary><b></b><i></i><span></span><span></span></summary>
<div class="voyage"><dl class="checks facts"></dl><div class="pair"><button class="wide quiet" data-do="changeVoyage">Change</button><button class="wide" data-do="replayVoyage">Replay</button></div></div>`;

const FORM = `
<header class="sheet-head"><h2>Change this voyage</h2><button data-do="closeSheets" aria-label="Close">${ICONS.close}</button></header>
<form novalidate autocomplete="off">
  <label class="field">From<input name="from" maxlength="40" autocapitalize="words" /></label>
  <label class="field ends">To<input name="to" maxlength="40" autocapitalize="words" /></label>
  <label class="field">Departed, in UTC<input name="departed" type="datetime-local" /></label>
  <label class="field ends">Arrived, in UTC<input name="arrived" type="datetime-local" /></label>
  <p class="wrong" role="alert"></p>
  <div class="pair"><button type="button" class="wide quiet" data-do="closeSheets">Cancel</button><button class="wide">Save</button></div>
</form>
<button class="wide quiet" data-do="joinVoyage"></button>
<button class="wide quiet" data-do="splitVoyage"></button>
<button class="wide quiet" data-do="removeVoyage"></button>`;

const REMOVE = 'Remove this voyage';

const element = (tag: string, text: string): HTMLElement => Object.assign(document.createElement(tag), { textContent: text });

/** One voyage in the list. A tap shows all that is known about it. */
function row(voyage: Shown, goal: string | null, now: number): HTMLDetailsElement {
  const details = document.createElement('details');
  details.dataset.id = String(voyage.id);
  details.innerHTML = ROW;
  const { dates, miles, pace } = summary(voyage, now);
  const words = [title(voyage, goal), miles, dates, pace];
  [...details.querySelector('summary')!.children].forEach((e, i) => (e.textContent = words[i]));
  details.querySelector('dl')!.append(...facts(voyage).flatMap(([name, value]) => [element('dt', name), element('dd', value)]));
  return details;
}

/** The logbook, and the form that corrects a voyage. */
export class LogSheet {
  private readonly sheet: HTMLElement;
  private readonly page: HTMLElement;
  private readonly form: HTMLFormElement;
  private ships: LogShip[] = [];
  /** Whose book is open. */
  private ship!: LogShip;
  /** The voyage in the form, or in the replay. */
  private voyage!: Shown;
  private reading = false;

  constructor(
    private readonly sheets: Sheets,
    private readonly book: Book,
    private readonly room: LogRoom,
  ) {
    this.sheet = sheets.add('log', 'Logbook', SHEET);
    this.page = sheets.add('voyage', 'Change this voyage', FORM, true, () => this.back());
    this.form = this.page.querySelector('form')!;
    this.sheet.addEventListener('click', ({ target }) => {
      const button = (target as HTMLElement).closest<HTMLButtonElement>('button');
      if (button?.dataset.do === 'changeVoyage') this.edit(this.of(button));
      if (button?.dataset.do === 'replayVoyage') void this.replay(this.of(button), button);
      if (button?.dataset.do === 'restoreVoyages') {
        book.restore(this.ship.id);
        this.write();
      }
      if (!button?.dataset.ship) return;
      this.ship = this.ships.find(({ id }) => id === Number(button.dataset.ship))!;
      this.write();
      this.sheet.scrollTop = 0;
    });
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const change = changesIn(Object.fromEntries(new FormData(this.form)) as unknown as VoyageFields, this.voyage, room.now());
      if (typeof change === 'string') return this.say(change);
      book.change(this.ship.id, this.voyage.id, change);
      this.back();
    });
    this.form.addEventListener('input', () => this.say(''));
    this.page.addEventListener('click', ({ target }) => {
      const button = (target as HTMLElement).closest<HTMLElement>('[data-do]');
      const [ship, voyage] = [this.ship?.id, this.voyage?.id];
      switch (button?.dataset.do) {
        case 'joinVoyage':
          book.join(ship, voyage);
          return this.back();
        case 'splitVoyage':
          book.split(ship, voyage);
          return this.back();
        case 'removeVoyage':
          if (button.textContent === REMOVE) return void (button.textContent = 'Tap again to remove it');
          book.remove(ship, voyage);
          return this.back();
      }
    });
  }

  /** Shows what the book has, and then what the track adds to it. */
  async open(): Promise<void> {
    this.ships = this.room.ships();
    this.ship = this.ships[0];
    this.reading = true;
    this.write();
    this.sheets.show('log');
    await this.room.catchUp().finally(() => (this.reading = false));
    this.write();
  }

  private write(): void {
    const { sheet, book, room, ship } = this;
    const find = (selector: string): HTMLElement => sheet.querySelector(selector)!;
    const list = find('.voyages');
    const open = new Set([...list.querySelectorAll<HTMLElement>('details[open]')].map((e) => e.dataset.id));
    const voyages = book.voyages(ship.id);
    const { numbers, more } = totalsText(book.totals(ship.id));
    find('.whose').textContent = ship.name;
    find('.totals').hidden = find('.more').hidden = !voyages.length;
    find('.totals').replaceChildren(...numbers.map(([number, what]) => {
      const cell = document.createElement('div');
      cell.append(element('b', number), element('span', what));
      return cell;
    }));
    find('.more').textContent = more;
    find('.looking').textContent = this.reading ? 'Reading the track of your ship' : '';
    find('.none').hidden = this.reading || !!voyages.length || !ship.present;
    find('.unrecorded').hidden = !ship.present || room.recording();
    list.replaceChildren(...byYear(voyages).flatMap(({ year, voyages }) => [element('h3', String(year)), ...voyages.map((voyage) => {
      const details = row(voyage, ship.present ? room.goal() : null, room.now());
      details.open = open.has(details.dataset.id);
      // The track may still add to it.
      details.querySelector<HTMLElement>('.pair')!.hidden = this.reading;
      return details;
    })]));
    const removed = book.removed(ship.id);
    const restore = find('[data-do=restoreVoyages]');
    restore.hidden = !removed;
    restore.textContent = removed === 1 ? 'Bring back the removed voyage' : `Bring back ${removed} removed voyages`;
    const others = this.ships.filter((other) => other !== ship);
    find('.ships').hidden = !others.length;
    find('.ships .list').replaceChildren(...others.map(({ id, name }) => {
      const button = element('button', name);
      const { voyages: count } = book.totals(id);
      button.dataset.ship = String(id);
      button.append(element('span', count === 1 ? '1 voyage' : `${count} voyages`));
      return button;
    }));
  }

  /** The voyage to which a button belongs. */
  private of(button: HTMLElement): Shown {
    const { id } = button.closest<HTMLElement>('details')!.dataset;
    return this.book.voyages(this.ship.id).find((voyage) => voyage.id === Number(id))!;
  }

  private async replay(voyage: Shown, button: HTMLButtonElement): Promise<void> {
    const { room, sheets, ship } = this;
    button.disabled = true;
    const film = await room.film(voyage);
    if (!film) return void (button.textContent = 'No track to replay');
    button.disabled = false;
    // In the meantime the owner may have gone somewhere else.
    if (sheets.shown !== 'log') return;
    this.voyage = voyage;
    sheets.close();
    room.run(film, title(voyage, ship.present ? room.goal() : null), voyage);
  }

  private edit(voyage: Shown): void {
    this.voyage = voyage;
    const { to, arrived, stop } = voyage;
    for (const [name, value] of Object.entries(fieldsOf(voyage))) this.form.querySelector<HTMLInputElement>(`[name=${name}]`)!.value = value;
    for (const field of this.form.querySelectorAll<HTMLElement>('.ends')) field.hidden = arrived === null;
    this.say('');
    const offer = (name: string, text: string | null): void => {
      const button = this.page.querySelector<HTMLElement>(`[data-do=${name}]`)!;
      button.hidden = text === null;
      button.textContent = text;
    };
    offer('joinVoyage', arrived === null ? null : `${to ?? 'This arrival'} was only a stop`);
    offer('splitVoyage', stop === undefined ? null : `End a voyage ${stop ? `in ${stop}` : 'at the stop'}`);
    offer('removeVoyage', REMOVE);
    this.sheets.show('voyage');
  }

  /** From the form, or from the replay, to the voyage in the list. */
  back(): void {
    this.write();
    this.sheets.show('log');
    this.sheet.querySelector(`[data-id="${this.voyage.id}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  private say(text: string): void {
    this.form.querySelector('.wrong')!.textContent = text;
  }
}
