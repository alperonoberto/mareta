import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGrid } from '../src/core/grid.js';
import { newState } from '../src/core/game.js';
import { derive, roadPath } from '../src/core/economy.js';
import { rng } from '../src/core/rng.js';
import { Life } from '../src/render/life.js';

/* Ciudad con calles cruzadas al azar y paradas; mueve el tráfico `secs` segundos y devuelve la espera más larga. */
export function traffic(seed, secs, fps = 30) {
  const s = newState(seed, { ring: 4, tier: 8, coins: 1e15 }), grid = createGrid(seed), R = rng(seed), near = grid.cells.filter((c) => c.d < 9), d = derive(s, grid);
  for (let k = 0, at = near[0].i; k < 14; k++) {
    const to = near[Math.floor(R() * near.length)].i, type = ['calle', 'carretera', 'calle', 'puente'][k % 4];
    for (const i of roadPath(s, grid, d, at, to, type, 40)) if (!s.cells[i]) s.cells[i] = [[type, 0]];
    at = to;
  }
  Object.keys(s.cells).map(Number).filter((_, k) => k % 23 === 5).forEach((i) => { const j = grid.cells[i].n.find((x) => x >= 0 && !s.cells[x]); if (j !== undefined) s.cells[j] = [['parada', 0]]; });
  const life = Object.assign(Object.create(Life.prototype), { game: { s, grid, d: derive(s, grid) }, cars: [], rides: new THREE.Group(), carGeo: Array(6).fill(null), mesh: () => new THREE.Object3D() });
  const random = Math.random; Math.random = rng(seed + 1);
  try {
    life.syncTraffic(); const still = life.cars.map(() => 0); let worst = 0, moved = 0;
    for (let n = 0; n < secs * fps; n++) {
      const before = life.cars.map((v) => [v.m.position.x, v.m.position.z]); life.drive(1 / fps);
      life.cars.forEach((v, k) => { const l = Math.hypot(v.m.position.x - before[k][0], v.m.position.z - before[k][1]); moved += l; still[k] = l < 1e-4 ? still[k] + 1 / fps : 0; worst = Math.max(worst, still[k]); });
    }
    return { cars: life.cars.length, worst, speed: moved / secs / life.cars.length };
  } finally { Math.random = random; }
}

test('el tráfico no se atasca aunque pase el tiempo', () => {
  for (const seed of [7, 11, 23]) { const r = traffic(seed, 900); assert.ok(r.cars > 10); assert.ok(r.worst < 12, `semilla ${seed}: un coche parado ${r.worst.toFixed(0)} s`); assert.ok(r.speed > 0.3, `semilla ${seed}: van demasiado despacio (${r.speed.toFixed(2)})`); }
});
