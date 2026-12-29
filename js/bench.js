// The one 3D bench shared by every page: the stage plus its buttons, slider, caption and small chart.
import { h, range } from './ui.js';
let K, Stage, stage, host, built = 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const bench = h('section.bench', { 'aria-label': '3D model' });
const cap = h('p.caption', { hidden: true }), hud = h('canvas.hud', { hidden: true, 'aria-hidden': 'true' }), wait = h('p.wait', { role: 'status' }), tools = h('div.tools', { role: 'group', 'aria-label': 'Model controls' }), bar = h('div.bar');
host = h('div.stage', { role: 'group', 'aria-label': 'Interactive 3D model. Every part is also listed under Parts.' }, wait, hud, cap); bench.append(host, tools, bar);
export const cur = { id: null, model: null, onPick: null, mode: null, look: null };
let live = null;

async function engine() { if (!Stage) { [K, { Stage }] = await Promise.all([import('./three/kit.js'), import('./three/stage.js')]); } stage ??= new Stage(host, { onPick: id => cur.onPick ? cur.onPick(id) : stage.select(id) }); return stage; }
const btn = (label, on, press, pressed) => h('button', { type: 'button', 'aria-pressed': pressed == null ? null : String(pressed), onclick: press }, label);

/** Put the bench in `slot` and load a module's model. Resolves to the stage, or null without WebGL. */
export async function show(slot, id, { onPick, controls = true } = {}) {
  slot.append(bench); cur.onPick = onPick; cur.look = null; bench.classList.toggle('bare', !controls); const job = ++built;
  if (cur.id === id && stage) { reset(); stage.resize(); return stage; }
  wait.textContent = Stage ? 'Building the model…' : 'Loading the 3D model…'; wait.hidden = false; cap.hidden = hud.hidden = true; tools.textContent = bar.textContent = '';
  try {
    const strip = id.startsWith('job-') && id.slice(4), [s, mod, rig] = await Promise.all([engine(), strip ? import(`./jobs/${strip}.js`) : import(`./models/${id}.js`), strip && import('./three/rig.js')]); await new Promise(r => setTimeout(r, 30)); if (job !== built) return null;
    const model = strip ? await rig.jobModel(mod.default, K) : mod.default(K); if (job !== built) return null; cur.model = model; cur.id = id; cur.mode = null; stage.section = false; stage.labelsOn = false; stage.flowOn = false; stage.stepFlows = null; host.classList.remove('labelled'); stage.load(model); wait.hidden = true; reset(); stage.onFrame = frame; return s;
  } catch (e) { console.error(e); wait.textContent = 'This device cannot show the 3D model. All text, numbers and quizzes work without it.'; cur.id = null; return null; }
}
export const theStage = () => stage;
export function reset() { if (!stage?.model) return; stage.focus(null, null); stage.select(null); stage.setRunning(!!stage.model.update && !calm.matches); paint(); }

function paint() {
  const m = cur.model, s = stage; tools.textContent = '';
  const tog = (label, on, set, slider) => tools.append(btn(label, on, () => { set(!on); cur.mode = !on ? slider : cur.mode === slider ? null : cur.mode; paint(); }, on));
  if (m.strip) { tog('Names', s.labelsOn, v => s.setLabels(v)); tools.append(btn('Look again', null, () => { s.touched = false; cur.look ? cur.look() : s.frame(); })); bar.textContent = ''; bar.hidden = true; live = null; return; }
  if (m.section) tog('Cut open', s.section, v => { s.setSection(v); if (!s.touched) s.frame(); }, 'cut');
  tog('Pull apart', s.explodeTo > 0, v => { s.setExplode(v ? 1 : 0); s.touched = false; s.frame(); }, 'apart');
  tog('Names', s.labelsOn, v => s.setLabels(v)); if (m.flows?.length) tog('Flow', s.flowOn, v => { s.stepFlows = null; s.setFlow(v); });
  if (m.update) tools.append(btn(s.running ? 'Pause' : 'Run', null, () => { s.setRunning(!s.running); paint(); }));
  tools.append(btn('Reset', null, () => { s.touched = false; s.setExplode(0); s.setSection(false); s.setSectionPos(m.section?.at ?? 0); s.setLabels(false); s.setFlow(false); cur.mode = null; reset(); s.frame(); }));
  bar.textContent = ''; live = null; const own = m.scrub || m.slider;
  if (cur.mode === 'cut') bar.append(range('cut', 'Move the cut', -1, 1, 0.01, s.sectionPos, () => '', v => s.setSectionPos(v)));
  else if (cur.mode === 'apart') bar.append(range('apart', 'Distance', 0.05, 1, 0.01, s.explodeTo, () => '', v => s.setExplode(v)));
  else if (own) { const f = v => Math.round(v * 10) / 10 + (own.unit || ''); live = range('own', own.label, own.min, own.max, own.step || 1, s.state[own.key] ?? own.init ?? own.min, f, v => { if (m.scrub && s.running) { s.setRunning(false); paintRun(); } s.set({ [own.key]: v }); }); bar.append(live); }
  bar.hidden = !bar.childNodes.length;
}
const paintRun = () => { for (const b of tools.children) if (b.textContent === 'Pause') b.textContent = 'Run'; };

let last = 0;
function frame(s) {
  const m = s.model, now = performance.now(); if (now - last < 60 && s.running) return; last = now;
  const own = m.scrub || m.slider; if (live && own && document.activeElement !== live.input) live.show(s.state[own.key] ?? own.init);
  if (m.caption && !bench.classList.contains('bare')) { const t = m.caption(s.state); cap.hidden = !t; if (cap.textContent !== t) cap.textContent = t; } else cap.hidden = true;
  if (m.hud && !bench.classList.contains('bare')) { hud.hidden = false; const d = Math.min(devicePixelRatio || 1, 2), w = hud.clientWidth, hh = hud.clientHeight, c = hud.getContext('2d'); if (hud.width !== w * d) { hud.width = w * d; hud.height = hh * d; } c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, hh); const cs = getComputedStyle(hud); c.font = '13px Barlow,sans-serif'; c.fillStyle = cs.color; c.fillText(m.hud.title, 8, 15); c.save(); c.translate(0, 18); m.hud.draw(c, w, hh - 18, s.state, { line: cs.borderColor, main: cs.color, accent: cs.outlineColor }); c.restore(); } else hud.hidden = true;
}
let tween = 0;
/** Glide the model's state to a step, then hold it there. */
export function glide(to) {
  cancelAnimationFrame(tween); if (!stage?.model || !to) return; stage.setRunning(false); const from = {}, t0 = performance.now(), len = calm.matches ? 1 : 900;
  for (const k in to) { let a = stage.state[k] ?? to[k]; if (k === 'angle') { a = ((a % 720) + 720) % 720; if (a > to[k]) a -= 720; } if (k === 'cam') { a = ((a % 360) + 360) % 360; if (a > to[k]) a -= 360; } from[k] = a; }
  const run = () => { const u = Math.min(1, (performance.now() - t0) / len), e = u * u * (3 - 2 * u), o = {}; for (const k in to) o[k] = from[k] + (to[k] - from[k]) * e; if (!stage.model) return; stage.set(o); if (u < 1) tween = requestAnimationFrame(run); else paint(); }; run(); paint();
}
export const play = () => { cancelAnimationFrame(tween); if (stage?.model?.update && !calm.matches) stage.setRunning(true); paint(); };
