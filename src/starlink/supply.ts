import { formatDay } from '../ui/timeline';
import type { Vault } from '../weather/vault';
import { readList } from './list';

/** New satellites have numbers of six digits, which only the newer formats can hold. */
export const LIST = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=csv';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** One list a day is enough for the owner, and all that CelesTrak likes to give. */
const EVERY = 20 * HOUR;
/** CelesTrak shuts out whoever goes on asking after it has said no. */
const REFUSED = 12 * HOUR;
const BROKEN = 0.5 * HOUR;
/** Orbits change a little every day. After so long, the times are only about right. */
const GOOD_FOR = 5 * DAY;

/** The list as it came, and when. */
export interface SavedList {
  at: number;
  text: string;
}

/** Why there is no new list. */
export type Trouble = 'no wifi' | 'refused' | 'unreachable';

/** Gets something from the internet. Throws without a connection. */
export type Get = (url: string) => Promise<{ status: number; text: string }>;

/** The last time that there was no list, and when to ask again. */
interface Rest {
  until: number;
  trouble: Trouble;
}

/** Keeps the list of satellites on the device, and gets a new one every day. */
export class Supply {
  list: SavedList | null = null;
  trouble: Trouble | null = null;
  private asking: Promise<boolean> | null = null;

  /**
   * @param wifi whether the internet costs nothing now
   * @param now the right time
   */
  constructor(
    private readonly vault: Pick<Vault, 'note' | 'setNote'>,
    private readonly get: Get,
    private readonly wifi: () => Promise<boolean>,
    private readonly now: () => number = Date.now,
  ) {}

  /** Takes the list that the device has. */
  async read(): Promise<void> {
    const kept = await this.vault.note<SavedList>('satellites');
    if (kept && kept.at > (this.list?.at ?? 0)) this.list = kept;
  }

  /**
   * Gets a new list if it is time for one. True when there is one.
   * @param wanted by the owner, who may have mended the connection
   */
  look(wanted = false): Promise<boolean> {
    return (this.asking ??= this.ask(wanted).finally(() => (this.asking = null)));
  }

  private async ask(wanted: boolean): Promise<boolean> {
    const now = this.now();
    const due = (): boolean => !this.list || now - this.list.at >= EVERY;
    // The hidden page may have got one meanwhile.
    if (due()) await this.read();
    if (!due()) {
      this.trouble = null;
      return false;
    }
    const rest = await this.vault.note<Rest>('satellites wait');
    const early = wanted && rest?.trouble === 'unreachable';
    if (rest && !early && now < rest.until && now >= rest.until - REFUSED) return this.fail(rest.trouble);
    if (!(await this.wifi())) return this.fail('no wifi');
    let answer: Awaited<ReturnType<Get>>;
    try {
      answer = await this.get(LIST);
    } catch {
      return this.fail('unreachable', now + BROKEN);
    }
    if (answer.status !== 200 || !this.whole(answer.text)) return this.fail('refused', now + REFUSED);
    this.list = { at: now, text: answer.text };
    this.trouble = null;
    await this.vault.setNote('satellites', this.list);
    return true;
  }

  /** Neither a page that wants a login, nor the first half of a list. */
  private whole(text: string): boolean {
    try {
      return readList(text).length > (this.list ? readList(this.list.text).length / 2 : 0);
    } catch {
      return false;
    }
  }

  private async fail(trouble: Trouble, until?: number): Promise<false> {
    this.trouble = trouble;
    if (until) await this.vault.setNote('satellites wait', { until, trouble } satisfies Rest);
    return false;
  }
}

/** How old the list is, in words. */
export function listAge(at: number, now: number): { text: string; approximate: boolean } {
  const days = Math.floor(now / DAY) - Math.floor(at / DAY);
  const approximate = now - at > GOOD_FOR;
  const day = days <= 0 ? 'today' : days === 1 ? 'yesterday' : formatDay(at).slice(0, -5);
  return { text: `Satellite list from ${day}${approximate ? `, ${days} days old` : ''}`, approximate };
}
