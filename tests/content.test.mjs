import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { modules } from '../js/content/index.js'; import procedures from '../js/content/procedures.js'; import { check, modelNames } from '../tools/check-models.mjs';
const root = new URL('../', import.meta.url);
test('every model has a lesson and every lesson a model', () => assert.deepEqual(modules.map(m => m.id).sort(), modelNames().sort()));
for (const m of modules) test(m.id, async t => {
  const model = await check(m.id), ids = new Set(model.ids), flows = new Set(model.flows);
  await t.test('model is sound', () => assert.deepEqual(model.out, []));
  await t.test('every part is explained, nothing extra', () => { assert.deepEqual(Object.keys(m.parts).filter(k => !ids.has(k)), [], 'no such part'); assert.deepEqual([...ids].filter(k => !m.parts[k]), [], 'part without text'); });
  await t.test('steps point at real parts and flows', () => { assert.ok(m.how.length >= 5); for (const s of m.how) { assert.ok(s.t && s.x); for (const p of s.parts || []) assert.ok(ids.has(p), `${s.t}: ${p}`); for (const f of s.flows || []) assert.ok(flows.has(f), `${s.t}: flow ${f}`); if (s.system) assert.ok(m.systems[s.system]); } });
  await t.test('quiz is well formed', () => { assert.ok(m.quiz.length >= 7); for (const [q, o, why] of m.quiz) { assert.ok(q && why, q); assert.equal(o.length, 4, q); assert.equal(new Set(o).size, 4, q); } assert.ok(m.oral.length >= 2); });
  await t.test('all sections are there', () => { for (const k of ['before', 'running', 'stop', 'never']) assert.ok(m.operate[k].length, k); for (const l of m.limits) assert.equal(l.length, 5, l[0]); for (const f of m.faults) assert.ok(f[1].every(c => c.length === 2), f[0]); });
});
test('no ship, owner or person is named and no banned characters are used', () => {
  const files = ['js/content', 'js', 'js/pages'].flatMap(d => { try { return fs.readdirSync(new URL(d, root)).filter(f => f.endsWith('.js')).map(f => d + '/' + f); } catch { return []; } });
  for (const f of files) { const s = fs.readFileSync(new URL(f, root), 'utf8'); assert.ok(!/—/.test(s), `${f} has an em dash`); assert.ok(!/hull no|IMO \d|serial no/i.test(s), f); }
});
test('procedures have steps', () => { for (const p of procedures) assert.ok(p.steps.length >= 5 && p.ref, p.id); });
