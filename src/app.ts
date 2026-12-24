import { sunDirection } from './astro/sun';
import { Clock } from './clock';
import { loadPictures, loadVoyage, serveTiles } from './data/assets';
import { keepTrying } from './data/retry';
import { Globe } from './globe';
import { PinMarker, ShipMarker } from './map/markers';
import { zoomFor } from './map/journey';
import { seaFrom } from './map/sea';
import { appVersion, inApp, onBack } from './native/app';
import { browserDevice, openDevice } from './native/device';
import { openPosition } from './native/position';
import { LEVELS, Quality, startRatio } from './quality';
import { choose, settings } from './settings';
import { typedFix } from './ship/estimate';
import { samplePosition } from './ship/sample';
import { Voyage } from './ship/voyage';
import { ShipWatch } from './ship/watch';
import { testSmoothness } from './smoothness';
import { aboutText } from './ui/about';
import { closeLoading, tellConnection } from './ui/loading';
import { Ui, type Place } from './ui/panels';
import { PhoneCheck } from './ui/phone-check';
import { PositionSheet } from './ui/position-sheet';
import { readings } from './ui/readings';
import { RecorderSheet } from './ui/recorder-sheet';
import { shipText } from './ui/ship-text';
import { statusLine } from './ui/status';
import { daylight } from './ui/timeline';
import { Welcome } from './ui/welcome';
import { conditionsAt } from './weather/conditions';
import { LAYERS, type ColorLayerId } from './weather/layers';
import { WeatherStore } from './weather/store';
import { openReader } from './weather/worker-reader';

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
  const [position, store] = await Promise.all([inApp ? openPosition() : loadVoyage().then((data) => samplePosition(new Voyage(data))), keepTrying(openStore, { tell: tellConnection })]);
  const watch = new ShipWatch(position);
  await watch.heard;
  const range = store.range('wind');
  const clock = new Clock(range, () => watch.now());

  const quality = new Quality();
  const globe = new Globe(box, store, startRatio(box.clientWidth, box.clientHeight, devicePixelRatio));
  const { map } = globe;
  void loadPictures().then((pictures) => {
    globe.setPictures(pictures);
    watch.sea = seaFrom(pictures.water);
  });

  /** Before the first position: somewhere in the time zone that the device is set to. */
  const somewhere: Place = { lon: -new Date().getTimezoneOffset() / 4, lat: 12 };
  const home = (ms = clock.time): Place => watch.at(ms) ?? somewhere;
  const name = (): string => settings.ship || (inApp ? 'My ship' : 'Sample ship');

  const sunUp = (ms: number): boolean => {
    const { lon, lat } = home(ms);
    const [x, y, z] = sunDirection(ms);
    // Up from half a degree below the horizon on, as in the tables.
    return x * Math.sin(lon * RAD) * Math.cos(lat * RAD) + y * Math.sin(lat * RAD) + z * Math.cos(lon * RAD) * Math.cos(lat * RAD) > -0.0145;
  };

  let place: Place | null = null;
  const ui = new Ui(document.getElementById('screen')!, range, {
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
    allow: () => void position.allow(),
    type: () => positionSheet.open(watch.status.ship),
    rename: () => welcome.open(settings.ship),
    recorder: () => void recorder.open(),
    check: () => void check.open(),
  }, aboutText(!inApp));
  ui.setLayer(globe.layer, globe.pressure);

  const positionSheet = new PositionSheet(ui.sheets, (place) => {
    clock.goLive();
    void position.type(typedFix(place, watch.status.ship, watch.now())).then(() => {
      // The map goes to the ship here, so the frame loop need not turn the planet to it.
      known = true;
      daysAt = -Infinity;
      setPlace(null);
      globe.following = true;
      globe.toPlace(place.lon, place.lat);
    });
  });
  const welcome = new Welcome(ui.sheets, (ship) => {
    choose({ ship });
    marker.name = name();
    if (watch.status.gps !== 'ok') void position.allow();
  });

  const device = inApp ? openDevice() : browserDevice();
  const recorder = new RecorderSheet(ui.sheets, position, device, watch);
  const check = new PhoneCheck(ui.sheets, device, position, watch, appVersion(), () => testSmoothness(globe, clock, home(), quality));

  const marker = new ShipMarker(map, goToShip);
  marker.name = name();
  const pin = new PinMarker(map);

  function goToShip(): void {
    const ship = watch.at(clock.time);
    if (!ship) return positionSheet.open(null);
    setPlace(null);
    globe.following = true;
    globe.toPlace(ship.lon, ship.lat);
  }

  /** The first position has come: turns to the ship, unless the owner is looking elsewhere. */
  function shipFound({ lon, lat }: Place): void {
    if (!opened || !globe.following) return;
    if (globe.weather > 0.5) globe.toPlace(lon, lat);
    else globe.toPlanet(lon, lat);
  }

  function setPlace(next: Place | null): void {
    place = next;
    if (next) globe.following = false;
    pin.put(next && [next.lon, next.lat]);
  }

  /** What lies on top goes first: a sheet, a tapped place, then one view further out. */
  back = () => {
    if (ui.sheets.close()) return true;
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
  let daysAt = -Infinity;
  let known = false;
  let line: typeof watch.line | null = null;
  let opened = false;
  let fadedAt = 0;

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const seconds = (now - last) / 1000;
    last = now;
    clock.tick(seconds, !globe.waiting(clock.time));
    const { time } = clock;
    const ship = watch.at(time);
    if (ship && !known) shipFound(ship);
    if (!!ship !== known || now - daysAt > 60_000) {
      known = !!ship;
      daysAt = now;
      ui.setDays(daylight(range, sunUp, 20 * 60_000));
    }
    if (watch.line !== line) globe.route.setPieces((line = watch.line));
    globe.route.sailed = ship?.miles ?? 0;
    globe.update(time, ship);
    if (clock.playing) globe.lookAhead(time);
    marker.update(ship, globe.weather);

    const view = globe.weather > 0.5 ? 'weather' : 'planet';
    ui.setView(view);
    if (view === 'planet' && place) setPlace(null);
    ui.setTime(time, clock.live, clock.playing, watch.now());
    ui.setFollowing(globe.following);
    ui.setRecording(watch.status.recording);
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
    ui.setStatus(statusLine({ failing: store.failing, loading: globe.waiting(time), now: watch.now(), time, run: Date.parse(layer.run), source: layer.source, layer: LAYERS[globe.layer].label, layerEnd: store.range(globe.layer)[1], forecastEnd: range[1] }));
    if (place) {
      const conditions = conditionsAt(store, place.lon, place.lat, time);
      ui.setPlace(place, conditions);
      const { value, unit, more } = readings(conditions)[ON_FLAG[globe.layer]];
      pin.text = globe.layer === 'clouds' ? more : `${value} ${unit}`;
    } else {
      const ship = watch.at(time);
      const conditions = weather && ship ? conditionsAt(store, ship.lon, ship.lat, time) : null;
      ui.setShip(name(), ship, shipText(ship, watch.status, watch.now(), time), watch.status.gps === 'off', conditions);
    }
  }

  /** One opening move: the planet turns until the ship is in front. */
  function open(): void {
    opened = true;
    fadedAt = performance.now();
    closeLoading();
    const { lon, lat } = home();
    if (!calm) map.easeTo({ center: [lon, lat], zoom: zoomFor(globe.journey.fit, lat), duration: 2200, easing: (t) => 1 - (1 - t) ** 4 });
    if (inApp && !settings.ship) welcome.open('');
  }

  map.once('style.load', () => {
    const { lon, lat } = home();
    const from = calm ? { lon, lat, zoom: 0 } : { lon: lon + 65, lat: lat * 0.3, zoom: -0.45 };
    map.jumpTo({ center: [from.lon, from.lat], zoom: zoomFor(globe.journey.fit + from.zoom, from.lat) });
  });
  requestAnimationFrame(frame);

  Object.assign(window, {
    shipGlobe: {
      map, globe, store, watch, clock, quality, back,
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
