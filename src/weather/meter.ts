import type { Vault } from './vault';

/** Where the store keeps what a month has cost. */
export const monthNote = (now: number): string => `used ${new Date(now).toISOString().slice(0, 7)}`;

/**
 * Adds up what the weather costs in this month.
 * @param every writes no more often than this, in ms
 * @returns to be told the bytes of every request
 */
export function meter(vault: Vault, now: () => number, every = 3000): (bytes: number) => void {
  let unwritten = 0;
  return (bytes) => {
    if (!unwritten) {
      setTimeout(() => {
        void vault.addUp(monthNote(now()), unwritten);
        unwritten = 0;
      }, every);
    }
    unwritten += bytes;
  };
}
