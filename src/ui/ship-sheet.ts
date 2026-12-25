import type { Settings } from '../settings';
import { HULL_PAINTS, type HullPaint } from '../ship3d/look';
import type { Sheets } from './sheets';

/** What the owner typed and chose, as text. */
export interface ShipFields {
  ship: string;
  length: string;
  beam: string;
  paint: HullPaint;
  cargo: 'laden' | 'empty';
}

type Look = Pick<Settings, 'ship' | 'size' | 'paint' | 'laden'>;

/** Some keyboards only offer a comma. */
const number = (text: string): number => (text.trim() ? Number(text.trim().replace(',', '.')) : NaN);

/** Reads the look of the ship, or says what is wrong with it. */
export function parseShip({ ship, length: long, beam: wide, paint, cargo }: ShipFields): Look | string {
  const [length, beam] = [number(long), number(wide)];
  if (!(length >= 60 && length <= 400)) return 'Length is between 60 and 400 metres';
  if (!(beam >= 9 && beam <= 70)) return 'Beam is between 9 and 70 metres';
  if (length < 4 * beam || length > 9 * beam) return 'A tanker is 4 to 9 times as long as it is wide';
  return { ship: ship.trim(), size: { length, beam }, paint, laden: cargo === 'laden' };
}

const NAMES: Record<HullPaint, string> = { navy: 'Navy', black: 'Black', red: 'Red', green: 'Green', grey: 'Grey', blue: 'Blue' };
const swatch = (paint: HullPaint): string => `<label><input type="radio" name="paint" value="${paint}" /><i style="background:${HULL_PAINTS[paint]}"></i>${NAMES[paint]}</label>`;

const FORM = `
<h2>My ship</h2>
<form novalidate autocomplete="off">
  <label class="field">Name<input name="ship" maxlength="40" autocapitalize="words" enterkeyhint="done" /></label>
  <fieldset class="size"><legend>Size in metres</legend>
    <label>Length <input name="length" inputmode="decimal" maxlength="5" /></label>
    <label>Beam <input name="beam" inputmode="decimal" maxlength="5" /></label>
  </fieldset>
  <fieldset class="paints"><legend>Colour of the hull</legend>${(Object.keys(HULL_PAINTS) as HullPaint[]).map(swatch).join('')}</fieldset>
  <fieldset class="cargo"><legend>Cargo</legend>
    <span class="pick"><label><input type="radio" name="cargo" value="laden" /><b>Loaded</b></label><label><input type="radio" name="cargo" value="empty" /><b>Empty</b></label></span>
  </fieldset>
  <p class="wrong" role="alert"></p>
  <p>This is how your ship looks in the 3D view. It all stays on this device.</p>
  <div class="pair"><button type="button" class="wide quiet" data-do="closeSheets">Cancel</button><button class="wide">Save</button></div>
</form>`;

/** The sheet with the ship's name, and with what it looks like in Ship view. */
export class ShipSheet {
  private readonly form: HTMLFormElement;

  constructor(
    private readonly sheets: Sheets,
    done: (look: Look) => void,
  ) {
    this.form = sheets.add('my-ship', 'My ship', FORM, true).querySelector('form')!;
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const look = parseShip(Object.fromEntries(new FormData(this.form)) as unknown as ShipFields);
      this.say(typeof look === 'string' ? look : '');
      if (typeof look === 'string') return;
      sheets.close();
      done(look);
    });
    this.form.addEventListener('input', () => this.say(''));
  }

  open({ ship, size, paint, laden }: Look): void {
    const fields: ShipFields = { ship: ship ?? '', length: String(size.length), beam: String(size.beam), paint, cargo: laden ? 'laden' : 'empty' };
    for (const [name, value] of Object.entries(fields)) (this.form.elements.namedItem(name) as HTMLInputElement | RadioNodeList).value = value;
    this.say('');
    this.sheets.show('my-ship');
  }

  private say(text: string): void {
    this.form.querySelector('.wrong')!.textContent = text;
  }
}
