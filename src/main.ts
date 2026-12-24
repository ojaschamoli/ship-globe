import { Map as GlobeMap, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { skyRotation, sunDirection } from './astro/sun';
import { loadPictures, loadVoyage, servePacks } from './data/assets';
import { journeyFor, planetZoom, weatherAmount, zoomFor } from './map/journey';
import { LightLayer } from './map/light-layer';
import { buildStyle } from './map/style';
import { Voyage } from './ship/voyage';
import { WeatherStore } from './weather/store';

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
  center: [ship.lon, ship.lat],
  zoom: zoomFor(journey.fit, ship.lat),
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
map.on('load', () => map.addLayer(light, 'land'));
void loadPictures().then((p) => light.setPictures(p));

map.on('render', () => {
  light.weather = weatherAmount(planetZoom(map.getZoom(), map.getCenter().lat), journey);
  light.setTime(sunDirection(time), skyRotation(time));
  light.setClouds(store.pair('clouds', time), store.layers.clouds);
});
map.on('resize', () => (journey = journeyFor(box.clientWidth, box.clientHeight)));
const loop = (): void => {
  map.triggerRepaint();
  requestAnimationFrame(loop);
};
loop();

Object.assign(window, { shipGlobe: { map, light, store, voyage, journey, setTime: (t: number) => (time = store.clampTime(t)), ready: () => light.ready && map.areTilesLoaded() } });
