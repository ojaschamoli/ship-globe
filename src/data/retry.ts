const LONGEST_PAUSE = 8000;
const wait = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms));

export interface Retry {
  /** Hears after every try whether it failed. */
  tell?: (failing: boolean) => void;
  /** Ends the trying when nobody needs the result any more. */
  signal?: AbortSignal;
  pause?: (ms: number) => Promise<void>;
}

/** Tries until it works: at sea a lost connection comes back. */
export async function keepTrying<T>(make: () => Promise<T>, { tell, signal, pause = wait }: Retry = {}): Promise<T> {
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        return await make();
      } catch {
        signal?.throwIfAborted();
        tell?.(true);
        await pause(Math.min(LONGEST_PAUSE, 800 * 2 ** attempt));
        signal?.throwIfAborted();
      }
    }
  } finally {
    // It is here, or nobody waits for it any more.
    tell?.(false);
  }
}

/** Many downloads at once: they are failing for as long as one of them is. */
export class Downloads {
  private readonly failing = new Set<object>();

  constructor(private readonly tell: (failing: boolean) => void) {}

  /** For one of them, to say how it goes. */
  one(): (failing: boolean) => void {
    const me = {};
    return (failing) => {
      if (failing) this.failing.add(me);
      else this.failing.delete(me);
      this.tell(this.failing.size > 0);
    };
  }
}
