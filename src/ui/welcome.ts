import type { Sheets } from './sheets';

const FORM = `
<h2>Which ship are you on?</h2>
<form novalidate autocomplete="off">
  <label class="field">Name of the ship<input name="ship" maxlength="40" autocapitalize="words" enterkeyhint="done" /></label>
  <p>The name and the position stay on this device.</p>
  <p>Android will ask if this app may use your location. Choose <b>Precise</b> and <b>While using the app</b>.</p>
  <p>Not for navigating the ship. The bridge has the real position, route and warnings.</p>
  <button class="wide">Show my ship</button>
  <button class="wide quiet" type="button" data-do="none">I'm not on a ship now</button>
</form>`;

/** The first thing a new owner sees. Also opens for the name of the next ship, and to change the name. */
export class Welcome {
  private readonly form: HTMLFormElement;

  /**
   * @param done the owner is on this ship. Empty when they did not say its name.
   * @param none the owner is on no ship
   */
  constructor(
    private readonly sheets: Sheets,
    done: (ship: string) => void,
    none: () => void,
  ) {
    this.form = sheets.add('welcome', 'Your ship', FORM, true).querySelector('form')!;
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      sheets.close();
      done(String(new FormData(this.form).get('ship') ?? '').trim());
    });
    this.none.addEventListener('click', () => {
      sheets.close();
      none();
    });
  }

  /** @param first nobody has asked the owner yet, so they may as well be on no ship */
  open(ship: string, first = false): void {
    this.none.hidden = !first;
    this.form.querySelector<HTMLInputElement>('[name=ship]')!.value = ship;
    this.sheets.show('welcome');
  }

  private get none(): HTMLElement {
    return this.form.querySelector<HTMLElement>('[data-do=none]')!;
  }
}
