import type { DeviceSource } from '../native/device';
import type { PositionSource } from '../native/position';
import type { ShipWatch } from '../ship/watch';
import type { Sheets } from './sheets';
import { duration } from './ship-text';

const OFF = `
<h2>Record the voyage</h2>
<p>Saves one position every 5 minutes, also with the screen off. The map then shows the way your ship has come.</p>
<p>Android asks about two things:</p>
<ul>
  <li><b>Notifications.</b> A silent one shows that the recorder is running.</li>
  <li><b>Battery.</b> Without this, Android may stop the recorder.</li>
</ul>
<button class="wide" data-do="start">Start recording</button>`;

const NO_GPS = `
<h2>Record the voyage</h2>
<p>This device has no GPS, so it cannot see the way of your ship.</p>
<p>You can type a position from a display on the ship. The app then moves the ship on by its course and speed.</p>
<button class="wide" data-do="type">Type position</button>
<button class="wide quiet" data-do="closeSheets">Close</button>`;

const ON = `
<h2>The recorder is on</h2>
<p>It saves one position every 5 minutes, also with the screen off.</p>
<p class="cabin"></p>
<p class="warn limits" hidden>Android may stop it to save the battery.</p>
<button class="wide limits" data-do="unrestrict" hidden>Let it always run</button>
<button class="wide quiet" data-do="stop">Stop recording</button>`;

const PAUSED = `
<h2>Recording is paused</h2>
<p>You're ashore, and the recorder only saves the way of your ship. It goes on when you're back on board.</p>
<p class="cabin"></p>
<p class="warn limits" hidden>Android may stop it to save the battery.</p>
<button class="wide limits" data-do="unrestrict" hidden>Let it always run</button>
<button class="wide quiet" data-do="stop">Stop recording</button>`;

/** Turns the recorder on and off, and says how often GPS worked. */
export class RecorderSheet {
  private readonly sheet: HTMLElement;

  constructor(
    private readonly sheets: Sheets,
    private readonly position: PositionSource,
    private readonly device: DeviceSource,
    private readonly watch: ShipWatch,
  ) {
    this.sheet = sheets.add('recorder', 'Record the voyage', '');
    this.sheet.addEventListener('click', (event) => {
      const action = (event.target as HTMLElement).closest<HTMLElement>('[data-do]')?.dataset.do;
      if (action === 'start') void this.start();
      if (action === 'stop') void position.record(false);
      if (action === 'unrestrict') void device.unrestrict();
      if (action) sheets.close();
    });
  }

  async open(): Promise<void> {
    const { recording, mode, gps } = this.watch.status;
    this.sheet.innerHTML = recording ? (mode === 'ashore' ? PAUSED : ON) : gps === 'missing' ? NO_GPS : OFF;
    if (recording) {
      const [{ tries, found, longestGapMin }, { unrestricted }] = await Promise.all([this.position.cabin(), this.device.facts()]);
      if (tries) this.sheet.querySelector('.cabin')!.textContent = `In the last 7 days GPS worked in ${found} of ${tries} tries. The longest time without it was ${duration(longestGapMin * 60_000)}.`;
      for (const part of this.sheet.querySelectorAll<HTMLElement>('.limits')) part.hidden = unrestricted;
    }
    this.sheets.show('recorder');
  }

  private async start(): Promise<void> {
    if (this.watch.status.gps === 'denied') await this.position.allow();
    await this.position.record(true);
  }
}
