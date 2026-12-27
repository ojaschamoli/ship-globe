/**
 * Stands in for the Android side of the app, with the same calls that the real one answers.
 * Runs in the page before anything else. Tests steer it through window.device.
 */
export function pretendDevice() {
  const heard = {};
  const device = (window.device = {
    /** Every call from the page, newest last. */
    calls: [],
    status: { mode: 'aboard', since: 0, ship: null, me: null, open: null, doubt: null, heading: null, saved: null, recording: false, clockOffset: 0, gps: 'searching', satellites: { seen: 0, used: 0, firstFixMs: null } },
    /** Saved positions, oldest first: time, latitude, longitude, speed, course. */
    track: [],
    /** The present ship's own ones begin then. */
    joined: 0,
    cabin: { tries: 288, found: 281, longestGapMin: 95 },
    /** The backup file that was written last, or that the owner chooses next: when it was made, what the page had put into it, and the track. */
    file: null,
    /** What the last restore has replaced. */
    replaced: null,
    /** The owner goes back in Android's window for files, or a file has this fault. */
    goesBack: false,
    fault: null,
    /** On a WiFi. Off at first, so that nothing is saved unasked. */
    wifi: false,
    /** The owner lets the app show notices. */
    notices: true,
    /** The last time the app saved while it was closed. */
    closed: null,
    /** How it is connected. */
    net: { by: 'wifi', internet: true },
    facts: { model: 'samsung SM-X510', android: '16', memoryGb: 5.8, webView: '143.0.7499.34', gps: true, gyroscope: true, rotation: true, camera: true, lens: 68, unrestricted: false },
    tell(change = {}) {
      Object.assign(device.status, change);
      heard['Position.status']?.(structuredClone(device.status));
    },
    /** A position some minutes ago, sailing or not. */
    fix: (change = {}, minutesAgo = 0) => ({ time: Date.now() - minutesAgo * 60_000, lat: 18.7, lon: 65.2, accuracy: 5, speedKn: 12.6, course: 284, source: 'gps', ...change }),
    back: () => heard['App.backButton']?.({ canGoBack: false }),
  });
  // After a restore the page starts again, but the device goes on.
  try {
    Object.assign(device, JSON.parse(sessionStorage.getItem('device') ?? '{}'));
  } catch {
    // The empty page before the first one has no storage.
  }
  const extent = (track) => ({ rows: track.length, first: track[0]?.[0] ?? null, last: track.at(-1)?.[0] ?? null });
  let found = null;
  const show = (file) => {
    if (device.fault) throw Object.assign(new Error(device.fault), { code: device.fault });
    found = file;
    return { made: file.made, page: file.page, ...extent(file.track) };
  };
  const mode = (mode, change) => device.tell({ mode, since: Date.now(), open: null, doubt: null, ...change });
  const answers = {
    'Position.status': () => structuredClone(device.status),
    'Position.type': (fix) => device.tell({ ship: fix }),
    'Position.choose': (choice) => {
      const { status } = device;
      if (choice.mode === 'left') {
        // The clock of the tests stands still. In truth the last position is always older.
        device.joined = Date.now() + 1;
        mode('left', { ship: null, me: status.me ?? status.ship, heading: null, saved: null, recording: false });
      }
      else if (choice.mode === 'ashore') mode('ashore', { me: status.me ?? status.ship });
      // On the next ship, the next position is the ship's first.
      else mode('aboard', { ship: status.mode === 'left' ? null : status.ship, me: null });
    },
    /** Where the test has left the ship. */
    'Position.notSailed': () => mode('ashore', { ship: device.berth, me: device.status.ship }),
    'Position.dismiss': () => device.tell({ open: null }),
    'Position.trust': () => device.tell({ doubt: null }),
    'Position.record': ({ on }) => device.tell({ recording: on }),
    'Position.track': ({ since, until }) => ({ rows: device.track.filter(([time]) => time >= (until ? since : Math.max(since, device.joined)) && time <= (until ?? Infinity)) }),
    'Position.cabin': () => device.cabin,
    'Backup.held': () => ({ ...extent(device.track), replaced: !!device.replaced }),
    'Backup.choose': () => (device.goesBack ? undefined : { chosen: true }),
    'Backup.write'({ page }) {
      if (device.fault) throw Object.assign(new Error(device.fault), { code: device.fault });
      device.file = { made: Date.now(), page, track: device.track };
      return { rows: device.track.length };
    },
    'Backup.open': () => (device.goesBack ? undefined : show(device.file)),
    'Backup.reopen': () => show(device.replaced),
    'Backup.restore'({ page }) {
      const { file, track, status } = device;
      device.replaced = { made: Date.now(), page, track };
      const [time, lat, lon, speedKn, course] = found.track.at(-1) ?? [];
      const ship = time ? device.fix({ time, lat, lon, speedKn, course }) : null;
      sessionStorage.setItem('device', JSON.stringify({ file, replaced: device.replaced, track: found.track, status: { ...status, ship, heading: course ?? null, saved: time ?? null } }));
    },
    'Device.facts': () => device.facts,
    'Device.net': () => device.net,
    'Device.unrestrict': () => void (device.facts.unrestricted = true),
    'Alert.allow': () => ({ allowed: device.notices }),
    'Saver.wifi': () => ({ wifi: device.wifi }),
    'Saver.last': () => ({ last: device.closed }),
    /** Android asks the server itself. The test answers as it does for a page. */
    'CapacitorHttp.get': async ({ url }) => {
      const answer = await fetch(url);
      return { status: answer.status, data: await answer.text(), headers: {}, url };
    },
    'App.getInfo': () => ({ name: 'Ship Globe', id: 'app.shipglobe', version: '0.1.0', build: '17' }),
  };
  const plugin = (name, ...methods) => ({
    name,
    methods: [{ name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }, ...methods.map((method) => ({ name: method, rtype: 'promise' }))],
  });
  window.CapacitorCustomPlatform = { name: 'android', plugins: {} };
  window.Capacitor = {
    PluginHeaders: [plugin('App', 'minimizeApp', 'getInfo'), plugin('Position', 'status', 'allow', 'type', 'choose', 'notSailed', 'dismiss', 'trust', 'record', 'track', 'cabin'), plugin('Device', 'facts', 'net', 'unrestrict', 'awake'), plugin('Saver', 'plan', 'wifi', 'last', 'test'), plugin('Backup', 'held', 'choose', 'write', 'open', 'reopen', 'restore'), plugin('SystemBars', 'show', 'hide'), plugin('CapacitorHttp', 'get'), plugin('Alert', 'set', 'allow')],
    nativePromise: async (name, method, options) => {
      device.calls.push([`${name}.${method}`, options]);
      return answers[`${name}.${method}`]?.(options);
    },
    nativeCallback: (name, method, { eventName }, callback) => {
      heard[`${name}.${eventName}`] = callback;
      return Promise.resolve('1');
    },
  };
  // While the app is open it hears from the device every second.
  setInterval(() => device.tell(), 1000);
}
