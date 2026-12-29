// The 3D stage: orbiting, picking, live section cuts with hatched faces, pull-apart, labels and flow.
import * as THREE from '../../vendor/three/three.module.min.js';
import { OrbitControls } from '../../vendor/three/addons/OrbitControls.js';
import { RoomEnvironment } from '../../vendor/three/addons/RoomEnvironment.js';

const ACCENT = new THREE.Color(0xff6a13);
const MOVE = new THREE.Color(0x2f6bff);
const css = (el, v) => getComputedStyle(el).getPropertyValue(v).trim();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function hatch(flip) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.strokeStyle = 'rgba(20,24,40,.5)'; x.lineWidth = 4;
  for (let i = -64; i <= 64; i += 32) { x.beginPath(); flip ? (x.moveTo(i, 0), x.lineTo(i + 64, 64)) : (x.moveTo(i, 64), x.lineTo(i + 64, 0)); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; return t;
}

const ease = t => t * t * (3 - 2 * t);
/** Set a part between home (0) and pulled off (1). `via` is a first leg, so that a part can lift clear before it goes aside. */
function place(p, t) {
  const g = p.group.position.copy(p.home); if (!t) return;
  if (!p.via) { g.addScaledVector(p.explode, p.strip ? ease(t) : t); return; }
  t < 0.5 ? g.addScaledVector(p.via, ease(t * 2)) : g.add(p.via).addScaledVector(p.explode.clone().sub(p.via), ease(t * 2 - 1));
}

export class Stage {
  constructor(host, { onPick } = {}) {
    this.host = host; this.onPick = onPick; this.running = false; this.explodeT = 0; this.explodeTo = 0; this.time = 0;
    this.section = false; this.sectionPos = 0; this.selected = null; this.focusIds = null; this.labelsOn = false; this.flowOn = false; this.state = {};
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' });
    r.localClippingEnabled = true; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    r.domElement.setAttribute('aria-hidden', 'true'); host.prepend(r.domElement);
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.classList.add('leads'); host.append(this.svg);
    this.tags = document.createElement('div'); this.tags.className = 'tags'; host.append(this.tags);
    const s = this.scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; s.environmentIntensity = 0.62; pm.dispose();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 500);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.3); this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.02;
    this.fill = new THREE.DirectionalLight(0xdfe8ff, 0.7); s.add(this.sun, this.sun.target, this.fill, new THREE.HemisphereLight(0xffffff, 0x8a93a5, 0.35));
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.2 })); this.floor.receiveShadow = true; s.add(this.floor);
    this.controls = new OrbitControls(this.camera, r.domElement); Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, rotateSpeed: 0.7, zoomSpeed: 0.8 });
    this.controls.addEventListener('change', () => this.kick()); this.controls.addEventListener('start', () => { this.fly = null; });
    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0); this.hatches = [hatch(false), hatch(true)];
    this.ray = new THREE.Raycaster(); this.bindPick(r.domElement);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.vis = true; this.io = new IntersectionObserver(e => { this.vis = e[0].isIntersecting; this.kick(); }); this.io.observe(host);
    this.clock = new THREE.Clock(); this.loop = this.loop.bind(this); this.resize();
  }
  dispose() { this.dead = true; this.ro.disconnect(); this.io.disconnect(); this.clear(); this.controls.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss?.(); this.renderer.domElement.remove(); this.svg.remove(); this.tags.remove(); }
  kick() { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(this.loop); }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.host; if (!w || !h) return;
    this.w = w; this.h = h; this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, w < 700 ? 1.75 : 2)); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    if (this.model && !this.touched) this.frame(true); this.kick();
  }
  clear() {
    if (!this.model) return; this.scene.remove(this.root);
    this.root.traverse(o => { o.geometry?.dispose(); [o.material].flat().forEach(m => m?.dispose?.()); }); this.caps?.forEach(c => { c.geometry.dispose(); c.material.dispose(); this.scene.remove(c); });
    this.model = null; this.tags.textContent = ''; this.svg.textContent = '';
  }
  load(model) {
    this.clear(); this.model = model; this.touched = false; this.selected = null; this.focusIds = null; this.time = 0; this.explodeT = this.explodeTo = 0; this.state = { ...(model.state || {}) };
    this.root = new THREE.Group(); this.scene.add(this.root); this.parts = new Map(); this.caps = [];
    const sec = model.section || {}; this.plane.normal.set(...(sec.n || [0, 0, -1])).normalize();
    model.parts.forEach((p, i) => {
      this.root.add(p.group); this.parts.set(p.id, p); p.meshes = []; p.index = i;
      p.k = p.kTo = p.wait = 0; p.anim.traverse(o => { if (o.isMesh) { o.userData.part = p.id; p.meshes.push(o); o.material.userData.base = { color: o.material.color.clone(), opacity: o.material.opacity, transparent: o.material.transparent, depthWrite: o.material.depthWrite }; } });
    });
    this.root.updateMatrixWorld(true);
    const b = this.bounds = new THREE.Box3().setFromObject(this.root), size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()); this.R = size.length() / 2;
    // caps for the section
    const S = this.R * 3; this.stencils = [];
    model.parts.forEach((p, i) => {
      if (p.clip === false || p.cap === false) return;
      for (const m of p.meshes) for (const [side, op] of [[THREE.BackSide, THREE.IncrementWrapStencilOp], [THREE.FrontSide, THREE.DecrementWrapStencilOp]]) {
        const sm = new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false, colorWrite: false, side, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op, clippingPlanes: [this.plane] });
        const o = new THREE.Mesh(m.geometry, sm); o.renderOrder = i + 1; o.userData.stencil = p.id; o.visible = false; m.add(o); this.stencils.push(o);
      }
      const g = new THREE.PlaneGeometry(S, S), uv = g.attributes.uv; const rep = S / (this.R * 0.062); for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * rep, uv.getY(k) * rep);
      const cm = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.cap).lerp(new THREE.Color(0xffffff), 0.12), map: this.hatches[i % 2], metalness: 0, roughness: 0.75, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp });
      const cap = new THREE.Mesh(g, cm); cap.renderOrder = i + 1.1; cap.visible = false; cap.userData.cap = p.id; cap.onAfterRender = r => r.clearStencil(); this.scene.add(cap); this.caps.push(cap); p.capMesh = cap;
    });
    // flow arrows
    this.flows = (model.flows || []).map(f => {
      const g = new THREE.ConeGeometry(f.size, f.size * 2.4, 10).rotateX(Math.PI / 2), im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: f.color, emissive: f.color, emissiveIntensity: 0.35, roughness: 0.5 }), f.n);
      im.frustumCulled = false; im.visible = false; this.root.add(im); return { ...f, mesh: im };
    });
    // light and floor
    this.sun.position.set(c.x + this.R * 1.1, b.max.y + this.R * 1.7, c.z + this.R * 1.2); this.sun.target.position.copy(c); this.fill.position.set(c.x - this.R * 2, c.y + this.R, c.z - this.R);
    const q = this.sun.shadow.camera; q.left = q.bottom = -this.R * 1.5; q.right = q.top = this.R * 1.5; q.near = 0.01; q.far = this.R * 6; q.updateProjectionMatrix();
    this.floor.scale.setScalar(this.R * 14); this.floor.position.set(c.x, b.min.y - this.R * 0.015, c.z); this.floor.visible = model.floor !== false;
    this.setSectionPos(sec.at ?? 0); this.buildTags(); this.applyLook(); this.frame(true); this.tick(0); this.shadowDirty = true; this.kick();
  }
  /* ---- camera ---- */
  frame(now, ids) {
    const m = this.model; if (!m) return; const b = new THREE.Box3();
    const list = (ids || []).map(i => this.parts.get(i)).filter(Boolean), pose = end => { for (const p of m.parts) place(p, m.strip ? (end ? p.kTo : p.k) : (end ? this.explodeTo : this.explodeT)); this.root.updateMatrixWorld(true); }; pose(true); // fit where the parts will end up
    if (list.length) { list.forEach(p => p.meshes.forEach(o => b.expandByObject(o))); if (m.strip) for (const e of [0, 1]) { list.forEach(p => place(p, e)); this.root.updateMatrixWorld(true); list.forEach(p => p.meshes.forEach(o => b.expandByObject(o))); } } else m.parts.filter(p => p.cap !== false && (!m.fit || this.explodeTo || m.fit.includes(p.id))).forEach(p => p.meshes.forEach(o => b.expandByObject(o)));
    pose(false);
    const c = b.getCenter(new THREE.Vector3()), dir = list.length && !m.strip ? this.camera.position.clone().sub(this.controls.target).normalize() : new THREE.Vector3(...(this.section && m.sectionView || m.view || [1, 0.6, 1.5])).normalize();
    // fit the eight corners
    const cam = this.camera, up = new THREE.Vector3(0, 1, 0), z = dir, x = up.clone().cross(z).normalize(), y = z.clone().cross(x), t = Math.tan(cam.fov * Math.PI / 360); let d = 0;
    for (let i = 0; i < 8; i++) { const v = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c); d = Math.max(d, v.dot(z) + Math.max(Math.abs(v.dot(y)) / t, Math.abs(v.dot(x)) / (t * cam.aspect))); }
    const pad = list.length ? (m.strip ? 1.18 : 2.1) : (this.labelsOn && this.w > 620 ? 1.32 : 1.08), pos = c.clone().add(dir.multiplyScalar(Math.max(d * pad, this.R * 0.25)));
    cam.near = this.R / 60; cam.far = this.R * 30; cam.updateProjectionMatrix(); this.controls.minDistance = this.R * 0.2; this.controls.maxDistance = this.R * 9;
    if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) { cam.position.copy(pos); this.controls.target.copy(c); this.controls.update(); } else this.fly = { t: 0, a: cam.position.clone(), b: pos, c: this.controls.target.clone(), d: c };
    this.kick();
  }
  /* ---- options ---- */
  setExplode(v) { this.explodeTo = v; this.kick(); }
  /** Strip-down models: send parts off (1) or home (0), one after the other. */
  move(ids, to, { gap = 0.16, now = false } = {}) { let w = 0; for (const id of ids) { const p = this.parts.get(id); if (!p || p.kTo === to) continue; p.kTo = to; p.wait = now ? 0 : w; if (now) p.k = to; w += gap; } this.moving = new Set(ids); this.applyLook(); this.shadowDirty = true; this.kick(); }
  setSection(on) { this.section = on; this.applyLook(); this.shadowDirty = true; this.kick(); }
  setSectionPos(v) { this.sectionPos = v; const n = this.plane.normal, c = this.bounds.getCenter(new THREE.Vector3()), base = this.model.section?.through ? new THREE.Vector3(...this.model.section.through) : c; this.plane.constant = -base.dot(n) + v * this.R * 0.9; this.shadowDirty = true; this.kick(); }
  setRunning(v) { this.running = v; this.kick(); }
  setFlow(v) { this.flowOn = v; this.applyLook(); this.kick(); }
  setLabels(v) { this.labelsOn = v; this.host.classList.toggle('labelled', v); if (!this.touched) this.frame(); this.kick(); }
  select(id, move) { this.selected = id; this.applyLook(); if (move && id) this.frame(false, [id]); this.kick(); }
  focus(ids, flows) { this.focusIds = ids?.length ? new Set(ids) : null; this.stepFlows = flows || null; this.applyLook(); this.kick(); }
  set(o) { Object.assign(this.state, o); this.kick(); }
  applyLook() {
    if (!this.model) return;
    for (const p of this.model.parts) {
      const ghost = this.focusIds && !this.focusIds.has(p.id) && p.id !== this.selected, sel = p.id === this.selected; p.ghost = ghost;
      const cut = this.section && p.clip !== false && !ghost;
      for (const m of p.meshes) {
        const t = m.material, b = t.userData.base; t.clippingPlanes = this.section && p.clip !== false ? [this.plane] : null; t.clipShadows = true;
        const tr = ghost || b.transparent; if (t.transparent !== tr) { t.transparent = tr; t.needsUpdate = true; } t.opacity = ghost ? 0.07 : b.opacity; t.depthWrite = ghost ? false : b.depthWrite; m.castShadow = !ghost;
        const mv = !sel && this.model.strip && this.moving?.has(p.id) && !p.seal; t.emissive.copy(sel ? (p.seal ? MOVE : ACCENT) : mv ? MOVE : new THREE.Color(0)); t.emissiveIntensity = sel ? 0.42 : mv ? 0.05 : 0;
      }
      if (p.capMesh) { p.capMesh.visible = cut; p.capMesh.material.emissive.copy(sel ? ACCENT : new THREE.Color(0)); p.capMesh.material.emissiveIntensity = sel ? 0.5 : 0; }
    }
    for (const s of this.stencils) { const p = this.parts.get(s.userData.stencil); s.visible = this.section && !p.ghost; }
    for (const f of this.flows) f.mesh.visible = this.stepFlows ? this.stepFlows.includes(f.id) : this.flowOn && (!this.state.flows || this.state.flows.includes(f.id));
    for (const [id, el] of this.tagEls) el.classList.toggle('on', id === this.selected); this.shadowDirty = true;
  }
  /* ---- picking ---- */
  bindPick(c) {
    let d = null;
    c.addEventListener('pointerdown', e => { d = [e.clientX, e.clientY]; this.touched = true; });
    c.addEventListener('pointerup', e => { if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 7) return; const id = this.hit(e); this.onPick?.(id); });
    c.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) c.style.cursor = this.hit(e) ? 'pointer' : 'grab'; });
  }
  hit(e) {
    if (!this.model) return null; const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), this.camera);
    const ms = this.model.parts.filter(p => !p.ghost && p.group.visible && p.cap !== false).flatMap(p => p.meshes);
    for (const h of this.ray.intersectObjects(ms, false)) { const p = this.parts.get(h.object.userData.part); if (this.section && p.clip !== false && this.plane.distanceToPoint(h.point) < 0) continue; return p.id; }
    return null;
  }
  /* ---- labels ---- */
  buildTags() {
    this.tags.textContent = ''; this.svg.textContent = ''; this.tagEls = new Map(); this.lines = new Map();
    this.model.parts.forEach((p, i) => {
      if (p.label === false || p.cap === false) return; const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; const n = document.createElement('i'); n.textContent = i + 1; const t = document.createElement('span'); t.textContent = p.name; b.append(n, t); b.onclick = () => this.onPick?.(p.id); this.tags.append(b); this.tagEls.set(p.id, b);
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'path'); this.svg.append(l); this.lines.set(p.id, l);
    });
  }
  anchor(p) {
    const v = new THREE.Vector3(); if (Array.isArray(p.label)) return p.anim.localToWorld(v.set(...p.label));
    p.box ??= (() => { // a point on the part's own surface: high, and close to the section plane
      const n = this.plane.normal, b = new THREE.Box3(), q = new THREE.Vector3(), best = new THREE.Vector3(); p.meshes.forEach(m => { m.updateMatrix(); m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrix)); });
      const c = b.getCenter(new THREE.Vector3()); let hi = -1e9; for (const m of p.meshes) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) { q.fromBufferAttribute(a, i).applyMatrix4(m.matrix); const d = Math.abs((q.x - c.x) * n.x + (q.z - c.z) * n.z + (q.y - c.y) * n.y), e = Math.abs(n.z ? q.x - c.x : q.z - c.z), k = q.y * (n.y ? 0 : 1) - d * 2 - e * 0.7; if (k > hi) { hi = k; best.copy(q); } } } return best; })();
    return p.anim.localToWorld(v.copy(p.box));
  }
  layoutTags() {
    const narrow = this.w < 620, show = [];
    for (const [id, el] of this.tagEls) { const p = this.parts.get(id), on = (this.labelsOn && !p.ghost && p.group.visible) || id === this.selected; el.hidden = !on; this.lines.get(id).style.display = on ? '' : 'none'; if (on) { const v = this.anchor(p).project(this.camera); show.push({ id, el, x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h }); } }
    if (!show.length) return;
    const dots = this.labelsOn && (narrow || show.length / 2 * 31 > this.h - 76);
    for (const s of show) s.el.classList.toggle('dot', dots && s.id !== this.selected);
    if (dots) { for (const s of show) { this.lines.get(s.id).setAttribute('d', ''); const sel = s.id === this.selected, w = sel ? s.el.offsetWidth : 24; s.el.style.transform = `translate(${clamp(s.x - w / 2, 4, this.w - w - 4)}px,${clamp(s.y - 12, 4, this.h - 30)}px)`; s.el.style.zIndex = sel ? 3 : 1; } return; }
    const mid = this.w / 2, L = [], R = []; show.sort((a, b) => a.x - b.x).forEach((s, i) => { if (show.length === 1) (s.x < mid ? L : R).push(s); else (i < show.length / 2 ? L : R).push(s); });
    const top = 10, step = Math.min(34, (this.h - 76) / Math.max(L.length, R.length, 1));
    for (const [col, left] of [[L, true], [R, false]]) {
      col.sort((a, b) => a.y - b.y); let y = top; const ys = col.map(s => (y = Math.max(y, s.y - 14), y += step, y - step)); let lim = this.h - 66; for (let i = ys.length - 1; i >= 0; i--) { ys[i] = Math.min(ys[i], lim); lim = ys[i] - step; }
      col.forEach((s, i) => { const w = s.el.offsetWidth, x = left ? 10 : this.w - w - 10; s.el.style.transform = `translate(${x}px,${ys[i]}px)`; const ex = left ? x + w : x, ey = ys[i] + 14, kx = left ? ex + 14 : ex - 14; this.lines.get(s.id).setAttribute('d', `M${ex} ${ey}H${kx}L${s.x} ${s.y}`); this.lines.get(s.id).classList.toggle('on', s.id === this.selected); });
    }
  }
  /* ---- frame loop ---- */
  tick(dt) {
    const m = this.model; if (this.running) this.time += dt; m.update?.(this.time, dt, this.state, this);
    for (const p of m.parts) place(p, m.strip ? p.k : this.explodeT);
  }
  loop() {
    this.raf = 0; if (this.dead || !this.model || !this.w) return; const dt = Math.min(this.clock.getDelta(), 0.05); let more = false;
    if (Math.abs(this.explodeTo - this.explodeT) > 0.002) { this.explodeT += (this.explodeTo - this.explodeT) * Math.min(1, dt * 7); this.shadowDirty = more = true; } else this.explodeT = this.explodeTo;
    if (this.model.strip) for (const p of this.model.parts) if (p.k !== p.kTo) { this.shadowDirty = more = true; if (p.wait > 0) { p.wait -= dt; continue; } const s = Math.sign(p.kTo - p.k); p.k += s * dt * 0.95; if ((p.kTo - p.k) * s <= 0) p.k = p.kTo; }
    if (this.fly) { const f = this.fly; f.t = Math.min(1, f.t + dt * 1.7); const e = 1 - (1 - f.t) ** 3; this.camera.position.lerpVectors(f.a, f.b, e); this.controls.target.lerpVectors(f.c, f.d, e); if (f.t >= 1) this.fly = null; more = true; }
    this.tick(dt); if (this.running || this.state.live) more = true;
    if (this.section) for (const c of this.caps) if (c.visible) { this.plane.coplanarPoint(c.position); c.lookAt(c.position.clone().sub(this.plane.normal)); }
    const fl = this.flows.filter(f => f.mesh.visible); if (fl.length) { this.flowT = (this.flowT || 0) + dt; more = true; const o = new THREE.Object3D(); for (const f of fl) { for (let i = 0; i < f.n; i++) { const u = (i / f.n + this.flowT * f.speed) % 1, p = f.curve.getPointAt(u), q = f.curve.getPointAt(Math.min(1, u + 0.01)); o.position.copy(p); if (q.distanceTo(p) > 1e-5) o.lookAt(q); o.scale.setScalar(Math.min(1, u * 12, (1 - u) * 12)); o.updateMatrix(); f.mesh.setMatrixAt(i, o.matrix); } f.mesh.instanceMatrix.needsUpdate = true; } }
    this.controls.update(); if (this.shadowDirty || (this.running && this.w > 700)) { this.renderer.shadowMap.needsUpdate = true; this.shadowDirty = false; }
    this.renderer.render(this.scene, this.camera); this.layoutTags(); this.onFrame?.(this); if (more && this.vis) this.kick();
  }
}
