import { sunDirection } from './astro/sun';
import { Clock } from './clock';
import { loadPictures, loadVoyage, serveTiles } from './data/assets';
import { keepTrying } from './data/retry';
import { Globe } from './globe';
import { PinMarker, ShipMarker } from './map/markers';
import { zoomFor } from './map/journey';
import { onBack } from './native/app';
import { LEVELS, Quality, startRatio } from './quality';
import { Voyage } from './ship/voyage';
import { testSmoothness } from './smoothness';
import { aboutText } from './ui/about';
import { closeLoading, tellConnection } from './ui/loading';
import { Ui, type Place } from './ui/panels';
import { readings } from './ui/readings';
import { statusLine } from './ui/status';
import { daylight } from './ui/timeline';
import { conditionsAt } from './weather/conditions';
import { LAYERS, type ColorLayerId } from './weather/layers';
import { WeatherStore } from './weather/store';
import { openReader } from './weather/worker-reader';

const SHIP = 'Sample ship';
const RAD = Math.PI / 180;
/** Which value of the card belongs on the flag of the pin. */
const ON_FLAG: Record<ColorLayerId, number> = { wind: 0, waves: 1, swell: 2, currents: 3, rain: 4, clouds: 4 };

export async function start(): Promise<void> {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const box = document.getElementById('map')!;

  let back = (): boolean => false;
  onBack(() => back());
  serveTiles();
  const reader = openReader();
  const openStore = async (): Promise<WeatherStore> => WeatherStore.open('data/weather/', undefined, undefined, await reader);
  const [voyageData, store] = await Promise.all([loadVoyage(), keepTrying(openStore, { tell: tellConnection })]);
  const voyage = new Voyage(voyageData);
  const range = store.range('wind');
  const clock = new Clock(range);
  const start = voyage.at(clock.time);

  const quality = new Quality();
  const globe = new Globe(box, store, voyage, startRatio(box.clientWidth, box.clientHeight, devicePixelRatio));
  const { map } = globe;
  void loadPictures().then((pictures) => globe.setPictures(pictures));

  const sunUp = (ms: number): boolean => {
    const { lon, lat } = voyage.at(ms);
    const [x, y, z] = sunDirection(ms);
    // Up from half a degree below the horizon on, as in the tables.
    return x * Math.sin(lon * RAD) * Math.cos(lat * RAD) + y * Math.sin(lat * RAD) + z * Math.cos(lon * RAD) * Math.cos(lat * RAD) > -0.0145;
  };

  let place: Place | null = null;
  const ui = new Ui(document.getElementById('screen')!, range, daylight(range, sunUp, 20 * 60_000), {
    layer(id) {
      globe.setLayer(id);
      ui.setLayer(id, globe.pressure);
    },
    pressure(on) {
      globe.pressure = on;
      ui.setLayer(globe.layer, on);
    },
    play: () => clock.play(!clock.playing),
    seek: (ms) => clock.seek(ms),
    now: () => clock.goLive(),
    planet: () => {
      const { lng, lat } = map.getCenter();
      globe.toPlanet(lng, lat * 0.6);
    },
    ship: goToShip,
    closePlace: () => setPlace(null),
    test: () => testSmoothness(globe, clock, voyage, quality),
  }, aboutText(store.made, voyage.from, voyage.to));
  ui.setLayer(globe.layer, globe.pressure);

  const ship = new ShipMarker(map, SHIP, goToShip);
  const pin = new PinMarker(map);

  function goToShip(): void {
    setPlace(null);
    globe.following = true;
    const { lon, lat } = voyage.at(clock.time);
    globe.toPlace(lon, lat);
  }

  function setPlace(next: Place | null): void {
    place = next;
    if (next) globe.following = false;
    pin.put(next && [next.lon, next.lat]);
  }

  /** What lies on top goes first: a sheet, a tapped place, then one view further out. */
  back = () => {
    if (ui.back()) return true;
    if (!place) return globe.out();
    setPlace(null);
    return true;
  };

  map.on('click', ({ lngLat }) => {
    if (globe.weather < 0.5) return;
    const { lng, lat } = lngLat.wrap();
    setPlace({ lon: lng, lat });
  });

  let last = performance.now();
  let drawnAt = 0;
  let writtenAt = 0;
  let opened = false;
  let fadedAt = 0;

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const seconds = (now - last) / 1000;
    last = now;
    clock.tick(seconds, !globe.waiting(clock.time));
    const { time } = clock;
    globe.update(time);
    if (clock.playing) globe.lookAhead(time);
    ship.update(voyage.at(time), globe.weather);

    const view = globe.weather > 0.5 ? 'weather' : 'planet';
    ui.setView(view);
    if (view === 'planet' && place) setPlace(null);
    ui.setTime(time, clock.live, clock.playing, Date.now());
    ui.setFollowing(globe.following);
    // Numbers that change faster than this cannot be read.
    if (now - writtenAt > 120) {
      writtenAt = now;
      writeNumbers(time, view === 'weather');
    }
    // The planet stands still: draw it once a second to save the battery. The weather moves.
    const moving = globe.weather > 0 || clock.playing || !opened || now - fadedAt < 1500;
    if (moving || now - drawnAt > 1000) {
      drawnAt = now;
      map.triggerRepaint();
    }
    if (opened && (moving || map.isMoving()) && quality.tick(seconds)) globe.setQuality(LEVELS[quality.level]);
    if (opened) return;
    if (store.failing) tellConnection(true);
    if (globe.ready) open();
  }

  function writeNumbers(time: number, weather: boolean): void {
    const layer = store.layers[globe.layer];
    ui.setStatus(statusLine({ failing: store.failing, loading: globe.waiting(time), now: Date.now(), time, run: Date.parse(layer.run), source: layer.source, layer: LAYERS[globe.layer].label, layerEnd: store.range(globe.layer)[1], forecastEnd: range[1] }));
    if (!weather) return;
    const at = place ?? voyage.at(time);
    const conditions = conditionsAt(store, at.lon, at.lat, time);
    if (place) {
      ui.setPlace(place, conditions);
      const { value, unit, more } = readings(conditions)[ON_FLAG[globe.layer]];
      pin.text = globe.layer === 'clouds' ? more : `${value} ${unit}`;
    } else {
      ui.setShip(SHIP, voyage.at(time), conditions);
    }
  }

  /** One opening move: the planet turns until the ship is in front. */
  function open(): void {
    opened = true;
    fadedAt = performance.now();
    closeLoading();
    if (!calm) map.easeTo({ center: [start.lon, start.lat], zoom: zoomFor(globe.journey.fit, start.lat), duration: 2200, easing: (t) => 1 - (1 - t) ** 4 });
  }

  map.once('style.load', () => {
    const from = calm ? { lon: start.lon, lat: start.lat, zoom: 0 } : { lon: start.lon + 65, lat: start.lat * 0.3, zoom: -0.45 };
    map.jumpTo({ center: [from.lon, from.lat], zoom: zoomFor(globe.journey.fit + from.zoom, from.lat) });
  });
  requestAnimationFrame(frame);

  Object.assign(window, {
    shipGlobe: {
      map, globe, store, voyage, clock, quality, back,
      get journey() {
        return globe.journey;
      },
      setLayer(id: ColorLayerId, isobars = true) {
        globe.pressure = isobars;
        globe.setLayer(id);
        ui.setLayer(id, isobars);
      },
      ready: () => opened && globe.ready && !map.isMoving(),
    },
  });
}
