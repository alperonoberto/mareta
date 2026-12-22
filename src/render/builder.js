import { Writer, K, rgb, shade, mix } from './writer.js';
import { TYPES, HOUSE_COLORS } from '../core/data.js';
import { hash } from '../core/rng.js';

export const QUAY = 0.34;     // altura del muelle sobre el agua
export const FLOOR = 0.82;    // altura de una planta
const INSET = 0.07;
const EAVE = 0.1;

const TRIM = '#fff8ec', WOOD = '#8a5a3c', IRON = '#4a5568', STONE = '#d9cfbf', STONE_D = '#a99f92';
const ROOFS = ['#e58468', '#dc7560', '#eb9669', '#cf6d5e'];
const WALL = { panaderia: '#fbe3a8', cafe: '#7cc2b8', botica: '#fbfaf4', escuela: '#e2907a', taller: '#e6b777', heladeria: '#f9cdd6', restaurante: '#f3dfb8', hotel: '#fbf1e2' };
const ROOF_OF = { panaderia: '#bd735b', escuela: '#7396bd', taller: '#c47d5e', heladeria: '#86c9c0', hotel: '#7d8fbd' };
const FLAT = { cafe: 1, botica: 1, pisos: 1, restaurante: 1 };
const PAVE = { lonja: '#c49a6c', jardin: '#9cc47a', casita: '#a4cb80', huerto: '#a4cb80', palacete: '#a4cb80', invernadero: '#b5d08f', camino: '#a9cc84', calle: '#eee3d0', carretera: '#dcd9d2' };
const SOFT = { jardin: 1, casita: 1, huerto: 1, palacete: 1, invernadero: 1, camino: 1 };
export const ROAD_W = { camino: 0.19, calle: 0.29, carretera: 0.34, puente: 0.29 };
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
  type(i) { return i >= 0 && this.cells[i] ? this.cells[i][0][0] : null; }
  land(i) { const t = this.type(i); return !!t && !TYPES[t].water; }       // con muelle debajo
  road(i) { const t = this.type(i); return !!t && !!TYPES[t].road; }

  // Firma de todo lo que influye en la malla de una celda: si no cambia, se reutiliza.
  signature(i) {
    const c = this.grid.cells[i], q = this.group[i];
    let s = this.cells[i].map((f) => f[0] + f[1]).join('.') + '|';
    for (const j of c.around) { const f = this.cells[j]; s += f ? this.height[j] + (this.group[j] ? 'r' : 'f') + (this.open(j) ? 'o' : '') + (this.land(j) ? '' : 'w') + (this.road(j) ? 'v' : '') + ',' : '-'; }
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
    if (this.land(i)) this.quay(w, c, floors, r);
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
    const paving = PAVE[top] || '#e3d8c5', land = (i) => this.land(i);
    const P = (k, y, d = 0) => { const o = this.vertexDir(c.v[k], land, 'q'); return [V[k].x + o[0] * d, y, V[k].z + o[1] * d]; };
    w.with(SOFT[top] ? K.plain : K.stone, r(1), () => w.quad(P(0, QUAY), P(1, QUAY), P(2, QUAY), P(3, QUAY), paving, [0, 1, 0]));
    for (let k = 0; k < 4; k++) {
      if (land(c.n[k])) continue;
      const a = P(k, 0), b = P((k + 1) % 4, 0), out = this.outward(c, k);
      const at = (p, y, d) => [p[0] + out[0] * d, y, p[2] + out[2] * d];
      w.with(K.stone, r(2 + k), () => {
        w.quad(at(a, -0.5, 0), at(b, -0.5, 0), at(b, 0.06, 0), at(a, 0.06, 0), '#6f8f82', out);
        w.quad(at(a, 0.06, 0), at(b, 0.06, 0), at(b, QUAY - 0.09, 0), at(a, QUAY - 0.09, 0), STONE, out, [rgb(STONE_D), rgb(STONE_D), rgb(STONE), rgb(STONE)]);
      });
      // Bordillo
      if (this.road(c.i) && this.road(c.n[k])) continue; // la vía sigue por el puente
      const o = this.vertexDir(c.v[k], land, 'q'), o2 = this.vertexDir(c.v[(k + 1) % 4], land, 'q');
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
    const base = TYPES[type].colors ? HOUSE_COLORS[color] : WALL[type];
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
    } else if (type === 'pisos') {
      if (door) { this.doorway(w, F, mid, '#3f6f73', s(1)); if (L > 1) for (const q of [0.16, 0.84]) this.window(w, F, L * q, 0.26, 0.6, 0.08, s(q * 10)); return; }
      const q = L > 1.15 ? 3 : 2;
      for (let i = 0; i < q; i++) {
        const x = L * (i + 0.5) / q; this.window(w, F, x, lvl ? 0.14 : 0.26, 0.62, 0.085, s(4 + i));
        if (lvl && (i + lvl + k) % 2 === 0) { // balcón corrido de obra
          this.panel(w, F, x - 0.17, x + 0.17, 0.0, 0.05, 0.17, TRIM); this.panel(w, F, x - 0.17, x + 0.17, 0.05, 0.2, 0.17, shade(base, 0.92));
          if (s(20 + i) > 0.5) { const p = this.at(F, x, 0.12); w.with(K.leaf, s(i), () => w.box(p[0], F.y0 + 0.23, p[2], F.u[0], F.u[2], 0.12, 0.035, 0.03, LEAF[i % 5])); }
        }
      }
    } else if (type === 'heladeria') {
      if (lvl === 0 || k === 0) {
        this.panel(w, F, L * 0.12, L * 0.88, 0.1, 0.53, 0.018, TRIM); w.with(K.glass, 0.95, () => this.panel(w, F, L * 0.12 + 0.04, L * 0.88 - 0.04, 0.24, 0.5, 0.026, '#9fd3dc', false));
        for (let q = 0; q < 4; q++) this.panel(w, F, L * (0.2 + 0.16 * q), L * (0.2 + 0.16 * q) + 0.07, 0.13, 0.19, 0.03, ['#f7a9b8', '#fff3cf', '#a6dcc4', '#c98a6b'][q], false);
        this.awning(w, F, L * 0.07, L * 0.93, 0.69, 0.25, '#7cc8bd', TRIM);
      } else for (let i = 0; i < n; i++) this.window(w, F, n === 1 ? mid : L * (0.28 + 0.44 * i), 0.26, 0.6, 0.1, s(4 + i), { shutter: '#7cc8bd', box: true });
    } else if (type === 'restaurante') {
      if (door) { this.doorway(w, F, mid, '#8c3f3a', s(1)); this.awning(w, F, mid - 0.24, mid + 0.24, 0.72, 0.22, '#a8433c', TRIM); }
      else { const q = L > 1.1 ? 3 : 2; for (let i = 0; i < q; i++) this.window(w, F, L * (i + 0.5) / q, 0.18, 0.62, 0.1, 0.9 + s(i) * 0.09, { arch: true }); if (lvl === 0) this.panel(w, F, 0.05, L - 0.05, 0.02, 0.12, 0.07, '#6aa56b'); }
    } else if (type === 'hotel') {
      if (door) { this.panel(w, F, mid - 0.25, mid + 0.25, 0, 0.6, 0.02, TRIM); w.with(K.glass, 0.97, () => this.panel(w, F, mid - 0.2, mid + 0.2, 0.02, 0.54, 0.03, '#7fa3ad', false)); this.awning(w, F, mid - 0.3, mid + 0.3, 0.74, 0.3, '#4e6bb0', '#e6b84c'); const p = this.at(F, mid, 0.1); w.lamps.push([p[0], F.y0 + 0.5, p[2], 0.9]); }
      else { const q = L > 0.95 ? 3 : 2; for (let i = 0; i < q; i++) { const x = L * (i + 0.5) / q; this.window(w, F, x, 0.18, 0.58, 0.075, s(4 + i), {}); this.awning(w, F, x - 0.12, x + 0.12, 0.71, 0.1, '#4e6bb0', TRIM); } }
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
  at(F, x, d) { return [F.a[0] + F.u[0] * x + F.out[0] * d, 0, F.a[2] + F.u[2] * x + F.out[2] * d]; }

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
    this.slab(w, c, lvl, y, type === 'cafe' || type === 'restaurante' ? '#e9b98c' : '#cfd8d3');
    this.parapet(w, c, lvl, y, TRIM);
    if (type === 'pisos') { // azotea con tendedero y depósito
      const a = r(60) * 6.28, u = [Math.cos(a), Math.sin(a)], X = (p, q) => [c.x + u[0] * p - u[1] * q, c.z + u[1] * p + u[0] * q];
      let [x, z] = X(-0.2, 0.16); w.with(K.plaster, 0.4, () => w.box(x, y + 0.17, z, u[0], u[1], 0.15, 0.17, 0.13, TRIM)); w.box(x, y + 0.35, z, u[0], u[1], 0.18, 0.02, 0.16, '#d2806a');
      for (const s of [-0.24, 0.26]) { [x, z] = X(s, -0.17); w.cyl(x, z, y, y + 0.34, 0.012, 0.012, 4, IRON); }
      for (let i = 0; i < 4; i++) { const p = -0.18 + i * 0.11, A = X(p, -0.17), B = X(p + 0.085, -0.17), h = 0.13 + r(63 + i) * 0.05; w.quad([A[0], y + 0.31, A[1]], [B[0], y + 0.31, B[1]], [B[0], y + 0.31 - h, B[1]], [A[0], y + 0.31 - h, A[1]], ['#ffffff', '#9acae6', '#f8bcc6', '#f9d07c'][i], [-u[1], 0, u[0]]); }
      return;
    }
    if (type === 'restaurante') {
      const a = r(60) * 6.28; this.parasol(w, c.x + Math.cos(a) * 0.16, c.z + Math.sin(a) * 0.16, y, '#a8433c'); this.parasol(w, c.x - Math.cos(a) * 0.2, c.z - Math.sin(a) * 0.2, y, '#f5c64b');
      for (let i = 0; i < 7; i++) { const t = i / 6 - 0.5, x = c.x - Math.sin(a) * t * 0.8, z = c.z + Math.cos(a) * t * 0.8, h = y + 0.62 + t * t * 0.35; w.with(K.lamp, 0, () => w.box(x, h, z, 1, 0, 0.022, 0.028, 0.022, '#ffe2a0', false)); }
      for (const s of [-1, 1]) w.cyl(c.x - Math.sin(a) * 0.4 * s, c.z + Math.cos(a) * 0.4 * s, y, y + 0.72, 0.014, 0.014, 4, WOOD);
      w.lamps.push([c.x, y + 0.6, c.z, 1.1]); return;
    }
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
    const base = TYPES[type].colors ? HOUSE_COLORS[color] : WALL[type];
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
    if (type === 'heladeria') { // cucurucho gigante
      const t = y + peak - 0.04; w.cyl(c.x, c.z, t, t + 0.3, 0.02, 0.12, 8, '#d79a55'); w.blob(c.x, t + 0.38, c.z, 0.14, '#f7a9b8', 3, 0.9); w.blob(c.x + 0.02, t + 0.52, c.z, 0.105, '#fff3cf', 5, 0.95); w.blob(c.x, t + 0.63, c.z, 0.035, '#d9483b', 1);
    } else if (type === 'hotel') {
      const t = y + peak; w.box(c.x, t + 0.06, c.z, 1, 0, 0.13, 0.12, 0.13, TRIM); w.cyl(c.x, c.z, t + 0.18, t + 0.62, 0.012, 0.01, 4, IRON); w.tri([c.x, t + 0.61, c.z], [c.x, t + 0.43, c.z], [c.x + 0.28, t + 0.52, c.z + 0.05], '#4e6bb0');
      w.with(K.lamp, 0, () => { for (let i = 0; i < 4; i++) w.box(c.x + Math.cos(i * 1.571) * 0.14, t + 0.1, c.z + Math.sin(i * 1.571) * 0.14, 1, 0, 0.03, 0.045, 0.03, '#f5c64b', false); });
    } else if (type === 'escuela') {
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
  /* Casa exenta: planta rectangular, tejado a dos aguas y fachada mirando a `o`. */
  house(w, x, z, y, o, hw, hd, h, wall, roof, r, { floors = 1, rise = 0.34, chimney = true, shutter = '#4f8f8b' } = {}) {
    const u = [-o[2], 0, o[0]], P = (a, b, yy) => [x + u[0] * a + o[0] * b, yy, z + u[2] * a + o[2] * b], top = y + h * floors;
    const sides = [[-hw, hd, hw, hd, o], [hw, hd, hw, -hd, u], [hw, -hd, -hw, -hd, [-o[0], 0, -o[2]]], [-hw, -hd, -hw, hd, [-u[0], 0, -u[2]]]], lo = shade(wall, 0.84), hi = typeof wall === 'string' ? rgb(wall) : wall;
    sides.forEach(([a, b, a2, b2, out], k) => {
      const A = P(a, b, y), B = P(a2, b2, y), L = Math.hypot(B[0] - A[0], B[2] - A[2]), U = [(B[0] - A[0]) / L, 0, (B[2] - A[2]) / L];
      w.with(K.plaster, r(30 + k), () => w.quad(A, B, [B[0], top, B[2]], [A[0], top, A[2]], wall, out, [lo, lo, hi, hi]));
      for (let l = 0; l < floors; l++) {
        const F = { a: A, u: U, out, L, y0: y + l * h };
        if (l) this.panel(w, F, 0, L, -0.02, 0.025, 0.02, TRIM); else this.panel(w, F, 0, L, 0, 0.07, 0.018, '#b9ab98');
        if (k === 0 && l === 0) { this.doorway(w, F, L * (L > 0.6 ? 0.32 : 0.5), shutter, r(33)); if (L > 0.6) this.window(w, F, L * 0.73, 0.2, 0.44, 0.075, r(34), { box: true }); }
        else for (const q of L > 0.75 ? [0.28, 0.72] : [0.5]) this.window(w, F, L * q, 0.2, Math.min(0.46, h - 0.12), 0.07, r(35 + k * 3 + l), { shutter: r(39) > 0.4 && L > 0.5 && shutter });
      }
      if (k === 1 || k === 3) w.with(K.plaster, 0.5, () => w.tri([A[0], top, A[2]], [B[0], top, B[2]], P(a, 0, top + rise - 0.02), wall, out)); // hastial
    });
    const e = 0.07, R = (a, b, yy) => P(a * (hw + e), b * (hd + e), yy), rs = shade(roof, 0.86), rh = mix(roof, '#ffe0b0', 0.12);
    for (const s of [-1, 1]) {
      const A = R(-1, s, top - 0.05), B = R(1, s, top - 0.05), C = P(hw + e, 0, top + rise), D = P(-hw - e, 0, top + rise), n = [o[0] * s, 1, o[2] * s];
      w.with(K.roof, r(50), () => w.quad(A, B, C, D, roof, n, [rs, rs, rh, rh]));
      w.quad(A, B, [B[0], B[1] - 0.05, B[2]], [A[0], A[1] - 0.05, A[2]], shade(roof, 0.7), [o[0] * s, 0, o[2] * s]);
      for (const [q, m, dir] of [[A, D, -1], [B, C, 1]]) w.quad(q, m, [m[0], m[1] - 0.05, m[2]], [q[0], q[1] - 0.05, q[2]], shade(roof, 0.7), [u[0] * dir, 0, u[2] * dir]);
    }
    if (chimney) { const p = P(hw * 0.5, -hd * 0.4, 0), t = top + rise + 0.1; w.with(K.brick, 0.4, () => w.box(p[0], (top + t) / 2, p[2], u[0], u[2], 0.055, (t - top) / 2, 0.055, '#c98a6b')); w.box(p[0], t + 0.012, p[2], u[0], u[2], 0.07, 0.016, 0.07, TRIM); w.smoke.push([p[0], t + 0.06, p[2], 0.8]); }
  }
  /* Lado al que mira un edificio exento: primero una vía, luego cualquier espacio abierto. */
  front(c, r) {
    const ks = [0, 1, 2, 3], road = ks.filter((k) => this.road(c.n[k])), open = ks.filter((k) => c.n[k] >= 0 && this.open(c.n[k])), free = ks.filter((k) => !this.cells[c.n[k]]);
    const l = road.length ? road : open.length ? open : free.length ? free : ks; return l[Math.floor(r(9) * l.length)];
  }
  hedge(w, c, y, skip, col, h = 0.13) { // seto o valla por el borde de la parcela
    const V = c.v.map((v) => this.grid.vertices[v]), p = (k, f = 0.86) => [c.x + (V[k].x - c.x) * f, c.z + (V[k].z - c.z) * f];
    for (let k = 0; k < 4; k++) {
      if (skip(k)) continue; const a = p(k), b = p((k + 1) % 4), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      w.with(col === TRIM ? K.plain : K.leaf, 0.3, () => {
        if (col !== TRIM) w.box((a[0] + b[0]) / 2, y + h / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / l, (b[1] - a[1]) / l, l / 2, h / 2, 0.035, col);
        else { w.box((a[0] + b[0]) / 2, y + h * 0.7, (a[1] + b[1]) / 2, (b[0] - a[0]) / l, (b[1] - a[1]) / l, l / 2, 0.01, 0.008, TRIM, false); for (let i = 0; i <= 5; i++) w.box(a[0] + (b[0] - a[0]) * i / 5, y + h / 2, a[1] + (b[1] - a[1]) * i / 5, (b[0] - a[0]) / l, (b[1] - a[1]) / l, 0.014, h / 2, 0.008, TRIM); }
      });
    }
  }
  /* Calzada: un disco en el centro y un brazo hacia cada vía vecina. Los brazos coinciden en el borde, así no hay cortes. */
  pave(w, c, y, type, links) {
    const V = c.v.map((v) => this.grid.vertices[v]), W = ROAD_W[type], arm = (k) => {
      const a = V[k], b = V[(k + 1) % 4], L = Math.hypot(b.x - a.x, b.z - a.z), t = [(b.x - a.x) / L, (b.z - a.z) / L], m = [(a.x + b.x) / 2, (a.z + b.z) / 2]; return { t, m, L, d: [m[0] - c.x, m[1] - c.z] };
    };
    const strip = (half, h, col) => {
      const H = y + h; w.cyl(c.x, c.z, H - 0.002, H, half, half, 16, col);
      for (const k of links) { const { t, m, L } = arm(k), q = Math.min(half, L * 0.46), s = t[0] * (-(m[1] - c.z)) + t[1] * (m[0] - c.x) >= 0 ? 1 : -1, n = [-(m[1] - c.z), m[0] - c.x], l = Math.hypot(...n), g = [n[0] / l * s, n[1] / l * s];
        w.quad([m[0] - t[0] * q, H, m[1] - t[1] * q], [m[0] + t[0] * q, H, m[1] + t[1] * q], [c.x + g[0] * half, H, c.z + g[1] * half], [c.x - g[0] * half, H, c.z - g[1] * half], col, [0, 1, 0]); }
    };
    if (type === 'camino') { strip(W + 0.035, 0.006, '#c9b07f'); strip(W, 0.012, '#dcc496'); return arm; }
    if (type === 'carretera') { strip(W + 0.05, 0.008, '#f3efe6'); strip(W, 0.014, '#7c8596'); }
    else w.with(K.stone, 0.37, () => { strip(W + 0.045, 0.008, '#fbf5e8'); strip(W, 0.014, '#ada18f'); });
    if (type === 'carretera') for (const k of links) {
      const { t, m, d } = arm(k), l = Math.hypot(...d), u = [d[0] / l, d[1] / l], bar = (f, off, hl, hw, col = '#fbf7ea') => { const x = c.x + d[0] * f + t[0] * off, z = c.z + d[1] * f + t[1] * off, H = y + 0.019, n = [-u[1], u[0]]; w.quad([x - u[0] * hl - n[0] * hw, H, z - u[1] * hl - n[1] * hw], [x + u[0] * hl - n[0] * hw, H, z + u[1] * hl - n[1] * hw], [x + u[0] * hl + n[0] * hw, H, z + u[1] * hl + n[1] * hw], [x - u[0] * hl + n[0] * hw, H, z - u[1] * hl + n[1] * hw], col, [0, 1, 0]); };
      if (links.length > 2) for (let i = -2; i <= 2; i++) bar(0.8, i * 0.115, 0.06, 0.032); // paso de cebra en los cruces
      else { bar(0.22, 0, 0.055, 0.013); bar(0.72, 0, 0.055, 0.013); }
    }
    return arm;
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

function roadGround(type) {
  return function (w, c, y, r) {
    const links = [0, 1, 2, 3].filter((k) => this.road(c.n[k])); this.pave(w, c, y, type, links);
    // Adornos en las esquinas que quedan libres
    const V = c.v.map((v) => this.grid.vertices[v]), spot = (k, f = 0.7) => [c.x + (V[k].x - c.x) * f, c.z + (V[k].z - c.z) * f], start = Math.floor(r(3) * 4);
    for (let j = 0, put = 0; j < 4; j++) {
      const k = (start + j) % 4, [x, z] = spot(k), q = r(10 + k);
      if (type === 'camino') { if (q > 0.72 && put < 2) { put++; this.tree(w, x, z, y, 0.55, r(20 + k)); } else for (let i = 0; i < 2; i++) { const p = spot(k, 0.62 + i * 0.16), f = r(40 + k * 3 + i); if (f > 0.4) w.with(K.leaf, f, () => w.box(p[0] + (f - 0.6) * 0.15, y + 0.05, p[1], 0.7, 0.7, 0.03, 0.04, 0.03, f > 0.7 ? FLOWERS[Math.floor(f * 50) % 5] : '#7fb069')); } }
      else if (put < 1 && q > (type === 'calle' ? 0.35 : 0.5)) { put++; this.lamppost(w, x, z, y); }
      else if (type === 'calle' && q > 0.2 && q < 0.35) { w.cyl(x, z, y, y + 0.12, 0.06, 0.08, 7, '#d07a5c'); w.with(K.leaf, q, () => w.blob(x, y + 0.2, z, 0.1, LEAF[Math.floor(q * 40) % 5], q * 9)); }
    }
  };
}

const GROUND = {
  camino: roadGround('camino'), calle: roadGround('calle'), carretera: roadGround('carretera'),
  puente(w, c, y, r) {
    const V = c.v.map((v) => this.grid.vertices[v]), links = [0, 1, 2, 3].filter((k) => this.road(c.n[k]) ), P = (k, yy, f = 1) => [c.x + (V[k % 4].x - c.x) * f, yy, c.z + (V[k % 4].z - c.z) * f];
    w.with(K.stone, 0.6, () => w.quad(P(0, y), P(1, y), P(2, y), P(3, y), '#eadfcb', [0, 1, 0])); this.pave(w, c, y, 'puente', links);
    for (let k = 0; k < 4; k++) {
      if (links.includes(k) || this.type(c.n[k]) === 'puente') continue;
      const o = this.outward(c, k), a = P(k, 0), b = P(k + 1, 0), at = (t, yy, d = 0) => [a[0] + (b[0] - a[0]) * t + o[0] * d, yy, a[2] + (b[2] - a[2]) * t + o[2] * d], N = 8, low = (t) => y - 0.09 - 0.62 * Math.abs(2 * t - 1) ** 3.2;
      w.with(K.stone, 0.4, () => { for (let i = 0; i < N; i++) { const t = i / N, t2 = (i + 1) / N; w.quad(at(t, y), at(t2, y), at(t2, low(t2)), at(t, low(t)), '#d9cbb4', o); w.quad(at(t, low(t)), at(t2, low(t2)), at(t2, low(t2), -0.22), at(t, low(t), -0.22), '#b3a48e', [0, -1, 0]); } });
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]), u = [(b[0] - a[0]) / L, (b[2] - a[2]) / L], m = at(0.5, 0, -0.035);
      w.with(K.stone, 0.8, () => w.box(m[0], y + 0.075, m[2], u[0], u[1], L / 2, 0.075, 0.035, '#f0e6d3')); w.box(m[0], y + 0.16, m[2], u[0], u[1], L / 2 + 0.01, 0.014, 0.05, '#fbf5e8', false);
      if (r(5 + k) > 0.55) { const p = at(0.5, 0, -0.04); w.cyl(p[0], p[2], y + 0.17, y + 0.42, 0.012, 0.012, 4, IRON); w.with(K.lamp, 0, () => w.blob(p[0], y + 0.46, p[2], 0.045, '#ffe2a0')); w.lamps.push([p[0], y + 0.46, p[2], 0.9]); }
    }
    for (let k = 0; k < 4; k++) { const p = P(k, 0, 0.9); w.cyl(p[0], p[2], -0.6, y - 0.06, 0.1, 0.075, 6, '#bfb09a', { top: false }); }
  },
  casita(w, c, y, r) {
    const col = this.cells[c.i][0][1], k = this.front(c, r), o = this.outward(c, k), s = c.r, x = c.x - o[0] * s * 0.2, z = c.z - o[2] * s * 0.2;
    this.house(w, x, z, y, o, s * 0.68, s * 0.48, 0.6, HOUSE_COLORS[col], ROOFS[Math.floor(r(7) * 4)], r, { shutter: ['#4f8f8b', '#5b82b8', '#c4604f', '#5f8f5a'][Math.floor(r(8) * 4)] });
    const m = this.grid.vertices[c.v[k]], n = this.grid.vertices[c.v[(k + 1) % 4]], mid = [(m.x + n.x) / 2, (m.z + n.z) / 2], u = [-o[2], o[0]], q = s * 0.68 * -0.36;
    const A = [x + u[0] * q + o[0] * s * 0.48, z + u[1] * q + o[2] * s * 0.48]; w.with(K.stone, 0.4, () => w.quad([A[0] - u[0] * 0.08, y + 0.008, A[1] - u[1] * 0.08], [A[0] + u[0] * 0.08, y + 0.008, A[1] + u[1] * 0.08], [mid[0] + u[0] * (q + 0.08), y + 0.008, mid[1] + u[1] * (q + 0.08)], [mid[0] + u[0] * (q - 0.08), y + 0.008, mid[1] + u[1] * (q - 0.08)], '#eadfcb', [0, 1, 0]));
    this.hedge(w, c, y, (j) => j === k, r(6) > 0.5 ? TRIM : '#7fb069'); const t = [x + u[0] * s * 0.62 + o[0] * s * 0.78, z + u[1] * s * 0.62 + o[2] * s * 0.78]; this.tree(w, t[0], t[1], y, 0.62, r(11));
    for (let i = 0; i < 5; i++) { const p = [x - u[0] * s * (0.1 + i * 0.13) + o[0] * s * (0.72 + (i % 2) * 0.14), z - u[1] * s * (0.1 + i * 0.13) + o[2] * s * (0.72 + (i % 2) * 0.14)]; if (i > 2) w.with(K.leaf, r(i), () => w.box(p[0], y + 0.06, p[1], 0.7, 0.7, 0.03, 0.045, 0.03, FLOWERS[Math.floor(r(12 + i) * 5)])); }
  },
  palafito(w, c, y, r) {
    const col = this.cells[c.i][0][1], k = this.front(c, r), o = this.outward(c, k), u = [-o[2], o[0]], s = c.r, X = (a, b) => [c.x + u[0] * a + o[0] * b, c.z + u[1] * a + o[2] * b], Y = y + 0.1;
    w.with(K.brick, 0.2, () => w.box(c.x, Y - 0.04, c.z, u[0], u[1], s * 0.98, 0.04, s * 0.92, '#b98a5e', false));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]]) { const p = X(a * s * 0.86, b * s * 0.8); w.cyl(p[0], p[1], -0.6, Y - 0.05, 0.045, 0.04, 6, '#7a5238'); }
    const h = X(0, -s * 0.16); this.house(w, h[0], h[1], Y, o, s * 0.72, s * 0.5, 0.58, HOUSE_COLORS[col], r(7) > 0.5 ? '#7396bd' : ROOFS[Math.floor(r(8) * 4)], r, { shutter: '#fff8ec', rise: 0.38 });
    for (const a of [-1, 1]) for (let i = 0; i < 4; i++) { const p = X(a * s * 0.94, s * (-0.8 + i * 0.55)); w.box(p[0], Y + 0.09, p[1], u[0], u[1], 0.012, 0.09, 0.012, TRIM); }
    for (const a of [-1, 1]) { const p = X(a * s * 0.94, 0); w.box(p[0], Y + 0.18, p[1], o[0], o[2], s * 0.88, 0.012, 0.012, TRIM, false); }
    const free = [0, 1, 2, 3].find((q) => !this.cells[c.n[q]]);
    if (free !== undefined) { const f = this.outward(c, free); w.anim.push({ t: 'dinghy', x: c.x + f[0] * 0.8, y: 0, z: c.z + f[2] * 0.8, a: Math.atan2(f[0], -f[2]), s: r(5) }); }
  },
  palacete(w, c, y, r) {
    const k = this.front(c, r), o = this.outward(c, k), u = [-o[2], o[0]], s = c.r, X = (a, b) => [c.x + u[0] * a + o[0] * b, c.z + u[1] * a + o[2] * b], h = X(0, -s * 0.12), wall = '#fdf3e3', roof = '#7d8fbd';
    this.house(w, h[0], h[1], y, o, s * 0.76, s * 0.5, 0.68, wall, roof, r, { floors: 2, rise: 0.42, shutter: '#4e6bb0' });
    for (const a of [-1, 1]) { const t = X(a * s * 0.76, s * 0.3); w.with(K.plaster, 0.3, () => w.cyl(t[0], t[1], y, y + 1.75, 0.15, 0.145, 9, wall)); w.cyl(t[0], t[1], y + 1.72, y + 1.78, 0.175, 0.175, 9, '#e6b84c'); w.with(K.roof, 0.4, () => w.cyl(t[0], t[1], y + 1.78, y + 2.3, 0.19, 0, 9, roof, { col2: '#a9b8dc' })); for (const q of [0.55, 1.2]) w.with(K.glass, r(q * 9), () => w.box(t[0] + o[0] * 0.14, y + q + 0.1, t[1] + o[2] * 0.14, u[0], u[1], 0.045, 0.1, 0.02, '#6f95a8')); }
    this.hedge(w, c, y, (j) => j === k, '#6aa56b', 0.16); for (const a of [-0.45, 0.45]) { const p = X(a * s, s * 0.82); w.with(K.leaf, 0.3, () => w.cyl(p[0], p[1], y, y + 0.34, 0.075, 0, 7, '#4f8a68', { col2: '#8dbb6c' })); }
  },
  huerto(w, c, y, r) {
    const k = this.front(c, r), o = this.outward(c, k), u = [-o[2], o[0]], s = c.r, X = (a, b) => [c.x + u[0] * a + o[0] * b, c.z + u[1] * a + o[2] * b];
    for (let i = 0; i < 4; i++) {
      const b = s * (-0.66 + i * 0.4), p = X(0, b); w.box(p[0], y + 0.025, p[1], u[0], u[1], s * 0.7, 0.03, 0.065, '#9a6b4a');
      for (let j = 0; j < 6; j++) { const q = X(s * (-0.58 + j * 0.23), b), f = r(20 + i * 6 + j); w.with(K.leaf, f, () => { if (i % 2) { w.cyl(q[0], q[1], y + 0.05, y + 0.13, 0.055, 0.03, 6, '#8fc46a', { col2: '#c4e08f' }); } else { w.cyl(q[0], q[1], y + 0.05, y + 0.27, 0.05, 0.02, 5, '#5f9a5c'); w.box(q[0] + 0.03, y + 0.16, q[1], 1, 0, 0.022, 0.022, 0.022, i ? '#f28f3b' : '#e2513f', false); } }); }
    }
    this.hedge(w, c, y, (j) => j === k, TRIM, 0.15);
    const [x, z] = X(s * 0.78, s * 0.62); w.cyl(x, z, y, y + 0.36, 0.014, 0.014, 4, WOOD); w.box(x, y + 0.26, z, u[0], u[1], 0.13, 0.012, 0.012, WOOD, false); w.box(x, y + 0.24, z, u[0], u[1], 0.06, 0.07, 0.025, '#5b82b8', false); w.blob(x, y + 0.4, z, 0.045, '#f2d9a0', 2); w.cyl(x, z, y + 0.42, y + 0.52, 0.08, 0.02, 7, '#d79a55'); // espantapájaros
  },
  parada(w, c, y, r) {
    const k = this.front(c, r), o = this.outward(c, k), u = [-o[2], o[0]], s = c.r, X = (a, b) => [c.x + u[0] * a + o[0] * b, c.z + u[1] * a + o[2] * b]; let [x, z] = X(0, -s * 0.05);
    for (const a of [-1, 1]) { const p = X(a * s * 0.62, -s * 0.05); w.box(p[0], y + 0.26, p[1], o[0], o[2], 0.17, 0.26, 0.015, '#4f9d9a'); } [x, z] = X(0, -s * 0.05 - 0.17); w.with(K.glass, 0.6, () => w.box(x, y + 0.29, z, u[0], u[1], s * 0.6, 0.2, 0.012, '#9fd3dc'));
    [x, z] = X(0, 0); w.box(x, y + 0.55, z, u[0], u[1], s * 0.74, 0.03, 0.25, '#e8604c', false); w.box(x, y + 0.585, z, u[0], u[1], s * 0.7, 0.012, 0.21, TRIM); const b = X(0, -s * 0.05 - 0.06); this.bench(w, b[0], b[1], y, Math.atan2(u[1], u[0]) + Math.PI);
    [x, z] = X(s * 0.72, s * 0.66); w.cyl(x, z, y, y + 0.62, 0.016, 0.016, 5, IRON); w.with(K.lamp, 0, () => w.box(x, y + 0.7, z, u[0], u[1], 0.1, 0.1, 0.016, '#5b82b8', false)); w.box(x, y + 0.7, z, u[0], u[1], 0.06, 0.045, 0.02, TRIM, false); w.lamps.push([c.x, y + 0.48, c.z, 1.1]);
    if (r(4) > 0.4) { const p = X(-s * 0.7, s * 0.6); this.tree(w, p[0], p[1], y, 0.6, r(5) * 0.7); }
  },
  invernadero(w, c, y, r) {
    const k = this.front(c, r), o = this.outward(c, k), u = [-o[2], o[0]], s = c.r, X = (a, b, yy) => [c.x + u[0] * a + o[0] * b, yy, c.z + u[1] * a + o[2] * b], hw = s * 0.84, hd = s * 0.6, N = 7;
    for (let i = 0; i < 5; i++) { const p = X(hw * (-0.7 + i * 0.35), (i % 2 - 0.5) * hd * 0.7, 0); w.with(K.leaf, r(i), () => w.blob(p[0], y + 0.24 + (i % 3) * 0.09, p[2], 0.16, LEAF[i % 5], i)); }
    const arc = (i) => { const a = Math.PI * i / N; return [Math.cos(a) * hd, y + 0.28 + Math.sin(a) * 0.55]; };
    w.with(K.stone, 0.4, () => w.box(c.x, y + 0.06, c.z, u[0], u[1], hw + 0.03, 0.06, hd + 0.03, '#eadfcb'));
    const rib = (a, p, q, t = 0.012) => { const A = X(a - t, p[0], p[1]), B = X(a + t, p[0], p[1]), C = X(a + t, q[0], q[1]), D = X(a - t, q[0], q[1]); w.quad(A, B, C, D, TRIM, [o[0] * (p[0] + q[0]), 0.6, o[2] * (p[0] + q[0])]); };
    for (let j = 0; j <= 5; j++) { const a = hw * (-1 + j * 0.4); rib(a, [hd, y + 0.1], [hd, y + 0.28]); rib(a, [-hd, y + 0.1], [-hd, y + 0.28]); for (let i = 0; i < N; i++) rib(a, arc(i), arc(i + 1)); if (j < 5) w.with(K.glass, 0.8, () => { for (let i = 0; i < N; i++) if ((i + j) % 2) { const p = arc(i), q = arc(i + 1), a2 = a + hw * 0.4; w.quad(X(a, p[0], p[1]), X(a2, p[0], p[1]), X(a2, q[0], q[1]), X(a, q[0], q[1]), '#d3eef0', [o[0] * p[0], 0.6, o[2] * p[0]]); } }); }
    for (let i = 0; i <= N; i++) { const [b, yy] = arc(i), p = X(0, b, 0); w.box(p[0], yy, p[2], u[0], u[1], hw, 0.01, 0.01, TRIM, false); }
    w.with(K.lamp, 0, () => { for (const a of [-0.45, 0.45]) { const p = X(a * hw, 0, 0); w.box(p[0], y + 0.72, p[2], 1, 0, 0.03, 0.03, 0.03, '#ffe2a0', false); } }); w.lamps.push([c.x, y + 0.5, c.z, 1.9]);
    const F = { a: X(-0.16, hd + 0.02, 0), u: [u[0], 0, u[1]], out: o, L: 0.32, y0: y }; this.panel(w, F, 0, 0.32, 0, 0.5, 0.02, TRIM); w.with(K.glass, 0.9, () => this.panel(w, F, 0.04, 0.28, 0.03, 0.46, 0.03, '#9fd3dc', false));
  },
  ayuntamiento(w, c, y, r) {
    const k = this.front(c, r), o = this.outward(c, k), u = [-o[2], o[0]], s = c.r, X = (a, b) => [c.x + u[0] * a + o[0] * b, c.z + u[1] * a + o[2] * b], h = X(0, -s * 0.14), hw = s * 0.84, hd = s * 0.52, wall = '#f8e2bd';
    w.box(c.x, y + 0.04, c.z, u[0], u[1], s * 0.94, 0.04, s * 0.9, '#f3ead9');
    this.house(w, h[0], h[1], y + 0.08, o, hw, hd, 0.74, wall, '#c9705c', r, { floors: 2, rise: 0.3, chimney: false, shutter: '#8c3f3a' });
    for (let i = 0; i < 4; i++) { const p = X(hw * (-0.84 + i * 0.56), hd - s * 0.14 + 0.13); w.cyl(p[0], p[1], y + 0.08, y + 0.74, 0.035, 0.03, 7, TRIM); } const b = X(0, hd - s * 0.14 + 0.08); w.box(b[0], y + 0.78, b[1], u[0], u[1], hw, 0.04, 0.12, TRIM, false);
    const t = y + 1.62; w.with(K.plaster, 0.4, () => w.box(h[0], t + 0.42, h[1], u[0], u[1], 0.17, 0.48, 0.17, wall)); w.box(h[0], t + 0.92, h[1], u[0], u[1], 0.21, 0.03, 0.21, TRIM, false); w.with(K.roof, 0.3, () => w.cyl(h[0], h[1], t + 0.95, t + 1.38, 0.27, 0, 4, '#4f8f8b', { rot: Math.atan2(u[1], u[0]) + Math.PI / 4, col2: '#8fc7bb' }));
    for (let q = 0; q < 4; q++) { const a = Math.atan2(o[2], o[0]) + q * Math.PI / 2, e = [Math.cos(a), 0, Math.sin(a)], F = { a: [h[0] + e[0] * 0.17, 0, h[1] + e[2] * 0.17], u: [-e[2], 0, e[0]], out: e, L: 1, y0: t + 0.6 }; w.with(K.lamp, 0, () => this.panel(w, F, -0.1, 0.1, -0.1, 0.1, 0.012, '#fff6da')); this.panel(w, F, -0.009, 0.009, 0, 0.075, 0.02, IRON, false); this.panel(w, F, 0, 0.055, -0.009, 0.009, 0.02, IRON, false); }
    w.cyl(h[0], h[1], t + 1.34, t + 1.74, 0.012, 0.01, 4, IRON); w.tri([h[0], t + 1.73, h[1]], [h[0], t + 1.53, h[1]], [h[0] + 0.32, t + 1.63, h[1] + 0.05], '#f5c64b'); w.lamps.push([X(0, s * 0.7)[0], y + 0.6, X(0, s * 0.7)[1], 1]);
  },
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
