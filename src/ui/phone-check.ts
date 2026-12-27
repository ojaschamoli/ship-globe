import { onTurning, type DeviceSource, type Facts } from '../native/device';
import type { Cabin, PositionSource, Status } from '../native/position';
import type { ClosedRun, SaverSource } from '../native/saver';
import type { ShipWatch } from '../ship/watch';
import type { Keeper } from '../weather/keeper';
import { copyText } from './copy';
import { closedText } from './saved-sheet';
import type { Sheets } from './sheets';
import { duration } from './ship-text';
import { formatMoment } from './timeline';

/** Everything the check looks at. */
export interface Findings {
  facts: Facts;
  status: Status;
  cabin: Cabin;
  /** The saved forecast lasts until then. 0 when there is none. */
  savedUntil: number;
  /** The last time the app saved while it was closed. */
  closed: ClosedRun | null;
  /** The fastest turn seen, in degrees a second. */
  turning: number;
  /** Report of the smoothness test, empty before the first. */
  smoothness: string;
  screen: string;
  /** Milliseconds from the start until the planet was there. */
  started: number;
  version: string;
}

export interface Check {
  label: string;
  text: string;
  bad?: true;
}

/** Slower than this, a hand is only holding the device. */
const TURNING = 10;

function gps({ gps, satellites: { seen, used } }: Status): Omit<Check, 'label'> {
  if (gps === 'missing') return { text: 'This device has none', bad: true };
  if (gps === 'denied') return { text: 'This app may not use it yet', bad: true };
  if (gps === 'off') return { text: 'Switched off in Android', bad: true };
  return { text: `${gps === 'ok' ? 'Works' : 'Searching'}, with ${used} of ${seen} satellites` };
}

function gyroscope(there: boolean, turning: number): Omit<Check, 'label'> {
  if (!there) return { text: 'This device has none. The Sky page needs it.', bad: true };
  return { text: turning < TURNING ? 'Found. Turn the device to test it.' : `Works, turning ${Math.round(turning)}° a second` };
}

export function checkDevice({ facts, status, cabin, savedUntil, closed, turning, smoothness, screen, started }: Findings): Check[] {
  const { firstFixMs } = status.satellites;
  return [
    { label: 'GPS', ...gps(status) },
    { label: 'First position', text: firstFixMs === null ? 'Not yet' : `After ${firstFixMs < 120_000 ? `${Math.round(firstFixMs / 1000)} s` : duration(firstFixMs)}` },
    { label: 'GPS while recording', text: cabin.tries ? `${cabin.found} of ${cabin.tries} tries, longest gap ${duration(cabin.longestGapMin * 60_000)}` : 'Nothing recorded yet' },
    { label: 'Recorder', ...(facts.unrestricted ? { text: 'May always run' } : { text: 'Android may stop it to save the battery', bad: true }) },
    { label: 'Saved forecast', text: savedUntil ? `Until ${formatMoment(savedUntil)} UTC` : 'None yet' },
    { label: 'Saving while closed', ...closedText(closed) },
    { label: 'Gyroscope', ...gyroscope(facts.gyroscope, turning) },
    { label: 'Camera', ...(facts.camera ? { text: facts.lens ? `Found, ${Math.round(facts.lens)}° wide` : 'Found, but not how wide it sees' } : { text: 'This device has none', bad: true }) },
    { label: 'Start', text: `The planet was there after ${(started / 1000).toFixed(1)} s` },
    { label: 'Smoothness', text: smoothness || 'Not tested yet' },
    { label: 'Screen', text: screen },
    { label: 'Device', text: `${facts.model}, Android ${facts.android}, ${facts.memoryGb} GB of memory` },
    { label: 'Web engine', text: facts.webView },
  ];
}

/** The text to copy. It never holds the position, the course or the ship's name. */
export const report = (all: Findings): string => [`Ship Globe ${all.version}`, ...checkDevice(all).map(({ label, text }) => `${label}: ${text}`)].join('\n');

export function fillChecks(list: HTMLElement, checks: Check[]): void {
  list.replaceChildren(
    ...checks.flatMap(({ label, text, bad }) => {
      const [term, value] = [document.createElement('dt'), document.createElement('dd')];
      term.textContent = label;
      value.textContent = text;
      value.classList.toggle('warn', !!bad);
      return [term, value];
    }),
  );
}

/** The sheet that shows what this device can do, and lets the owner copy it. */
export class PhoneCheck {
  private readonly sheet: HTMLElement;
  private readonly list: HTMLElement;
  private all: Findings | null = null;
  private written = '';
  private stop = (): void => {};

  /** @param test runs the smoothness test and gives its report */
  constructor(
    private readonly sheets: Sheets,
    private readonly device: DeviceSource,
    private readonly position: PositionSource,
    private readonly saver: SaverSource,
    private readonly keeper: Keeper,
    private readonly watch: ShipWatch,
    private readonly version: Promise<string>,
    private readonly test: () => Promise<string>,
    private readonly started: () => number,
  ) {
    this.sheet = sheets.add('check', 'Device check', `<h2>Device check</h2><dl class="checks"></dl>
      <button class="wide" data-do="unrestrict" hidden>Let the recorder always run</button>
      <button class="wide" data-do="test">Test the smoothness</button><p>The map and your ship move by themselves for 25 seconds.</p>
      <button class="wide" data-do="closed">Test saving with the app closed</button><p>With WiFi on, close the app for two minutes, then look here again.</p>
      <button class="wide quiet" data-do="copy">Copy all of this</button><p>Without the position and the name of the ship.</p>
      <button class="wide quiet" data-do="closeSheets">Close</button>`);
    this.list = this.sheet.querySelector<HTMLElement>('.checks')!;
    this.sheet.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-do]');
      if (button?.dataset.do === 'test') void this.runTest();
      if (button?.dataset.do === 'copy') void this.copy(button);
      if (button?.dataset.do === 'unrestrict') void device.unrestrict();
      if (button?.dataset.do === 'closed') void saver.test().then(() => (button.textContent = 'Now close the app'));
    });
  }

  private async findings(): Promise<Findings> {
    const [facts, cabin, closed, version] = await Promise.all([this.device.facts(), this.position.cabin(), this.saver.last(), this.version]);
    return { facts, cabin, closed, version, started: this.started(), savedUntil: this.keeper.saved?.until ?? 0, status: this.watch.status, turning: 0, smoothness: this.all?.smoothness ?? '', screen: `${innerWidth} by ${innerHeight}, ${devicePixelRatio.toFixed(2)} pixels to a point` };
  }

  /** The same as a text, without opening the sheet. */
  report = async (): Promise<string> => report(await this.findings());

  async open(): Promise<void> {
    this.all = await this.findings();
    this.sheets.show('check');
    this.write();
    this.stop();
    const quiet = onTurning((speed) => (this.all!.turning = Math.max(this.all!.turning, speed)));
    const timer = setInterval(() => void this.look(), 1000);
    this.stop = () => {
      quiet();
      clearInterval(timer);
      this.stop = () => {};
    };
  }

  private async look(): Promise<void> {
    if (this.sheet.hidden) return this.stop();
    // The owner may just have answered Android's question about the battery.
    if (!this.all!.facts.unrestricted) this.all!.facts = await this.device.facts();
    this.all!.closed = await this.saver.last();
    this.all!.savedUntil = this.keeper.saved?.until ?? 0;
    this.all!.status = this.watch.status;
    this.write();
  }

  private write(): void {
    const checks = checkDevice(this.all!);
    const text = JSON.stringify(checks);
    if (text === this.written) return;
    this.written = text;
    fillChecks(this.list, checks);
    this.sheet.querySelector<HTMLElement>('[data-do=unrestrict]')!.hidden = this.all!.facts.unrestricted;
  }

  private async runTest(): Promise<void> {
    this.sheets.close();
    document.body.classList.add('testing');
    const smoothness = await this.test().finally(() => document.body.classList.remove('testing'));
    this.all = { ...this.all!, smoothness };
    await this.open();
  }

  private async copy(button: HTMLElement): Promise<void> {
    button.textContent = (await copyText(report(this.all!))) ? 'Copied' : 'Hold the text above to copy it';
  }
}
