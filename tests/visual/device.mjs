/**
 * Stands in for the Android side of the app, with the same calls that the real one answers.
 * Runs in the page before anything else. Tests steer it through window.device.
 */
export function pretendDevice() {
  const heard = {};
  const device = (window.device = {
    /** Every call from the page, newest last. */
    calls: [],
    status: { mode: 'aboard', ship: null, me: null, heading: null, recording: false, clockOffset: 0, gps: 'searching', satellites: { seen: 0, used: 0 } },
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
  };
  const plugin = (name, ...methods) => ({
    name,
    methods: [{ name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }, ...methods.map((method) => ({ name: method, rtype: 'promise' }))],
  });
  window.CapacitorCustomPlatform = { name: 'android', plugins: {} };
  window.Capacitor = {
    PluginHeaders: [plugin('App', 'minimizeApp', 'getInfo'), plugin('Position', 'status', 'allow', 'type')],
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
