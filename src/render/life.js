import * as THREE from 'three';
import { Writer, K } from './writer.js';
import { toGeometry } from './materials.js';
import { QUAY } from './builder.js';
import { TYPES, SERVICES } from '../core/data.js';
import { hash } from '../core/rng.js';

const TAU = Math.PI * 2;

/* Todo lo que se mueve: barcas, gaviotas, vecinos, aspas, noria, botella. */
export class Life {
  constructor(scene, mat, particles) {
    this.scene = scene; this.mat = mat; this.fx = particles;
    this.root = new THREE.Group(); scene.add(this.root);
    this.movers = []; this.smoke = []; this.smokeT = 0;
    this.geo = { sail: sailboat('#e8604c'), sail2: sailboat('#f5c64b'), sail3: sailboat('#5b82b8'), dinghy: dinghy(), blades: blades(), wheel: wheel(), cabin: cabin(), bottle: bottle(), gull: gull() };
    this.cars = []; this.rides = new THREE.Group(); scene.add(this.rides); this.carGeo = ['#e8604c', '#f5c64b', '#4f9d9a', '#5b82b8', '#fbf6ea', '#c78bc4'].map((c, i) => (i % 3 === 2 ? van(c) : car(c))); this.busGeo = bus();
    this.boats = [];
    for (let i = 0; i < 5; i++) {
      const m = this.mesh(this.geo[['sail', 'sail2', 'sail3'][i % 3]]); m.scale.setScalar(1.15);
      this.boats.push({ m, r: 22 + i * 3.4, a: i * 1.9, v: (i % 2 ? -1 : 1) * (0.012 + i * 0.002), s: i }); scene.add(m);
    }
    this.gulls = [];
    for (let i = 0; i < 6; i++) { const m = this.mesh(this.geo.gull); m.castShadow = false; scene.add(m); this.gulls.push({ m, r: 5 + i * 1.8, a: i * 2.2, h: 7 + (i % 3) * 1.3, v: 0.16 + (i % 4) * 0.03 }); }
    this.bottle = this.mesh(this.geo.bottle); this.bottle.visible = false; this.bottle.scale.setScalar(1.5); scene.add(this.bottle);

    const bodyG = new THREE.CylinderGeometry(0.03, 0.055, 0.15, 7).translate(0, 0.085, 0), headG = new THREE.IcosahedronGeometry(0.043, 1).translate(0, 0.2, 0);
    this.body = new THREE.InstancedMesh(bodyG, new THREE.MeshLambertMaterial(), 60); this.head = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial(), 60);
    for (const m of [this.body, this.head]) { m.castShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); }
    const cc = ['#e8604c', '#f5b53d', '#4f9d9a', '#5b82b8', '#c78bc4', '#f6efe0', '#6aa56b'], sk = ['#f2c9a0', '#d9a078', '#a8704c', '#f7d7b8', '#7d5238'];
    for (let i = 0; i < 60; i++) { this.body.setColorAt(i, new THREE.Color(cc[(i * 5) % cc.length])); this.head.setColorAt(i, new THREE.Color(sk[(i * 3) % sk.length])); }
    this.folk = []; this.o = new THREE.Object3D();
  }
  mesh(g) { const m = new THREE.Mesh(g, this.mat); m.castShadow = true; return m; }

  sync(game, extras) {
    this.game = game; this.root.clear(); this.movers = []; this.smoke = extras.smoke;
    for (const e of extras.anim) {
      const g = new THREE.Group(); g.position.set(e.x, e.y, e.z); this.root.add(g);
      if (e.t === 'sails') { g.rotation.y = -e.a + Math.PI / 2; const m = this.mesh(this.geo.blades); g.add(m); this.movers.push((t) => { m.rotation.z = t * 0.5 + e.s * 6; }); }
      else if (e.t === 'wheel') {
        g.rotation.y = -e.a; const m = this.mesh(this.geo.wheel); g.add(m); const cabs = [];
        for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(this.geo.cabin, this.mat.clone()); c.material.onBeforeCompile = this.mat.onBeforeCompile; c.material.color.set(['#e8604c', '#f5c64b', '#4f9d9a', '#5b82b8'][i % 4]); c.castShadow = true; g.add(c); cabs.push(c); }
        this.movers.push((t) => { const a = t * 0.12; m.rotation.z = a; cabs.forEach((c, i) => c.position.set(Math.cos(a + i * TAU / 8) * 1.42, Math.sin(a + i * TAU / 8) * 1.42 - 0.09, 0)); });
      } else if (e.t === 'beam') {
        const mat = new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
        const geo = new THREE.CylinderGeometry(0.1, 1.0, 13, 14, 6, true).translate(0, -6.5, 0).rotateZ(Math.PI / 2);
        const n = geo.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const f = 1 - Math.min(1, Math.abs(geo.attributes.position.getX(i)) / 13); col.fill(f * f, i * 3, i * 3 + 3); }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); mat.vertexColors = true;
        const m = new THREE.Mesh(geo, mat), m2 = m.clone(); m2.rotation.y = Math.PI; g.add(m, m2);
        this.movers.push((t, night) => { g.rotation.y = t * 0.45; mat.opacity = night * 0.2; g.visible = night > 0.05; });
      } else if (e.t === 'dinghy') { const m = this.mesh(this.geo.dinghy); g.add(m); g.rotation.y = -e.a; this.movers.push((t) => { m.position.y = 0.02 + Math.sin(t * 1.2 + e.s * 9) * 0.025; m.rotation.x = Math.sin(t * 0.9 + e.s * 5) * 0.06; }); }
      else if (e.t === 'jet') { let k = 0; this.movers.push((t, n, dt) => { k += dt; if (k > 0.16) { k = 0; const a = Math.random() * TAU; this.fx.emit({ x: e.x, y: e.y, z: e.z, vx: Math.cos(a) * 0.22, vz: Math.sin(a) * 0.22, vy: 0.75, g: -2.6, life: 0.6, size: 0.045, color: '#e6fbff', a: 0.85 }); } }); }
      else if (e.t === 'notes') { let k = 0; this.movers.push((t, n, dt) => { k += dt; if (k > 1.5) { k = 0; this.fx.emit({ x: e.x + (Math.random() - 0.5) * 0.4, y: e.y, z: e.z + (Math.random() - 0.5) * 0.4, vy: 0.4, vx: (Math.random() - 0.5) * 0.25, life: 2.4, size: 0.24, shape: 2, color: ['#e8604c', '#4f7fc0', '#f5b53d'][Math.floor(Math.random() * 3)] }); } }); }
    }
    this.syncTraffic();
    // Vecinos paseando por plazas, calles, jardines, fuentes…
    const open = (i) => { const f = game.s.cells[i]; return !!f && ['plaza', 'jardin', 'fuente', 'mercado', 'quiosco', 'lonja', 'camino', 'calle', 'puente', 'parada'].includes(f[0][0]); };
    this.open = open;
    this.places = Object.keys(game.s.cells).map(Number).filter(open);
    const want = Math.min(60, this.places.length * 3, Math.ceil(game.d.pop / 5));
    this.folk = this.folk.filter((f) => open(f.cell)).slice(0, want);
    while (this.folk.length < want) { const cell = this.places[Math.floor(Math.random() * this.places.length)]; this.folk.push(this.spot({ cell, wait: Math.random() * 4, v: 0.32 + Math.random() * 0.2 }, true)); }
  }
  /* Tráfico: coches por calles, puentes y carreteras; un autobús por cada red con dos paradas. */
  syncTraffic() {
    const net = this.game.d.net, ok = (i) => !!net.roads.get(i)?.drive;
    this.next = (from, at) => { // siguiente tramo: evita dar la vuelta y prefiere vías rápidas
      const opts = this.game.grid.cells[at].n.filter((j) => j >= 0 && j !== from && ok(j)); if (!opts.length) return ok(from) ? from : -1;
      const w = opts.map((j) => net.roads.get(j).drive), sum = w.reduce((a, b) => a + b, 0); let r = Math.random() * sum; for (let k = 0; k < opts.length; k++) if ((r -= w[k]) <= 0) return opts[k]; return opts[0];
    };
    const lanes = [...net.roads.keys()].filter((i) => ok(i) && this.next(-1, i) >= 0), buses = new Map();
    for (const i of lanes) if (net.bus(i)) buses.set(net.comp.get(i), i);
    const want = Math.min(16, Math.floor(lanes.length / 4)), all = want + Math.min(3, buses.size);
    this.cars = this.cars.filter((v) => { const keep = ok(v.at) && ok(v.to) && this.game.grid.cells[v.at].n.includes(v.to) && (!v.bus || net.bus(v.at)); if (!keep) this.rides.remove(v.m); return keep; });
    const add = (at, bus) => { const m = this.mesh(bus ? this.busGeo : this.carGeo[Math.floor(Math.random() * 6)]); this.rides.add(m); const to = this.next(-1, at); this.cars.push({ m, bus, from: to, at, to, t: Math.random(), v: 0.85 + Math.random() * 0.3, stop: 0 }); };
    for (const [id, i] of [...buses].slice(0, 3)) if (!this.cars.some((v) => v.bus && net.comp.get(v.at) === id)) add(i, true);
    while (this.cars.length > all) this.rides.remove(this.cars.splice(this.cars.findIndex((v) => !v.bus), 1)[0].m);
    while (lanes.length && this.cars.filter((v) => !v.bus).length < want) add(lanes[Math.floor(hash(this.cars.length, lanes.length, this.game.s.seed) * lanes.length)], false);
  }
  /* Punto del recorrido dentro de una parcela: entra por un lado, pasa por el centro y sale por otro, por la derecha. */
  lane(v, t, out) {
    const g = this.game.grid, c = g.cells[v.at], mid = (j) => { const e = g.edges[c.e[c.n.indexOf(j)]] , a = g.vertices[e.a], b = g.vertices[e.b]; return [(a.x + b.x) / 2, (a.z + b.z) / 2]; };
    const A = v.from === v.to ? [c.x, c.z] : mid(v.from), B = mid(v.to), q = 1 - t; // si viene de dar la vuelta, arranca en el centro
    const x = q * q * A[0] + 2 * q * t * c.x + t * t * B[0], z = q * q * A[1] + 2 * q * t * c.z + t * t * B[1], dx = q * (c.x - A[0]) + t * (B[0] - c.x), dz = q * (c.z - A[1]) + t * (B[1] - c.z), l = Math.hypot(dx, dz) || 1;
    out.a = Math.atan2(dx, dz); out.x = x - dz / l * 0.13; out.z = z + dx / l * 0.13; out.l = 2 * l; return out;
  }
  /* ¿Está `v` en un círculo de coches que se esperan entre sí y le toca pasar? Pasa el primero de la lista. */
  leads(v) {
    const ring = [v]; let o = v.ahead;
    while (o && !ring.includes(o)) { ring.push(o); o = o.stop > 0 ? null : o.ahead; }
    return o === v && ring.every((c) => this.cars.indexOf(v) <= this.cars.indexOf(c));
  }
  drive(dt) {
    const net = this.game.d.net, p = this.tmp ||= {};
    for (const v of this.cars) {
      if (v.stop > 0) { v.stop -= dt; continue; }
      this.lane(v, v.t, p);
      // Cede el paso al coche más cercano que tenga delante en su misma dirección
      v.ahead = null; let best = 0.42;
      for (const o of this.cars) {
        if (o === v) continue;
        const ox = o.m.position.x - p.x, oz = o.m.position.z - p.z, l = Math.hypot(ox, oz);
        if (l < best && ox * Math.sin(p.a) + oz * Math.cos(p.a) > 0.05 && Math.cos((o.a ?? 0) - p.a) > 0.5) { best = l; v.ahead = o; }
      }
      // Si varios se esperan en círculo, pasa uno; y nadie espera más de unos segundos a otro que tampoco avanza
      if (v.ahead && this.leads(v)) v.ahead = null;
      v.held = v.ahead && !(v.ahead.stop > 0) ? (v.held || 0) + dt : Math.min(0, v.held || 0);
      if (v.held > 4) v.held = -1.5;
      if (v.held < 0) { v.held += dt; v.ahead = null; }
      v.s = (v.s ?? 1) + ((v.ahead ? 0 : 1) - (v.s ?? 1)) * Math.min(1, dt * (v.ahead ? 14 : 4)); // frena rápido, arranca suave
      const sp = (net.roads.get(v.at)?.drive || 0.7) * v.v * (v.bus ? 0.75 : 1) * v.s; v.t += sp * dt / Math.max(0.35, p.l);
      if (v.t >= 1) {
        const nx = this.next(v.at, v.to); if (nx < 0) { v.t = 0; continue; }
        v.from = v.at; v.at = v.to; v.to = nx; v.t = 0;
        if (v.bus && this.game.grid.cells[v.at].n.some((j) => this.game.s.cells[j]?.[0][0] === 'parada')) v.wait = true;
      } else if (v.wait && v.t > 0.4) { v.wait = false; v.stop = 2.2; }
      this.lane(v, Math.min(1, v.t), p);
      let d = p.a - (v.a ?? p.a); d = Math.atan2(Math.sin(d), Math.cos(d)); v.a = (v.a ?? p.a) + d * Math.min(1, dt * 9);
      v.m.position.set(p.x, QUAY + 0.018, p.z); v.m.rotation.y = v.a;
    }
  }
  spot(f, init) {
    const c = this.game.grid.cells[f.cell], a = Math.random() * TAU, r = c.r * (0.5 + Math.random() * 0.32);
    f.tx = c.x + Math.cos(a) * r; f.tz = c.z + Math.sin(a) * r;
    if (init) { f.x = f.tx; f.z = f.tz; f.a = 0; f.h = 0; }
    return f;
  }

  update(t, dt, night) {
    for (const b of this.boats) {
      b.a += b.v * dt; const x = Math.cos(b.a) * b.r * 1.1, z = Math.sin(b.a) * b.r;
      b.m.position.set(x, Math.sin(t * 0.8 + b.s) * 0.05, z); b.m.rotation.set(Math.sin(t * 0.7 + b.s) * 0.05, -b.a - Math.sign(b.v) * Math.PI / 2, Math.sin(t * 0.6 + b.s * 2) * 0.05);
      if (Math.random() < dt * 1.5) this.fx.emit({ x, y: 0.04, z, life: 2.5, size: 0.25, grow: 0.25, color: '#ffffff', a: 0.25 });
    }
    for (const g of this.gulls) {
      g.a += g.v * dt; g.m.visible = night < 0.7;
      g.m.position.set(Math.cos(g.a) * g.r, g.h + Math.sin(t * 0.4 + g.r) * 0.6, Math.sin(g.a) * g.r);
      g.m.rotation.set(0, -g.a - Math.PI / 2, 0.25); const flap = Math.sin(t * 7 + g.r) * (Math.sin(t * 0.5 + g.r) > 0.2 ? 0.5 : 0.08); g.m.scale.set(1, 1 + flap * 2.4, 1);
    }
    for (const m of this.movers) m(t, night, dt);
    this.drive(dt);
    this.smokeT += dt;
    if (this.smokeT > 0.28 && this.smoke.length) {
      this.smokeT = 0;
      for (let i = 0; i < Math.min(4, Math.ceil(this.smoke.length / 5)); i++) { const s = this.smoke[Math.floor(Math.random() * this.smoke.length)]; this.fx.emit({ x: s[0], y: s[1], z: s[2], vx: 0.09, vy: 0.26, vz: 0.05, life: 3.2, size: 0.13 * s[3], grow: 0.12, color: night > 0.5 ? '#aab4d8' : '#ffffff', a: 0.42 }); }
    }
    if (this.bottle.visible) { this.bottle.position.y = 0.05 + Math.sin(t * 1.7) * 0.05; this.bottle.rotation.set(Math.sin(t * 1.1) * 0.25, t * 0.25, 0.9 + Math.sin(t * 1.4) * 0.15); if (Math.random() < dt * 3) this.fx.emit({ x: this.bottle.position.x + (Math.random() - 0.5) * 0.5, y: 0.25, z: this.bottle.position.z + (Math.random() - 0.5) * 0.5, vy: 0.45, life: 1.1, size: 0.09, color: '#fff2b0' }); }
    // Vecinos
    const o = this.o; let i = 0;
    for (const f of this.folk) {
      if (f.wait > 0) { f.wait -= dt; f.h *= 0.8; }
      else {
        const dx = f.tx - f.x, dz = f.tz - f.z, d = Math.hypot(dx, dz);
        if (d < 0.04) {
          if (Math.random() < 0.5) f.wait = 1 + Math.random() * 5;
          const nb = this.game.grid.cells[f.cell].n.filter((j) => j >= 0 && this.open(j));
          if (nb.length && Math.random() < 0.6) f.cell = nb[Math.floor(Math.random() * nb.length)];
          this.spot(f);
        } else { f.x += dx / d * f.v * dt; f.z += dz / d * f.v * dt; f.a = Math.atan2(dx, dz); f.h = Math.abs(Math.sin(t * 9 + i)) * 0.035; }
      }
      o.position.set(f.x, QUAY + 0.02 + f.h, f.z); o.rotation.set(0, f.a, Math.sin(t * 9 + i) * (f.wait > 0 ? 0 : 0.08)); o.updateMatrix();
      this.body.setMatrixAt(i, o.matrix); this.head.setMatrixAt(i, o.matrix); i++;
    }
    this.body.count = this.head.count = i; this.body.instanceMatrix.needsUpdate = this.head.instanceMatrix.needsUpdate = true;
  }
}

function hull(w, L, W, H, col, rim) {
  const n = 8, side = (s) => Array.from({ length: n + 1 }, (_, i) => { const f = i / n, k = Math.sin(Math.min(1, f * 1.25 + 0.25) * Math.PI * 0.5) * Math.sqrt(1 - Math.max(0, f - 0.35) ** 2 / 0.44); return [-L / 2 + L * f, W / 2 * (Number.isFinite(k) ? k : 0) * s]; });
  for (const s of [-1, 1]) { const p = side(s); for (let i = 0; i < n; i++) { const [x, z] = p[i], [x2, z2] = p[i + 1]; w.quad([x, H, z], [x2, H, z2], [x2 * 0.85, -0.1, z2 * 0.5], [x * 0.85, -0.1, z * 0.5], col, [0, 0, s]); w.quad([x, H, z], [x2, H, z2], [x2, H + 0.03, z2 * 1.03], [x, H + 0.03, z * 1.03], rim, [0, 0, s]); w.quad([x, H * 0.5, 0], [x2, H * 0.5, 0], [x2, H * 0.5, z2 * 0.95], [x, H * 0.5, z * 0.95], '#c49a6c', [0, 1, 0]); } }
  const a = side(-1)[0], b = side(1)[0]; w.quad([a[0], H, a[1]], [b[0], H, b[1]], [b[0] * 0.85, -0.1, b[1] * 0.5], [a[0] * 0.85, -0.1, a[1] * 0.5], col, [-1, 0, 0]);
}
function sailboat(c) {
  const w = new Writer(-2); hull(w, 1.2, 0.46, 0.18, '#fbf6ea', c); w.cyl(0.05, 0, 0.1, 1.5, 0.02, 0.014, 5, '#8a5a3c');
  w.tri([0.02, 1.42, 0], [0.02, 0.34, 0], [-0.52, 0.34, 0.1], '#fffaf0', [0, 0, 1]); w.tri([0.09, 1.3, 0], [0.09, 0.32, 0], [0.55, 0.26, 0.06], c, [0, 0, 1]);
  return toGeometry(w);
}
/* Vehículos: miran hacia +z */
function wheels(w, zs, x) { for (const z of zs) for (const s of [-1, 1]) w.box(x * s, 0.035, z, 1, 0, 0.014, 0.035, 0.035, '#3f4657', false); }
function lights(w, x, y, z0, z1) { for (const s of [-1, 1]) { w.with(K.lamp, 0, () => w.box(x * s, y, z1, 1, 0, 0.02, 0.016, 0.006, '#fff0b8', false)); w.box(x * s, y, z0, 1, 0, 0.018, 0.014, 0.006, '#d9483b', false); } }
function car(c) { const w = new Writer(-2); w.box(0, 0.075, 0, 1, 0, 0.082, 0.04, 0.165, c, false); w.box(0, 0.145, -0.015, 1, 0, 0.068, 0.034, 0.085, '#bfe3ec', false); w.box(0, 0.185, -0.015, 1, 0, 0.072, 0.01, 0.09, c); wheels(w, [-0.1, 0.1], 0.078); lights(w, 0.052, 0.08, -0.167, 0.167); return toGeometry(w); }
function van(c) { const w = new Writer(-2); w.box(0, 0.12, -0.04, 1, 0, 0.085, 0.085, 0.15, c, false); w.box(0, 0.095, 0.14, 1, 0, 0.08, 0.06, 0.05, '#fbf6ea', false); w.box(0, 0.125, 0.175, 1, 0, 0.066, 0.025, 0.02, '#bfe3ec', false); w.box(0, 0.12, -0.04, 1, 0, 0.087, 0.018, 0.12, '#fbf6ea', false); wheels(w, [-0.12, 0.12], 0.08); lights(w, 0.052, 0.065, -0.192, 0.192); return toGeometry(w); }
function bus() { const w = new Writer(-2); w.box(0, 0.095, 0, 1, 0, 0.1, 0.055, 0.29, '#e8604c', false); w.with(K.glass, 0.97, () => w.box(0, 0.19, 0, 1, 0, 0.096, 0.045, 0.283, '#bfe3ec', false)); for (let i = 0; i < 6; i++) w.box(0, 0.19, -0.285 + i * 0.114, 1, 0, 0.1, 0.045, 0.01, TRIMC, false); w.box(0, 0.245, 0, 1, 0, 0.102, 0.014, 0.292, TRIMC, false); wheels(w, [-0.18, 0.18], 0.096); lights(w, 0.066, 0.085, -0.292, 0.292); return toGeometry(w); }
const TRIMC = '#fff8ec';
function dinghy() { const w = new Writer(-2); hull(w, 0.62, 0.27, 0.11, '#5b82b8', '#fbf6ea'); w.box(-0.05, 0.1, 0, 0, 1, 0.11, 0.01, 0.03, '#8a5a3c', false); return toGeometry(w); }
function blades() {
  const w = new Writer(-2);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), p = (r, q, z) => [c * r - s * q, s * r + c * q, z];
    w.quad(p(0.04, -0.015, 0.02), p(0.95, -0.015, 0.02), p(0.95, 0.015, 0.02), p(0.04, 0.015, 0.02), '#8a5a3c', [0, 0, 1]);
    w.quad(p(0.2, 0.02, 0.015), p(0.93, 0.02, 0.015), p(0.93, 0.21, -0.02), p(0.2, 0.17, -0.02), '#fffaf0', [0, 0, 1]);
    for (let j = 0; j < 5; j++) { const r = 0.24 + j * 0.16; w.quad(p(r, 0.0, 0.025), p(r + 0.015, 0, 0.025), p(r + 0.015, 0.2, -0.01), p(r, 0.2, -0.01), '#8a5a3c', [0, 0, 1]); }
  }
  w.box(0, 0, 0, 1, 0, 0.05, 0.05, 0.05, '#e8604c', false); return toGeometry(w);
}
function wheel() {
  const w = new Writer(-2), n = 24;
  for (const z of [-0.15, 0.15]) for (const [R, q] of [[1.42, 0.03], [1.1, 0.018]]) for (let i = 0; i < n; i++) {
    const a = i / n * TAU, b = (i + 1) / n * TAU, p = (r, t, d) => [Math.cos(t) * r, Math.sin(t) * r, z + d], m = (a + b) / 2;
    w.quad(p(R - q, a, 0.02), p(R - q, b, 0.02), p(R + q, b, 0.02), p(R + q, a, 0.02), '#fbf6ea', [0, 0, 1]); w.quad(p(R - q, a, -0.02), p(R - q, b, -0.02), p(R + q, b, -0.02), p(R + q, a, -0.02), '#fbf6ea', [0, 0, -1]);
    w.quad(p(R + q, a, -0.02), p(R + q, b, -0.02), p(R + q, b, 0.02), p(R + q, a, 0.02), '#fbf6ea', [Math.cos(m), Math.sin(m), 0]);
    if (R > 1.2 && i % 2 === 0) w.with(K.lamp, 0, () => { const P = p(R, a, z > 0 ? 0.03 : -0.03); w.box(P[0], P[1], P[2], 1, 0, 0.03, 0.03, 0.012, ['#ffd166', '#ff8fa3', '#9bdae6'][i % 3], false); });
  }
  for (const z of [-0.15, 0.15]) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, c = Math.cos(a), s = Math.sin(a), q = 0.012, p = (r, t) => [c * r - s * t, s * r + c * t, z]; w.quad(p(0, -q), p(1.42, -q), p(1.42, q), p(0, q), '#e8604c', [0, 0, Math.sign(z)]); }
  return toGeometry(w);
}
function cabin() { const w = new Writer(-2); w.box(0, -0.06, 0, 1, 0, 0.13, 0.07, 0.11, '#ffffff', false); for (const s of [-1, 1]) w.box(0.11 * s, 0.06, 0, 1, 0, 0.01, 0.07, 0.01, '#ffffff', false); w.box(0, 0.14, 0, 1, 0, 0.16, 0.025, 0.13, '#ffffff', false); return toGeometry(w); }
function bottle() {
  const w = new Writer(-2); w.cyl(0, 0, -0.16, 0.08, 0.085, 0.085, 9, '#6fc3a0'); w.cyl(0, 0, 0.08, 0.16, 0.085, 0.035, 9, '#8ad6b4'); w.cyl(0, 0, 0.16, 0.25, 0.035, 0.035, 7, '#8ad6b4'); w.cyl(0, 0, 0.24, 0.31, 0.032, 0.038, 7, '#c49a6c'); w.cyl(0, 0, -0.1, 0.05, 0.09, 0.09, 9, '#fff3cf'); return toGeometry(w);
}
function gull() { const w = new Writer(-2); for (const s of [-1, 1]) { w.tri([0.07, 0, 0], [-0.08, 0, 0], [0, 0.07, 0.2 * s], '#ffffff', [0, 1, 0]); w.tri([0.03, 0.07, 0.2 * s], [-0.04, 0.07, 0.2 * s], [-0.1, 0.03, 0.42 * s], '#a9b6c4', [0, 1, 0]); } w.box(0, -0.01, 0, 1, 0, 0.13, 0.025, 0.028, '#ffffff', false); w.box(0.15, -0.005, 0, 1, 0, 0.03, 0.01, 0.01, '#f5b53d', false); return toGeometry(w); }
export { TYPES, SERVICES };
