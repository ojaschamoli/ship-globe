import { LngLat, Map as GlobeMap, setWorkerUrl, type GeoJSONSource, type PaddingOptions } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { morningSky, skyRotation, sunDirection, type Vec3 } from './astro/sun';
import type { LightPictures } from './map/light-layer';
import { FieldLayer } from './map/field-layer';
import { FlowLayer } from './map/flow-layer';
import { CLOSEST, CLOSEST_ZOOM, FURTHEST_ZOOM, journeyFor, planetZoom, viewAfter, viewBefore, VIEWS, weatherAmount, zoomFor, type Journey } from './map/journey';
import { LightLayer } from './map/light-layer';
import { RouteLayer } from './map/route-layer';
import { SatelliteLayer } from './map/satellite-layer';
import { buildStyle, projectionFor } from './map/style';
import { aimBelow, around, glide, isClear, nearestView, Outlook, replaySize, sizeFor, viewBox, type Strip, type View } from './map/view';
import { photoSize, type LEVELS } from './quality';
import type { Piece } from './ship/track';
import { LAYERS, type ColorLayerId } from './weather/layers';
import { highsAndLows } from './weather/pressure';
import type { LayerId } from './weather/sources';
import type { Frame, Pair, WeatherStore } from './weather/store';

setWorkerUrl(workerUrl);

const HOUR = 3_600_000;
/** The first picture waits this many milliseconds for its clouds. After that they fade in when they come. */
const PATIENCE = 1200;
/** How much of the weather map's dark base lies over the photos in a replay. */
const VEIL = 0.45;
/** Among the satellites the map goes no closer than this. Then it is still a planet, with room above it. */
const AMONG = 2;
/** At first there is room around the planet for them. */
const ROOM = -0.12;

/** The planet, its weather and the ship's way on it. */
export class Globe {
  readonly map: GlobeMap;
  readonly light = new LightLayer();
  readonly field = new FieldLayer();
  readonly flow: FlowLayer;
  readonly route: RouteLayer;
  readonly satellites = new SatelliteLayer();
  journey: Journey;
  layer: ColorLayerId = 'wind';
  pressure = true;
  /** 0 shows the planet, 1 the weather map. */
  weather = 0;

  /** The map sails along with the ship until the owner pushes it away. */
  following = true;

  /** What an open card leaves free of the map. Null when there is none in the way. */
  free: () => Strip | null = () => null;

  /** How many pixels of the map lie under the panel of another page, or of a replay. */
  covered = { bottom: 0, right: 0 };

  private at?: { lon: number; lat: number };
  private readonly outlook = new Outlook();
  /** Where the map is flying to. */
  private bound: View | null = null;
  private complete = Infinity;
  private styled = false;
  private told = -1;
  private marked: Frame | null = null;
  /** Nothing to draw over the map yet, or no more. */
  private bare = false;
  /** The view of the map, while a replay or the satellites take its place. */
  private present: { lon: number; lat: number; size: number; following: boolean } | null = null;
  /** How much closer than the whole planet the replay is. */
  private pastSize = 0;

  constructor(
    private readonly box: HTMLElement,
    private readonly store: WeatherStore,
    private readonly pixelRatio: number,
  ) {
    this.journey = journeyFor(box.clientWidth, box.clientHeight);
    this.map = new GlobeMap({
      container: box,
      style: buildStyle(this.journey, photoSize(pixelRatio)),
      pixelRatio,
      // Each photo out of sight still takes 5 MB of a phone's graphics memory.
      maxTileCacheSize: 12,
      minZoom: FURTHEST_ZOOM,
      maxZoom: CLOSEST_ZOOM,
      transformConstrain: ({ lng, lat }, zoom) => {
        const view = nearestView({ lon: lng, lat, zoom }, box.clientHeight, this.journey);
        const closest = this.satellites.on ? zoomFor(this.journey.fit + AMONG, view.lat) : Infinity;
        return { center: new LngLat(lng, view.lat), zoom: Math.min(closest, view.zoom) };
      },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
      fadeDuration: 200,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.keyboard.disableRotation();
    this.flow = new FlowLayer(this.map);
    this.route = new RouteLayer(this.map);
    // Also after the graphics chip was reset: the map then loads its style again, without our layers.
    this.map.on('style.load', () => this.addLayers());
    this.map.on('webglcontextlost', () => (this.styled = false));
    this.map.on('resize', () => this.fitScreen());
    this.map.on('dragstart', () => (this.following = false));
    this.map.on('moveend', () => (this.bound = null));
  }

  /** True when the first picture is complete. */
  get ready(): boolean {
    if (!this.styled || !this.light.ready || !this.map.areTilesLoaded()) return false;
    const now = performance.now();
    this.complete = Math.min(this.complete, now);
    return this.light.hasClouds || now - this.complete > PATIENCE;
  }

  setQuality({ ratio, lines, relief }: (typeof LEVELS)[number]): void {
    this.map.setPixelRatio(this.pixelRatio * ratio);
    this.flow.density = lines;
    this.light.relief = relief;
  }

  setPictures(pictures: LightPictures): void {
    this.light.setPictures(pictures);
  }

  setLayer(id: ColorLayerId): void {
    this.layer = id;
    if (this.styled) this.orderLand();
  }

  /** Brings everything on the map to one moment, and to where the ship is then. */
  update(time: number, ship: { lon: number; lat: number } | null): void {
    const { map, store, layer } = this;
    if (ship) this.sailAlong(ship);
    this.weather = weatherAmount(planetZoom(map.getZoom(), map.getCenter().lat), this.journey);
    this.light.weather = this.field.weather = this.flow.weather = this.weather;
    this.light.setTime(sunDirection(time), skyRotation(time));
    const { clientWidth: width, clientHeight: height } = this.box;
    const { lng, lat } = map.getCenter();
    const view = this.outlook.next({ lon: lng, lat, zoom: map.getZoom() }, this.bound, ship, this.journey, performance.now());
    if (view) store.look(viewBox(view, width, height));

    // The planet shows clouds; the weather map shows the chosen layer. It is asked for on the planet already, to be there in time.
    if (this.weather < 1) this.light.setClouds(store.pair('deck', time));
    if (this.weather === 0 && !view) return this.tellStyle();
    const pair = store.pair(layer, time);
    const { lines } = LAYERS[layer];
    const moving = !lines ? null : lines.of === layer ? pair : store.pair(lines.of, time);
    const isobars = this.pressure ? store.pair('pressure', time) : null;
    if (this.weather > 0) {
      if (this.bare !== !pair) {
        this.bare = !pair;
        if (this.styled) this.orderLand();
      }
      this.field.stale = !pair || pair.off > HOUR;
      this.field.setFrames(layer, pair);
      this.flow.setFrames(layer, moving);
      this.field.setPressure(isobars);
      if (this.styled) this.markCentres(isobars && (isobars.mix < 0.5 ? isobars.a : isobars.b));
    }
    this.tellStyle();
  }

  /** Turns to a voyage of the past: the planet by day, without weather. */
  beginReplay(pieces: Piece[], line: [lon: number, lat: number][]): void {
    this.pastSize = replaySize(around(line).radius);
    this.route.setPieces(pieces);
    this.route.past = true;
    this.leaveMap();
  }

  /** The planet without weather and clouds takes the place of the map. */
  private leaveMap(): void {
    const { lng, lat } = this.map.getCenter();
    this.present = { lon: lng, lat, size: this.size, following: this.following };
    this.light.clear(true);
    this.field.weather = this.flow.weather = 0;
    if (!this.styled) return;
    this.markCentres(null);
    this.orderLand();
  }

  /** To the ship of the replay. The map stays with it until the owner pushes it away. */
  toReplay(lon: number, lat: number): void {
    this.following = true;
    this.fly({ lon, lat, zoom: zoomFor(this.journey.fit + this.pastSize, lat) }, { duration: 1800 });
  }

  /**
   * A moment of the replay.
   * @param seconds since the last picture
   * @returns true when the map has moved
   */
  showReplay(time: number, ship: { lon: number; lat: number; miles: number }, seconds: number): boolean {
    const { map, light } = this;
    const { lng: lon, lat } = map.getCenter();
    const next = this.following ? glide({ lon, lat }, ship, seconds) : { lon, lat };
    // The panel can also change its height, when the device is turned.
    const moves = !map.isMoving() && (this.pixels(next, { lon, lat }) > 0.05 || !this.fits);
    if (moves) this.shift(next.lon, next.lat);
    this.route.sailed = ship.miles;
    this.weather = weatherAmount(planetZoom(map.getZoom(), map.getCenter().lat), this.journey);
    light.weather = VEIL * this.weather;
    // Wherever the owner looks, it is morning.
    const { sun, turn } = morningSky(time, map.getCenter().lng);
    light.setTime(sun, turn);
    this.tellStyle();
    return moves;
  }

  /** Back to the present, as it was. */
  endReplay(): void {
    const { lon, lat, size, following } = this.present!;
    this.present = null;
    this.following = following;
    this.map.jumpTo({ center: [lon, lat], zoom: zoomFor(this.journey.fit + size, lat), padding: this.padding });
    this.route.past = false;
    this.light.clear(false);
    if (this.styled) this.orderLand();
  }

  /** Turns to the satellites around the planet. */
  beginSatellites(lon: number, lat: number): void {
    this.leaveMap();
    this.satellites.on = true;
    this.route.setPieces([]);
    this.map.jumpTo({ center: [lon, lat], zoom: zoomFor(this.journey.fit + 0.5, lat), padding: this.padding });
    this.toMiddle(lon, lat);
  }

  /** A place in the middle, with the whole planet around it. */
  toMiddle(lon: number, lat: number): void {
    this.fly({ lon, lat, zoom: zoomFor(this.journey.fit + ROOM, lat) }, { duration: 1200 });
  }

  /** The planet as it is now. @param owner their place and what is up there, in the axes of the planet */
  showSatellites(time: number, owner: { at: Vec3; up: Vec3 } | null): void {
    const { map, light } = this;
    if (!map.isMoving() && !this.fits) {
      const { lng, lat } = map.getCenter();
      this.shift(lng, lat);
    }
    this.weather = light.weather = 0;
    const [sun, turn] = [sunDirection(time), skyRotation(time)];
    light.setTime(sun, turn);
    this.satellites.setTime(time, turn, sun, owner);
    this.tellStyle();
  }

  /** Back to the map, as it was. */
  endSatellites(): void {
    this.satellites.on = false;
    this.satellites.choose(null);
    this.endReplay();
  }

  private tellStyle(): void {
    if (!this.styled || this.weather === this.told) return;
    if (Math.abs(this.weather - this.told) <= 0.02 && this.weather !== 0 && this.weather !== 1) return;
    this.told = this.weather;
    this.map.setGlobalStateProperty('weather', this.weather);
  }

  /** Moves the view by as much as the ship has moved. */
  private sailAlong({ lon, lat }: { lon: number; lat: number }): void {
    const { map, at } = this;
    // Every move draws the map again. Steps too small to see would only cost battery.
    if (at && this.pixels(at, { lon, lat }) < 0.1) return;
    this.at = { lon, lat };
    if (!this.following || !at || map.isMoving()) return;
    const centre = map.getCenter();
    this.shift(centre.lng + lon - at.lon, Math.min(80, Math.max(-80, centre.lat + lat - at.lat)));
  }

  /** Moves the middle of the map. The planet keeps its size. */
  private shift(lon: number, lat: number): void {
    const { map } = this;
    map.jumpTo({ center: [lon, lat], zoom: zoomFor(planetZoom(map.getZoom(), map.getCenter().lat), lat), padding: this.padding });
  }

  /** The middle of a replay, or of the satellites, is the middle of what their panel leaves free. */
  private get padding(): PaddingOptions {
    const { bottom, right } = this.present ? this.covered : { bottom: 0, right: 0 };
    return { top: 0, right, bottom, left: 0 };
  }

  /** The panel can change its size, also when the device is turned. */
  private get fits(): boolean {
    const { bottom, right } = this.map.getPadding();
    return bottom === this.covered.bottom && right === this.covered.right;
  }

  /** About how far apart two places are on the screen. */
  private pixels(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
    return (Math.hypot(a.lon - b.lon, a.lat - b.lat) * 512 * 2 ** this.map.getZoom()) / 360;
  }

  /** What the screen shows, or the closest there is. */
  shown(time: number): Pair | null {
    return this.store.pair(this.weather > 0.5 ? this.layer : 'deck', time);
  }

  /** True while there is nothing for this moment yet. Playing waits for it. */
  waiting(time: number): boolean {
    const pair = this.shown(time);
    return !pair || (!pair.exact && pair.off > 0);
  }

  /** Playing: asks for what comes next. */
  lookAhead(time: number): void {
    const { store, layer } = this;
    if (this.weather <= 0.5) return store.ahead('deck', time);
    const next = new Set<LayerId>([layer, LAYERS[layer].lines?.of ?? layer]);
    if (this.pressure) next.add('pressure');
    for (const id of next) store.ahead(id, time);
  }

  /** The whole planet, turned to a place. */
  toPlanet(lon: number, lat: number, duration = 1800): void {
    this.fly({ lon, lat, zoom: zoomFor(this.journey.fit, lat) }, { duration });
  }

  /** Where a place belongs on the weather map. */
  private get aim(): [number, number] {
    return [0, aimBelow(this.box.clientHeight, this.free())];
  }

  /** One view closer to a place, or just back to it if it is out of sight. False when the map has no closer view. */
  toPlace(lon: number, lat: number): boolean {
    const { size, aim } = this;
    const view = this.sees(lon, lat) ? viewAfter(size) : Math.max(VIEWS[1], size);
    this.fly({ lon, lat, zoom: zoomFor(this.journey.fit + (view ?? Math.max(CLOSEST, size)), lat) }, { offset: aim, duration: 1500 });
    return view !== null;
  }

  /** The closest view around a place, at once. */
  putAt(lon: number, lat: number): void {
    this.map.jumpTo({ center: [lon, lat], zoom: zoomFor(this.journey.fit + CLOSEST, lat) });
  }

  /** Is a place well on the screen, clear of the panels? */
  sees(lon: number, lat: number): boolean {
    if (this.weather < 0.5) return true;
    const { clientWidth, clientHeight } = this.box;
    return isClear(this.map.project([lon, lat]), clientWidth, clientHeight, this.free());
  }

  /** The coast around a place that the owner has looked for, or closer if the map is closer already. @param view at least this one of VIEWS */
  toFound(lon: number, lat: number, view = 2): void {
    const { size, aim } = this;
    this.fly({ lon, lat, zoom: zoomFor(this.journey.fit + Math.max(VIEWS[view], size), lat) }, { offset: aim, duration: 2200 });
  }

  /** Brings a place out from under the card that has been opened over it. */
  uncover(lon: number, lat: number): void {
    if (this.weather < 1 || this.map.isMoving() || this.sees(lon, lat)) return;
    this.map.easeTo({ center: [lon, lat], offset: this.aim, duration: 400 });
  }

  /** A whole route: on the planet when it is long, on the weather map when it is short. */
  toWay(line: [lon: number, lat: number][]): void {
    const { lon, lat, radius } = around(line);
    const size = sizeFor(radius);
    this.following = false;
    this.fly({ lon, lat, zoom: zoomFor(this.journey.fit + size, lat) }, { offset: size > VIEWS[1] && !this.present ? this.aim : [0, 0], duration: 2000 });
  }

  /** On the way to a place. */
  get flying(): boolean {
    return this.bound !== null;
  }

  /** One view further out, around the same place. False when the whole planet is already in sight. */
  out(): boolean {
    const view = viewBefore(this.size);
    if (view === null) return false;
    const { lng, lat } = this.map.getCenter();
    if (view === 0) this.toPlanet(lng, lat * 0.6, 1200);
    else this.fly({ lon: lng, lat, zoom: zoomFor(this.journey.fit + view, lat) }, { duration: 700 });
    return true;
  }

  private fly(to: View, options: { duration: number; offset?: [number, number] }): void {
    this.map.flyTo({ center: [to.lon, to.lat], zoom: to.zoom, padding: this.padding, ...options });
    // Without animations it has arrived already.
    if (this.map.isMoving()) this.bound = to;
  }

  /** How much closer than the whole planet the map is now. */
  get size(): number {
    return planetZoom(this.map.getZoom(), this.map.getCenter().lat) - this.journey.fit;
  }

  private addLayers(): void {
    const { map } = this;
    map.addLayer(this.light, 'land');
    map.addLayer(this.field, 'land');
    map.addLayer(this.flow, 'city-point');
    map.addLayer(this.route, 'city-point');
    map.addLayer(this.satellites);
    this.styled = true;
    this.told = -1;
    this.marked = null;
    this.orderLand();
  }

  /** Dark land covers the colours and lines of the sea, or gives rain and clouds a ground to stand on. Without any weather it is all there is to see, but a replay shows the photos. */
  private orderLand(): void {
    const land = this.present ? 'none' : this.bare ? 'over' : LAYERS[this.layer].land;
    this.map.setLayoutProperty('land', 'visibility', land === 'none' ? 'none' : 'visible');
    this.map.moveLayer('land', land === 'under' ? 'field' : 'border');
    this.map.moveLayer('flow', land === 'over' ? 'land' : 'route');
  }

  /** Writes H and L with their pressure at the centres of the highs and lows. */
  private markCentres(frame: Frame | null): void {
    if (frame === this.marked) return;
    this.marked = frame;
    const centres = frame ? highsAndLows(frame.grid, frame.value) : [];
    (this.map.getSource('centres') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: centres.map((c) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
        properties: { letter: c.high ? 'H' : 'L', hPa: String(Math.round(c.hPa)) },
      })),
    });
  }

  /** After turning the device: keep showing the same view, at the size that fits the new screen. */
  private fitScreen(): void {
    const { map } = this;
    const { lat } = map.getCenter();
    const old = this.journey;
    this.journey = journeyFor(this.box.clientWidth, this.box.clientHeight);
    if (Math.abs(this.journey.fit - old.fit) < 0.02) return;
    map.setProjection(projectionFor(this.journey));
    map.jumpTo({ zoom: zoomFor(planetZoom(map.getZoom(), lat) - old.fit + this.journey.fit, lat) });
  }
}
