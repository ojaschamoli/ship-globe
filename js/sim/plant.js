// A running generating set in numbers: mean values, first-order lags, steady state from the shop test. No page in here, so tests can run it.
// It teaches patterns. The size and speed of each change is typical, not measured on your engine.
import { shopAt } from '../calc.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), IDLE = { exh: 255, pmax: 62, rack: 6.4, tc: 14500, air: 0.12, tcout: 245 }, N0 = 720;
export const base = (key, L) => L >= 25 ? shopAt(key, Math.min(L, 112)) : IDLE[key] + (shopAt(key, 25) - IDLE[key]) * Math.max(0, L) / 25;
/** What the alarm system shows. lo and hi: normal range. al, trip: limits (min or max side by sign). Sheet G01400 unless marked. */
export const GAUGES = [
  ['n', 'Speed', 'rpm', 0, { from: 0, to: 860, lo: 700, hi: 740, alHi: null, tripHi: 814 }], ['kw', 'Power', 'kW', 0, { from: 0, to: 990, lo: 0, hi: 900 }], ['hz', 'Frequency', 'Hz', 1, { from: 55, to: 65, lo: 59, hi: 61.5 }],
  ['rack', 'Fuel rack', 'mm', 1, { from: 0, to: 30, lo: 0, hi: 23 }], ['lop', 'Oil pressure, inlet', 'bar', 1, { from: 0, to: 6, lo: 4, hi: 5, alLo: 3.5, tripLo: 3 }], ['dplo', 'Oil filter difference', 'bar', 2, { from: 0, to: 2.4, lo: 0.1, hi: 1, alHi: 1.5 }],
  ['lot', 'Oil temperature, inlet', '°C', 0, { from: 20, to: 100, lo: 60, hi: 70, alHi: 80 }], ['lotc', 'Oil at the turbocharger', 'bar', 1, { from: 0, to: 5, lo: 2, hi: 4, alLo: 1.5 }], ['hto', 'HT water out', '°C', 0, { from: 20, to: 110, lo: 75, hi: 85, alHi: 90, tripHi: 95 }], ['htp', 'HT water pressure', 'bar', 1, { from: 0, to: 6, lo: 2.5, hi: 4.5, alLo: 1.2 }],
  ['lti', 'LT water in', '°C', 0, { from: 10, to: 60, lo: 30, hi: 40, alHi: 45 }], ['ltp', 'LT water pressure', 'bar', 1, { from: 0, to: 6, lo: 1, hi: 4.5, alLo: 1 }], ['fop', 'Fuel pressure', 'bar', 1, { from: 0, to: 12, lo: 7, hi: 10, alLo: 6 }], ['dpfo', 'Fuel filter difference', 'bar', 2, { from: 0, to: 2.4, lo: 0, hi: 0.8, alHi: 1.5 }], ['fot', 'Fuel temperature', '°C', 0, { from: 20, to: 180, lo: 110, hi: 140, alHi: 150 }],
  ['tc', 'Turbocharger', 'rpm', 0, { from: 0, to: 66000, lo: 0, hi: 60500 }], ['air', 'Charge air', 'bar', 2, { from: 0, to: 4.5, lo: 0, hi: 3.6 }], ['airt', 'Charge air temperature', '°C', 0, { from: 10, to: 90, lo: 35, hi: 55 }], ['tin', 'Exhaust before turbine', '°C', 0, { from: 0, to: 700, lo: 0, hi: 550, alHi: 580 }], ['tcout', 'Exhaust after turbine', '°C', 0, { from: 0, to: 560, lo: 230, hi: 350, alHi: 450 }],
  ['brg', 'Hottest main bearing', '°C', 0, { from: 20, to: 120, lo: 60, hi: 85, alHi: 95, tripHi: 100 }], ['mist', 'Oil mist', '%', 0, { from: 0, to: 100, lo: 0, hi: 25, alHi: 50, tripHi: 70 }], ['sump', 'Sump level', '%', 0, { from: 0, to: 140, lo: 85, hi: 105, alLo: 60 }], ['leak', 'Leak fuel tank', '%', 0, { from: 0, to: 100, lo: 0, hi: 50, alHi: 80 }],
];
export const gauge = Object.fromEntries(GAUGES.map(g => [g[0], g]));
/** good, watch (outside normal), act (alarm) or trip for one value. */
export function judge(key, v) { const g = gauge[key][4]; if (g.tripHi != null && v >= g.tripHi || g.tripLo != null && v <= g.tripLo) return 'trip'; if (g.alHi != null && v >= g.alHi || g.alLo != null && v <= g.alLo) return 'act'; return v > g.hi || v < g.lo ? 'watch' : 'good'; }

/** Nothing wrong. Faults change these numbers; s is how far the fault has gone, 0 to 1. */
export const healthy = () => ({ cyl: Array.from({ length: 6 }, () => ({ fuel: 1, late: 0, leak: 0, early: 0, sensor: 0 })), nozzle: 0, comp: 0, cooler: 0, loClog: 0, loThin: 0, loPump: 1, relief: 0, loCooler: 0, htStat: 0, htPump: 1, gas: 0, ltHot: 0, foClog: 0, water: 0, brg: [0, 0, 0, 0, 0, 0, 0], mist: 0, hunt: 0, loSensor: 0, leakFuel: 0, sumpRate: 0, stuckRack: false, tcDead: 0, friction: 0, waterOnPiston: false });
const SPREAD = [4, -6, 2, 7, -3, -4], PSPREAD = [1, -1, 0.5, 1.5, -1, -1];

export class Plant {
  constructor(o = {}) {
    Object.assign(this, { t: 0, n: 0, mode: 'stop', pow: 0, load: 0, share: 60, need: 540, breaker: false, other: 'on', trim: 0, prelub: true, turning: false, cocks: false, fuelOpen: true, booster: true, blocked: false, limiter: 110, bottle: 28, still: 60, warm: 1, side: 0, foSide: 'both', trip: null, estop: false, rackPulled: false, override: false, events: [], alarms: [], fault: null, sev: 0, m: healthy(), seed: 7, crankT: 0, unloadT: 0, busy: null, hist: [], htick: 0, sumpBase: 100, dead: false, doorsOpen: false, handle: null }, o);
    this.y = { n: 0, kw: 0, hz: 0, rack: 0, lop: 0, dplo: 0, lot: 62, lotc: 0, hto: 72, htp: 0.8, lti: 35, ltp: 0.6, fop: 8, dpfo: 0.2, fot: 125, tc: 0, air: 0, airt: 38, tin: 60, tcout: 60, brg: 62, mist: 4, sump: 100, leak: 12, exh: [60, 60, 60, 60, 60, 60], shown: [60, 60, 60, 60, 60, 60], pmax: [0, 0, 0, 0, 0, 0], brgs: [62, 62, 62, 62, 62, 62, 62] }; if (o.hot) this.jump();
  }
  /** Straight to steady running at the present load. */
  jump() { this.mode = 'run'; this.n = N0; this.breaker = true; this.prelub = false; this.pow = this.load = this.want(); this.t = -400; for (let i = 0; i < 4000; i++) this.step(0.1); this.t = 0; this.hist = []; this.htick = 0; this.events = []; this.alarms = []; }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  say(text, kind = 'event') { this.events.push({ t: this.t, text, kind }); }
  /** kW on this set right now. */
  want() { return !this.breaker ? 0 : this.other === 'on' ? this.need * this.share / 100 : this.need; }
  get L() { return this.load / 9; }
  get running() { return this.mode === 'run'; }
  get black() { return !this.breaker && this.other !== 'on'; }

  step(dt) {
    const m = this.m, y = this.y; this.t += dt; if (this.fault) this.grow(dt);
    // the other set on the board
    if (this.other === 'starting' && (this.otherT = (this.otherT || 0) + dt) > 25) { this.other = 'on'; this.otherT = 0; this.say('Standby set is on the board', 'good'); }
    const want = this.want(); this.load += (want - this.load) * Math.min(1, dt / 0.35);
    // fuel that the engine really gets
    const can = this.mode !== 'stop' && this.mode !== 'coast' && this.fuelOpen && !this.rackPulled && !(this.estop && !m.stuckRack), missing = m.cyl.reduce((s, c) => s + 1 - c.fuel, 0) / 6, foDrop = clamp((6.2 - y.fop) / 3.5, 0, 1), target = N0 * (1 + this.trim / 100),
      err = (target - this.n) / N0 * 100, need = this.load / 9;
    if (m.stuckRack === true && this.stuckAt == null && this.running) this.stuckAt = this.pow / 9; if (!m.stuckRack) this.stuckAt = null;
    let demand = this.running ? need * 0.35 + (this.integ = clamp((this.integ ?? need * 0.65) + (err * 2.2) * dt * 4, -30, 90)) + err * 9 : this.mode === 'fire' ? 30 : 0; if (this.stuckAt != null) demand = this.stuckAt; demand = clamp(demand, 0, Math.min(112, this.stuckAt != null ? 112 : this.limiter)); if (!can) demand = 0;
    const strong = can ? clamp((1 - missing * 0.35) * (1 - foDrop * 0.9) * (1 - m.water * 0.35 * (0.5 + 0.5 * Math.sin(this.t * 0.9))) * (1 - m.tcDead * 0.55), 0, 1) : 0; this.pow += (Math.min(demand, 112 * strong) * 9 - this.pow) * Math.min(1, dt / (can ? 0.55 : 0.12));
    // speed
    if (this.mode === 'crank') { this.crankT += dt; this.bottle = Math.max(0, this.bottle - 0.55 * dt); const top = clamp(this.bottle * 9, 0, 150) * (m.friction ? 0.4 : 1); this.n += (top - this.n) * Math.min(1, dt / 1.3); if (this.n > 95 && this.fuelOpen && y.fop > 3 && !this.rackPulled) { this.mode = 'fire'; this.say('It fires'); } else if (this.crankT > 10) { this.mode = 'coast'; this.say('Start failed', 'alarm'); this.startFail = true; } }
    if (this.mode === 'fire') { this.n += (N0 - this.n) * Math.min(1, dt / 2.2); if (this.n > 690) { this.mode = 'run'; this.runT = 0; this.prelub = false; this.say('Running at 720 rpm', 'good'); } }
    if (this.running) {
      this.runT = (this.runT || 0) + dt; const stiff = this.breaker && this.other === 'on'; const acc = (this.pow / 9 - need - (can ? 0 : 6)) / 100 * N0 / 5.5; this.n += (acc - Math.max(0, this.n - N0) * 0.2) * dt; if (stiff && can) this.n += (N0 * (1 + this.trim / 300) - this.n) * Math.min(1, dt / 0.6); this.n = Math.max(0, this.n);
      if (m.hunt && can) this.n += Math.cos(this.t * 2.6) * 2.6 * m.hunt * 9 * dt; if (m.water && can) this.n += Math.cos(this.t * 1.3) * 1.3 * m.water * 14 * dt;
      if (!can && this.n < 250) this.mode = 'coast';
      if (stiff && !can && this.breaker) { this.breaker = false; this.say('Reverse power: breaker opened', 'alarm'); }
      if (!stiff && this.breaker && this.n < 640) { this.breaker = false; this.say('Low frequency: breaker opened, blackout', 'alarm'); }
    }
    if (this.mode === 'coast') { this.n -= (14 + this.n * 0.045) * dt * (1 + m.friction * 3); if (this.n <= 0) { this.n = 0; this.mode = 'stop'; this.still = 0; if (!this.dead) this.prelub = true; this.say('Standing still'); } if (this.breaker) { this.breaker = false; } }
    if (this.mode === 'stop') this.still += dt;
    this.temps(dt); this.watch(); if ((this.htick += dt) >= 2) { this.htick = 0; this.hist.push([this.t, ...GAUGES.map(g => y[g[0]]), Math.max(...y.exh)]); if (this.hist.length > 400) this.hist.shift(); }
  }

  temps(dt) {
    const m = this.m, y = this.y, L = this.running ? this.pow / 9 : 0, w = this.n / N0, on = this.running || this.mode === 'fire', lag = (k, to, T) => { y[k] += (to - y[k]) * Math.min(1, dt / T); }, wob = (a, f, p = 0) => a * Math.sin(this.t * f + p);
    lag('n', this.n, 0.15); y.kw = this.load; y.hz = this.black ? 0 : this.breaker ? this.n / 12 : 60 + wob(0.05, 0.3); lag('rack', on && !this.rackPulled && !(this.estop && !m.stuckRack) && this.fuelOpen ? base('rack', L) * 6 / m.cyl.reduce((s, c) => s + c.fuel, 0) * (1 + m.water * 0.12 + m.comp * 0.03 + m.nozzle * 0.02) + m.hunt * wob(2.2, 2.6) : 0, 0.3);
    // air side
    const ok = 1 - m.tcDead, air = on ? base('air', L) * (1 + 0.06 * m.nozzle - 0.34 * m.comp - 0.04 * m.cooler) * ok : 0; lag('air', air + (this.surge > 0 ? wob(0.25, 14) : 0), 3); lag('tc', on ? base('tc', L) * (1 + 0.075 * m.nozzle + 0.02 * m.comp) * ok : 0, on ? 5 : 22); lag('airt', on ? 40 + L * 0.07 + 34 * m.cooler + (y.lti - 35) : 36, 25);
    const thin = on ? clamp(1 - y.air / (base('air', L) || 1), 0, 1) : 0; if (this.surge > 0) this.surge -= dt;
    m.cyl.forEach((c, i) => {
      const f = c.fuel * 6 / m.cyl.reduce((s, x) => s + x.fuel, 0), e = on ? base('exh', L) + SPREAD[i] + (f - 1) * 260 + 100 * c.late + 135 * c.leak - 9 * c.early * 3 + 190 * thin + 28 * m.nozzle + (y.airt - 45) * 0.9 - 40 * m.water * (0.5 + 0.5 * Math.sin(this.t * 0.7 + i * 2)) : 60; y.exh[i] += (e - y.exh[i]) * Math.min(1, dt / (on ? 9 : 160)); y.pmax[i] = on ? base('pmax', L) * (1 + 0.3 * (f - 1)) + PSPREAD[i] - 16 * c.late - 20 * c.leak + 18 * c.early - 22 * thin : 0;
    });
    y.shown = y.exh.map((e, i) => m.cyl[i].sensor ? 60 + 470 * (Math.sin(this.t * 3 + i) > 0.2 ? 1 : 0.15) : e); const mean = y.exh.reduce((a, b) => a + b) / 6; lag('tin', on ? mean + 128 + L * 0.12 : mean, 6); lag('tcout', on ? base('tcout', L) + (mean - base('exh', L)) * 0.75 + 60 * m.tcDead : mean, 10);
    // oil
    const src = Math.max(this.prelub && !this.dead ? 0.55 : 0, 4.95 * clamp(w * 1.12, 0, 1)) * (this.n > 200 ? m.loPump : 1), low = clamp((60 - y.sump) / 40, 0, 1); let p = src - 1.7 * m.loThin * w - 2.3 * m.relief * w - low * 3 * w - (y.lot - 65) * 0.018 * w; p = Math.max(0, p); const clog = this.side ? 0.02 : m.loClog, dp = (0.32 + 1.75 * clog) * clamp(p / 4.6, 0, 1.2); this.real = Math.max(0, p - Math.max(0, dp - 0.55) * 0.85 + (low ? wob(0.5 * low, 9) : 0)); lag('lop', this.real - m.loSensor * 1.6, 0.6); lag('dplo', dp, 1); lag('lotc', this.real * 0.62, 1); lag('lot', on ? 63 + L * 0.03 + 26 * m.loCooler + (y.lti - 35) * 0.9 + 6 * m.brg.reduce((a, b) => Math.max(a, b), 0) : 55, 40);
    this.sumpBase += (m.sumpRate || 0) * dt; y.sump = clamp(this.sumpBase + (on ? -4 : 0), 0, 140);
    // water
    const flow = clamp(w * m.htPump, 0, 1); lag('htp', 0.85 + 2.6 * flow * flow + (m.gas ? wob(0.7 * m.gas, 1.7) + wob(0.4 * m.gas, 4.1) : 0), 0.8); lag('hto', on ? 78 + L * 0.045 + 24 * m.htStat + (1 - flow) * 42 + 5 * m.gas + Math.max(0, y.lti - 38) * 0.6 : 66, this.running && flow < 0.4 ? 28 : 45); lag('lti', 35 + 16 * m.ltHot, 40); lag('ltp', 0.6 + 2.1 * w * w, 0.8);
    // fuel
    const clogF = this.foSide === 'clean' ? 0.05 : m.foClog; lag('dpfo', 0.2 + 1.7 * clogF * (0.4 + 0.6 * L / 75) * (this.booster && !this.dead ? 1 : 0), 1.5); lag('fop', this.booster && !this.dead && this.fuelOpen ? 8.2 - 2.6 * Math.max(0, y.dpfo - 0.3) - 1.5 * m.leakFuel + wob(0.05, 0.8) : this.dead && this.fuelOpen ? 3.6 : 0.4, this.booster ? 1.5 : 10); lag('fot', 126 + wob(1, 0.05), 20); y.leak = clamp(y.leak + (m.leakFuel * 0.9 - 0.02) * dt * (on ? 1 : 0), 8, 100);
    // bearings and mist
    y.brgs = y.brgs.map((b, i) => b + ((on ? 68 + L * 0.07 + i % 3 + 46 * m.brg[i] + (this.real < 2.5 && w > 0.3 ? (2.5 - this.real) * 22 : 0) : 55) - b) * Math.min(1, dt / 30)); y.brg = Math.max(...y.brgs); lag('mist', on ? 7 + 88 * m.mist + Math.max(0, y.brg - 98) * 3 : 4 + (y.mist > 20 ? y.mist * 0.96 : 0), on ? 6 : 60);
    if (this.running && m.nozzle > 0.6 && this.lastL != null && Math.abs(this.L - this.lastL) > 9) { this.surge = 4; this.say('Loud barking at the turbocharger: surge', 'alarm'); } this.lastT = (this.lastT || 0) + dt; if (this.lastT > 4) { this.lastT = 0; this.lastL = this.L; }
  }

  /** Alarms and automatic stops. */
  watch() {
    const y = this.y, w = this.running && (this.runT || 0) > 8, on = (k, t, bad) => { const a = this.alarms.find(x => x.k === k); if (bad && !a) { this.alarms.push({ k, t, at: this.t, seen: false }); this.say(t, 'alarm'); } else if (!bad && a?.seen) this.alarms.splice(this.alarms.indexOf(a), 1); else if (a) a.live = !!bad; };
    if (w) for (const [k, name] of GAUGES) { if (k === 'n' || k === 'brg' || k === 'mist' || k === 'lotc') continue; const s = judge(k, y[k]); on(k, `${name}: ${y[k] > gauge[k][4].hi ? 'high' : 'low'}`, s === 'act' || s === 'trip'); }
    if (w) { on('brg', `Main bearing ${y.brgs.indexOf(y.brg) + 1}: temperature high`, y.brg >= 95); on('mist', 'Oil mist in the crankcase', y.mist >= 50); on('lotc', 'Oil at the turbocharger: low', y.lotc <= 1.5); const me = y.shown.reduce((a, b) => a + b) / 6; y.shown.forEach((e, i) => on('dev' + i, `Exhaust deviation, cylinder ${i + 1}`, Math.abs(e - me) >= 70 && this.L > 15)); }
    if (this.n >= 814 && !this.over) { this.over = true; this.stopNow('Overspeed'); } if (this.n < 760) this.over = false;
    if (w && !this.override && !this.trip) { if (y.lop <= 3 && this.n > 600) this.stopNow('Lubricating oil pressure low'); else if (y.hto >= 95) this.stopNow('HT water temperature high'); else if (y.mist >= 70) this.stopNow('Oil mist high'); else if (y.brg >= 100) this.stopNow('Main bearing temperature high'); }
    if (this.black && !this.wasBlack) { this.wasBlack = true; this.say('Blackout', 'alarm'); this.alarms.push({ k: 'black', t: 'Blackout', at: this.t, seen: false, live: true }); } if (!this.black && this.wasBlack) { this.wasBlack = false; this.alarms = this.alarms.filter(a => a.k !== 'black'); this.say('Power is back', 'good'); }
  }
  stopNow(why) { this.trip = why; this.estop = true; this.say(`Automatic stop: ${why}`, 'trip'); this.alarms.push({ k: 'trip', t: `Stopped: ${why}`, at: this.t, seen: false, live: true }); if (this.breaker) { this.breaker = false; if (this.other === 'standby') this.other = 'starting'; } if (!this.dead) this.prelub = true; }
  inject(f, k = Math.floor(this.rnd() * 6), fast = 1) { this.fault = f; this.k = k; this.sev = 0; this.fast = fast; this.fault.apply(this.m, 0, k, this); }
  grow(dt) { if (!this.running && !this.fault.always) return; this.sev = Math.min(1, this.sev + dt * this.fast / (this.fault.minutes * 60)); this.m = healthy(); this.fault.apply(this.m, this.sev, this.k, this); }
  repair() { this.fault = null; this.m = healthy(); }

  /** Can it start? The reasons it cannot, from sheet G40000. */
  blocks() { const b = []; if (this.mode !== 'stop') b.push('Engine is not standing still'); if (this.turning) b.push('Turning gear is in'); if (this.prelub !== true && !this.dead || this.dead && !this.handle) b.push('No prelubricating pressure'); if (this.still < 5) b.push('Wait 5 seconds after standstill'); if (this.blocked) b.push('Blocking is on'); if (this.estop) b.push('Emergency stop is not reset'); return b; }
}
