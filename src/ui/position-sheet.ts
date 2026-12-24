import type { TypedPlace } from '../ship/estimate';
import type { Sheets } from './sheets';

/** What the owner typed, as text. */
export interface PositionFields {
  latDeg: string;
  latMin: string;
  ns: 'N' | 'S';
  lonDeg: string;
  lonMin: string;
  ew: 'E' | 'W';
  speed: string;
  course: string;
}

/** Some keyboards only offer a comma. */
const number = (text: string): number => (text.trim() ? Number(text.trim().replace(',', '.')) : NaN);

/** Reads a position in degrees and decimal minutes, or says what is wrong with it. */
export function parsePosition({ latDeg, latMin, ns, lonDeg, lonMin, ew, speed, course }: PositionFields): TypedPlace | string {
  const angle = (degrees: string, minutes: string, name: string, most: number): number | string => {
    const [d, m] = [number(degrees), minutes.trim() ? number(minutes) : 0];
    if (!(d >= 0)) return `Type the degrees of ${name.toLowerCase()}`;
    if (!Number.isInteger(d)) return 'Type whole degrees, then the minutes';
    if (!(m >= 0 && m < 60)) return 'Minutes go up to 59.9';
    return d + m / 60 > most ? `${name} goes up to ${most} degrees` : d + m / 60;
  };
  const lat = angle(latDeg, latMin, 'Latitude', 90);
  if (typeof lat === 'string') return lat;
  const lon = angle(lonDeg, lonMin, 'Longitude', 180);
  if (typeof lon === 'string') return lon;
  const place: TypedPlace = { lat: ns === 'S' ? -lat : lat, lon: ew === 'W' ? -lon : lon };
  if (speed.trim()) {
    place.speedKn = number(speed);
    if (!(place.speedKn >= 0 && place.speedKn <= 40)) return 'Speed goes up to 40 knots';
  }
  if (course.trim()) {
    place.course = number(course);
    if (!(place.course >= 0 && place.course <= 360)) return 'Course goes up to 360 degrees';
  }
  return place;
}

const FORM = `
<h2>Type position</h2>
<p>Read it from a display on the ship. The ship on the map goes there, until GPS has a newer position.</p>
<form novalidate autocomplete="off">
  <fieldset><legend>Latitude</legend>
    <label><input name="latDeg" inputmode="numeric" maxlength="2" aria-label="Degrees of latitude" />°</label>
    <label><input name="latMin" class="minutes" inputmode="decimal" maxlength="5" aria-label="Minutes of latitude" />'</label>
    <span class="pick"><label><input type="radio" name="ns" value="N" checked /><b>N</b></label><label><input type="radio" name="ns" value="S" /><b>S</b></label></span>
  </fieldset>
  <fieldset><legend>Longitude</legend>
    <label><input name="lonDeg" inputmode="numeric" maxlength="3" aria-label="Degrees of longitude" />°</label>
    <label><input name="lonMin" class="minutes" inputmode="decimal" maxlength="5" aria-label="Minutes of longitude" />'</label>
    <span class="pick"><label><input type="radio" name="ew" value="E" checked /><b>E</b></label><label><input type="radio" name="ew" value="W" /><b>W</b></label></span>
  </fieldset>
  <fieldset><legend>Speed and course, if you can see them</legend>
    <label><input name="speed" inputmode="decimal" maxlength="4" aria-label="Speed" />kn</label>
    <label><input name="course" inputmode="numeric" maxlength="3" aria-label="Course" />°</label>
  </fieldset>
  <p class="wrong" role="alert"></p>
  <div class="pair"><button type="button" class="wide quiet" data-do="closeSheets">Cancel</button><button class="wide">Put the ship here</button></div>
</form>`;

/** The sheet for typing a position. */
export class PositionSheet {
  private readonly form: HTMLFormElement;

  constructor(
    private readonly sheets: Sheets,
    typed: (place: TypedPlace) => void,
  ) {
    this.form = sheets.add('position', 'Type position', FORM, true).querySelector('form')!;
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const place = parsePosition(Object.fromEntries(new FormData(this.form)) as unknown as PositionFields);
      this.say(typeof place === 'string' ? place : '');
      if (typeof place === 'string') return;
      sheets.close();
      typed(place);
    });
    this.form.addEventListener('input', () => this.say(''));
  }

  /** @param near the last known place: its half of the world is chosen beforehand */
  open(near: { lat: number; lon: number } | null): void {
    this.form.reset();
    this.say('');
    if (near) {
      const pick = (name: string, value: string): void => void (this.form.querySelector<HTMLInputElement>(`[name=${name}][value=${value}]`)!.checked = true);
      pick('ns', near.lat < 0 ? 'S' : 'N');
      pick('ew', (((near.lon % 360) + 540) % 360) - 180 < 0 ? 'W' : 'E');
    }
    this.sheets.show('position');
  }

  private say(text: string): void {
    this.form.querySelector('.wrong')!.textContent = text;
  }
}
