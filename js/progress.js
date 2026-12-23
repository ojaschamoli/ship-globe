// Quiz results. ans[module][question] = [1 right | 0 wrong, time]. Synced to the reader's own private store when the host offers one.
import { store } from './ui.js'; import { modules } from './content/index.js';
export const keyOf = q => { let n = 5381; for (const c of q) n = (n * 33 ^ c.charCodeAt(0)) >>> 0; return n.toString(36); };
const all = () => store.get('ans', {}); const subs = new Set();
export const onProgress = f => { subs.add(f); return () => subs.delete(f); };
export function mark(mod, key, right) { const a = all(); (a[mod] ??= {})[key] = [right ? 1 : 0, Date.now()]; store.set('ans', a); push(); }
/** Last answer counts: how many of a module's multiple-choice questions stand right, wrong or unseen. */
export function mastery(m) { const a = all()[m.id] || {}; let right = 0, wrong = 0; for (const q of m.quiz) { const r = a[keyOf(q[0])]; if (r) r[0] ? right++ : wrong++; } return { right, wrong, total: m.quiz.length }; }
export const wrongOnes = () => modules.flatMap(m => m.quiz.filter(q => all()[m.id]?.[keyOf(q[0])]?.[0] === 0).map(q => [m, q]));
export const unseen = () => modules.flatMap(m => m.quiz.filter(q => !all()[m.id]?.[keyOf(q[0])]).map(q => [m, q]));
export const clearAll = () => { store.set('ans', {}); store.set('wiped', Date.now()); push(); };

let doc = null, timer = 0, busy = false;
function merge(theirs, wiped) {
  const mine = all(), cut = Math.max(wiped || 0, store.get('wiped', 0)); for (const s of [theirs || {}]) for (const m in s) for (const k in s[m]) { const v = s[m][k]; if (Array.isArray(v) && (!mine[m]?.[k] || mine[m][k][1] < v[1])) (mine[m] ??= {})[k] = [v[0] ? 1 : 0, +v[1] || 0]; }
  for (const m in mine) for (const k in mine[m]) if (mine[m][k][1] < cut) delete mine[m][k]; store.set('ans', mine); store.set('wiped', cut); subs.forEach(f => f());
}
function push() { if (!doc) return; clearTimeout(timer); timer = setTimeout(async () => { if (busy) return push(); busy = true; try { await doc.set({ ans: all(), wiped: store.get('wiped', 0) }); } catch { /* offline: the local copy stays */ } busy = false; }, 1500); }
export async function connect() {
  try {
    const c = window.claude; if (!c?.use) return; const [db, user] = await Promise.all([c.use('db'), c.use('user')]); if (!db || !user) return; const id = await user.id(); if (!id) return;
    const d = db.doc(`data/users/${id}/progress`), snap = await d.get(); if (snap.exists) { const v = snap.data(); merge(v.ans, v.wiped); } else if (snap.metadata?.fromCache) return; doc = d; if (Object.keys(all()).length) push();
  } catch { /* no store here: progress stays on this device */ }
}
