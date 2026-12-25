import type { Saving } from '../native/saver';
import type { LiveWeather } from './live';
import { monthNote } from './meter';
import type { Sailing } from './plan';
import { isDue, type Order } from './save';
import type { Saved } from './source';
import type { Vault } from './vault';

/** Keeps a forecast on the device for times without internet: by itself, or when the owner asks. */
export class Keeper {
  /** What is on the device. */
  saved: Saved | undefined;
  /** Bytes that the weather has cost this month. */
  used = 0;
  /** How much of a save is done, from 0 to 1. Null while none is running. */
  share: number | null = null;
  /** Why the last try came to nothing. */
  trouble: 'no wifi' | 'no position' | 'cut off' | null = null;

  /** @param wifi true on a WiFi that does not lead to a SIM card */
  constructor(
    private readonly weather: Pick<LiveWeather, 'save'>,
    private readonly vault: Vault,
    private readonly wifi: () => Promise<boolean>,
    private readonly about: { saving: () => Saving; ship: () => Sailing | null; now: () => number },
  ) {}

  /** What was saved may have changed while the app was closed. */
  async read(): Promise<void> {
    [this.saved, this.used] = await Promise.all([this.vault.note<Saved>('saved'), this.vault.note<number>(monthNote(this.about.now())).then((bytes) => bytes ?? 0)]);
  }

  /** Saves by itself when that is due. */
  async look(): Promise<void> {
    await this.read();
    const [level, ship] = [this.about.saving(), this.about.ship()];
    if (level === 'asked' || !ship || !isDue(this.saved, ship, this.about.now()) || !(await this.wifi())) return;
    await this.run({ ship, level });
  }

  /** The owner has pressed Save now. */
  async save(): Promise<void> {
    const [saving, ship] = [this.about.saving(), this.about.ship()];
    if (this.share !== null) return;
    this.trouble = !ship ? 'no position' : (await this.wifi()) ? null : 'no wifi';
    if (ship && !this.trouble) await this.run({ ship, level: saving === 'asked' ? 'normal' : saving, again: true });
  }

  private async run(order: Order): Promise<void> {
    if (this.share !== null) return;
    this.share = 0;
    this.trouble = null;
    try {
      const saved = await this.weather.save(order, { tell: (share) => (this.share = share) });
      if (saved && !saved.complete) this.trouble = 'cut off';
    } catch {
      this.trouble = 'cut off';
    }
    this.share = null;
    await this.read();
  }
}
