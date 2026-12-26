import { backupDue, pack, restored, unpack, type Page } from '../backup';
import { Book } from '../log/book';
import { faultOf, type BackupSource, type Extent, type Fault, type Found, type Held } from '../native/backup';
import type { Settings } from '../settings';
import { ICONS } from './icons';
import type { Sheets } from './sheets';
import { formatDay, formatMinute } from './timeline';

const WEEK = 7 * 86_400_000;

/** What the sheets ask the app for. */
export interface BackupRoom {
  settings: Settings;
  choose(change: Partial<Settings>): void;
  /** The logbook as it is now, with everything that is new in the track. */
  log(): Promise<string | null>;
  /** The page starts again, and knows nothing but this. */
  restart(settings: Settings, log: string | null, why: Restarted): void;
  now(): number;
}

/** Why the page has started again. */
export type Restarted = 'restored' | 'undone';

const HEAD = (title: string): string => `<header class="sheet-head"><h2>${title}</h2><button data-do="closeSheets" aria-label="Close">${ICONS.close}</button></header>`;

const SHEET = `
${HEAD('Backup')}
<p class="restarted" role="status"></p>
<p>One file with all that this app knows about your ships: names, track, logbook and route. It shows where you have been, so keep it private.</p>
<p class="latest"></p>
<button class="wide" data-do="saveBackup"></button>
<p class="trouble warn" role="status"></p>
<h2>Restore</h2>
<p>Brings everything from such a file to this device. First you see what is in it.</p>
<button class="wide quiet" data-do="openBackup"></button>
<button class="wide quiet" data-do="undoRestore">Undo the last restore</button>`;

const RESTORE = `
${HEAD('')}
<table class="compare"><thead></thead><tbody></tbody></table>
<p class="newer warn"></p>
<p class="then"></p>
<div class="pair"><button class="wide quiet" data-do="closeSheets">Cancel</button><button class="wide" data-do="restoreBackup"></button></div>`;

const FAULTS: Record<Fault, string> = {
  foreign: 'This is not a backup of Ship Globe.',
  broken: 'This backup is damaged or not complete.',
  newer: 'This backup comes from a newer version of Ship Globe. Install that version first.',
  lost: 'This file could not be read.',
};

const NOTHING = { ship: 'None', track: 'None' };

/** What there is about the ships, in a file or on a device. */
function stock({ settings: { ship = null, former = [], joined = 0 }, log }: Page, { first, last }: Pick<Extent, 'first' | 'last'>) {
  const before = former.length;
  const book = new Book({ getItem: () => log, setItem() {} });
  const ships = new Set([...former.map(({ from }) => from), joined]);
  const [from, until] = [first, last].map((ms) => ms !== null && formatDay(ms));
  return {
    ship: ship === null ? (before ? `None now, ${before} before` : NOTHING.ship) : `${ship || 'Without a name'}${before ? ` and ${before} before it` : ''}`,
    track: !from ? NOTHING.track : from === until ? from : `${from} to ${until}`,
    voyages: String([...ships].reduce((sum, id) => sum + book.voyages(id).length, 0)),
  };
}

/** Everything the sheet says before a restore. @param undo the file is what the last restore has replaced */
export function restoreText(found: Found, file: Page, held: Extent, here: Page, undo: boolean) {
  const [theirs, ours] = [stock(file, found), stock(here, held)];
  const empty = ours.ship === NOTHING.ship && ours.track === NOTHING.track;
  const rows = [undo ? [] : ['Saved', formatDay(found.made), ''], ['Ship', theirs.ship, ours.ship], ['Track', theirs.track, ours.track], ['Voyages', theirs.voyages, ours.voyages]];
  const heads = undo ? ['Before it', 'Now'] : ['In the file', 'On this device'];
  const newer = !undo && held.last !== null && held.last > (found.last ?? 0);
  return {
    title: undo ? 'Undo the last restore?' : 'Restore this backup?',
    heads: empty ? heads.slice(0, 1) : heads,
    rows: rows.filter((row) => row.length).map((row) => (empty ? row.slice(0, 2) : row)),
    warning: newer ? `The track on this device is newer than the file. It goes on until ${formatMinute(held.last!)} UTC.` : '',
    then: undo
      ? 'What was here before takes the place of what is here now. You can undo this too.'
      : empty ? 'There is nothing on this device yet.' : 'All of this takes the place of what is on this device. You can undo it for a week.',
    button: undo ? 'Undo it' : 'Restore',
  };
}

const RESTARTED: Record<Restarted, string> = {
  restored: 'Restored. Everything in the file is on this device now.',
  undone: 'Undone. Everything is as it was before.',
};

/** Saves everything about the ships to a file, and brings it back, here or on another device. */
export class BackupSheet {
  private readonly sheet: HTMLElement;
  private readonly question: HTMLElement;
  private held: Held | null = null;
  /** What the owner looks at before they restore it. */
  private found: { file: Found; page: Page; undo: boolean } | null = null;
  /** The sheet to which the question leads back. */
  private from = 'backup';

  constructor(
    private readonly sheets: Sheets,
    private readonly source: BackupSource,
    private readonly room: BackupRoom,
  ) {
    this.sheet = sheets.add('backup', 'Backup', SHEET);
    this.question = sheets.add('restore', 'Restore a backup', RESTORE, false, () => sheets.show(this.from));
    const on = (sheet: HTMLElement, name: string, act: (button: HTMLButtonElement) => Promise<void>): void => {
      const button = sheet.querySelector<HTMLButtonElement>(`[data-do=${name}]`)!;
      button.addEventListener('click', async () => {
        // One tap is enough, also while Android's own window is open.
        button.disabled = true;
        await act(button).finally(() => (button.disabled = false));
      });
    };
    on(this.sheet, 'saveBackup', (button) => this.save(button));
    on(this.sheet, 'openBackup', () => this.pick());
    on(this.sheet, 'undoRestore', () => this.ask(() => source.reopen(), true));
    on(this.question, 'restoreBackup', (button) => (this.found ? this.restore(button) : this.pick(this.from)));
  }

  /** Words for the ship's card, when it is time for a backup. */
  get due(): string | null {
    return this.held && backupDue(this.held, this.room.settings, this.room.now());
  }

  /** Looks what there is to save. */
  async look(): Promise<void> {
    this.held = await this.source.held().catch(() => null);
  }

  async open(why?: Restarted): Promise<void> {
    await this.look();
    this.write(why && RESTARTED[why]);
    this.sheets.show('backup');
  }

  /** Lets the owner choose a file. @param from the sheet that is open */
  async pick(from = 'backup'): Promise<void> {
    this.from = from;
    const button = this.sheet.querySelector('[data-do=openBackup]')!;
    button.textContent = 'Reading';
    await this.ask(() => this.source.open(), false);
    this.write();
  }

  private write(restarted = '', trouble = ''): void {
    const { backedUp } = this.room.settings;
    const put = (selector: string, text: string): void => void (this.sheet.querySelector(selector)!.textContent = text);
    put('.restarted', restarted);
    put('.latest', backedUp === null ? 'There is no backup of this device yet.' : `Last backup: ${formatMinute(backedUp)} UTC.`);
    put('[data-do=saveBackup]', 'Save a backup');
    put('.trouble', trouble);
    put('[data-do=openBackup]', 'Open a backup file');
    this.sheet.querySelector<HTMLElement>('[data-do=undoRestore]')!.hidden = !this.held?.replaced;
  }

  private async save(button: HTMLButtonElement): Promise<void> {
    try {
      if (!(await this.source.choose())) return;
      button.textContent = 'Saving';
      const made = this.room.now();
      await this.source.write(pack(this.room.settings, await this.room.log()));
      this.room.choose({ backedUp: made, backupLater: 0 });
      this.write();
    } catch {
      this.write('', 'The backup could not be saved there. Try another place.');
    }
  }

  /** Shows what is in a file, beside what is here. */
  private async ask(open: () => Promise<Found | null>, undo: boolean): Promise<void> {
    if (undo) this.from = 'backup';
    try {
      const file = await open();
      if (!file) return;
      const page = unpack(file.page);
      if (!page) return this.refuse('broken');
      const [log] = await Promise.all([this.room.log(), this.look()]);
      this.found = { file, page, undo };
      const { title, heads, rows, warning, then, button } = restoreText(file, page, this.held ?? { rows: 0, first: null, last: null }, { settings: this.room.settings, log }, undo);
      this.fill(title, warning, then, button);
      const cell = (tag: string, text: string): HTMLElement => Object.assign(document.createElement(tag), { textContent: text });
      const row = (tags: string, texts: string[]): HTMLElement => {
        const tr = document.createElement('tr');
        tr.append(...texts.map((text, i) => cell(i ? tags : 'th', text)));
        return tr;
      };
      this.question.querySelector('thead')!.append(row('th', ['', ...heads]));
      this.question.querySelector('tbody')!.append(...rows.map((texts) => row('td', texts)));
      this.sheets.show('restore');
    } catch (error) {
      this.refuse(faultOf(error));
    }
  }

  private refuse(fault: Fault): void {
    this.found = null;
    this.fill('This file cannot be used', '', `${FAULTS[fault]} Nothing has changed on this device.`, 'Choose another file');
    this.sheets.show('restore');
  }

  private fill(title: string, warning: string, then: string, button: string): void {
    const put = (selector: string, text: string): void => void (this.question.querySelector(selector)!.textContent = text);
    put('h2', title);
    put('thead', '');
    put('tbody', '');
    put('.newer', warning);
    put('.then', then);
    put('[data-do=restoreBackup]', button);
  }

  private async restore(button: HTMLButtonElement): Promise<void> {
    const { file, page, undo } = this.found!;
    const { settings } = this.room;
    button.textContent = 'Restoring';
    try {
      await this.source.restore(pack(settings, await this.room.log()));
    } catch {
      return this.refuse('lost');
    }
    this.room.restart(restored(page.settings, settings, undo ? (page.settings.backedUp ?? null) : file.made), page.log, undo ? 'undone' : 'restored');
  }

  /** The owner does not want to be reminded this week. */
  later(): void {
    this.room.choose({ backupLater: this.room.now() + WEEK });
  }
}
