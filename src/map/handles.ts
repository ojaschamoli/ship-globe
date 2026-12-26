import { Marker, type Map as GlobeMap } from 'maplibre-gl';
import type { LonLat } from '../route/arc';
import { putRing, ringsOn, takeRing, type Ring } from '../route/rings';
import type { Way } from '../route/way';
import { between, eastward, type Place } from '../ship/rhumb';

/** Pixels. A finger that moves less than this was a tap. */
const TAP = 6;
/** Pixels between a ring and the edge of the screen. */
const EDGE = 34;

export interface HandleActions {
  /** A ring is on its way: the route would go through these places. */
  trying(via: LonLat[]): void;
  /** A ring was let go or taken away: the route shall go through these places. */
  moved(via: LonLat[]): void;
  /** Android took the finger away, so nothing changes. */
  dropped(): void;
}

/** The rings with which a finger moves the route. */
export class Handles {
  private way: Way | null = null;
  private via: LonLat[] = [];
  private sailed = 0;
  private marks: { ring: Ring; marker: Marker }[] = [];
  /** A finger holds a ring, or the way to where it was let go is not known yet. */
  private held = false;
  /** The map was on its way somewhere when the route came. */
  private late = false;

  /** @param covered how many pixels at the bottom of the map lie under a panel */
  constructor(
    private readonly map: GlobeMap,
    private readonly covered: () => number,
    private readonly actions: HandleActions,
  ) {
    map.on('moveend', () => this.put(!this.late));
  }

  /**
   * Puts rings on a route, or takes them all away.
   * @param sailed miles of the way that lie behind the ship
   */
  show(way: Way | null, via: LonLat[] = [], sailed = 0): void {
    [this.way, this.via, this.sailed, this.held] = [way, via, sailed, false];
    this.put(false);
  }

  /** Is there a ring to take hold of? */
  get any(): boolean {
    return this.marks.length > 0;
  }

  /** @param stay a ring that is still in sight keeps its place on the line */
  private put(stay: boolean): void {
    if (this.held) return;
    this.late = this.map.isMoving();
    const before = stay ? this.marks : [];
    const rings = this.way && !this.late ? ringsOn(this.way, this.via, this.see, this.sailed) : [];
    const marks = rings.map((ring) => {
      const old = before.find((mark) => mark.ring.moved === ring.moved && mark.ring.at === ring.at);
      return old && (ring.moved || this.see(old.ring.place)) ? old : { ring, marker: this.mark(ring) };
    });
    for (const mark of this.marks) if (!marks.includes(mark)) mark.marker.remove();
    this.marks = marks;
  }

  /** Where a place is on the free part of the screen. */
  private readonly see = (place: Place): { x: number; y: number } | null => {
    const { map } = this;
    const { x, y } = map.project([map.getCenter().lng + eastward(map.getCenter().lng, place.lon), place.lat]);
    const { clientWidth, clientHeight } = map.getContainer();
    if (!(x > EDGE && x < clientWidth - EDGE && y > EDGE && y < clientHeight - this.covered() - EDGE)) return null;
    // A place on the far side of the planet has the same spot on the screen as one on this side.
    const { lng, lat } = map.unproject([x, y]);
    return between({ lon: lng, lat }, place).miles < 60 ? { x, y } : null;
  };

  private mark(ring: Ring): Marker {
    const element = document.createElement('button');
    element.className = ring.moved ? 'ring moved' : 'ring';
    element.setAttribute('aria-label', ring.moved ? 'Moved point. Drag it on, or tap to take it away' : 'Drag to move the route');
    const marker = new Marker({ element, opacityWhenCovered: '0' }).setLngLat([ring.place.lon, ring.place.lat]).addTo(this.map);
    element.addEventListener('pointerdown', (event) => this.take(event, ring, marker));
    // The map must not come along.
    for (const kind of ['mousedown', 'touchstart', 'click', 'dblclick']) element.addEventListener(kind, (event) => event.stopPropagation());
    return marker;
  }

  /** A finger is on a ring. */
  private take(down: PointerEvent, ring: Ring, marker: Marker): void {
    if (this.held || down.button) return;
    const { map, actions, via } = this;
    const element = marker.getElement();
    const box = map.getContainer().getBoundingClientRect();
    const start = map.project(marker.getLngLat());
    let place: LonLat | null = null;
    this.held = true;
    element.setPointerCapture(down.pointerId);

    const move = ({ pointerId, clientX, clientY }: PointerEvent): void => {
      const [dx, dy] = [clientX - down.clientX, clientY - down.clientY];
      if (pointerId !== down.pointerId || (!place && Math.hypot(dx, dy) < TAP)) return;
      const spot: [number, number] = [Math.min(box.width, Math.max(0, start.x + dx)), Math.min(box.height, Math.max(0, start.y + dy))];
      const { lng, lat } = map.unproject(spot).wrap();
      place = [lng, lat];
      element.classList.add('held');
      marker.setLngLat(place);
      actions.trying(putRing(via, ring, place));
    };
    const end = ({ pointerId, type }: PointerEvent): void => {
      if (pointerId !== down.pointerId) return;
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', end);
      element.removeEventListener('pointercancel', end);
      element.classList.remove('held');
      const next = type === 'pointercancel' ? null : place ? putRing(via, ring, place) : takeRing(via, ring);
      // The next call of show() lets go of it.
      if (next) return actions.moved(next);
      this.held = false;
      if (!place) return;
      actions.dropped();
      this.put(false);
    };
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
  }
}
