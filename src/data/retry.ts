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
  for (let attempt = 0; ; attempt++) {
    try {
      const made = await make();
      tell?.(false);
      return made;
    } catch {
      signal?.throwIfAborted();
      tell?.(true);
      await pause(Math.min(LONGEST_PAUSE, 800 * 2 ** attempt));
      signal?.throwIfAborted();
    }
  }
}
