import { sunAltitude } from './astro/sun';
import { Clock } from './clock';
import { loadPictures, loadPlaces, loadVoyage, serveTiles } from './data/assets';
import { lastErrors } from './errors';
import { Globe } from './globe';
import { OwnerMarker, PinMarker, ShipMarker } from './map/markers';
import { zoomFor } from './map/journey';
import { seaFrom } from './map/sea';
import { appVersion, inApp, onBack, showBars } from './native/app';
import { browserDevice, openDevice } from './native/device';
import { openPosition } from './native/position';
import { browserSaver, openSaver, type Saving } from './native/saver';
import { LEVELS, Quality, startRatio } from './quality';
import { choose, joinShip, leaveShip, settings } from './settings';
import { typedFix } from './ship/estimate';
import { samplePosition } from './ship/sample';
import { Voyage } from './ship/voyage';
import { ShipWatch } from './ship/watch';
import { testSmoothness } from './smoothness';
import { aboutText, CREDITS } from './ui/about';
import { Finder } from './ui/find';
import { FindSheet } from './ui/find-sheet';
import { Light, LIGHTS } from './ui/light';
import { closeLoading } from './ui/loading';
import { Ui, type Place } from './ui/panels';
import { PhoneCheck } from './ui/phone-check';
import { PositionSheet } from './ui/position-sheet';
import { ON_CARD, readings, WHEN_OPEN } from './ui/readings';
import { RecorderSheet } from './ui/recorder-sheet';
import { SavedSheet, savedText } from './ui/saved-sheet';
import { shipText } from './ui/ship-text';
import { SourcesSheet } from './ui/sources-sheet';
import { statusLine } from './ui/status';
import { daylight } from './ui/timeline';
import { Welcome } from './ui/welcome';
import type { Runs } from './weather/catalogue';
import { conditionsAt } from './weather/conditions';
import { Keeper } from './weather/keeper';
import type { ColorLayerId } from './weather/layers';
import { LiveWeather, startWorker } from './weather/live';
import { MUST } from './weather/plan';
import { MODELS, recipeOf } from './weather/sources';
import { WeatherStore } from './weather/store';
import { DiskVault } from './weather/vault';

const MINUTE = 60_000;
/** Milliseconds between looking for a new forecast, and between looking for a lost server. */
const LOOK = 30 * MINUTE;
const LOOK_AGAIN = MINUTE;
/** Between looking whether a save is due, and before the first time: the map comes first. */
const KEEP = 5 * MINUTE;
const KEEP_FIRST = 20_000;
/** Between looking where the sun stands. */
const SUN = 2000;
/** Ashore the recorder looks every ten minutes. After longer than this, GPS has lost the owner. */
const OWNER_FRESH = 15 * MINUTE;

export async function start(): Promise<void> {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const box = document.getElementById('map')!;

  let back = (): boolean => false;
  onBack(() => back());
  serveTiles();
  const worker = startWorker();
  const position = inApp ? await openPosition() : samplePosition(new Voyage(await loadVoyage()));
  const watch = new ShipWatch(position);
  await watch.heard;

  /** The weather server did not answer the last time. */
  let lost = false;
  let lookedAt = -Infinity;
  let forecasts: Runs = {};
  /** When to look whether a save is due. */
  let keepAt = Infinity;
  const store = new WeatherStore((ask, wait) => weather.frame(ask, wait));
  const weather = new LiveWeather(worker, () => watch.now(), {
    runs(runs) {
      forecasts = runs;
      store.setRuns(runs, watch.now());
    },
    reached(yes) {
      if (yes && lost) {
        store.answered();
        keepAt = 0;
      }
      lost = !yes;
    },
  });
  const lookForWeather = (): Promise<boolean> => {
    lookedAt = performance.now();
    return weather.refresh().catch(() => false);
  };
  void lookForWeather();
  addEventListener('online', () => void lookForWeather());

  const saver = inApp ? openSaver() : browserSaver();
  const saving = (): Saving => settings.saving ?? (inApp ? 'normal' : 'asked');
  // Should Android refuse, the app still saves while it is open.
  saver.plan(saving()).catch(() => {});
  const keeper = new Keeper(weather, new DiskVault(indexedDB), () => saver.wifi(), { saving, ship: () => watch.at(watch.now()), now: () => watch.now() });
  /** Without a connection there is nothing to save, but the app may have saved while it was closed. */
  const keep = (): void => {
    keepAt = performance.now() + KEEP;
    void (lost ? keeper.read() : keeper.look());
  };
  void keeper.read();

  let range = store.range(watch.now());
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
  const home = (ms = clock.time): Place => watch.at(ms) ?? watch.status.me ?? somewhere;
  const name = (): string => (watch.status.mode === 'left' ? 'No ship' : settings.ship || (inApp ? 'My ship' : 'Sample ship'));

  const sunAt = (ms: number): number => (({ lon, lat }) => sunAltitude(ms, lon, lat))(home(ms));
  /** Its upper edge can be seen from this altitude on, as in the tables. */
  const sunUp = (ms: number): boolean => sunAt(ms) > -0.83;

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
    opinion: () => (store.opinion = store.opinion === 'first' ? 'second' : 'first'),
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
    aboard: () => void position.choose('aboard'),
    ashore: () => void position.choose('ashore'),
    notSailed: () => void position.notSailed(),
    dismiss: () => void position.dismiss(),
    left,
    join: () => welcome.open(''),
    rename: () => welcome.open(settings.ship ?? ''),
    recorder: () => void recorder.open(),
    saved: () => void savedSheet.open(),
    find: () => void findSheet.open(),
    light: () => light.open(),
    check: () => void check.open(),
    sources: () => sources.open(),
    credits: () => ui.sheets.show('credits'),
  }, aboutText(!inApp));
  ui.setLayer(globe.layer, globe.pressure);
  const light = new Light(ui.sheets, (screen) => {
    globe.field.red = ui.red = screen === 'red';
    ui.setLayer(globe.layer, globe.pressure);
    showBars(screen !== 'red');
  });
  light.look(sunAt(watch.now()));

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
    if (watch.status.mode === 'left') {
      joinShip(ship, watch.now());
      void position.choose('aboard').then(() => (settings.record ? position.record(true) : undefined));
    } else {
      choose({ ship });
    }
    marker.name = ship || 'My ship';
    if (watch.status.gps !== 'ok') void position.allow();
  }, left);

  /** The owner works on no ship, from now on or since before they had this app. */
  function left(): void {
    const { recording } = watch.status;
    void position.choose('left').then(() => leaveShip(watch.now(), recording));
  }

  const findSheet = new FindSheet(
    ui.sheets,
    async () => new Finder(await loadPlaces()),
    () => watch.at(watch.now()) ?? watch.status.me,
    (hit) => {
      setPlace(hit);
      globe.toFound(hit.lon, hit.lat);
    },
  );

  const device = inApp ? openDevice() : browserDevice();
  const recorder = new RecorderSheet(ui.sheets, position, device, watch);
  const savedSheet = new SavedSheet(ui.sheets, keeper, saver, saving, (saving) => {
    choose({ saving });
    void saver.plan(saving);
    keep();
  });
  const check = new PhoneCheck(ui.sheets, device, position, saver, keeper, watch, appVersion(), () => testSmoothness(globe, clock, home(), quality));

  const sources = new SourcesSheet(ui.sheets, { net: () => device.net(), weather: lookForWeather, runs: () => forecasts, device: check.report, errors: lastErrors });
  ui.sheets.add('credits', 'Credits', CREDITS);

  const marker = new ShipMarker(map, goToShip);
  marker.name = name();
  const owner = new OwnerMarker(map);
  const pin = new PinMarker(map);

  function goToShip(): void {
    const ship = watch.at(clock.time);
    if (!ship) return watch.status.mode === 'left' ? welcome.open('') : positionSheet.open(null);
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
    pin.put(next);
  }

  /** What lies on top goes first: a sheet, a tapped place, then one view further out. */
  back = () => {
    if (ui.sheets.close() || ui.closeOthers()) return true;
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
  let sunLookedAt = 0;
  let known = false;
  let line: typeof watch.line | null = null;
  let opened = false;
  let fadedAt = 0;

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const seconds = (now - last) / 1000;
    last = now;
    // Also right after the screen was off for longer than this.
    if (now - lookedAt > (lost ? LOOK_AGAIN : LOOK)) void lookForWeather();
    if (opened && now > keepAt) keep();
    const next = store.range(watch.now());
    if (next[0] !== range[0] || next[1] !== range[1]) {
      clock.setRange((range = next));
      daysAt = -Infinity;
    }
    clock.tick(seconds, !globe.waiting(clock.time));
    const { time } = clock;
    const ship = watch.at(time);
    const { mode, me, recording } = watch.status;
    const here = ship ?? me;
    if (here && !known) shipFound(here);
    if (!!here !== known || now - daysAt > MINUTE) {
      known = !!here;
      daysAt = now;
      ui.setRange(range, daylight(range, sunUp, 20 * MINUTE));
    }
    if (now - sunLookedAt > SUN) {
      sunLookedAt = now;
      light.look(sunAt(watch.now()));
      if (opened) light.explain();
    }
    if (watch.line !== line) globe.route.setPieces((line = watch.line));
    globe.route.sailed = ship?.miles ?? 0;
    globe.update(time, ship);
    if (clock.playing) globe.lookAhead(time);
    marker.update(ship, globe.weather);
    // Nobody knows where the owner was or will be at another time.
    owner.update(clock.live ? me : null, !!me && watch.now() - me.time < OWNER_FRESH, ship);

    const view = globe.weather > 0.5 ? 'weather' : 'planet';
    ui.setView(view);
    if (view === 'planet' && place && !globe.flying) setPlace(null);
    ui.setTime(time, clock.live, clock.playing, watch.now());
    ui.setFollowing(globe.following);
    ui.setMode(inApp ? mode : 'sample');
    ui.setRecording(recording);
    ui.setSaved(savedText(keeper, saving()).short);
    ui.setLight(LIGHTS[settings.light]);
    // Numbers that change faster than this cannot be read.
    if (opened && now - writtenAt > 120) {
      writtenAt = now;
      writeNumbers(time);
    }
    // The planet stands still: draw it once a second to save the battery. The weather moves.
    const moving = globe.weather > 0 || clock.playing || !opened || now - fadedAt < 1500;
    if (moving || now - drawnAt > 1000) {
      drawnAt = now;
      map.triggerRepaint();
    }
    if (opened && (moving || map.isMoving()) && quality.tick(seconds)) globe.setQuality(LEVELS[quality.level]);
    if (!opened && globe.ready) open();
  }

  function writeNumbers(time: number): void {
    const { layer } = globe;
    const pair = globe.shown(time);
    const from = pair && { name: MODELS[pair.a.model].name, run: Math.min(pair.a.run, pair.b.run) };
    const other = recipeOf(layer, store.opinion === 'first' ? 'second' : 'first').model;
    ui.setStatus(
      statusLine({
        lost, loading: !pair?.exact, now: watch.now(), time, from: from ?? undefined, layerEnd: store.last(layer),
        savedUntil: MUST.includes(layer) ? keeper.saved?.until : keeper.saved?.restUntil,
      }),
      other === recipeOf(layer, store.opinion).model ? undefined : MODELS[other].full,
    );

    const ship = watch.at(time);
    const at = place ?? ship;
    // The ship's numbers are asked for on the planet already, so that they are there when the card slides in.
    const wanted = [...ON_CARD, 'clouds', layer, ...(ui.opened ? WHEN_OPEN : [])] as const;
    const conditions = at && conditionsAt(store.near(at.lon, at.lat, !clock.playing), at.lon, at.lat, time, wanted);
    if (place) {
      ui.setPlace(place, conditions!);
      const { value, unit } = readings(conditions!)[layer];
      pin.text = `${value} ${unit}`;
    } else {
      ui.setShip(name(), ship, shipText(ship, watch.status, watch.now(), time), clock.live && !!watch.status.open, conditions);
    }
  }

  /** One opening move: the planet turns until the ship is in front. */
  function open(): void {
    opened = true;
    fadedAt = performance.now();
    keepAt = fadedAt + KEEP_FIRST;
    performance.mark('planet');
    closeLoading();
    const { lon, lat } = home();
    if (!calm) map.easeTo({ center: [lon, lat], zoom: zoomFor(globe.journey.fit, lat), duration: 2200, easing: (t) => 1 - (1 - t) ** 4 });
    if (inApp && settings.ship === null && watch.status.mode !== 'left') welcome.open('', true);
  }

  map.once('style.load', () => {
    const { lon, lat } = home();
    const from = calm ? { lon, lat, zoom: 0 } : { lon: lon + 65, lat: lat * 0.3, zoom: -0.45 };
    map.jumpTo({ center: [from.lon, from.lat], zoom: zoomFor(globe.journey.fit + from.zoom, from.lat) });
  });
  requestAnimationFrame(frame);

  Object.assign(window, {
    shipGlobe: {
      map, globe, store, watch, clock, quality, keeper, back,
      get journey() {
        return globe.journey;
      },
      get lost() {
        return lost;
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
