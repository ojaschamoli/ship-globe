const LONGEST_PAUSE = 8000;
const wait = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms));

/**
 * Tries until it works: at sea a lost connection comes back.
 * @param tell hears after every try whether it failed
 */
export async function keepTrying<T>(make: () => Promise<T>, tell: (failing: boolean) => void = () => {}, pause: (ms: number) => Promise<void> = wait): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const made = await make();
      tell(false);
      return made;
    } catch {
      tell(true);
      await pause(Math.min(LONGEST_PAUSE, 800 * 2 ** attempt));
    }
  }
}
