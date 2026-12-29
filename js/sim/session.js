// One turn at the simulator: the plant, what you did, and how it is judged.
import { Plant, healthy } from './plant.js'; import FAULTS, { faultWhere } from './faults.js'; import { action, drill } from './drills.js';
const pick = (a, r) => a[Math.floor(r() * a.length)];
export class Session {
  /** kind: watch, fault, or the id of a drill. fault: force one, for tests. */
  constructor(kind, { rnd = Math.random, fault, k } = {}) {
    this.kind = kind; this.d = drill[kind] || null; this.log = []; this.steps = []; this.i = 0; this.mistakes = []; this.over = false; this.clock = 0; this.first = null; const seed = 1 + Math.floor(rnd() * 1e6);
    if (this.d) {
      const { water4, ...init } = this.d.init; this.p = new Plant({ ...init, seed }); this.steps = this.d.must.map(s => ({ ...s, state: '' }));
      if (water4) this.p.m.waterOnPiston = true;
      if (this.d.fault) this.p.inject(FAULTS.find(f => f.id === this.d.fault), this.d.k ?? 0, this.d.fast || 1);
      if (this.d.jam) { this.p.m.stuckRack = true; this.jamAt = 6; }
      if (this.d.wreck) this.wreckAt = 6; if (this.d.burn) this.burnAt = 12;
    } else if (kind === 'fault') { this.p = new Plant({ hot: true, seed, need: 440 + Math.round(rnd() * 26) * 10, share: 100, other: 'standby' }); this.f = fault || pick(FAULTS, rnd); this.p.inject(this.f, k ?? Math.floor(rnd() * 6), 1); this.delay = 4; } else this.p = new Plant({ hot: true, seed, need: 540, share: 60, other: 'on' });
    this.seen = 0; this.note('You take over the watch.');
  }
  note(text, kind = 'you') { this.log.push({ t: this.clock, text, kind }); }
  tick(dt) {
    if (this.over) return; const p = this.p; let left = dt; while (left > 1e-6) { const h = Math.min(0.05, left); p.step(h); left -= h; this.clock += h; }
    if (this.jamAt && this.clock > this.jamAt) { this.jamAt = 0; p.breaker = false; p.other = 'starting'; p.say('Short circuit on the board: breaker opened. The engine speeds up', 'alarm'); }
    if (this.wreckAt && this.clock > this.wreckAt) { this.wreckAt = 0; p.m.tcDead = 1; p.say('A bang and a howl from the turbocharger. Black smoke', 'alarm'); p.alarms.push({ k: 'tc', t: 'Turbocharger: speed lost', at: p.t, seen: false, live: true }); }
    if (this.burnAt && this.clock > this.burnAt) { this.burnAt = 0; this.burning = true; p.say('Flames at the hot box, exhaust side', 'alarm'); p.alarms.push({ k: 'fire', t: 'Fire at the engine', at: p.t, seen: false, live: true }); }
    for (; this.seen < p.events.length; this.seen++) { const e = p.events[this.seen]; this.note(e.text, e.kind); if ((e.kind === 'alarm' || e.kind === 'trip') && this.first == null) this.first = this.clock; }
    this.auto(); if (this.d && !this.over) { if (this.i >= this.steps.length && (!this.d.end || this.d.end(p))) this.finish(); }
  }
  /** Steps that the engine has already done for you. */
  auto() {
    const p = this.p, s = this.steps[this.i]; if (!s) return; const has = x => s.ids.includes(x);
    if ((has('stop') || has('estop')) && !this.d.jam && !p.running && (p.trip || p.mode !== 'run') && (this.d.init.hot)) this.done(s, 'auto'); else if (has('unload') && !p.breaker && this.d.init.hot) this.done(s, 'auto'); else if (has('standby') && ['starting', 'on'].includes(p.other)) this.done(s, 'auto'); else if (has('prelubOn') && p.prelub && !p.running) this.done(s, 'ok');
  }
  done(s, how) { s.state = how; s.at = this.clock; while (this.steps[this.i]?.state) this.i++; }
  since() { return this.clock - (this.first ?? this.clock); }
  /** Do something. Returns the sentence to show. */
  act(id) {
    const a = action[id], p = this.p; if (!a || this.over) return ''; const look = id.startsWith('look-') ? id.slice(5) : null, name = typeof a.label === 'function' ? a.label(p) : a.label;
    const r = look ? this.look(look) : a.run(p), text = typeof r === 'string' ? r : r.bad; this.note(`${name}: ${text}`, typeof r === 'string' ? look ? 'look' : 'you' : 'bad');
    const never = this.d?.never.find(n => n.ids.includes(id)), mine = this.steps.findIndex((s, i) => i >= this.i && !s.state && s.ids.includes(id)), allowed = mine >= 0 && mine === this.i;
    if (typeof r !== 'string') this.mistakes.push([name, r.bad]); else if (never && !allowed) this.mistakes.push([name, never.why]);
    if (r.end) { this.failed = r.bad; this.finish(); return text; }
    if (mine >= 0 && typeof r === 'string' && !/^(Start blocked|The panel is dead|Take the load off and|Put the turning|It must stand|It is not|Not in step|Frequency is not|Fuel still)/.test(text) && !(never && !allowed)) { const s = this.steps[mine], late = s.within && this.first != null && this.since() > s.within; this.done(s, mine > this.i ? 'order' : late ? 'late' : 'ok'); }
    if (id === 'extinguish' && typeof r === 'string') { this.burning = false; p.alarms = p.alarms.filter(x => x.k !== 'fire'); } return text;
  }
  look(place) {
    const p = this.p; if (this.burning && place === 'hotbox') return 'It burns. Stay back.'; if (p.m.tcDead && place === 'turbo') return 'The rotor is jammed at an angle. Oil drips onto the hot casing.'; if (this.d?.jam && place === 'racks') return 'Five racks stand at 0. Number 5 stands at 12 mm and does not move.';
    if (p.m.waterOnPiston) { if (place === 'tank') return 'The level has gone down by a hand’s width since yesterday.'; if (place === 'airdrain') return 'Dry. So it is not the air cooler.'; if (place === 'tell') return 'Water at the check hole of head 4.'; }
    return faultWhere(p.fault, p, place);
  }
  /** The user names the fault. */
  diagnose(id) { const ok = this.f.id === id; if (!ok) (this.wrong ??= []).push(id); else this.named = this.clock; this.note(ok ? 'You name the fault. Right.' : `You say: ${FAULTS.find(f => f.id === id).t}. Not right.`, ok ? 'good' : 'bad'); return ok; }
  choose(n) { this.choice = n; if (n) this.mistakes.push(this.f.act[n]); this.finish(); }
  finish() { if (this.over) return; this.over = true; this.score = this.mark(); }
  giveUp() { this.gave = true; this.finish(); }
  mark() {
    if (this.failed) return 0; const cost = this.mistakes.length * 15;
    if (this.d) { const w = 100 / this.steps.length; return Math.max(0, Math.round(this.steps.reduce((s, x) => s + w * ({ ok: 1, auto: 0.7, late: 0.6, order: 0.5 }[x.state] || 0), 0) - cost)); }
    if (this.kind !== 'fault') return null; if (!this.named) return 0; return Math.max(0, 100 - (this.wrong?.length || 0) * 20 - (this.p.trip ? 20 : 0) - cost);
  }
}
export { healthy };
