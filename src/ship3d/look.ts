/** The colours to choose from. Under the waterline every hull is red. */
export const HULL_PAINTS = { navy: '#1d2f45', black: '#1b1d1f', red: '#84261f', green: '#1d4a3b', grey: '#6d777c', blue: '#1c5288' } as const;
export type HullPaint = keyof typeof HULL_PAINTS;

/** Metres. */
export interface ShipSize {
  length: number;
  beam: number;
}

/** The most common tanker, until the owner tells the size of theirs. */
export const USUAL_SIZE: ShipSize = { length: 183, beam: 32 };
export const USUAL_PAINT: HullPaint = 'navy';

/** The owner's ship. */
export interface ShipLook extends ShipSize {
  paint: HullPaint;
  /** Stands on the bow and the stern. Empty for none. */
  name: string;
}
