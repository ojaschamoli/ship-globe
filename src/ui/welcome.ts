import type { Sheets } from './sheets';

const FORM = `
<h2>Which ship are you on?</h2>
<form novalidate autocomplete="off">
  <label class="field">Name of the ship<input name="ship" maxlength="40" autocapitalize="words" enterkeyhint="done" /></label>
  <p>The name and the position stay on this device.</p>
  <p>Android will ask if this app may use your location. Choose <b>Precise</b> and <b>While using the app</b>.</p>
  <p>Not for navigating the ship. The bridge has the real position, route and warnings.</p>
  <button class="wide">Show my ship</button>
</form>`;

/** The first thing a new owner sees. Also opens from the menu, to change the name. */
export class Welcome {
  private readonly form: HTMLFormElement;

  constructor(
    private readonly sheets: Sheets,
    done: (ship: string) => void,
  ) {
    this.form = sheets.add('welcome', 'Your ship', FORM, true).querySelector('form')!;
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      sheets.close();
      done(String(new FormData(this.form).get('ship') ?? '').trim());
    });
  }

  open(ship: string): void {
    this.form.querySelector<HTMLInputElement>('[name=ship]')!.value = ship;
    this.sheets.show('welcome');
  }
}
