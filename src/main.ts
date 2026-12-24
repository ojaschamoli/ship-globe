import { Map as GlobeMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { skyRotation, sunDirection } from './astro/sun';
import { loadPictures, loadVoyage, servePacks } from './data/assets';
import { FieldLayer } from './map/field-layer';
import { FlowLayer } from './map/flow-layer';
import { journeyFor, planetZoom, weatherAmount, zoomFor } from './map/journey';
import { LightLayer } from './map/light-layer';
import { buildStyle } from './map/style';
import { Voyage } from './ship/voyage';
import { LAYERS, type ColorLayerId } from './weather/layers';
import { highsAndLows } from './weather/pressure';
import { WeatherStore, type Frame } from './weather/store';

setWorkerUrl(workerUrl);
servePacks();

const box = document.getElementById('map')!;
let journey = journeyFor(box.clientWidth, box.clientHeight);
const [voyageData, store] = await Promise.all([loadVoyage(), WeatherStore.open('data/weather/')]);
const voyage = new Voyage(voyageData);
let time = store.clampTime(Date.now());
const ship = voyage.at(time);

const map = new GlobeMap({
  container: box,
  style: buildStyle(journey),
  minZoom: -1,
  maxZoom: 9,
  attributionControl: false,
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  maxPitch: 0,
});
map.touchZoomRotate.disableRotation();

const light = new LightLayer();
const field = new FieldLayer();
const flow = new FlowLayer(map);
let layer: ColorLayerId = 'wind';
let pressure = false;
// Only now does the map know that it is a planet and not a flat sheet.
map.once('style.load', () => map.jumpTo({ center: [ship.lon, ship.lat], zoom: zoomFor(journey.fit, ship.lat) }));
map.on('load', () => {
  map.addLayer(light, 'land');
  map.addLayer(field, 'land');
  map.addLayer(flow, 'city-point');
});
void loadPictures().then((p) => light.setPictures(p));

/** Dark land covers the colours and lines of the sea, or gives rain and clouds a ground to stand on. */
const showLand = (): void => {
  const { land } = LAYERS[layer];
  map.setLayoutProperty('land', 'visibility', land === 'none' ? 'none' : 'visible');
  map.moveLayer('land', land === 'under' ? 'field' : 'border');
  map.moveLayer('flow', land === 'over' ? 'land' : 'city-point');
};

let shownWeather = 0;
let marked: Frame | null = null;
/** Writes H and L with their pressure at the centres of the highs and lows. */
const markCentres = (frame: Frame | null): void => {
  if (frame === marked) return;
  marked = frame;
  const centres = frame ? highsAndLows(store.layers.pressure, frame.value) : [];
  (map.getSource('centres') as GeoJSONSource).setData({
    type: 'FeatureCollection',
    features: centres.map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [c.lon, c.lat] }, properties: { letter: c.high ? 'H' : 'L', hPa: String(Math.round(c.hPa)) } })),
  });
};

map.on('render', () => {
  const weather = weatherAmount(planetZoom(map.getZoom(), map.getCenter().lat), journey);
  light.weather = field.weather = flow.weather = weather;
  if (weather !== shownWeather && (Math.abs(weather - shownWeather) > 0.02 || weather === 0 || weather === 1)) {
    shownWeather = weather;
    map.setGlobalStateProperty('weather', weather);
  }
  if (light.weather > 0) {
    const pair = store.pair(layer, time);
    field.setFrames(layer, pair, store.layers[layer]);
    flow.setFrames(layer, pair, store.layers[layer]);
    const lines = pressure ? store.pair('pressure', time) : null;
    field.setPressure(lines, store.layers.pressure);
    if (map.getSource('centres')) markCentres(lines && (lines.mix < 0.5 ? lines.a : lines.b));
  }
  light.setTime(sunDirection(time), skyRotation(time));
  light.setClouds(store.pair('clouds', time), store.layers.clouds);
});
map.on('resize', () => (journey = journeyFor(box.clientWidth, box.clientHeight)));
const loop = (): void => {
  map.triggerRepaint();
  requestAnimationFrame(loop);
};
loop();

Object.assign(window, { shipGlobe: { map, light, store, voyage, journey, setTime: (t: number) => (time = store.clampTime(t)), setLayer: (id: ColorLayerId, isobars = false) => { layer = id; pressure = isobars; showLand(); }, ready: () => light.ready && map.areTilesLoaded() } });
