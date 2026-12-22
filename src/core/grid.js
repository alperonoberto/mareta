import { rng } from './rng.js';

/*
  Rejilla orgánica de cuadriláteros, con la técnica que popularizó Townscaper:
  1. un hexágono de triángulos,
  2. se unen parejas de triángulos al azar,
  3. cada pieza se subdivide en cuadriláteros,
  4. se relajan los vértices para que cada celda tienda a un cuadrado.
*/
export const RINGS = 8;
const SIDE = 2.25;
const HALF_DIAG = 0.74;

export function createGrid(seed) {
  const rand = rng(seed);
  const pts = [];
  const at = new Map();
  const N = RINGS;
  for (let q = -N; q <= N; q++) {
    for (let r = Math.max(-N, -q - N); r <= Math.min(N, -q + N); r++) {
      at.set(q + ',' + r, pts.length);
      pts.push([SIDE * (q + r / 2), SIDE * r * Math.sqrt(3) / 2]);
    }
  }
  const tris = [];
  for (const key of at.keys()) {
    const [q, r] = key.split(',').map(Number);
    const a = at.get(key), b = at.get(q + 1 + ',' + r), c = at.get(q + ',' + (r + 1)), d = at.get(q + 1 + ',' + (r - 1));
    if (b !== undefined && c !== undefined) tris.push([a, b, c]);
    if (b !== undefined && d !== undefined) tris.push([a, d, b]);
  }

  // Unir triángulos vecinos al azar
  const edgeTris = new Map();
  const ek = (a, b) => (a < b ? a * 100000 + b : b * 100000 + a);
  tris.forEach((t, i) => t.forEach((v, k) => {
    const key = ek(v, t[(k + 1) % 3]);
    if (!edgeTris.has(key)) edgeTris.set(key, []);
    edgeTris.get(key).push(i);
  }));
  const order = tris.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const used = new Uint8Array(tris.length);
  const pieces = [];
  for (const i of order) {
    if (used[i]) continue;
    used[i] = 1;
    const t = tris[i], opts = [];
    for (let k = 0; k < 3; k++) {
      const other = edgeTris.get(ek(t[k], t[(k + 1) % 3])).find((j) => j !== i);
      if (other !== undefined && !used[other]) opts.push([k, other]);
    }
    if (!opts.length) { pieces.push(t); continue; }
    const [k, j] = opts[Math.floor(rand() * opts.length)];
    used[j] = 1;
    const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3];
    const d = tris[j].find((v) => v !== a && v !== b);
    pieces.push([a, d, b, c]);
  }

  // Subdividir en cuadriláteros
  const verts = pts.map((p) => p.slice());
  const mids = new Map();
  const mid = (a, b) => {
    const key = ek(a, b);
    if (!mids.has(key)) {
      mids.set(key, verts.length);
      verts.push([(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2]);
    }
    return mids.get(key);
  };
  const quads = [];
  for (const p of pieces) {
    const n = p.length;
    const c = verts.length;
    verts.push([p.reduce((s, v) => s + pts[v][0], 0) / n, p.reduce((s, v) => s + pts[v][1], 0) / n]);
    for (let k = 0; k < n; k++) quads.push([p[k], mid(p[k], p[(k + 1) % n]), c, mid(p[(k + n - 1) % n], p[k])]);
  }

  // Relajación hacia cuadrados
  const force = verts.map(() => [0, 0, 0]);
  for (let it = 0; it < 90; it++) {
    for (const f of force) f[0] = f[1] = f[2] = 0;
    for (const q of quads) {
      let cx = 0, cz = 0;
      for (const v of q) { cx += verts[v][0] / 4; cz += verts[v][1] / 4; }
      let fx = 0, fz = 0;
      for (let k = 0; k < 4; k++) {
        const dx = verts[q[k]][0] - cx, dz = verts[q[k]][1] - cz;
        if (k === 0) { fx += dx; fz += dz; }
        else if (k === 1) { fx += dz; fz -= dx; }
        else if (k === 2) { fx -= dx; fz -= dz; }
        else { fx -= dz; fz += dx; }
      }
      const l = Math.hypot(fx, fz) || 1;
      fx = fx / l * HALF_DIAG; fz = fz / l * HALF_DIAG;
      for (let k = 0; k < 4; k++) {
        const tx = k === 0 ? fx : k === 1 ? -fz : k === 2 ? -fx : fz;
        const tz = k === 0 ? fz : k === 1 ? fx : k === 2 ? -fz : -fx;
        const f = force[q[k]];
        f[0] += cx + tx - verts[q[k]][0]; f[1] += cz + tz - verts[q[k]][1]; f[2]++;
      }
    }
    verts.forEach((v, i) => {
      const f = force[i];
      if (f[2]) { v[0] += f[0] / f[2] * 0.32; v[1] += f[1] / f[2] * 0.32; }
    });
  }

  // Topología final
  const vertices = verts.map(([x, z], i) => ({ i, x, z, cells: [], edges: [] }));
  const edges = [];
  const edgeAt = new Map();
  const cells = quads.map((q, i) => {
    const area = q.reduce((s, v, k) => {
      const a = verts[v], b = verts[q[(k + 1) % 4]];
      return s + a[0] * b[1] - b[0] * a[1];
    }, 0);
    const v = area > 0 ? q.slice() : q.slice().reverse();
    const x = v.reduce((s, p) => s + verts[p][0], 0) / 4, z = v.reduce((s, p) => s + verts[p][1], 0) / 4;
    const cell = { i, v, x, z, d: Math.hypot(x, z), e: [], n: [] };
    v.forEach((p, k) => {
      vertices[p].cells.push(i);
      const b = v[(k + 1) % 4], key = ek(p, b);
      if (!edgeAt.has(key)) {
        edgeAt.set(key, edges.length);
        const e = { i: edges.length, a: p, b, cells: [] };
        edges.push(e);
        vertices[p].edges.push(e.i); vertices[b].edges.push(e.i);
      }
      const e = edges[edgeAt.get(key)];
      e.cells.push(i);
      cell.e.push(e.i);
    });
    return cell;
  });
  let r2;
  for (const c of cells) {
    c.n = c.e.map((e) => { const o = edges[e].cells.find((j) => j !== c.i); return o === undefined ? -1 : o; });
    r2 = Infinity;
    for (const e of c.e) {
      const a = vertices[edges[e].a], b = vertices[edges[e].b];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      r2 = Math.min(r2, Math.abs((b.x - a.x) * (a.z - c.z) - (a.x - c.x) * (b.z - a.z)) / l);
    }
    c.r = r2; // radio de la circunferencia inscrita
  }
  // Vecinas por vértice (8 alrededor), útil para adyacencias
  for (const c of cells) {
    const s = new Set();
    for (const v of c.v) for (const o of vertices[v].cells) if (o !== c.i) s.add(o);
    c.around = [...s];
  }
  return { seed, vertices, edges, cells };
}

export function cellAt(grid, x, z) {
  for (const c of grid.cells) {
    if (Math.abs(c.x - x) > 1.6 || Math.abs(c.z - z) > 1.6) continue;
    let inside = true;
    for (let k = 0; k < 4 && inside; k++) {
      const a = grid.vertices[c.v[k]], b = grid.vertices[c.v[(k + 1) % 4]];
      if ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x) < -1e-9) inside = false;
    }
    if (inside) return c.i;
  }
  return -1;
}
