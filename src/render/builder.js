import { Writer, K, rgb, shade, mix } from './writer.js';
import { TYPES, HOUSE_COLORS } from '../core/data.js';
import { hash } from '../core/rng.js';

export const QUAY = 0.34;     // altura del muelle sobre el agua
export const FLOOR = 0.82;    // altura de una planta
const INSET = 0.07;
const EAVE = 0.1;

const TRIM = '#fff8ec', WOOD = '#8a5a3c', IRON = '#4a5568', STONE = '#d9cfbf', STONE_D = '#a99f92';
const ROOFS = ['#e58468', '#dc7560', '#eb9669', '#cf6d5e'];
const WALL = { panaderia: '#fbe3a8', cafe: '#7cc2b8', botica: '#fbfaf4', escuela: '#e2907a', taller: '#e6b777' };
const ROOF_OF = { panaderia: '#bd735b', escuela: '#7396bd', taller: '#c47d5e' };
const FLAT = { cafe: 1, botica: 1 };
const LEAF = ['#7fb069', '#6aa56b', '#93bf6b', '#5f9a72', '#a9c46c'];
const FLOWERS = ['#ff8fa3', '#ffd166', '#ffffff', '#c59bea', '#ff7f5c'];

export class Builder {
  constructor(grid, seed) { this.grid = grid; this.seed = seed; this.cells = {}; }

  /* Precalcula alturas de tejado y vecindades de toda la ciudad. */
  prepare(cells) {
    this.cells = cells;
    const g = this.grid;
    this.height = new Int8Array(g.cells.length);
    this.group = new Array(g.cells.length).fill('');
    for (const k in cells) {
      const f = cells[k], solid = f.filter(([t]) => TYPES[t].kind === 'floor').length;
      this.height[k] = solid;
      const top = f[f.length - 1][0];
      if (solid && TYPES[top].kind === 'floor' && !FLAT[top]) this.group[k] = 'r' + solid;
    }
    // Distancia al alero en esquinas, medios de arista y centros → tejados a varias aguas continuos
    const G = this.group;
    const vd = new Map(), ed = new Map(), cd = new Map();
    const active = Object.keys(cells).map(Number).filter((i) => G[i]);
    for (const i of active) {
      const c = g.cells[i];
      cd.set(i, 1);
      for (const v of c.v) if (!vd.has(v + G[i])) {
        const cs = g.vertices[v].cells;
        vd.set(v + G[i], cs.length >= 3 && cs.every((j) => G[j] === G[i]) ? 9 : 0);
      }
      c.e.forEach((e, k) => { if (!ed.has(e + G[i])) ed.set(e + G[i], c.n[k] >= 0 && G[c.n[k]] === G[i] ? 1 : 0); });
    }
    for (let it = 0; it < 3; it++) for (const i of active) {
      const c = g.cells[i], q = G[i];
      let m = 9;
      for (let k = 0; k < 4; k++) m = Math.min(m, vd.get(c.v[k] + q), ed.get(c.e[k] + q));
      cd.set(i, Math.min(m + 1, 3));
      for (let k = 0; k < 4; k++) {
        const a = c.v[k] + q, b = c.v[(k + 1) % 4] + q, e = c.e[k] + q;
        if (ed.get(e) > 0) ed.set(e, Math.min(3, 1 + Math.min(vd.get(a), vd.get(b), cd.get(i))));
        if (vd.get(a) > 0) vd.set(a, Math.min(vd.get(a), 1 + cd.get(i), 1 + (ed.get(e) || 9)));
      }
    }
    this.vd = vd; this.ed = ed; this.cd = cd;
    this.offsets = new Map();
  }

  solid(i, lvl) { return i >= 0 && this.height[i] > lvl; }
  open(i) { const f = this.cells[i]; return !!f && TYPES[f[0][0]].kind !== 'floor'; }

  // Firma de todo lo que influye en la malla de una celda: si no cambia, se reutiliza.
  signature(i) {
    const c = this.grid.cells[i], q = this.group[i];
    let s = this.cells[i].map((f) => f[0] + f[1]).join('.') + '|';
    for (const j of c.around) { const f = this.cells[j]; s += f ? this.height[j] + (this.group[j] ? 'r' : 'f') + (this.open(j) ? 'o' : '') + ',' : '-'; }
    if (q) for (let k = 0; k < 4; k++) s += this.vd.get(c.v[k] + q) + '' + this.ed.get(c.e[k] + q);
    return s;
  }

  // Desplazamiento del vértice hacia dentro del edificio; compartido por las celdas vecinas, así no hay grietas.
  vertexDir(v, test, key) {
    const id = v + ':' + key;
    let r = this.offsets.get(id);
    if (r) return r;
    const g = this.grid, V = g.vertices[v], ns = [];
    for (const ei of V.edges) {
      const e = g.edges[ei], a = test(e.cells[0]), b = e.cells.length > 1 && test(e.cells[1]);
      if (a === b) continue;
      const c = g.cells[a ? e.cells[0] : e.cells[1]], A = g.vertices[e.a], B = g.vertices[e.b];
      let nx = -(B.z - A.z), nz = B.x - A.x;
      const l = Math.hypot(nx, nz); nx /= l; nz /= l;
      if ((c.x - A.x) * nx + (c.z - A.z) * nz < 0) { nx = -nx; nz = -nz; }
      ns.push([nx, nz]);
    }
    if (ns.length === 2) {
      const k = 1 / Math.max(0.45, 1 + ns[0][0] * ns[1][0] + ns[0][1] * ns[1][1]);
      r = [(ns[0][0] + ns[1][0]) * k, (ns[0][1] + ns[1][1]) * k];
    } else r = [0, 0];
    this.offsets.set(id, r);
    return r;
  }
  corner(v, lvl, y, inset = INSET) {
    const d = this.vertexDir(v, (i) => this.solid(i, lvl), 's' + lvl), V = this.grid.vertices[v];
    return [V.x + d[0] * inset, y, V.z + d[1] * inset];
  }

  build(i) {
    const w = new Writer(i), c = this.grid.cells[i], floors = this.cells[i];
    const r = (n) => hash(i, n, this.seed);
    this.quay(w, c, floors, r);
    const h = this.height[i];
    for (let l = 0; l < h; l++) this.storey(w, c, floors[l][0], floors[l][1], l, r);
    const [top, color] = floors[floors.length - 1];
    const y = QUAY + h * FLOOR;
    if (TYPES[top].kind === 'floor') {
      if (FLAT[top]) this.terrace(w, c, top, h - 1, y, r); else this.roof(w, c, top, color, h, y, r);
    } else if (h > 0) { this.slab(w, c, h - 1, y, '#cbb99d'); this.parapet(w, c, h - 1, y, TRIM); this.garden(w, c, y, r, true); }
    else GROUND[top].call(this, w, c, y, r);
    return w;
  }

  quay(w, c, floors, r) {
    const g = this.grid, V = c.v.map((v) => g.vertices[v]);
    const top = floors[0][0];
    const paving = top === 'lonja' ? '#c49a6c' : top === 'jardin' ? '#9cc47a' : '#e3d8c5';
    const P = (k, y, d = 0) => { const o = this.vertexDir(c.v[k], (i) => !!this.cells[i], 'q'); return [V[k].x + o[0] * d, y, V[k].z + o[1] * d]; };
    w.with(top === 'jardin' ? K.plain : K.stone, r(1), () => w.quad(P(0, QUAY), P(1, QUAY), P(2, QUAY), P(3, QUAY), paving, [0, 1, 0]));
    for (let k = 0; k < 4; k++) {
      if (c.n[k] >= 0 && this.cells[c.n[k]]) continue;
      const a = P(k, 0), b = P((k + 1) % 4, 0), out = this.outward(c, k);
      const at = (p, y, d) => [p[0] + out[0] * d, y, p[2] + out[2] * d];
      w.with(K.stone, r(2 + k), () => {
        w.quad(at(a, -0.5, 0), at(b, -0.5, 0), at(b, 0.06, 0), at(a, 0.06, 0), '#6f8f82', out);
        w.quad(at(a, 0.06, 0), at(b, 0.06, 0), at(b, QUAY - 0.09, 0), at(a, QUAY - 0.09, 0), STONE, out, [rgb(STONE_D), rgb(STONE_D), rgb(STONE), rgb(STONE)]);
      });
      // Bordillo
      const o = this.vertexDir(c.v[k], (i) => !!this.cells[i], 'q'), o2 = this.vertexDir(c.v[(k + 1) % 4], (i) => !!this.cells[i], 'q');
      const Q = (p, of, d, y) => [p[0] - of[0] * d, y, p[2] - of[1] * d];
      const lo = QUAY - 0.09, hi = QUAY + 0.035, cap = '#f3ead9';
      w.quad(Q(a, o, 0.04, lo), Q(b, o2, 0.04, lo), Q(b, o2, 0.04, hi), Q(a, o, 0.04, hi), cap, out);
      w.quad(Q(a, o, 0.04, hi), Q(b, o2, 0.04, hi), Q(b, o2, -0.06, hi), Q(a, o, -0.06, hi), cap, [0, 1, 0]);
      w.quad(Q(a, o, -0.06, hi), Q(b, o2, -0.06, hi), Q(b, o2, -0.06, QUAY), Q(a, o, -0.06, QUAY), shade(cap, 0.9), [-out[0], 0, -out[2]]);
      if (r(20 + k) > 0.82) { // argolla y neumático de amarre
        const m = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
        w.box(m[0] + out[0] * 0.05, 0.14, m[2] + out[2] * 0.05, -out[2], out[0], 0.07, 0.07, 0.04, IRON, false);
      }
    }
  }
  outward(c, k) {
    const a = this.grid.vertices[c.v[k]], b = this.grid.vertices[c.v[(k + 1) % 4]];
    let nx = b.z - a.z, nz = -(b.x - a.x);
    const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    if ((c.x - a.x) * nx + (c.z - a.z) * nz > 0) { nx = -nx; nz = -nz; }
    return [nx, 0, nz];
  }

  storey(w, c, type, color, lvl, r) {
    const y0 = QUAY + lvl * FLOOR, y1 = y0 + FLOOR;
    const base = type === 'casa' ? HOUSE_COLORS[color] : WALL[type];
    const door = lvl === 0 ? this.doorSide(c, r) : -1;
    for (let k = 0; k < 4; k++) {
      if (this.solid(c.n[k], lvl)) continue;
      const v0 = c.v[k], v1 = c.v[(k + 1) % 4], out = this.outward(c, k);
      const a = this.corner(v0, lvl, y0), b = this.corner(v1, lvl, y0), A = [a[0], y1, a[2]], B = [b[0], y1, b[2]];
      const lo = shade(base, lvl === 0 ? 0.8 : 0.9), hi = rgb(base);
      w.with(type === 'escuela' ? K.brick : K.plaster, r(30 + k), () => w.quad(a, b, B, A, base, out, [lo, lo, hi, hi]));
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const F = { a, u: [(b[0] - a[0]) / L, 0, (b[2] - a[2]) / L], out, L, y0, y1 };
      // Zócalo o imposta
      if (lvl === 0) this.panel(w, F, 0, L, 0, 0.11, 0.025, type === 'casa' ? mix(base, '#6b5a4e', 0.35) : '#b9ab98');
      else this.panel(w, F, 0, L, -0.03, 0.035, 0.03, TRIM);
      this.facade(w, F, type, base, lvl, k, k === door, r);
    }
    // Repisa si la planta de arriba se retranquea
    if (this.height[c.i] > lvl + 1) this.slab(w, c, lvl, y1, shade(base, 0.95));
  }
  doorSide(c, r) {
    const free = [0, 1, 2, 3].filter((k) => !this.solid(c.n[k], 0));
    const good = free.filter((k) => c.n[k] >= 0 && this.open(c.n[k]));
    const l = good.length ? good : free;
    return l.length ? l[Math.floor(r(9) * l.length)] : -1;
  }
  // Rectángulo saliente sobre una fachada. x: a lo largo; y: desde el suelo de la planta; d: saliente
  panel(w, F, x0, x1, y0, y1, d, col, sides = true) {
    const p = (x, y, k) => [F.a[0] + F.u[0] * x + F.out[0] * k, F.y0 + y, F.a[2] + F.u[2] * x + F.out[2] * k];
    w.quad(p(x0, y0, d), p(x1, y0, d), p(x1, y1, d), p(x0, y1, d), col, F.out);
    if (!sides || d < 0.015) return;
    w.quad(p(x0, y1, d), p(x1, y1, d), p(x1, y1, 0), p(x0, y1, 0), col, [0, 1, 0]);
    const s = shade(col, 0.86);
    w.quad(p(x0, y0, d), p(x0, y1, d), p(x0, y1, 0), p(x0, y0, 0), s, [-F.u[0], 0, -F.u[2]]);
    w.quad(p(x1, y0, d), p(x1, y1, d), p(x1, y1, 0), p(x1, y0, 0), s, F.u);
  }
  awning(w, F, x0, x1, y, depth, c1, c2) {
    const p = (x, yy, k) => [F.a[0] + F.u[0] * x + F.out[0] * k, F.y0 + yy, F.a[2] + F.u[2] * x + F.out[2] * k];
    const n = Math.max(4, Math.round((x1 - x0) / 0.13)), s = (x1 - x0) / n, up = [F.out[0], 1.2, F.out[2]];
    for (let i = 0; i < n; i++) {
      const c = i % 2 ? c1 : c2, X = x0 + s * i;
      w.quad(p(X, y, 0.02), p(X + s, y, 0.02), p(X + s, y - 0.13, depth), p(X, y - 0.13, depth), c, up);
      w.quad(p(X, y - 0.13, depth), p(X + s, y - 0.13, depth), p(X + s * 0.85, y - 0.19, depth), p(X + s * 0.15, y - 0.19, depth), shade(c, 0.92), F.out);
    }
  }
  window(w, F, x, y0, y1, hw, seed, { shutter, box, arch } = {}) {
    this.panel(w, F, x - hw - 0.035, x + hw + 0.035, y0 - 0.035, y1 + 0.035, 0.018, TRIM);
    w.with(K.glass, seed, () => this.panel(w, F, x - hw, x + hw, y0, y1, 0.026, '#6f95a8', false));
    this.panel(w, F, x - 0.012, x + 0.012, y0, y1, 0.032, TRIM, false);
    this.panel(w, F, x - hw, x + hw, (y0 + y1) / 2 + 0.03, (y0 + y1) / 2 + 0.054, 0.032, TRIM, false);
    if (shutter) for (const s of [-1, 1]) {
      const a = x + s * (hw + 0.04), b = x + s * (hw + 0.04 + hw * 0.85);
      this.panel(w, F, Math.min(a, b), Math.max(a, b), y0 - 0.01, y1 + 0.01, 0.035, shutter);
    }
    if (box) {
      this.panel(w, F, x - hw - 0.02, x + hw + 0.02, y0 - 0.12, y0 - 0.05, 0.09, WOOD);
      const p = (q, k) => [F.a[0] + F.u[0] * q + F.out[0] * k, F.a[2] + F.u[2] * q + F.out[2] * k];
      for (let j = 0; j < 4; j++) {
        const [X, Z] = p(x - hw + (hw * 2) * (j + 0.5) / 4, 0.055);
        w.box(X, F.y0 + y0 - 0.025, Z, F.u[0], F.u[2], 0.034, 0.034, 0.034, j % 2 ? FLOWERS[Math.floor(seed * 5)] : '#7fb069');
      }
    }
    if (arch) this.panel(w, F, x - hw - 0.05, x + hw + 0.05, y1 + 0.035, y1 + 0.075, 0.05, TRIM);
  }
  doorway(w, F, x, col, seed, lamp = true) {
    this.panel(w, F, x - 0.145, x + 0.145, 0, 0.53, 0.02, TRIM);
    this.panel(w, F, x - 0.11, x + 0.11, 0, 0.49, 0.03, col);
    w.with(K.glass, seed, () => this.panel(w, F, x - 0.07, x + 0.07, 0.31, 0.44, 0.036, '#6f95a8', false));
    this.panel(w, F, x + 0.055, x + 0.08, 0.22, 0.25, 0.045, '#f5c64b', false);
    this.panel(w, F, x - 0.16, x + 0.16, 0, 0.045, 0.1, STONE);
    if (lamp) {
      const X = x + 0.21, p = [F.a[0] + F.u[0] * X + F.out[0] * 0.06, F.y0 + 0.5, F.a[2] + F.u[2] * X + F.out[2] * 0.06];
      w.with(K.lamp, 0, () => w.box(p[0], p[1], p[2], F.u[0], F.u[2], 0.025, 0.04, 0.025, '#ffe2a0', false));
      w.lamps.push([p[0] + F.out[0] * 0.04, p[1], p[2] + F.out[2] * 0.04, 0.55]);
    }
  }

  facade(w, F, type, base, lvl, k, door, r) {
    const s = (n) => r(100 + lvl * 17 + k * 5 + n * 71), L = F.L, mid = L / 2;
    if (L < 0.42) return;
    const n = L > 1.35 ? 2 : 1;
    if (type === 'casa') {
      const sh = ['#4f8f8b', '#5b82b8', '#c4604f', '#5f8f5a', '#8a6aa8', '#f6efe0'][Math.floor(hash(this.gridCell(w), 5, this.seed) * 6)];
      if (door) {
        const x = L > 0.95 ? L * 0.3 : mid;
        this.doorway(w, F, x, sh === '#f6efe0' ? WOOD : sh, s(1));
        if (L > 0.95) this.window(w, F, L * 0.72, 0.27, 0.58, 0.09, s(2), { shutter: L > 1.1 && sh });
        return;
      }
      const balcony = lvl > 0 && n === 1 && s(8) > 0.8 && L > 0.85;
      for (let i = 0; i < n; i++) {
        const x = n === 1 ? mid : L * (0.28 + 0.44 * i);
        if (balcony) {
          this.window(w, F, x, 0.09, 0.6, 0.12, s(3), { shutter: sh });
          this.panel(w, F, x - 0.3, x + 0.3, 0.02, 0.06, 0.2, STONE);
          for (let q = 0; q < 7; q++) { const X = x - 0.28 + q * 0.0933; const px = F.a[0] + F.u[0] * X + F.out[0] * 0.185, pz = F.a[2] + F.u[2] * X + F.out[2] * 0.185; w.box(px, F.y0 + 0.15, pz, F.u[0], F.u[2], 0.008, 0.1, 0.008, IRON); }
          const cx = F.a[0] + F.u[0] * x + F.out[0] * 0.185, cz = F.a[2] + F.u[2] * x + F.out[2] * 0.185;
          w.box(cx, F.y0 + 0.255, cz, F.u[0], F.u[2], 0.3, 0.012, 0.014, IRON);
        } else this.window(w, F, x, 0.27, 0.6, 0.1, s(4 + i), { shutter: s(6) > 0.2 && sh, box: s(9 + i) > 0.55, arch: s(7) > 0.8 });
      }
    } else if (type === 'panaderia' || type === 'cafe') {
      const c1 = type === 'cafe' ? '#e8604c' : '#f2a03d';
      if (lvl === 0 || k === 0) {
        this.panel(w, F, L * 0.1, L * 0.9, 0.14, 0.52, 0.018, type === 'cafe' ? '#3f6f73' : WOOD);
        w.with(K.glass, 0.95, () => this.panel(w, F, L * 0.1 + 0.04, L * 0.9 - 0.04, 0.18, 0.49, 0.026, '#7fa3ad', false));
        this.panel(w, F, mid - 0.012, mid + 0.012, 0.18, 0.49, 0.032, TRIM, false);
        if (type === 'panaderia') for (let q = 0; q < 3; q++) this.panel(w, F, L * (0.2 + 0.24 * q), L * (0.2 + 0.24 * q) + 0.1, 0.18, 0.235, 0.034, '#d8954a', false);
        this.awning(w, F, L * 0.05, L * 0.95, 0.68, 0.27, c1, TRIM);
      } else for (let i = 0; i < n; i++) this.window(w, F, n === 1 ? mid : L * (0.28 + 0.44 * i), 0.25, 0.6, 0.12, s(4 + i), { arch: true, box: true });
    } else if (type === 'botica') {
      if (door) { this.doorway(w, F, mid, '#4fa37a', s(1)); }
      else for (let i = 0; i < n; i++) this.window(w, F, n === 1 ? mid : L * (0.28 + 0.44 * i), 0.22, 0.6, 0.12, s(4 + i), { arch: true });
      if (k % 2 === 0) w.with(K.lamp, 0, () => {
        const x = L > 0.8 ? L - 0.16 : mid, y = L > 0.8 ? 0.62 : 0.72;
        this.panel(w, F, x - 0.09, x + 0.09, y - 0.03, y + 0.03, 0.06, '#4fbf83'); this.panel(w, F, x - 0.03, x + 0.03, y - 0.09, y + 0.09, 0.061, '#4fbf83');
      });
    } else if (type === 'escuela') {
      if (door) this.doorway(w, F, mid, '#3f6a94', s(1));
      else { const q = L > 0.9 ? 3 : 2; for (let i = 0; i < q; i++) this.window(w, F, L * (i + 0.5) / q, 0.2, 0.64, 0.075, s(4 + i), {}); }
    } else if (type === 'taller') {
      if (door) {
        this.panel(w, F, mid - 0.29, mid + 0.29, 0, 0.6, 0.02, TRIM); this.panel(w, F, mid - 0.25, mid - 0.01, 0, 0.56, 0.032, '#4d7f86'); this.panel(w, F, mid + 0.01, mid + 0.25, 0, 0.56, 0.032, '#4d7f86');
      } else {
        this.window(w, F, mid, 0.32, 0.6, Math.min(0.24, L * 0.3), s(4), {});
        if (lvl === 0) for (let q = 0; q < 3; q++) { // jarrones secándose
          const X = L * (0.25 + 0.25 * q), px = F.a[0] + F.u[0] * X + F.out[0] * 0.05, pz = F.a[2] + F.u[2] * X + F.out[2] * 0.05;
          w.cyl(px, pz, F.y0, F.y0 + 0.13, 0.03, 0.045, 6, ['#d9694f', '#5b82b8', '#f6efe0'][q]);
        }
      }
    }
  }
  gridCell(w) { return w.id; }

  slab(w, c, lvl, y, col) {
    const P = c.v.map((v) => this.corner(v, lvl, y));
    w.with(K.stone, 0.5, () => w.quad(P[0], P[1], P[2], P[3], col, [0, 1, 0]));
  }
  parapet(w, c, lvl, y, col, h = 0.15) {
    for (let k = 0; k < 4; k++) {
      if (this.solid(c.n[k], lvl) && (this.solid(c.n[k], lvl + 1) || !this.group[c.n[k]])) continue;
      if (this.solid(c.n[k], lvl)) continue;
      const v0 = c.v[k], v1 = c.v[(k + 1) % 4], out = this.outward(c, k);
      const a = this.corner(v0, lvl, 0, INSET - 0.03), b = this.corner(v1, lvl, 0, INSET - 0.03), a2 = this.corner(v0, lvl, 0, INSET + 0.05), b2 = this.corner(v1, lvl, 0, INSET + 0.05);
      const q = (p, yy) => [p[0], yy, p[2]];
      w.quad(q(a, y - 0.06), q(b, y - 0.06), q(b, y + h), q(a, y + h), col, out);
      w.quad(q(a, y + h), q(b, y + h), q(b2, y + h), q(a2, y + h), col, [0, 1, 0]);
      w.quad(q(a2, y), q(b2, y), q(b2, y + h), q(a2, y + h), shade(col, 0.88), [-out[0], 0, -out[2]]);
    }
  }
  terrace(w, c, type, lvl, y, r) {
    this.slab(w, c, lvl, y, type === 'cafe' ? '#e9b98c' : '#cfd8d3');
    this.parapet(w, c, lvl, y, TRIM);
    if (type === 'cafe') {
      const a = r(60) * 6.28, x = c.x + Math.cos(a) * 0.13, z = c.z + Math.sin(a) * 0.13;
      this.parasol(w, x, z, y, r(61) > 0.5 ? '#f5c64b' : '#e8604c');
      const x2 = c.x - Math.cos(a) * 0.24, z2 = c.z - Math.sin(a) * 0.24;
      w.cyl(x2, z2, y, y + 0.14, 0.05, 0.05, 6, WOOD); w.blob(x2, y + 0.23, z2, 0.11, LEAF[1], r(62));
    } else {
      w.box(c.x, y + 0.1, c.z, 1, 0, 0.16, 0.1, 0.12, '#e8efe9');
      w.with(K.lamp, 0, () => { w.box(c.x, y + 0.36, c.z, 1, 0, 0.05, 0.15, 0.03, '#4fbf83', false); w.box(c.x, y + 0.36, c.z, 1, 0, 0.15, 0.05, 0.03, '#4fbf83', false); });
    }
  }
  parasol(w, x, z, y, col) {
    w.cyl(x, z, y, y + 0.17, 0.025, 0.025, 5, WOOD, { top: false }); w.cyl(x, z, y + 0.13, y + 0.16, 0.1, 0.1, 8, TRIM);
    w.cyl(x, z, y + 0.16, y + 0.5, 0.012, 0.012, 4, WOOD, { top: false });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 6.283, b = (i + 1) / 8 * 6.283, R = 0.27;
      w.tri([x + Math.cos(a) * R, y + 0.42, z + Math.sin(a) * R], [x + Math.cos(b) * R, y + 0.42, z + Math.sin(b) * R], [x, y + 0.55, z], i % 2 ? col : TRIM, [0, 1, 0]);
    }
  }

  roof(w, c, type, color, h, y, r) {
    const q = this.group[c.i], g = this.grid;
    const tint = type === 'casa' ? (color === 0 || color === 6 ? '#a5747f' : color === 2 || color === 3 ? ROOFS[color % 4] : ROOFS[Math.floor(hash(c.i, 77, this.seed) * 4)]) : ROOF_OF[type];
    const base = type === 'casa' ? HOUSE_COLORS[color] : WALL[type];
    const same = (i) => i >= 0 && this.group[i] === q;
    const nb = [0, 1, 2, 3].filter((k) => same(c.n[k]));
    const H = (d) => 0.5 * Math.min(d, 1) + 0.3 * Math.max(0, Math.min(d, 2) - 1) + 0.12 * Math.max(0, d - 2);
    let peak = H(this.cd.get(c.i));
    const gables = new Set();
    const tower = nb.length === 0 && h >= 2 && c.around.every((j) => this.height[j] < h - 1 || !this.cells[j]);
    if (tower && r(41) > 0.35) peak = 1.05;
    else if (nb.length === 0) { if (r(40) > 0.25) { const o = r(42) > 0.5 ? 1 : 0; gables.add(o); gables.add(o + 2); } }
    else if (nb.length === 1) gables.add((nb[0] + 2) % 4);
    else if (nb.length === 2 && (nb[1] - nb[0]) % 2 === 1 && r(43) > 0.6) { const f = [0, 1, 2, 3].filter((k) => !nb.includes(k)); gables.add(f[Math.floor(r(44) * 2)]); }

    const C = [c.x, y + peak, c.z];
    const pt = c.v.map((v) => {
      const d = this.vertexDir(v, same, q), V = g.vertices[v], k = this.vd.get(v + q);
      return k > 0 ? [V.x, y + H(k), V.z] : [V.x - d[0] * EAVE, y - 0.05, V.z - d[1] * EAVE];
    });
    for (let k = 0; k < 4; k++) {
      const a = pt[k], b = pt[(k + 1) % 4], e = this.ed.get(c.e[k] + q), gable = gables.has(k), out = this.outward(c, k);
      const m = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
      m[1] = e > 0 ? y + H(e) : gable ? y + peak : (a[1] + b[1]) / 2;
      const dark = shade(tint, 0.86), hi = mix(tint, '#ffe0b0', 0.12), up = [0, 1, 0];
      const col = (p) => mix(dark, hi, Math.min(1, (p[1] - y + 0.05) / 0.6));
      w.with(K.roof, r(50), () => { w.tri(C, a, m, tint, up, col(C), col(a), col(m)); w.tri(C, m, b, tint, up, col(C), col(m), col(b)); });
      if (e > 0) continue;
      // Canto del alero
      const T = 0.06, dn = (p) => [p[0], p[1] - T, p[2]], edge = shade(tint, 0.7);
      w.quad(a, m, dn(m), dn(a), edge, out); w.quad(m, b, dn(b), dn(m), edge, out);
      if (gable) {
        const A = this.corner(c.v[k], h - 1, y - 0.01), B = this.corner(c.v[(k + 1) % 4], h - 1, y - 0.01);
        const M = [(A[0] + B[0]) / 2, y + peak - 0.03, (A[2] + B[2]) / 2];
        w.with(K.plaster, 0.5, () => w.tri(A, B, M, base, out));
        const L = Math.hypot(B[0] - A[0], B[2] - A[2]), F = { a: A, u: [(B[0] - A[0]) / L, 0, (B[2] - A[2]) / L], out, L, y0: y };
        if (L > 0.6) { this.panel(w, F, L / 2 - 0.085, L / 2 + 0.085, 0.05, 0.22, 0.015, TRIM); w.with(K.glass, r(52 + k), () => this.panel(w, F, L / 2 - 0.06, L / 2 + 0.06, 0.075, 0.195, 0.022, '#6f95a8', false)); }
      }
    }
    if (type === 'escuela') {
      w.box(c.x, y + peak + 0.08, c.z, 1, 0, 0.11, 0.16, 0.11, TRIM);
      w.with(K.lamp, 0, () => w.box(c.x, y + peak + 0.13, c.z, 1, 0, 0.06, 0.06, 0.115, '#f5c64b'));
      w.cyl(c.x, c.z, y + peak + 0.24, y + peak + 0.48, 0.19, 0, 4, ROOF_OF.escuela, { rot: Math.PI / 4 });
    } else if (peak < 1 && (type === 'taller' || type === 'panaderia' || r(45) > 0.5)) {
      const a = r(46) * 6.28, R = 0.24, x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R, big = type === 'taller' ? 1.5 : 1, t = y + peak + 0.16 * big;
      w.with(K.brick, 0.4, () => w.box(x, (y + t) / 2, z, Math.cos(a), Math.sin(a), 0.07 * big, (t - y) / 2, 0.07 * big, '#c98a6b'));
      w.box(x, t + 0.015, z, Math.cos(a), Math.sin(a), 0.09 * big, 0.02, 0.09 * big, TRIM);
      w.smoke.push([x, t + 0.08, z, big]);
    } else if (peak >= 1) {
      w.cyl(c.x, c.z, y + peak - 0.05, y + peak + 0.28, 0.012, 0.012, 4, IRON);
      w.tri([c.x, y + peak + 0.27, c.z], [c.x, y + peak + 0.13, c.z], [c.x + 0.24, y + peak + 0.2, c.z + 0.05], '#e8604c');
    }
  }

  tree(w, x, z, y, s, seed) {
    const col = LEAF[Math.floor(seed * 5) % 5];
    w.cyl(x, z, y, y + 0.32 * s, 0.045 * s, 0.03 * s, 5, WOOD, { top: false });
    w.with(K.leaf, seed, () => {
      if (seed > 0.72) { w.cyl(x, z, y + 0.16 * s, y + 0.95 * s, 0.17 * s, 0, 7, shade('#4f8a68', 0.85), { col2: '#7db07c' }); }
      else { w.blob(x, y + 0.5 * s, z, 0.25 * s, col, seed * 9); w.blob(x + 0.12 * s, y + 0.38 * s, z + 0.08 * s, 0.15 * s, col, seed * 5); }
    });
  }
  garden(w, c, y, r, roof) {
    const a = r(70) * 6.28, R = Math.min(c.r, 0.55);
    if (!roof) w.quad(...c.v.map((v) => { const V = this.grid.vertices[v]; return [c.x + (V.x - c.x) * 0.78, y + 0.03, c.z + (V.z - c.z) * 0.78]; }), '#8dbb6c', [0, 1, 0]);
    else w.quad(...c.v.map((v) => { const V = this.grid.vertices[v]; return [c.x + (V.x - c.x) * 0.72, y + 0.05, c.z + (V.z - c.z) * 0.72]; }), '#8dbb6c', [0, 1, 0]);
    this.tree(w, c.x + Math.cos(a) * R * 0.45, c.z + Math.sin(a) * R * 0.45, y, roof ? 0.8 : 1.15, r(71));
    if (!roof) this.tree(w, c.x + Math.cos(a + 2.4) * R * 0.6, c.z + Math.sin(a + 2.4) * R * 0.6, y, 0.75, r(72));
    for (let i = 0; i < 7; i++) {
      const b = a + 3 + i * 0.55, d = R * (0.45 + 0.35 * r(80 + i)), x = c.x + Math.cos(b) * d, z = c.z + Math.sin(b) * d;
      w.with(K.leaf, r(i), () => { w.box(x, y + 0.07, z, 1, 0, 0.012, 0.05, 0.012, '#5f9a5c'); w.box(x, y + 0.14, z, 0.7, 0.7, 0.032, 0.026, 0.032, FLOWERS[Math.floor(r(90 + i) * 5)], false); });
    }
  }
  bench(w, x, z, y, a) {
    const u = [Math.cos(a), Math.sin(a)];
    w.box(x, y + 0.1, z, u[0], u[1], 0.15, 0.012, 0.05, WOOD, false);
    w.box(x - u[1] * 0.05, y + 0.17, z + u[0] * 0.05, u[0], u[1], 0.15, 0.03, 0.01, WOOD, false);
    for (const s of [-1, 1]) w.box(x + u[0] * 0.11 * s, y + 0.045, z + u[1] * 0.11 * s, u[0], u[1], 0.012, 0.045, 0.04, IRON);
  }
  lamppost(w, x, z, y) {
    w.cyl(x, z, y, y + 0.06, 0.05, 0.035, 6, IRON); w.cyl(x, z, y + 0.06, y + 0.62, 0.014, 0.012, 5, IRON, { top: false });
    w.with(K.lamp, 0, () => w.cyl(x, z, y + 0.62, y + 0.74, 0.035, 0.055, 6, '#ffe2a0')); w.cyl(x, z, y + 0.74, y + 0.81, 0.07, 0, 6, IRON);
    w.lamps.push([x, y + 0.68, z, 1]);
  }
}

const GROUND = {
  plaza(w, c, y, r) {
    const a = r(1) * 6.28, R = c.r;
    // Rosetón de dos tonos
    w.with(K.stone, 0.2, () => w.cyl(c.x, c.z, y, y + 0.012, R * 0.72, R * 0.72, 12, '#cdbfa8')); w.with(K.stone, 0.7, () => w.cyl(c.x, c.z, y + 0.012, y + 0.02, R * 0.42, R * 0.42, 12, '#efe6d6'));
    if (r(2) > 0.45) this.lamppost(w, c.x + Math.cos(a) * R * 0.62, c.z + Math.sin(a) * R * 0.62, y);
    if (r(3) > 0.4) this.bench(w, c.x + Math.cos(a + 2.2) * R * 0.6, c.z + Math.sin(a + 2.2) * R * 0.6, y, a + 2.2 + Math.PI / 2);
    if (r(4) > 0.6) { const x = c.x + Math.cos(a + 4) * R * 0.6, z = c.z + Math.sin(a + 4) * R * 0.6; w.cyl(x, z, y, y + 0.13, 0.075, 0.095, 8, '#d07a5c'); w.with(K.leaf, r(5), () => w.blob(x, y + 0.25, z, 0.14, LEAF[Math.floor(r(6) * 5)], r(7))); }
  },
  jardin(w, c, y, r) { this.garden(w, c, y, r, false); },
  fuente(w, c, y, r) {
    const R = Math.min(0.42, c.r * 0.85);
    w.cyl(c.x, c.z, y, y + 0.05, R + 0.06, R + 0.04, 10, STONE); w.cyl(c.x, c.z, y + 0.05, y + 0.17, R, R, 10, '#f3ead9');
    w.cyl(c.x, c.z, y + 0.17, y + 0.175, R - 0.05, R - 0.05, 10, '#74c4d6');
    w.cyl(c.x, c.z, y + 0.17, y + 0.42, 0.06, 0.045, 8, '#f3ead9'); w.cyl(c.x, c.z, y + 0.42, y + 0.48, 0.07, 0.19, 8, '#f3ead9'); w.cyl(c.x, c.z, y + 0.48, y + 0.485, 0.17, 0.17, 8, '#9bdae6');
    w.cyl(c.x, c.z, y + 0.48, y + 0.62, 0.035, 0.02, 6, '#f3ead9');
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283, p = (d, h) => [c.x + Math.cos(a) * d, y + h, c.z + Math.sin(a) * d]; const s = 0.014, t = [-Math.sin(a) * s, 0, Math.cos(a) * s]; const pts = [p(0.17, 0.48), p(0.23, 0.42), p(0.26, 0.17)]; for (let j = 0; j < 2; j++) { const A = pts[j], B = pts[j + 1]; w.quad([A[0] - t[0], A[1], A[2] - t[2]], [A[0] + t[0], A[1], A[2] + t[2]], [B[0] + t[0], B[1], B[2] + t[2]], [B[0] - t[0], B[1], B[2] - t[2]], '#d4f2f6', [Math.cos(a), 0.2, Math.sin(a)]); } }
    w.anim.push({ t: 'jet', x: c.x, y: y + 0.6, z: c.z });
  },
  lonja(w, c, y, r) {
    // Cabaña de tablas orientada al mar, con redes, cajas y barca
    let k = [0, 1, 2, 3].find((q) => c.n[q] < 0 || !this.cells[c.n[q]]); if (k === undefined) k = 0;
    const o = this.outward(c, k), u = [-o[2], o[0]], X = (a, b) => [c.x + u[0] * a + o[0] * b, c.z + u[1] * a + o[2] * b];
    let [x, z] = X(-0.12, -0.12);
    w.with(K.brick, 0.2, () => w.box(x, y + 0.26, z, u[0], u[1], 0.27, 0.26, 0.2, '#6fa7b8'));
    const e = (a, b, h) => { const p = X(-0.12 + a, -0.12 + b); return [p[0], y + h, p[1]]; };
    w.with(K.roof, 0.3, () => { w.quad(e(-0.33, -0.27, 0.46), e(0.33, -0.27, 0.46), e(0.33, 0, 0.74), e(-0.33, 0, 0.74), '#e9dcc3', [-o[0], 1, -o[2]]); w.quad(e(-0.33, 0.27, 0.46), e(0.33, 0.27, 0.46), e(0.33, 0, 0.74), e(-0.33, 0, 0.74), '#e9dcc3', [o[0], 1, o[2]]); });
    for (const s of [-1, 1]) w.tri(e(0.27 * s, -0.2, 0.52), e(0.27 * s, 0.2, 0.52), e(0.27 * s, 0, 0.72), '#6fa7b8', [u[0] * s, 0, u[1] * s]);
    const F = { a: [...e(-0.27, 0.2, 0)], u: [u[0], 0, u[1]], out: o, L: 0.54, y0: y };
    this.panel(w, F, 0.08, 0.28, 0, 0.4, 0.02, '#f6efe0'); w.with(K.glass, 0.9, () => this.panel(w, F, 0.34, 0.47, 0.2, 0.36, 0.02, '#6f95a8', false));
    [x, z] = X(0.33, 0.1); w.box(x, y + 0.06, z, u[0], u[1], 0.09, 0.06, 0.07, '#d9a066'); w.box(x, y + 0.13, z, u[0], u[1], 0.07, 0.015, 0.05, '#a9cfe0');
    [x, z] = X(0.32, -0.2); w.cyl(x, z, y, y + 0.16, 0.07, 0.07, 7, WOOD);
    for (const s of [-0.42, 0.42]) { [x, z] = X(s, 0.44); w.cyl(x, z, -0.4, y + 0.14, 0.035, 0.035, 6, WOOD); }
    if (c.n[k] < 0 || !this.cells[c.n[k]]) w.anim.push({ t: 'dinghy', x: X(0, 0.85)[0], y: 0, z: X(0, 0.85)[1], a: Math.atan2(u[1], u[0]), s: r(5) });
  },
  molino(w, c, y, r) {
    const R = Math.min(0.42, c.r * 0.9);
    w.with(K.plaster, 0.3, () => w.cyl(c.x, c.z, y, y + 1.45, R, R * 0.7, 10, '#e4dccb', { col2: '#fdfaf2' }));
    w.cyl(c.x, c.z, y + 1.42, y + 1.5, R * 0.82, R * 0.82, 10, TRIM); w.with(K.roof, 0.4, () => w.cyl(c.x, c.z, y + 1.5, y + 2, R * 0.86, 0, 10, '#5b82b8', { col2: '#86a9d4' }));
    const a = r(1) * 6.28, o = [Math.cos(a), 0, Math.sin(a)], u = [-o[2], 0, o[0]];
    const F = { a: [c.x + o[0] * R * 0.97 - u[0] * 0.2, 0, c.z + o[2] * R * 0.97 - u[2] * 0.2], u, out: o, L: 0.4, y0: y };
    this.doorway(w, F, 0.2, '#5b82b8', 0.9, false);
    for (const h of [0.72, 1.08]) { const q = R * (1 - 0.3 * h / 1.45) * 0.96, G = { ...F, a: [c.x + o[0] * q, 0, c.z + o[2] * q] }; w.with(K.glass, 0.9, () => this.panel(w, G, -0.06, 0.06, h, h + 0.15, 0.02, '#6f95a8', false)); }
    w.box(c.x + o[0] * R * 0.8, y + 1.62, c.z + o[2] * R * 0.8, o[0], o[2], 0.12, 0.03, 0.03, WOOD, false);
    w.anim.push({ t: 'sails', x: c.x + o[0] * (R * 0.8 + 0.13), y: y + 1.62, z: c.z + o[2] * (R * 0.8 + 0.13), a, s: r(3) });
  },
  mercado(w, c, y, r) {
    const cols = ['#e8604c', '#4f9d9a', '#f5b53d', '#7d74c0'];
    const a0 = Math.atan2(this.grid.vertices[c.v[0]].z - c.z, this.grid.vertices[c.v[0]].x - c.x) + Math.PI / 4;
    for (let i = 0; i < 4; i++) {
      const a = a0 + i * Math.PI / 2, x = c.x + Math.cos(a) * 0.27 - Math.sin(a) * 0.1, z = c.z + Math.sin(a) * 0.27 + Math.cos(a) * 0.1, u = [-Math.sin(a), Math.cos(a)], o = [Math.cos(a), 0, Math.sin(a)];
      w.box(x, y + 0.1, z, u[0], u[1], 0.17, 0.1, 0.09, '#c49a6c');
      for (let j = 0; j < 4; j++) w.box(x + u[0] * (-0.12 + j * 0.08), y + 0.215, z + u[1] * (-0.12 + j * 0.08), u[0], u[1], 0.03, 0.02, 0.06, ['#f28f3b', '#8fbf5a', '#d9483b', '#f7d154'][(i + j) % 4]);
      for (const s of [-1, 1]) w.cyl(x + u[0] * 0.17 * s, z + u[1] * 0.17 * s, y, y + 0.5, 0.012, 0.012, 4, WOOD, { top: false });
      const p = (q, d, h) => [x + u[0] * q + o[0] * d, y + h, z + u[1] * q + o[2] * d];
      for (let j = 0; j < 5; j++) { const q = -0.2 + j * 0.08, col = j % 2 ? TRIM : cols[(i + Math.floor(r(1) * 4)) % 4]; w.quad(p(q, -0.14, 0.62), p(q + 0.08, -0.14, 0.62), p(q + 0.08, 0.16, 0.46), p(q, 0.16, 0.46), col, [o[0], 2, o[2]]); w.quad(p(q, 0.16, 0.46), p(q + 0.08, 0.16, 0.46), p(q + 0.07, 0.16, 0.41), p(q + 0.01, 0.16, 0.41), col, o); }
    }
    w.lamps.push([c.x, y + 0.5, c.z, 1.1]);
  },
  quiosco(w, c, y, r) {
    const R = Math.min(0.42, c.r * 0.88);
    w.cyl(c.x, c.z, y, y + 0.14, R + 0.03, R, 8, '#f3ead9'); w.cyl(c.x, c.z, y + 0.14, y + 0.145, R - 0.03, R - 0.03, 8, '#d8a77a');
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 6.283, b = (i + 1) / 8 * 6.283, x = c.x + Math.cos(a) * R * 0.9, z = c.z + Math.sin(a) * R * 0.9;
      w.cyl(x, z, y + 0.14, y + 0.66, 0.017, 0.017, 5, '#5aa39a', { top: false });
      if (i) { const x2 = c.x + Math.cos(b) * R * 0.9, z2 = c.z + Math.sin(b) * R * 0.9, l = Math.hypot(x2 - x, z2 - z); w.box((x + x2) / 2, y + 0.29, (z + z2) / 2, (x2 - x) / l, (z2 - z) / l, l / 2, 0.012, 0.01, '#5aa39a', false); }
    }
    w.cyl(c.x, c.z, y + 0.66, y + 0.72, R + 0.03, R + 0.05, 8, TRIM); w.with(K.roof, 0.6, () => w.cyl(c.x, c.z, y + 0.72, y + 1.05, R + 0.08, 0, 8, '#4f9d9a', { col2: '#8fd0c4' }));
    w.with(K.lamp, 0, () => w.blob(c.x, y + 1.09, c.z, 0.05, '#f5c64b')); w.lamps.push([c.x, y + 0.55, c.z, 1.5]);
    // Banda
    ['#e8604c', '#5b82b8', '#f5b53d'].forEach((k, i) => { const a = i * 2.1 + 0.5, x = c.x + Math.cos(a) * 0.17, z = c.z + Math.sin(a) * 0.17; w.cyl(x, z, y + 0.145, y + 0.3, 0.045, 0.03, 6, k); w.blob(x, y + 0.35, z, 0.042, '#f2c9a0', i); });
    w.anim.push({ t: 'notes', x: c.x, y: y + 1.1, z: c.z });
  },
  campanario(w, c, y, r) {
    const a = r(1) * 1.5, u = [Math.cos(a), Math.sin(a)], s = Math.min(0.36, c.r * 0.76);
    w.with(K.brick, 0.2, () => w.box(c.x, y + 1.35, c.z, ...u, s, 1.35, s, '#e9c9a0'));
    w.box(c.x, y + 0.1, c.z, ...u, s + 0.04, 0.1, s + 0.04, STONE);
    for (const h of [1.0, 1.9, 2.7]) w.box(c.x, y + h, c.z, ...u, s + 0.035, 0.035, s + 0.035, TRIM, false);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) w.box(c.x + (u[0] * i - u[1] * j) * s * 0.82, y + 2.98, c.z + (u[1] * i + u[0] * j) * s * 0.82, ...u, 0.05, 0.28, 0.05, '#e9c9a0');
    w.cyl(c.x, c.z, y + 2.86, y + 3.1, 0.15, 0.07, 8, '#d9a441'); w.box(c.x, y + 3.28, c.z, ...u, s + 0.05, 0.04, s + 0.05, TRIM, false);
    w.with(K.roof, 0.5, () => w.cyl(c.x, c.z, y + 3.32, y + 4.15, (s + 0.04) * 1.414, 0, 4, '#4f8f8b', { rot: a + Math.PI / 4, col2: '#8fc7bb' }));
    w.cyl(c.x, c.z, y + 4.1, y + 4.35, 0.012, 0.012, 4, '#d9a441'); w.with(K.lamp, 0, () => w.blob(c.x, y + 4.38, c.z, 0.05, '#f5c64b'));
    for (let k = 0; k < 4; k++) {
      const b = a + k * Math.PI / 2, o = [Math.cos(b), 0, Math.sin(b)], t = [-o[2], 0, o[0]], F = { a: [c.x + o[0] * s, 0, c.z + o[2] * s], u: t, out: o, L: 1, y0: y };
      // Esfera del reloj
      const ring = (R, d, col, kind) => w.with(kind, 0, () => { for (let i = 0; i < 12; i++) { const p = (q) => [F.a[0] + t[0] * Math.cos(q) * R + o[0] * d, y + 2.3 + Math.sin(q) * R, F.a[2] + t[2] * Math.cos(q) * R + o[2] * d]; w.tri([F.a[0] + o[0] * d, y + 2.3, F.a[2] + o[2] * d], p(i / 12 * 6.283), p((i + 1) / 12 * 6.283), col, o); } });
      ring(0.24, 0.02, '#5b82b8', K.plain); ring(0.2, 0.03, '#fff6da', K.lamp);
      this.panel(w, F, -0.012, 0.012, 2.3, 2.45, 0.04, IRON, false); this.panel(w, F, 0, 0.11, 2.29, 2.31, 0.04, IRON, false);
      if (k === 0) this.doorway(w, F, 0, WOOD, 0.9, false);
      this.window(w, F, 0, 1.25, 1.6, 0.07, 0.8, { arch: true });
    }
  },
  faro(w, c, y, r) {
    const R = Math.min(0.42, c.r * 0.9), n = 12, H = 2.9;
    w.cyl(c.x, c.z, y, y + 0.18, R + 0.05, R + 0.02, n, STONE);
    for (let i = 0; i < 6; i++) { const f0 = i / 6, f1 = (i + 1) / 6, q = (f) => R * (1 - 0.42 * f); w.with(K.plaster, 0.4, () => w.cyl(c.x, c.z, y + 0.18 + H * f0, y + 0.18 + H * f1, q(f0), q(f1), n, i % 2 ? '#e8604c' : '#fffaf0', { top: i === 5 })); }
    const t = y + 0.18 + H;
    w.cyl(c.x, c.z, t, t + 0.06, R * 0.82, R * 0.86, n, IRON);
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; w.cyl(c.x + Math.cos(a) * R * 0.8, c.z + Math.sin(a) * R * 0.8, t + 0.06, t + 0.2, 0.009, 0.009, 3, IRON); }
    w.with(K.lamp, 0, () => w.cyl(c.x, c.z, t + 0.06, t + 0.42, R * 0.42, R * 0.42, 8, '#fff0b8'));
    w.with(K.roof, 0.2, () => w.cyl(c.x, c.z, t + 0.42, t + 0.72, R * 0.62, 0, n, '#e8604c')); w.cyl(c.x, c.z, t + 0.7, t + 0.9, 0.012, 0.012, 4, IRON);
    const a = r(1) * 6.28, o = [Math.cos(a), 0, Math.sin(a)], u = [-o[2], 0, o[0]], F = { a: [c.x + o[0] * R, 0, c.z + o[2] * R], u, out: o, L: 1, y0: y };
    this.doorway(w, F, 0, '#5b82b8', 0.9, false);
    for (const h of [1.1, 2]) { const q = R * (1 - 0.42 * h / H) - 0.01; w.with(K.glass, 0.95, () => this.panel(w, { ...F, a: [c.x + o[0] * q, 0, c.z + o[2] * q] }, -0.055, 0.055, h, h + 0.18, 0.03, '#6f95a8')); }
    w.lamps.push([c.x, t + 0.24, c.z, 2.6]); w.anim.push({ t: 'beam', x: c.x, y: t + 0.24, z: c.z });
  },
  noria(w, c, y, r) {
    const a = r(1) * 6.28, u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]], H = 1.75;
    w.cyl(c.x, c.z, y, y + 0.1, 0.46, 0.44, 10, '#f3ead9');
    for (const s of [-1, 1]) for (const d of [-1, 1]) { // patas en A
      const A = [c.x + u[0] * 0.42 * d + n[0] * 0.2 * s, y + 0.1, c.z + u[1] * 0.42 * d + n[1] * 0.2 * s], B = [c.x + n[0] * 0.2 * s, y + H, c.z + n[1] * 0.2 * s], q = 0.028;
      const off = (P, i, j) => [P[0] + u[0] * q * i + n[0] * q * j, P[1], P[2] + u[1] * q * i + n[1] * q * j];
      for (const [i, j, i2, j2] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) w.quad(off(A, i, j), off(A, i2, j2), off(B, i2, j2), off(B, i, j), '#f6efe0', [u[0] * (i + i2) + n[0] * (j + j2), 0, u[1] * (i + i2) + n[1] * (j + j2)]);
    }
    w.box(c.x, y + H, c.z, n[0], n[1], 0.25, 0.05, 0.05, '#e8604c', false);
    w.box(c.x + n[0] * 0.33, y + 0.22, c.z + n[1] * 0.33, u[0], u[1], 0.12, 0.12, 0.08, '#4f9d9a');
    w.anim.push({ t: 'wheel', x: c.x, y: y + H, z: c.z, a }); w.lamps.push([c.x, y + H, c.z, 3]);
  },
  observatorio(w, c, y, r) {
    const R = Math.min(0.46, c.r * 0.95), n = 14;
    w.cyl(c.x, c.z, y, y + 0.14, R + 0.04, R + 0.02, n, STONE); w.with(K.plaster, 0.5, () => w.cyl(c.x, c.z, y + 0.14, y + 1.35, R, R * 0.95, n, '#cfd9ea', { col2: '#eef2fb' }));
    w.cyl(c.x, c.z, y + 1.35, y + 1.45, R * 1.06, R * 1.06, n, '#e6b84c');
    const a0 = r(1) * 6.28, D = R * 1.0;
    for (let j = 0; j < 5; j++) for (let i = 0; i < n; i++) {
      const p = (jj, ii) => { const f = jj / 5 * Math.PI / 2, a = a0 + ii / n * 6.283; return [c.x + Math.cos(a) * Math.cos(f) * D, y + 1.45 + Math.sin(f) * D * 1.05, c.z + Math.sin(a) * Math.cos(f) * D]; };
      const m = p(j + 0.5, i + 0.5), slot = i === 0 && j < 4, col = slot ? '#2c3b66' : j % 2 ? '#4e6bb0' : '#5877bf';
      w.quad(p(j, i), p(j, i + 1), p(j + 1, i + 1), p(j + 1, i), col, [m[0] - c.x, m[1] - y - 1.45, m[2] - c.z]);
    }
    const b = a0 + 0.5 / n * 6.283, o = [Math.cos(b), 0, Math.sin(b)];
    for (let i = 0; i < 6; i++) { const s = 0.3 + i * 0.09; w.box(c.x + o[0] * s, y + 1.62 + i * 0.075, c.z + o[2] * s, o[0], o[2], 0.05, 0.06, 0.06, i > 4 ? '#e6b84c' : '#f6efe0', false); }
    const a = b + 1.3, q = [Math.cos(a), 0, Math.sin(a)], F = { a: [c.x + q[0] * R, 0, c.z + q[2] * R], u: [-q[2], 0, q[0]], out: q, L: 1, y0: y + 0.06 };
    this.doorway(w, F, 0, '#4e6bb0', 0.9, false);
    for (let i = 0; i < 5; i++) { const g = a + 1.1 + i * 0.85, e = [Math.cos(g), 0, Math.sin(g)]; w.with(K.glass, 0.95, () => this.panel(w, { a: [c.x + e[0] * R * 0.955, 0, c.z + e[2] * R * 0.955], u: [-e[2], 0, e[0]], out: e, L: 1, y0: y }, -0.05, 0.05, 0.75, 1.05, 0.025, '#6f95a8')); }
    w.lamps.push([c.x, y + 1.9, c.z, 1.6]);
  },
};
