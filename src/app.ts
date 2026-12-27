import { sunAltitude } from './astro/sun';
import { Clock } from './clock';
import { loadPictures, loadPlaces, loadVoyage, serveTiles } from './data/assets';
import { lastErrors } from './errors';
import { Globe } from './globe';
import { Book, BOOK, type Port } from './log/book';
import { catchUp, onBoard } from './log/catch-up';
import { portFinder } from './log/ports';
import { Replay } from './log/replay';
import { diving, zoomFor } from './map/journey';
import { OwnerMarker, PinMarker, SHIP_PIXELS, ShipMarker } from './map/markers';
import { seaFrom } from './map/sea';
import { appVersion, inApp, onBack, showBars } from './native/app';
import { browserBackup, openBackup } from './native/backup';
import { browserDevice, openDevice } from './native/device';
import { openAlerts } from './native/alert';
import { download } from './native/download';
import { openPosition } from './native/position';
import { browserSaver, openSaver, type Saving } from './native/saver';
import { LEVELS, Quality, startRatio } from './quality';
import { ReplayDesk } from './replay-desk';
import { RouteDesk } from './route-desk';
import { choose, joinShip, leaveShip, settings } from './settings';
import { lastFix, typedFix, type ShipNow } from './ship/estimate';
import { samplePosition } from './ship/sample';
import { Voyage } from './ship/voyage';
import { ownerAt, UNDER_WAY } from './ship/owner';
import { ShipWatch } from './ship/watch';
import type { Moment } from './ship3d/moment';
import { Outlook } from './ship3d/outlook';
import { CALM } from './ship3d/sea-state';
import { ShipView, type Icon } from './ship3d/view';
import { testSmoothness } from './smoothness';
import { alertsFor } from './starlink/alerts';
import { Fleet } from './starlink/fleet';
import { Lookout } from './starlink/lookout';
import { Supply } from './starlink/supply';
import { SkyDesk } from './sky-desk';
import { StarlinkDesk } from './starlink-desk';
import { aboutText, CREDITS } from './ui/about';
import { AheadSheet } from './ui/ahead-sheet';
import { BackupSheet, type Restarted } from './ui/backup-sheet';
import { deckText } from './ui/deck-text';
import { Finder } from './ui/find';
import { FindSheet } from './ui/find-sheet';
import { Light, LIGHTS } from './ui/light';
import { closeLoading } from './ui/loading';
import { LogSheet } from './ui/log-sheet';
import { Ui, type Page, type Place } from './ui/panels';
import { PhoneCheck } from './ui/phone-check';
import { PositionSheet } from './ui/position-sheet';
import { ON_CARD, readings, WHEN_OPEN } from './ui/readings';
import { RecorderSheet } from './ui/recorder-sheet';
import { SavedSheet, savedText } from './ui/saved-sheet';
import { ShipSheet } from './ui/ship-sheet';
import { doubtText, reminded, shipText } from './ui/ship-text';
import { SourcesSheet } from './ui/sources-sheet';
import { statusLine } from './ui/status';
import { daylight } from './ui/timeline';
import { Welcome } from './ui/welcome';
import type { Runs } from './weather/catalogue';
import { rowsAhead } from './weather/ahead';
import { knownAt } from './weather/conditions';
import { Keeper } from './weather/keeper';
import type { ColorLayerId } from './weather/layers';
import { LiveWeather, startWorker } from './weather/live';
import { MUST, sailing } from './weather/plan';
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
/** Between looking whether a backup is due. */
const BACKUP = 60 * MINUTE;
/** Tells the page, when it starts again, that everything in it has come from a file. */
const RESTARTED = 'ship-globe-restarted';
/** Between looking where the sun stands. */
const SUN = 2000;
/** Ship view gets ready after the map has settled, and the words over it stay for a while. */
const SETTLED = 3000;
const READING = 5000;
/** Hours of forecast for a second of playing: the map shows how weather moves, Ship view how a sea grows. */
const PACE = { map: 6, ship: 2 };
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
      lost = store.lost = !yes;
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
  const vault = new DiskVault(indexedDB);
  const supply = new Supply(vault, download, () => saver.wifi(), () => watch.now());
  void supply.read();
  const fleet = new Fleet();
  const lookout = new Lookout(fleet, supply, (ms) => ownerAt(watch, ms), () => watch.now());
  const alerts = inApp ? openAlerts() : null;
  /** Android tells the owner of the next satellites, also while the app is closed. */
  const setAlerts = (): void => {
    const { chances } = lookout;
    if (!settings.alert) void alerts?.set([]);
    else if (chances) void alerts?.set(alertsFor(chances.passes, (ms) => ownerAt(watch, ms)?.course ?? null, settings.shipTime, watch.now()));
  };
  const keeper = new Keeper(weather, vault, () => saver.wifi(), { saving, ship: () => sailing((ms) => watch.at(ms), watch.now()), now: () => watch.now() });
  /** Without a connection there is nothing to save, but the app may have saved while it was closed. */
  const keep = (): void => {
    keepAt = performance.now() + KEEP;
    void (lost ? keeper.read() : keeper.look());
    if (saving() !== 'asked') void supply.look();
    if (settings.alert) void lookout.look().then((news) => news && setAlerts());
  };
  void keeper.read();

  let range = store.range(watch.now());
  const clock = new Clock(range, () => watch.now());

  const quality = new Quality();
  const globe = new Globe(box, store, startRatio(box.clientWidth, box.clientHeight, devicePixelRatio));
  const { map } = globe;
  let stars: Uint8Array | null = null;
  void loadPictures().then((pictures) => {
    globe.setPictures(pictures);
    watch.sea = seaFrom(pictures.water);
    stars = new Uint8Array(pictures.stars);
  });

  /** Before the first position: somewhere in the time zone that the device is set to. */
  const somewhere: Place = { lon: -new Date().getTimezoneOffset() / 4, lat: 12 };
  const home = (ms = clock.time): Place => watch.at(ms) ?? watch.status.me ?? somewhere;
  const shipName = (): string => settings.ship || (inApp ? 'My ship' : 'Sample ship');
  const name = (): string => (watch.status.mode === 'left' ? 'No ship' : shipName());

  const sunAt = (ms: number): number => (({ lon, lat }) => sunAltitude(ms, lon, lat))(home(ms));
  /** Its upper edge can be seen from this altitude on, as in the tables. */
  const sunUp = (ms: number): boolean => sunAt(ms) > -0.83;

  let place: Place | null = null;
  const ui = new Ui(document.getElementById('screen')!, range, {
    page: turnTo,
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
    trust: () => void position.trust(),
    left,
    join: () => welcome.open(''),
    look: () => shipSheet.open(settings),
    chart: leaveShipView,
    opened() {
      const at = place ?? (globe.following ? watch.at(clock.time) : null);
      if (at && !view.open) globe.uncover(at.lon, at.lat);
    },
    route: () => desk.open(),
    ahead: () => ahead.open(),
    log: () => void logSheet.open(),
    backup: () => void backup.open(),
    later: () => backup.later(),
    sail: () => place && void desk.sailTo(place),
    undoMove: () => desk.undo(),
    moveDone: () => desk.done(),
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
  globe.free = () => ui.free;
  light.look(sunAt(watch.now()));

  const positionSheet = new PositionSheet(ui.sheets, (place) => {
    clock.goLive();
    void position.type(typedFix(place, watch.status.ship, watch.now())).then(() => {
      // The map goes to the ship here, so the frame loop need not turn the planet to it.
      known = true;
      daysAt = -Infinity;
      if (view.open || replay.on || starlink.on || sky.on) return;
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
    dress();
    if (watch.status.gps !== 'ok') void position.allow();
  }, left, () => void backup.pick('welcome'));
  const shipSheet = new ShipSheet(ui.sheets, (look) => {
    choose(look);
    dress();
  });

  /** The owner works on no ship, from now on or since before they had this app. */
  function left(): void {
    const { recording } = watch.status;
    void position.choose('left').then(() => {
      const { joined, route } = settings;
      if (route) book.wasBound(joined, route, watch.now());
      leaveShip(watch.now(), recording);
      dress();
    });
  }

  const findSheet = new FindSheet(
    ui.sheets,
    async () => new Finder(await loadPlaces()),
    () => watch.at(watch.now()) ?? watch.status.me,
    (hit, bound) => {
      if (bound) return void desk.sailTo(hit);
      setPlace(hit);
      globe.toFound(hit.lon, hit.lat);
    },
  );

  const ahead = new AheadSheet(ui.sheets, {
    table: () => rowsAhead(range, watch),
    goal: () => settings.route?.to.name ?? null,
    rests: () => (lastFix(watch.status)?.speedKn ?? UNDER_WAY) < UNDER_WAY,
    near: (lon, lat) => store.near(lon, lat),
    lost: () => lost,
    source: (run) => statusLine({ lost, loading: false, now: watch.now(), time: watch.now(), from: { name: MODELS[recipeOf('wind', store.opinion).model].name, run }, layerEnd: Infinity }),
    show(ms) {
      setPlace(null);
      clock.seek(ms);
      const ship = watch.at(clock.time);
      if (!ship || view.open) return;
      globe.following = true;
      globe.toFound(ship.lon, ship.lat, 1);
    },
    port: () => void findSheet.open(true),
  });

  const book = new Book({ getItem: (name) => localStorage.getItem(name), setItem: (name, text) => localStorage.setItem(name, text) });
  let ports: Promise<Port> | undefined;
  const writeUp = async (): Promise<void> => catchUp(book, position.track, await (ports ??= loadPlaces().then(portFinder)), settings);
  const logSheet = new LogSheet(ui.sheets, book, {
    ships() {
      const before = settings.former.map(({ from, ship }) => ({ id: from, name: ship || 'Ship without a name', present: false })).reverse();
      return onBoard(settings) ? [{ id: settings.joined, name: shipName(), present: true }, ...before] : before;
    },
    catchUp: writeUp,
    goal: () => settings.route?.to.name ?? null,
    film: async (voyage) => Replay.of(await position.track(...voyage.span), voyage),
    run(film, title, voyage) {
      if (view.open) leaveShipView();
      replay.open(film, title, voyage);
    },
    recording: () => watch.status.recording,
    now: () => watch.now(),
  });

  /** The page is about to start again. Nothing may be written over what it will find. */
  let leaving = false;
  const backup = new BackupSheet(ui.sheets, inApp ? openBackup() : browserBackup(), {
    settings,
    choose,
    async log() {
      // Without the newest voyage it is still a logbook.
      await writeUp().catch(() => {});
      return localStorage.getItem(BOOK);
    },
    restart(next, log, why) {
      leaving = true;
      choose(next);
      if (log === null) localStorage.removeItem(BOOK);
      else localStorage.setItem(BOOK, log);
      sessionStorage.setItem(RESTARTED, why);
      location.reload();
    },
    now: () => watch.now(),
  });

  const device = inApp ? openDevice() : browserDevice();
  const recorder = new RecorderSheet(ui.sheets, position, device, watch);
  const savedSheet = new SavedSheet(ui.sheets, keeper, saver, saving, (saving) => {
    choose({ saving });
    void saver.plan(saving);
    keep();
  });
  const check = new PhoneCheck(ui.sheets, device, position, saver, keeper, watch, appVersion(), () => testSmoothness(globe, clock, home(), quality, { view, enter: goToShip, leave: leaveShipView }), () => fadedAt);

  const sources = new SourcesSheet(ui.sheets, {
    net: () => device.net(),
    weather: lookForWeather,
    runs: () => forecasts,
    satellites: () => ({ at: supply.list?.at ?? null, trouble: supply.trouble }),
    look: () => supply.look(true),
    device: check.report,
    errors: lastErrors,
  });
  ui.sheets.add('credits', 'Credits', CREDITS);

  const marker = new ShipMarker(map, goToShip);
  const outlook = new Outlook();
  const view = new ShipView(document.getElementById('ship-view')!, () => stars, calm);
  view.onleave = leaveShipView;
  view.onfail = () => say('This device could not draw your ship');
  view.onwalk = () => settings.walked || choose({ walked: true });
  /** The ship on the map and in Ship view gets its name and its looks. */
  function dress(): void {
    const { ship, size, paint, laden } = settings;
    marker.name = shipName();
    view.setShip({ ...size, paint, laden, name: (ship ?? '').toUpperCase() });
  }
  dress();
  const owner = new OwnerMarker(map);
  const pin = new PinMarker(map);
  const desk = new RouteDesk({
    watch, globe, ui, say,
    findPort: () => void findSheet.open(true),
    closePlace: () => setPlace(null),
    toMap: () => view.open && leaveShipView(),
    mapInSight: () => opened && !view.active,
    ended: (route) => book.wasBound(settings.joined, route, watch.now()),
  });
  const replay = new ReplayDesk({
    screen: document.getElementById('screen')!,
    globe, marker, ui,
    closed() {
      line = null;
      logSheet.back();
    },
  });

  const starlink = new StarlinkDesk({
    screen: document.getElementById('screen')!,
    globe, fleet, supply, lookout, watch,
    clouds: (lon, lat, ms) => knownAt(store.near(lon, lat), lon, lat, ms, ['clouds']).clouds,
    shipTime: () => settings.shipTime,
    alert: alerts && {
      get on() {
        return settings.alert;
      },
      get closed() {
        return saving() !== 'asked';
      },
      async turn(on) {
        const may = !on || (await alerts.allow());
        choose({ alert: on && may });
        setAlerts();
        return may;
      },
    },
    onnews: setAlerts,
  });

  const sky = new SkyDesk({
    screen: document.getElementById('screen')!,
    watch, fleet, lookout, light, calm,
    stars: () => stars,
    lens: async () => (await device.facts()).lens,
    awake: (on) => void device.awake({ on }),
  });

  /** Turns to another page. What is open on this one goes first. */
  function turnTo(page: Page): void {
    if (page === ui.page) return page === 'starlink' ? starlink.toOwner() : undefined;
    // A replay goes back to the logbook, which is not wanted now.
    if (replay.close()) ui.sheets.close();
    desk.done();
    ui.closeOthers();
    setPlace(null);
    if (view.open) leaveShipView();
    if (starlink.on) starlink.close();
    if (sky.on) sky.close();
    // The way of the ship is drawn again.
    line = null;
    ui.setPage(page);
    if (page === 'starlink') starlink.open();
    if (page === 'sky') sky.open();
  }

  /** One view closer to the ship. After the closest one on the map comes Ship view. */
  function goToShip(): void {
    if (desk.moving || replay.on || starlink.on || sky.on) return;
    const ship = watch.at(clock.time);
    if (!ship) return watch.status.mode === 'left' ? welcome.open('') : positionSheet.open(null);
    setPlace(null);
    globe.following = true;
    const icon = iconOf(ship);
    if (!globe.toPlace(ship.lon, ship.lat)) view.enter(icon, (moment = momentAt(ship, clock.time)), quality.level);
  }

  /** Back to the closest view of the map, with the ship in the middle. */
  function leaveShipView(): void {
    const ship = watch.at(clock.time);
    if (ship) globe.putAt(ship.lon, ship.lat);
    view.leave(ship && iconOf(ship));
  }

  function iconOf({ lon, lat }: Place): Icon {
    const { x, y } = map.project([lon, lat]);
    return { x, y, pixels: SHIP_PIXELS };
  }

  /** The ship in the sea of the forecast. */
  function momentAt({ lon, lat, course, speedKn, sure }: ShipNow, ms: number): Moment {
    const near = store.near(lon, lat);
    outlook.read(near, sure === 'last-known' || sure === 'unsaved' ? null : { lon, lat }, ms);
    if (clock.playing) outlook.ahead(near, ms);
    return { ms, lon, lat, course: course ?? 0, speedKn, sea: outlook.sea ?? CALM, clouds: outlook.clouds, rain: outlook.rain };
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
    if (ui.sheets.close() || replay.close() || desk.done() || ui.closeOthers()) return true;
    if (starlink.on) {
      if (!starlink.release()) turnTo('ship');
      return true;
    }
    if (sky.on) {
      if (!sky.release()) turnTo('ship');
      return true;
    }
    if (view.open) {
      leaveShipView();
      return true;
    }
    if (!place) return globe.out();
    setPlace(null);
    return true;
  };

  map.on('click', ({ lngLat, point }) => {
    if (starlink.on) return starlink.tapped(point.x, point.y);
    if (globe.weather < 0.5 || desk.moving || replay.on) return;
    const { lng, lat } = lngLat.wrap();
    setPlace({ lon: lng, lat });
  });

  // Whoever pinches closer than any view of the map wants to see the ship itself.
  map.on('zoom', ({ originalEvent }) => {
    const ship = originalEvent && !view.open && !desk.moving && !replay.on && !starlink.on && watch.at(clock.time);
    if (!ship || !diving(globe.size, globe.sees(ship.lon, ship.lat), ship.speedKn >= UNDER_WAY)) return;
    // The fingers are still on the map, but it no longer listens to them.
    map.stop();
    map.touchZoomRotate.disable();
    map.touchZoomRotate.enable();
    goToShip();
  });

  /** What Ship view shows, and since when the time in it has been still. */
  let moment: Moment;
  let ranAt = 0;
  /** Words over the picture, until this moment. */
  let said = { text: '', until: 0 };
  function say(text: string): void {
    said = { text, until: performance.now() + READING };
  }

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
    if (leaving) return;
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
    if (now - sunLookedAt > SUN) {
      sunLookedAt = now;
      light.look(sunAt(watch.now()));
      if (opened && !replay.on) light.explain();
    }
    const { mode, me, recording, doubt } = watch.status;
    ui.setDoubt(doubt && doubtText(doubt));
    /** GPS has seen the owner there a moment ago. */
    const seen = !!me && watch.now() - me.time < OWNER_FRESH;
    // The satellites are always those of the present moment.
    if (starlink.on && !view.active) {
      const ship = watch.at(watch.now());
      marker.update(ship, 0);
      owner.update(me, seen, ship);
      if (!starlink.frame(now)) return;
      map.triggerRepaint();
      if (map.isMoving() && quality.tick(seconds)) globe.setQuality(LEVELS[quality.level]);
      return;
    }
    if (sky.on && !view.active) return sky.frame(now);
    // While the past runs, the clock and everything about the present stand still. Ship view leaves first.
    if (replay.on && !view.active) {
      const moving = replay.frame(seconds);
      draw(now, moving);
      if (moving && quality.tick(seconds)) globe.setQuality(LEVELS[quality.level]);
      return;
    }
    const before = clock.time;
    clock.pace = view.open ? PACE.ship : PACE.map;
    clock.tick(seconds, view.open ? !outlook.waits : !globe.waiting(before));
    const { time } = clock;
    if (Math.abs(time - before) > seconds * MINUTE) ranAt = now;
    const ship = watch.at(time);
    const here = ship ?? me;
    if (here && !known) shipFound(here);
    if (!!here !== known || now - daysAt > MINUTE) {
      known = !!here;
      daysAt = now;
      ui.setRange(range, daylight(range, sunUp, 20 * MINUTE));
    }
    desk.update();
    if (watch.line !== line) globe.route.setPieces((line = watch.line));
    globe.route.sailed = ship?.miles ?? 0;
    if (view.active) {
      if (ship) moment = momentAt(ship, time);
      else if (view.open) leaveShipView();
      view.update(seconds, moment, now - ranAt < 300);
    }
    // Under Ship view the map rests.
    const { covers } = view;
    box.style.visibility = covers ? 'hidden' : '';
    if (!covers) {
      globe.update(time, ship);
      if (clock.playing) globe.lookAhead(time);
      marker.update(ship, globe.weather);
      // Nobody knows where the owner was or will be at another time.
      owner.update(clock.live ? me : null, seen, ship);
    }

    const shows = view.open ? 'ship' : globe.weather > 0.5 ? 'weather' : 'planet';
    ui.setView(shows);
    ui.setNote(now < said.until ? said.text : view.late ? 'Getting your ship ready' : covers && !settings.walked ? 'Drag to walk around your ship' : '');
    if (shows === 'planet' && place && !globe.flying) setPlace(null);
    if (opened && ship && shows === 'weather' && now - fadedAt > SETTLED && !map.isMoving()) view.prepare(quality.level);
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
    // The planet stands still, but the weather moves.
    const moving = globe.weather > 0 || clock.playing || desk.moving || !opened || now - fadedAt < 1500;
    if (!covers) draw(now, moving);
    if (opened && !view.active && (moving || map.isMoving()) && quality.tick(seconds)) globe.setQuality(LEVELS[quality.level]);
    if (!opened && globe.ready) open();
  }

  /** Draws the map again. While it stands still, once a second saves the battery. */
  function draw(now: number, moving: boolean): void {
    if (!moving && now - drawnAt <= 1000) return;
    drawnAt = now;
    map.triggerRepaint();
  }

  function writeNumbers(time: number): void {
    const ship = watch.at(time);
    const at = place ?? ship;
    // Ship view lives from what is there around the ship. The map is not asked, so that it loads nothing.
    const deck = view.open;
    const near = at && store.near(at.lon, at.lat, deck || !clock.playing);
    const layer = deck ? 'wind' : globe.layer;
    const pair = deck ? near?.pair(layer, time) : globe.shown(time);
    const from = pair ? { name: MODELS[pair.a.model].name, run: Math.min(pair.a.run, pair.b.run) } : undefined;
    const other = recipeOf(layer, store.opinion === 'first' ? 'second' : 'first').model;
    ui.setStatus(
      statusLine({
        lost, loading: !pair?.exact, now: watch.now(), time, from, layerEnd: store.last(layer),
        savedUntil: MUST.includes(layer) ? keeper.saved?.until : keeper.saved?.restUntil,
      }),
      other === recipeOf(layer, store.opinion).model ? undefined : MODELS[other].full,
    );

    // The ship's numbers are asked for on the planet already, so that they are there when the card slides in.
    const wanted = [...ON_CARD, 'clouds', layer, ...(ui.opened ? WHEN_OPEN : [])] as const;
    const conditions = at && knownAt(near!, at.lon, at.lat, time, wanted);
    desk.write();
    if (ui.sheets.shown === 'ahead') ahead.look();
    if (deck) ui.setSea(deckText(outlook, ship?.course ?? null));
    if (place) {
      ui.setPlace(place, conditions!, watch.status.mode !== 'left' && !!watch.at(watch.now()));
      const { value, unit } = readings(conditions!)[layer];
      pin.text = `${value} ${unit}`;
    } else {
      ui.setShip(name(), ship, reminded(shipText(ship, watch.status, watch.now(), time), clock.live ? backup.due : null), clock.live && !!watch.status.open, conditions);
    }
  }

  /** One opening move: the planet turns until the ship is in front. */
  function open(): void {
    opened = true;
    fadedAt = performance.now();
    keepAt = fadedAt + KEEP_FIRST;
    closeLoading();
    const { lon, lat } = home();
    if (!calm) map.easeTo({ center: [lon, lat], zoom: zoomFor(globe.journey.fit, lat), duration: 2200, easing: (t) => 1 - (1 - t) ** 4 });
    void backup.look();
    setInterval(() => void backup.look(), BACKUP);
    const restarted = sessionStorage.getItem(RESTARTED) as Restarted | null;
    sessionStorage.removeItem(RESTARTED);
    if (inApp && settings.ship === null && watch.status.mode !== 'left') welcome.open('', true);
    else if (restarted) void backup.open(restarted);
  }

  map.once('style.load', () => {
    const { lon, lat } = home();
    const from = calm ? { lon, lat, zoom: 0 } : { lon: lon + 65, lat: lat * 0.3, zoom: -0.45 };
    map.jumpTo({ center: [from.lon, from.lat], zoom: zoomFor(globe.journey.fit + from.zoom, from.lat) });
  });
  requestAnimationFrame(frame);

  Object.assign(window, {
    shipGlobe: {
      map, globe, store, watch, clock, quality, keeper, back, view, outlook, settings, desk, replay, starlink, sky, supply, fleet,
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
