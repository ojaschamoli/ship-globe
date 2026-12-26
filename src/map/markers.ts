import { Marker, type Map as GlobeMap } from 'maplibre-gl';
import type { Fix } from '../native/position';
import { isKnown, type ShipNow } from '../ship/estimate';

/** A tanker seen from above, bow up. Our own drawing. */
const HULL = `
<svg viewBox="0 0 24 72" width="24" height="72" aria-hidden="true">
  <path class="hull" d="M12 1.5C16.4 6.5 20.2 12.6 20.2 21V63.5Q20.2 69.8 15.6 70.5H8.4Q3.8 69.8 3.8 63.5V21C3.8 12.6 7.6 6.5 12 1.5Z" fill="#a8402f" stroke="#fff" stroke-width="2.2"/>
  <g class="deck">
    <path d="M12 7C14.6 10.2 16.6 13.6 17.3 17.4H6.7C7.4 13.6 9.4 10.2 12 7Z" fill="#c75d47"/>
    <path d="M12 19V52M6.4 34.5H17.6M6.4 37.5H17.6" stroke="#f0d9cf" stroke-width="1.5" fill="none"/>
    <path d="M8 23.5V31M16 23.5V31M8 41V49M16 41V49" stroke="#7d2c20" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    <path d="M5.4 53.5H18.6V56.6H16.8V64.5H7.2V56.6H5.4Z" fill="#fff"/>
    <path d="M6.6 55H17.4" stroke="#0c2230" stroke-width="1.3"/>
    <rect x="9.6" y="60" width="4.8" height="6.4" rx="1.2" fill="#ffb43b" stroke="#0c2230" stroke-width=".9"/>
  </g>
</svg>`;

/** The length of the ship on the weather map: the hull of the drawing, at the size that update() gives it. */
export const SHIP_PIXELS = 69 * 0.8;
/** Half the length of the ship on the screen. A smaller circle of doubt would not be seen. */
const HALF_SHIP = 30;

export class ShipMarker {
  private readonly marker: Marker;
  private readonly body: HTMLElement;
  private readonly range: HTMLElement;
  private readonly label: HTMLElement;
  private shown = false;

  constructor(
    private readonly map: GlobeMap,
    onTap: () => void,
  ) {
    const element = document.createElement('button');
    element.className = 'ship';
    element.innerHTML = `<i class="ship-range"></i><span class="ship-glow"></span><span class="ship-body">${HULL}</span><i class="ship-dot"></i><span class="ship-name"></span>`;
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      onTap();
    });
    this.body = element.querySelector<HTMLElement>('.ship-body')!;
    this.range = element.querySelector<HTMLElement>('.ship-range')!;
    this.label = element.querySelector<HTMLElement>('.ship-name')!;
    this.marker = new Marker({ element, opacityWhenCovered: '0' }).setLngLat([0, 0]);
  }

  set name(name: string) {
    this.label.textContent = name;
    this.marker.getElement().setAttribute('aria-label', `${name || 'My ship'}: go closer`);
  }

  /** @param weather 0 on the planet, 1 on the weather map */
  update(ship: ShipNow | null, weather: number): void {
    if (!ship) {
      if (this.shown) this.marker.remove();
      this.shown = false;
      return;
    }
    const { map } = this;
    const { lon, lat, course, radiusNm } = ship;
    const at = this.marker.setLngLat([lon, lat]).getElement();
    if (!this.shown) this.marker.addTo(map);
    this.shown = true;
    if (course !== null) {
      // Turn the bow to where the next miles lie on the screen, also near the edge of the planet.
      const here = map.project([lon, lat]);
      const rad = (course * Math.PI) / 180;
      const next = map.project([lon + (Math.sin(rad) * 0.2) / Math.cos((lat * Math.PI) / 180), lat + Math.cos(rad) * 0.2]);
      const turn = Math.atan2(next.x - here.x, here.y - next.y);
      this.body.style.transform = `rotate(${turn.toFixed(3)}rad) scale(${(0.5 + 0.3 * weather).toFixed(3)})`;
    }
    const perMile = (512 * 2 ** map.getZoom()) / 360 / 60 / Math.cos((lat * Math.PI) / 180);
    const doubt = radiusNm * perMile;
    const wide = weather > 0.5 && doubt > HALF_SHIP ? `${Math.round(doubt * 2)}px` : '0';
    if (this.range.style.width !== wide) this.range.style.width = this.range.style.height = wide;
    at.classList.toggle('doubt', wide !== '0');
    at.classList.toggle('unsure', !isKnown(ship));
    at.classList.toggle('no-course', course === null);
    at.classList.toggle('named', weather < 0.5);
    at.style.pointerEvents = at.style.opacity === '0' ? 'none' : '';
  }
}

/** Closer to the ship than this on the screen, the owner's dot would only look like a part of it. */
const APART = 12;

/** The owner, while they are not where the ship is. */
export class OwnerMarker {
  private readonly marker: Marker;
  private shown = false;

  constructor(private readonly map: GlobeMap) {
    const element = document.createElement('div');
    element.className = 'me';
    element.innerHTML = '<i class="me-dot"></i><span>You</span>';
    this.marker = new Marker({ element, opacityWhenCovered: '0' }).setLngLat([0, 0]);
  }

  /** @param fresh GPS has seen them there a moment ago */
  update(me: Fix | null, fresh: boolean, ship: ShipNow | null): void {
    const { map, marker } = this;
    const here = me && map.project([me.lon, me.lat]);
    const beside = here && ship && here.dist(map.project([ship.lon, ship.lat])) < APART;
    if (!me || beside) {
      if (this.shown) marker.remove();
      this.shown = false;
      return;
    }
    marker.setLngLat([me.lon, me.lat]).getElement().classList.toggle('unsure', !fresh);
    if (!this.shown) marker.addTo(map);
    this.shown = true;
  }
}

/** Where the route ends. */
export class GoalMarker {
  private readonly marker: Marker;
  private readonly name: HTMLElement;
  private shown = false;

  constructor(
    private readonly map: GlobeMap,
    kind = 'goal',
  ) {
    const element = document.createElement('div');
    element.className = kind;
    element.innerHTML = '<i></i><span></span>';
    this.name = element.querySelector('span')!;
    this.marker = new Marker({ element, opacityWhenCovered: '0' }).setLngLat([0, 0]);
  }

  put(goal: { lon: number; lat: number; name: string } | null): void {
    if (goal) {
      this.marker.setLngLat([goal.lon, goal.lat]);
      this.name.textContent = goal.name;
    }
    if (!!goal === this.shown) return;
    this.shown = !!goal;
    if (goal) this.marker.addTo(this.map);
    else this.marker.remove();
  }

  /** @param weather 0 on the planet, 1 on the weather map, which has the names of the ports itself */
  update(weather: number): void {
    this.marker.getElement().classList.toggle('named', weather < 0.5);
  }
}

/** The place the owner tapped or looked for, with the value of the chosen layer on a flag. */
export class PinMarker {
  private readonly marker: Marker;
  private readonly name: HTMLElement;
  private readonly value: HTMLElement;
  private shown = false;

  constructor(private readonly map: GlobeMap) {
    const element = document.createElement('div');
    element.className = 'pin';
    element.innerHTML = '<span class="pin-flag"><i></i><b></b></span><span class="pin-stem"></span>';
    [this.name, this.value] = element.querySelectorAll<HTMLElement>('.pin-flag > *');
    this.marker = new Marker({ element, anchor: 'bottom', opacityWhenCovered: '0' }).setLngLat([0, 0]);
  }

  put(place: { lon: number; lat: number; name?: string } | null): void {
    if (place) {
      this.marker.setLngLat([place.lon, place.lat]);
      this.name.textContent = place.name ?? '';
      this.text = '';
    }
    if (!!place === this.shown) return;
    this.shown = !!place;
    if (place) this.marker.addTo(this.map);
    else this.marker.remove();
  }

  set text(text: string) {
    if (this.value.textContent !== text) this.value.textContent = text;
  }
}
