import { Color } from 'three';

// Acumula triángulos con color y metadatos por vértice.
// aInfo = (tipo de superficie, aleatorio, id de celda)
export const K = { plain: 0, glass: 1, roof: 2, lamp: 3, brick: 4, leaf: 5, stone: 6, plaster: 7 };

const cache = new Map();
export function rgb(c) {
  let v = cache.get(c);
  if (!v) { const k = new Color(c); v = [k.r, k.g, k.b]; cache.set(c, v); }
  return v;
}
export const shade = (c, f) => { const v = typeof c === 'string' ? rgb(c) : c; return [v[0] * f, v[1] * f, v[2] * f]; };
export const mix = (a, b, t) => { const x = typeof a === 'string' ? rgb(a) : a, y = typeof b === 'string' ? rgb(b) : b; return x.map((v, i) => v + (y[i] - v) * t); };

export class Writer {
  constructor(id = 0) { this.id = id; this.pos = []; this.nrm = []; this.col = []; this.info = []; this.kind = 0; this.rand = 0; this.lamps = []; this.smoke = []; this.anim = []; }

  // Triángulo cuya cara mira hacia `hint`; colores por vértice opcionales
  tri(a, b, c, col, hint, ca, cb, cc) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { [b, c] = [c, b]; [cb, cc] = [cc, cb]; nx = -nx; ny = -ny; nz = -nz; }
    const k = typeof col === 'string' ? rgb(col) : col;
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    const x = ca || k, y = cb || k, z = cc || k;
    this.col.push(x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]);
    for (let i = 0; i < 3; i++) { this.nrm.push(nx, ny, nz); this.info.push(this.kind, this.rand, this.id); }
  }
  quad(a, b, c, d, col, hint, cols) {
    this.tri(a, b, c, col, hint, cols?.[0], cols?.[1], cols?.[2]);
    this.tri(a, c, d, col, hint, cols?.[0], cols?.[2], cols?.[3]);
  }
  with(kind, rand, fn) { const k = this.kind, r = this.rand; this.kind = kind; this.rand = rand; fn(); this.kind = k; this.rand = r; }

  // Caja orientada: centro, eje horizontal u (x,z), medias medidas
  box(cx, cy, cz, ux, uz, hx, hy, hz, col, noBottom = true) {
    const wx = -uz, wz = ux;
    const p = (i, j, k) => [cx + ux * hx * i + wx * hz * k, cy + hy * j, cz + uz * hx * i + wz * hz * k];
    this.quad(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), col, [0, 1, 0]);
    if (!noBottom) this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), shade(col, 0.8), [0, -1, 0]);
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), col, [wx, 0, wz]);
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1), col, [-wx, 0, -wz]);
    this.quad(p(1, -1, -1), p(1, -1, 1), p(1, 1, 1), p(1, 1, -1), col, [ux, 0, uz]);
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), col, [-ux, 0, -uz]);
  }
  // Tronco de cono / cilindro; r2 = 0 hace un cono
  cyl(cx, cz, y0, y1, r0, r1, n, col, { top = true, rot = 0, col2 } = {}) {
    const c0 = typeof col === 'string' ? rgb(col) : col, c1 = col2 ? (typeof col2 === 'string' ? rgb(col2) : col2) : c0;
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2, b = rot + ((i + 1) / n) * Math.PI * 2, m = (a + b) / 2;
      const A = [cx + Math.cos(a) * r0, y0, cz + Math.sin(a) * r0], B = [cx + Math.cos(b) * r0, y0, cz + Math.sin(b) * r0];
      const C = [cx + Math.cos(b) * r1, y1, cz + Math.sin(b) * r1], D = [cx + Math.cos(a) * r1, y1, cz + Math.sin(a) * r1];
      const h = [Math.cos(m), 0.01, Math.sin(m)];
      if (r1 < 1e-4) this.tri(A, B, [cx, y1, cz], c0, h, c0, c0, c1);
      else {
        this.quad(A, B, C, D, c0, h, [c0, c0, c1, c1]);
        if (top) this.tri(D, C, [cx, y1, cz], c1, [0, 1, 0]);
      }
    }
  }
  // Copa de árbol: icosaedro irregular
  blob(cx, cy, cz, r, col, seed = 0, sy = 1) {
    const t = (1 + Math.sqrt(5)) / 2, L = Math.hypot(1, t);
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const lo = shade(col, 0.74), hi = mix(col, '#fff6c8', 0.16);
    const P = V.map((v, i) => { const k = r / L * (0.9 + 0.2 * Math.abs(Math.sin(i * 12.9 + seed * 7.7))); return [cx + v[0] * k, cy + v[1] * k * sy, cz + v[2] * k]; });
    const cc = (p) => mix(lo, hi, Math.min(1, Math.max(0, (p[1] - cy) / r * 0.5 + 0.5)));
    for (const f of F) {
      const [a, b, c] = f.map((i) => P[i]);
      const m = (p, q) => { const x = [(p[0] + q[0]) / 2 - cx, (p[1] + q[1]) / 2 - cy, (p[2] + q[2]) / 2 - cz]; const s = 1.13; return [cx + x[0] * s, cy + x[1] * s, cz + x[2] * s]; };
      const ab = m(a, b), bc = m(b, c), ca = m(c, a);
      for (const tr of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) {
        const g = [(tr[0][0] + tr[1][0] + tr[2][0]) / 3 - cx, (tr[0][1] + tr[1][1] + tr[2][1]) / 3 - cy, (tr[0][2] + tr[1][2] + tr[2][2]) / 3 - cz];
        this.tri(tr[0], tr[1], tr[2], col, g, cc(tr[0]), cc(tr[1]), cc(tr[2]));
      }
    }
  }
}
