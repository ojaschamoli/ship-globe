import { Map as GlobeMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { skyRotation, sunDirection } from './astro/sun';
import type { LightPictures } from './map/light-layer';
import { FieldLayer } from './map/field-layer';
import { FlowLayer } from './map/flow-layer';
import { journeyFor, planetZoom, viewAfter, viewBefore, VIEWS, weatherAmount, zoomFor, type Journey } from './map/journey';
import { LightLayer } from './map/light-layer';
import { RouteLayer } from './map/route-layer';
import { buildStyle, projectionFor } from './map/style';
import { photoSize, type LEVELS } from './quality';
import type { Voyage } from './ship/voyage';
import { LAYERS, type ColorLayerId } from './weather/layers';
import { highsAndLows } from './weather/pressure';
import type { Frame, LayerId, WeatherStore } from './weather/store';

setWorkerUrl(workerUrl);

const HOUR = 3_600_000;

/** The planet, its weather and the voyage on it. */
export class Globe {
  readonly map: GlobeMap;
  readonly light = new LightLayer();
  readonly field = new FieldLayer();
  readonly flow: FlowLayer;
  readonly route: RouteLayer;
  journey: Journey;
  layer: ColorLayerId = 'wind';
  pressure = true;
  /** 0 shows the planet, 1 the weather map. */
  weather = 0;

  /** The map sails along with the ship until the owner pushes it away. */
  following = true;

  private at?: { lon: number; lat: number };
  private styled = false;
  private told = -1;
  private marked: Frame | null = null;

  constructor(
    private readonly box: HTMLElement,
    private readonly store: WeatherStore,
    private readonly voyage: Voyage,
    private readonly pixelRatio: number,
  ) {
    this.journey = journeyFor(box.clientWidth, box.clientHeight);
    this.map = new GlobeMap({
      container: box,
      style: buildStyle(this.journey, photoSize(pixelRatio)),
      pixelRatio,
      // Each photo out of sight still takes 5 MB of a phone's graphics memory.
      maxTileCacheSize: 12,
      minZoom: -2,
      maxZoom: 9,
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
    this.route = new RouteLayer(this.map, voyage.path);
    // Also after the graphics chip was reset: the map then loads its style again, without our layers.
    this.map.on('style.load', () => this.addLayers());
    this.map.on('webglcontextlost', () => (this.styled = false));
    this.map.on('resize', () => this.fitScreen());
    this.map.on('dragstart', () => (this.following = false));
  }

  /** True when the first picture is complete. */
  get ready(): boolean {
    return this.styled && this.light.ready && this.map.areTilesLoaded();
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

  /** Brings everything on the map to one moment. */
  update(time: number): void {
    const { map, store, layer } = this;
    this.sailAlong(time);
    this.weather = weatherAmount(planetZoom(map.getZoom(), map.getCenter().lat), this.journey);
    this.light.weather = this.field.weather = this.flow.weather = this.weather;
    this.light.setTime(sunDirection(time), skyRotation(time));
    this.route.sailed = this.voyage.sailed(time);
    // The planet shows clouds; the weather map shows the chosen layer.
    if (this.weather < 1) this.light.setClouds(store.pair('clouds', time), store.layers.clouds);
    if (this.weather > 0) {
      const pair = store.pair(layer, time);
      this.field.stale = !pair?.exact;
      this.field.setFrames(layer, pair, store.layers[layer]);
      this.flow.setFrames(layer, pair, store.layers[layer]);
      const lines = this.pressure ? store.pair('pressure', time) : null;
      this.field.setPressure(lines, store.layers.pressure);
      if (this.styled) this.markCentres(lines && (lines.mix < 0.5 ? lines.a : lines.b));
    }
    if (this.styled && this.weather !== this.told && (Math.abs(this.weather - this.told) > 0.02 || this.weather === 0 || this.weather === 1)) {
      this.told = this.weather;
      map.setGlobalStateProperty('weather', this.weather);
    }
  }

  /** Moves the view by as much as the ship has moved. */
  private sailAlong(time: number): void {
    const { map, at } = this;
    const { lon, lat } = this.voyage.at(time);
    const pixels = at ? Math.hypot(lon - at.lon, lat - at.lat) * ((512 * 2 ** map.getZoom()) / 360) : Infinity;
    // Every move draws the map again. Steps too small to see would only cost battery.
    if (pixels < 0.1) return;
    this.at = { lon, lat };
    if (!this.following || !at || map.isMoving()) return;
    const centre = map.getCenter();
    const next = Math.min(80, Math.max(-80, centre.lat + lat - at.lat));
    map.jumpTo({ center: [centre.lng + lon - at.lon, next], zoom: zoomFor(planetZoom(map.getZoom(), centre.lat), next) });
  }

  /** True while the weather for this moment is still loading. */
  waiting(time: number): boolean {
    const needed = this.weather > 0.5 ? this.layer : 'clouds';
    return !this.store.pair(needed, time)?.exact;
  }

  /** Playing: gets the next step ready, and downloads what comes a day later. */
  lookAhead(time: number): void {
    const onMap: LayerId[] = this.weather > 0.5 ? [this.layer] : ['clouds'];
    if (this.weather > 0.5 && this.pressure) onMap.push('pressure');
    for (const id of onMap) this.store.prepare(id, time + 6 * HOUR);
    for (const id of onMap.concat(this.weather > 0.5 ? ['wind', 'waves', 'swell'] : [])) this.store.prefetch(id, time + 24 * HOUR);
  }

  /** The whole planet, turned to a place. */
  toPlanet(lon: number, lat: number, duration = 1800): void {
    this.map.flyTo({ center: [lon, lat], zoom: zoomFor(this.journey.fit, lat), duration });
  }

  /** One view closer to a place, or just back to it if it is out of sight. */
  toPlace(lon: number, lat: number): void {
    const { size } = this;
    const at = this.map.project([lon, lat]);
    const { clientWidth: w, clientHeight: h } = this.box;
    const inSight = this.weather < 0.5 || (at.x > w * 0.1 && at.x < w * 0.8 && at.y > h * 0.2 && at.y < h * 0.8);
    const target = inSight ? viewAfter(size) : Math.max(VIEWS[1], size);
    // The bottom panel covers more of the map than the top one: aim a little higher.
    this.map.flyTo({ center: [lon, lat], zoom: zoomFor(this.journey.fit + target, lat), offset: [0, -h * 0.03], duration: 1500 });
  }

  /** One view further out, around the same place. False when the whole planet is already in sight. */
  out(): boolean {
    const view = viewBefore(this.size);
    if (view === null) return false;
    const { lng, lat } = this.map.getCenter();
    if (view === 0) this.toPlanet(lng, lat * 0.6, 1200);
    else this.map.easeTo({ zoom: zoomFor(this.journey.fit + view, lat), duration: 700 });
    return true;
  }

  /** How much closer than the whole planet the map is now. */
  private get size(): number {
    return planetZoom(this.map.getZoom(), this.map.getCenter().lat) - this.journey.fit;
  }

  private addLayers(): void {
    const { map } = this;
    map.addLayer(this.light, 'land');
    map.addLayer(this.field, 'land');
    map.addLayer(this.flow, 'city-point');
    map.addLayer(this.route, 'city-point');
    this.styled = true;
    this.told = -1;
    this.marked = null;
    this.orderLand();
  }

  /** Dark land covers the colours and lines of the sea, or gives rain and clouds a ground to stand on. */
  private orderLand(): void {
    const { land } = LAYERS[this.layer];
    this.map.setLayoutProperty('land', 'visibility', land === 'none' ? 'none' : 'visible');
    this.map.moveLayer('land', land === 'under' ? 'field' : 'border');
    this.map.moveLayer('flow', land === 'over' ? 'land' : 'route');
  }

  /** Writes H and L with their pressure at the centres of the highs and lows. */
  private markCentres(frame: Frame | null): void {
    if (frame === this.marked) return;
    this.marked = frame;
    const centres = frame ? highsAndLows(this.store.layers.pressure, frame.value) : [];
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
