import { newState } from './game.js';
import { createGrid } from './grid.js';
import { hash } from './rng.js';

/* Ciudad de muestra para la portada: solo decorado, nunca se guarda. */
export function demoTown(seed = 2024) {
  const g = createGrid(seed), s = newState(seed, { ring: 3, tier: 8, coins: 0 }), H = (i, n) => hash(i, n, seed);
  const shape = (x, z) => { const a = Math.atan2(z, x); return 6.3 + Math.sin(a * 2 + 0.6) * 1.3 + Math.sin(a * 3 + 2) * 0.9; };
  for (const c of g.cells) {
    const R = shape(c.x, c.z); if (c.d > R || Math.hypot(c.x - 1.6, c.z - 4.6) < 1.9) continue;
    const e = c.d / R, h = H(c.i, 1);
    if (h < 0.2) s.cells[c.i] = [['plaza', 0]];
    else if (h < 0.32) s.cells[c.i] = [['jardin', 0]];
    else {
      const n = Math.max(1, Math.round((1 - e) * 4.2 + H(c.i, 2) * 1.6)), col = Math.floor(H(c.i, 3) * 8);
      const f = Array.from({ length: Math.min(5, n) }, () => ['casa', col]); const k = H(c.i, 4);
      if (k < 0.12) f[0] = ['panaderia', 0]; else if (k < 0.22) f[0] = ['cafe', 0]; else if (k < 0.27) f.splice(0, 9, ['escuela', 0], ['escuela', 0]); else if (k < 0.31) f.splice(0, 9, ['taller', 0]); else if (k < 0.35) f.splice(0, 9, ['botica', 0], ['botica', 0]);
      if (H(c.i, 5) > 0.92) f.push(['jardin', 0]); s.cells[c.i] = f;
    }
  }
  const near = (x, z) => g.cells.reduce((b, c) => (Math.hypot(c.x - x, c.z - z) < Math.hypot(b.x - x, b.z - z) ? c : b)).i;
  const put = (x, z, t) => { s.cells[near(x, z)] = [[t, 0]]; };
  put(7.2, 1.8, 'faro'); put(-3.6, -4.6, 'noria'); put(0.4, -0.6, 'campanario'); put(5, -4.2, 'molino'); put(-6.2, 2, 'molino'); put(2, 1.9, 'fuente'); put(-1.6, 2.6, 'quiosco'); put(-0.3, 4.4, 'mercado'); put(3.8, 4.7, 'lonja'); put(-3.4, 5, 'lonja'); put(-5, -1.6, 'observatorio');
  // Vías: una carretera que cruza la ciudad, calles hacia los extremos y un puente sobre la cala
  const route = (from, to, type, free = () => true) => {
    const a = near(...from), b = near(...to), prev = new Map([[a, -1]]), q = [a];
    while (q.length) { const i = q.shift(); if (i === b) break; for (const j of g.cells[i].n) if (j >= 0 && !prev.has(j) && free(j)) { prev.set(j, i); q.push(j); } }
    for (let i = prev.has(b) ? b : -1; i >= 0; i = prev.get(i)) { const t = s.cells[i]?.[0][0]; if (t && ['campanario', 'faro', 'noria', 'observatorio', 'molino', 'quiosco', 'mercado', 'fuente', 'camino', 'calle', 'carretera', 'puente'].includes(t)) continue; s.cells[i] = [[s.cells[i] ? type : 'puente', 0]]; }
  };
  const land = (i) => !!s.cells[i];
  route([-5.4, 0.2], [5.6, -0.6], 'carretera', land); route([-2.4, -5.6], [-1.4, 5.6], 'calle', land); route([3.4, -5], [3.6, 3.6], 'calle', land); route([-1.4, 5.2], [3.9, 5.2], 'calle');
  put(-4.4, 1.6, 'parada'); put(4.6, 0.8, 'parada'); put(-6.8, -1.2, 'casita'); put(6.2, -2.6, 'casita'); put(1.2, 3.1, 'palafito'); put(-0.4, -3.6, 'ayuntamiento'); put(2.2, -5.2, 'invernadero');
  return s;
}
