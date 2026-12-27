import { choose, settings } from '../settings';
import { choice, type Sheets } from './sheets';

/** For sunlight, for dusk, and for eyes that are used to the dark. */
export type Screen = 'day' | 'night' | 'red';
/** One of the screens, or always the one that fits the sun. */
export type LightChoice = 'auto' | Screen;

/** With the sun this far below the horizon, in degrees, even the horizon of the sea disappears. */
const DARK = -12;

export const screenFor = (sunAltitude: number): Screen => (sunAltitude > 0 ? 'day' : sunAltitude < DARK ? 'red' : 'night');

export const screenNow = (chosen: LightChoice, sunAltitude: number): Screen => (chosen === 'auto' ? screenFor(sunAltitude) : chosen);

/** The choice after a tap on a button that only knows red. */
export const afterRed = (chosen: LightChoice, sunAltitude: number): LightChoice =>
  screenNow(chosen, sunAltitude) !== 'red' ? 'red' : screenFor(sunAltitude) === 'red' ? 'night' : 'auto';

export const LIGHTS: Record<LightChoice, string> = { auto: 'By the sun', day: 'Day', night: 'Night', red: 'Red' };

const SHEET = `
<h2>Light</h2>
<p class="told" hidden>It's dark outside, so the screen has turned red. This way your eyes stay used to the dark. You can always change it here, from the menu.</p>
<div class="choices" role="radiogroup" aria-label="Light">
  ${choice('light', 'auto', LIGHTS.auto, 'Day, night or red, by the sun at your ship.')}
  ${choice('light', 'day', LIGHTS.day, 'Full colours, for reading in sunlight.')}
  ${choice('light', 'night', LIGHTS.night, 'The same colours, darker.')}
  ${choice('light', 'red', LIGHTS.red, 'Only red light, so your eyes stay used to the dark.')}
</div>
<button class="wide" data-do="closeSheets">Close</button>`;

/** Darkens or reddens everything on the page, by the sun or as the owner likes it. */
export class Light {
  private readonly sheet: HTMLElement;
  private altitude = 90;
  private screen: Screen = 'day';

  /** @param changed hears which screen there is now */
  constructor(
    private readonly sheets: Sheets,
    private readonly changed: (screen: Screen) => void,
  ) {
    this.sheet = sheets.add('light', 'Light', SHEET);
    this.sheet.addEventListener('change', (event) => {
      choose({ light: (event.target as HTMLInputElement).value as LightChoice });
      this.look(this.altitude);
    });
  }

  /** @param altitude of the sun, where the ship is */
  look(altitude: number): void {
    this.altitude = altitude;
    const screen = screenNow(settings.light, altitude);
    if (screen === this.screen) return;
    this.screen = screen;
    document.body.dataset.light = screen;
    this.changed(screen);
  }

  get red(): boolean {
    return this.screen === 'red';
  }

  turnRed(): void {
    choose({ light: afterRed(settings.light, this.altitude), redTold: true });
    this.look(this.altitude);
  }

  /** The first time the screen turns red by itself, the owner reads why. */
  explain(): void {
    if (this.screen !== 'red' || settings.light !== 'auto' || settings.redTold || this.sheets.shown) return;
    choose({ redTold: true });
    this.open(true);
  }

  open(told = false): void {
    this.sheet.querySelector<HTMLElement>('.told')!.hidden = !told;
    this.sheet.querySelector<HTMLInputElement>(`[value=${settings.light}]`)!.checked = true;
    this.sheets.show('light');
  }
}
