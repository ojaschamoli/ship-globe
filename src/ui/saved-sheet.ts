import type { ClosedRun, SaverSource, Saving } from '../native/saver';
import type { Keeper } from '../weather/keeper';
import type { Sheets } from './sheets';
import { formatMinute, formatMoment } from './timeline';

const HOUR = 3_600_000;

const megabytes = (bytes: number): string => (bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

const TROUBLE: Record<NonNullable<Keeper['trouble']>, string> = {
  'no wifi': "Connect to WiFi first. A phone's hotspot does not count, because it uses a SIM card. Nor does a WiFi that is marked as metered.",
  'no position': 'The app needs the position of your ship first. Type it, or go where GPS works.',
  'cut off': 'The connection was lost. The next try goes on from there.',
};

/** Everything the sheet and the menu say about the saved forecast. */
export function savedText({ saved, used, share, trouble }: Pick<Keeper, 'saved' | 'used' | 'share' | 'trouble'>) {
  const saving = share === null ? '' : `Saving, ${Math.floor(share * 100)}%`;
  let text = 'Nothing is saved yet.';
  if (saved) {
    const { until, restUntil } = saved;
    const lasts = `Wind, waves, swell, rain and pressure last until ${formatMoment(until)}`;
    text = `Saved ${formatMinute(saved.at)} UTC. `;
    if (!restUntil) text += `${lasts}. The other layers are not saved.`;
    else if (restUntil < until - 12 * HOUR) text += `${lasts}, the other layers until ${formatMoment(restUntil)}.`;
    else text += `It lasts until ${formatMoment(until)}.`;
  }
  return {
    saved: text,
    short: saving || (saved ? `until ${formatMoment(saved.until).split(',')[0]}` : 'None yet'),
    button: saving || 'Save now',
    busy: share !== null,
    trouble: trouble ? TROUBLE[trouble] : '',
    month: `Used this month: ${megabytes(used)}, for saving and for what you looked at.`,
  };
}

const WHY: Record<string, string> = {
  'no position': 'the ship had no position',
  'cut off': 'the connection was lost',
  'too slow': 'it was not done after 9 minutes',
  stopped: 'Android stopped it',
};

/** Whether Android lets the app save while it is closed. */
export function closedText(last: ClosedRun | null): { text: string; bad?: true } {
  if (!last) return { text: 'Not tried yet' };
  const at = formatMinute(last.at);
  if (last.trouble === 'running') return { text: `Saving since ${at}` };
  if (last.trouble) return { text: `Failed ${at}: ${WHY[last.trouble] ?? last.trouble}`, bad: true };
  return { text: `Worked ${at}. ${last.bytes ? `${megabytes(last.bytes)} in ${last.seconds} s` : 'The last save was still good'}` };
}

const choice = (value: Saving, label: string, about: string): string => `<label><input type="radio" name="saving" value="${value}" /><b>${label}</b><span>${about}</span></label>`;

const SHEET = `
<h2>Saved forecast</h2>
<p>The weather around your ship, for times without internet.</p>
<p class="saved"></p>
<button class="wide" data-do="save"></button>
<p>About 25 MB. Over WiFi only, never over a SIM card.</p>
<p class="trouble warn" role="status"></p>
<h2 id="by-itself">Save by itself</h2>
<div class="choices" role="radiogroup" aria-labelledby="by-itself">
  ${choice('normal', 'Normal', '7 days, saved twice a day. Up to 1.5&nbsp;GB a month.')}
  ${choice('low', 'Low', '5 days, a smaller area and fewer layers. Up to 0.6&nbsp;GB a month.')}
  ${choice('asked', 'Only when I press Save', 'Nothing is saved by itself.')}
</div>
<p class="month"></p>
<p class="closed" hidden></p>
<button class="wide quiet" data-do="closeSheets">Close</button>`;

/** Shows what is saved for times without internet, and lets the owner choose how much. */
export class SavedSheet {
  private readonly sheet: HTMLElement;
  private timer = 0;

  /** @param saving what is chosen now */
  constructor(
    private readonly sheets: Sheets,
    private readonly keeper: Keeper,
    private readonly saver: SaverSource,
    private readonly saving: () => Saving,
    choose: (saving: Saving) => void,
  ) {
    this.sheet = sheets.add('saved', 'Saved forecast', SHEET);
    this.sheet.addEventListener('change', (event) => choose((event.target as HTMLInputElement).value as Saving));
    this.sheet.addEventListener('click', (event) => {
      if (!(event.target as HTMLElement).closest('[data-do=save]')) return;
      void keeper.save();
      this.write();
    });
  }

  async open(): Promise<void> {
    const [last] = await Promise.all([this.saver.last(), this.keeper.read()]);
    this.sheet.querySelector<HTMLInputElement>(`[value=${this.saving()}]`)!.checked = true;
    const { text, bad } = closedText(last);
    const closed = this.sheet.querySelector<HTMLElement>('.closed')!;
    closed.hidden = !last;
    closed.textContent = `With the app closed: ${text}.`;
    closed.classList.toggle('warn', !!bad);
    this.write();
    this.sheets.show('saved');
    clearInterval(this.timer);
    // The scheduled job may save while the owner looks.
    this.timer = window.setInterval(() => (this.sheet.hidden ? clearInterval(this.timer) : void this.keeper.read().then(() => this.write())), 1000);
  }

  private write(): void {
    const { saved, button, busy, trouble, month } = savedText(this.keeper);
    const put = (selector: string, text: string): void => {
      const element = this.sheet.querySelector(selector)!;
      if (element.textContent !== text) element.textContent = text;
    };
    put('.saved', saved);
    put('.trouble', trouble);
    put('.month', month);
    put('[data-do=save]', button);
    const save = this.sheet.querySelector<HTMLButtonElement>('[data-do=save]')!;
    save.disabled = busy;
    save.style.setProperty('--share', `${(this.keeper.share ?? 1) * 100}%`);
  }
}
