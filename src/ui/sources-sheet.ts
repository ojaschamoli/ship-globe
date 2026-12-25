import type { Net } from '../native/device';
import type { Runs } from '../weather/catalogue';
import { MODELS, type ModelId } from '../weather/sources';
import { copyText } from './copy';
import { fillChecks, type Check } from './phone-check';
import type { Sheets } from './sheets';
import { formatMoment } from './timeline';

/** What the device gets through to. */
export interface Reach {
  net: Net;
  /** Whether the weather server answered. Null while nobody knows. */
  weather: boolean | null;
  runs: Runs;
}

/** An answer that takes longer than this is no answer, in milliseconds. */
const PATIENCE = 10_000;

const BY: Record<Net['by'], string> = { wifi: 'Works, over WiFi', sim: 'Works, over the SIM card', other: 'Works', none: 'Works' };
const WITHOUT: Record<Net['by'], string> = {
  wifi: 'This WiFi has no internet right now, or wants you to log in first',
  sim: 'The SIM card has no internet right now',
  other: 'No internet right now',
  none: 'Not connected',
};

/** What works, and how new each forecast is. */
export function connections({ net: { by, internet }, weather, runs }: Reach): Check[] {
  const newest = new Map<string, number>();
  for (const [id, { full }] of Object.entries(MODELS)) newest.set(full, Math.min(newest.get(full) ?? Infinity, runs[id as ModelId]?.[0]?.at ?? 0));
  return [
    // Android's own test may be blocked where the weather is not.
    { label: 'Internet', ...(internet || weather ? { text: BY[by] } : { text: WITHOUT[by], bad: true }) },
    {
      label: 'Weather',
      ...(weather === null
        ? { text: 'Asking Open-Meteo' }
        : weather
          ? { text: 'Open-Meteo answers' }
          : { text: internet ? "Open-Meteo does not answer. The ship's WiFi may block it." : 'Open-Meteo cannot be reached', bad: true }),
    },
    ...[...newest].map(([label, at]) => ({ label, text: at ? `${formatMoment(at).slice(4)} UTC` : 'Not seen yet' })),
  ];
}

/** Everything that helps to find a fault. It never holds the position, the course or the ship's name. */
export const problemReport = (device: string, reach: Reach, errors: readonly string[]): string =>
  [device, ...connections(reach).map(({ label, text }) => `${label}: ${text}`), errors.length ? 'Errors:' : 'Errors: none', ...errors].join('\n');

/** The sheet that shows which services this WiFi lets through. */
export class SourcesSheet {
  private readonly sheet: HTMLElement;
  private readonly lists: HTMLElement[];
  private net: Net = { by: 'none', internet: false };
  private weather: boolean | null = null;

  /**
   * @param ask.weather looks for new forecasts, and tells whether the server answered
   * @param ask.report what is known about the device and about errors
   */
  constructor(
    private readonly sheets: Sheets,
    private readonly ask: { net: () => Promise<Net>; weather: () => Promise<boolean>; runs: () => Runs; device: () => Promise<string>; errors: () => readonly string[] },
  ) {
    this.sheet = sheets.add('sources', 'Data sources', `<h2>Data sources</h2>
      <p>The planet, the coasts, all ports and the stars are on this device. Only the weather comes from the internet.</p>
      <dl class="checks"></dl>
      <p class="blocked" hidden>Ask whoever looks after the WiFi to allow <b>openmeteo.s3.amazonaws.com</b>. Until then the saved forecast is shown.</p>
      <button class="wide" data-do="again"></button>
      <h2>Newest forecasts</h2><dl class="checks dates"></dl>
      <button class="wide quiet" data-do="copy">Copy a problem report</button><p>All of this, the device check and the last errors. Without the position and the name of the ship.</p>
      <button class="wide quiet" data-do="closeSheets">Close</button>`);
    this.lists = [...this.sheet.querySelectorAll<HTMLElement>('.checks')];
    this.sheet.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-do]');
      if (button?.dataset.do === 'again') void this.check();
      if (button?.dataset.do === 'copy') void this.copy(button);
    });
  }

  open(): void {
    this.sheet.querySelector('[data-do=copy]')!.textContent = 'Copy a problem report';
    this.sheets.show('sources');
    void this.check();
  }

  private async check(): Promise<void> {
    this.weather = null;
    this.write();
    const late = setTimeout(() => this.answered(false), PATIENCE);
    const answer = this.ask.weather().catch(() => false);
    this.net = await this.ask.net();
    this.write();
    this.answered(await answer);
    clearTimeout(late);
  }

  private answered(yes: boolean): void {
    this.weather = yes;
    this.write();
  }

  private write(): void {
    const all = connections(this.reach);
    fillChecks(this.lists[0], all.slice(0, 2));
    fillChecks(this.lists[1], all.slice(2));
    this.sheet.querySelector<HTMLElement>('.blocked')!.hidden = this.weather !== false || !this.net.internet;
    const again = this.sheet.querySelector<HTMLButtonElement>('[data-do=again]')!;
    again.textContent = this.weather === null ? 'Checking' : 'Check again';
    again.disabled = this.weather === null;
  }

  private get reach(): Reach {
    return { net: this.net, weather: this.weather, runs: this.ask.runs() };
  }

  private async copy(button: HTMLElement): Promise<void> {
    const copied = await copyText(problemReport(await this.ask.device(), this.reach, this.ask.errors()));
    button.textContent = copied ? 'Copied' : 'This browser does not allow copying';
  }
}
