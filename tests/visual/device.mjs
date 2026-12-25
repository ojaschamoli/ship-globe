/**
 * Stands in for the Android side of the app, with the same calls that the real one answers.
 * Runs in the page before anything else. Tests steer it through window.device.
 */
export function pretendDevice() {
  const heard = {};
  const device = (window.device = {
    /** Every call from the page, newest last. */
    calls: [],
    status: { mode: 'aboard', ship: null, me: null, heading: null, saved: null, recording: false, clockOffset: 0, gps: 'searching', satellites: { seen: 0, used: 0, firstFixMs: null } },
    /** Saved positions, oldest first: time, latitude, longitude, speed, course. */
    track: [],
    cabin: { tries: 288, found: 281, longestGapMin: 95 },
    /** On a WiFi. Off at first, so that nothing is saved unasked. */
    wifi: false,
    /** The last time the app saved while it was closed. */
    closed: null,
    facts: { model: 'samsung SM-X510', android: '16', memoryGb: 5.8, webView: '143.0.7499.34', gps: true, gyroscope: true, rotation: true, camera: true, unrestricted: false },
    tell(change = {}) {
      Object.assign(device.status, change);
      heard['Position.status']?.(structuredClone(device.status));
    },
    /** A position some minutes ago, sailing or not. */
    fix: (change = {}, minutesAgo = 0) => ({ time: Date.now() - minutesAgo * 60_000, lat: 18.7, lon: 65.2, accuracy: 5, speedKn: 12.6, course: 284, source: 'gps', ...change }),
    back: () => heard['App.backButton']?.({ canGoBack: false }),
  });
  const answers = {
    'Position.status': () => structuredClone(device.status),
    'Position.type': (fix) => device.tell({ ship: fix }),
    'Position.record': ({ on }) => device.tell({ recording: on }),
    'Position.track': ({ since }) => ({ rows: device.track.filter(([time]) => time >= since) }),
    'Position.cabin': () => device.cabin,
    'Device.facts': () => device.facts,
    'Device.unrestrict': () => void (device.facts.unrestricted = true),
    'Saver.wifi': () => ({ wifi: device.wifi }),
    'Saver.last': () => ({ last: device.closed }),
    'App.getInfo': () => ({ name: 'Ship Globe', id: 'app.shipglobe', version: '0.1.0', build: '17' }),
  };
  const plugin = (name, ...methods) => ({
    name,
    methods: [{ name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }, ...methods.map((method) => ({ name: method, rtype: 'promise' }))],
  });
  window.CapacitorCustomPlatform = { name: 'android', plugins: {} };
  window.Capacitor = {
    PluginHeaders: [plugin('App', 'minimizeApp', 'getInfo'), plugin('Position', 'status', 'allow', 'type', 'record', 'track', 'cabin'), plugin('Device', 'facts', 'unrestrict'), plugin('Saver', 'plan', 'wifi', 'last', 'test')],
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
