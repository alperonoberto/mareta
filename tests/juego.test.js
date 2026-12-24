import test from 'node:test';
import assert from 'node:assert/strict';
import { createGrid, cellAt, RINGS } from '../src/core/grid.js';
import { Game, newState } from '../src/core/game.js';
import { TYPES, TIERS, UPGRADES, QUESTS, RING_RADIUS, RING_COST } from '../src/core/data.js';
import { costOf, canPlace, offlineGain, seaSides } from '../src/core/economy.js';

const rich = (over = {}) => new Game(newState(7, { coins: 1e12, tier: 8, ring: 3, quests: QUESTS.map((q) => q.id), ...over }));

test('la rejilla es reproducible, cubre todo y no tiene celdas del revés', () => {
  for (const seed of [1, 7, 99, 123456]) {
    const a = createGrid(seed), b = createGrid(seed);
    assert.deepEqual(a.cells, b.cells);
    assert.ok(a.cells.length > 6 * RINGS * RINGS * 1.5);
    for (const c of a.cells) {
      assert.equal(new Set(c.v).size, 4); assert.ok(c.r > 0.25, `celda ${c.i} demasiado estrecha: ${c.r}`);
      assert.equal(cellAt(a, c.x, c.z), c.i);
      c.n.forEach((j) => { if (j >= 0) assert.ok(a.cells[j].n.includes(c.i)); });
    }
  }
});

test('construir cobra, apila y respeta la altura máxima', () => {
  const g = new Game(newState(7)), i = g.grid.cells.find((c) => c.d < 1).i, before = g.s.coins;
  assert.ok(g.place(i, 'casa')); assert.equal(g.s.cells[i].length, 1);
  assert.equal(g.s.coins, before - TYPES.casa.base + 15); // coste menos el primer encargo
  assert.ok(g.place(i, 'casa')); assert.equal(g.place(i, 'casa'), false); assert.equal(g.d.pop, 8);
});

test('no se construye sin monedas, fuera de la bahía ni antes de tiempo', () => {
  const g = new Game(newState(7, { coins: 5 })), c = g.grid.cells.find((x) => x.d < 1), far = g.grid.cells.find((x) => x.d > 12);
  assert.equal(g.place(c.i, 'casa'), false); g.s.coins = 1e9;
  assert.equal(g.place(far.i, 'casa'), false); assert.equal(g.place(c.i, 'faro'), false); assert.equal(Object.keys(g.s.cells).length, 0);
});

test('reglas de apilado: mezcla, azotea y parcelas completas', () => {
  const g = rich(), [a, b, c] = g.grid.cells.filter((x) => x.d < 4).map((x) => x.i);
  assert.ok(g.place(a, 'panaderia')); assert.ok(g.place(a, 'casa')); assert.ok(g.place(a, 'jardin')); assert.equal(g.place(a, 'casa'), false); assert.equal(g.d.roofGardens, 1);
  assert.ok(g.place(b, 'plaza')); assert.ok(g.place(b, 'fuente')); assert.equal(g.s.cells[b].length, 1); assert.equal(g.place(b, 'casa'), false);
  assert.ok(g.place(c, 'casa')); assert.equal(g.place(c, 'molino'), false);
});

test('la lonja necesita mar', () => {
  const g = rich(), c = g.grid.cells.find((x) => x.d < 1);
  c.n.forEach((j) => g.place(j, 'casa')); assert.equal(seaSides(g.s, g.grid, c.i), 0);
  assert.equal(canPlace(g.s, g.grid, g.d, c.i, 'lonja').ok, false);
});

test('los servicios cercanos suben el bienestar y las ganancias', () => {
  const g = rich({ tier: 2 }), [a, b] = g.grid.cells.filter((x) => x.d < 2).map((x) => x.i);
  g.place(a, 'casa'); assert.equal(g.d.happy, 0); const poor = g.d.income;
  g.place(b, 'fuente'); assert.equal(g.d.happy, 1); assert.ok(g.d.income > poor * 2);
});

test('deshacer devuelve exactamente lo pagado y demoler la mitad', () => {
  const g = rich(), i = g.grid.cells.find((x) => x.d < 1).i, start = g.s.coins;
  g.place(i, 'cafe'); g.place(i, 'casa'); g.undo(); g.undo(); assert.equal(g.s.coins, start); assert.equal(g.s.cells[i], undefined); assert.equal(g.undo(), false);
  g.place(i, 'cafe'); g.demolish(i); assert.equal(g.s.coins, start - TYPES.cafe.base / 2); g.undo(); assert.equal(g.s.cells[i][0][0], 'cafe');
});

test('construir y demoler en bucle nunca da beneficio', () => {
  const g = rich(), i = g.grid.cells.find((x) => x.d < 1).i;
  for (const t of Object.keys(TYPES)) { const c = g.s.coins; if (g.place(i, t)) { g.demolish(i); assert.ok(g.s.coins < c, t); } }
});

test('subir de nivel pide vecinos y bienestar', () => {
  const g = rich({ tier: 2, up: ['alt1', 'alt2'] }), cells = g.grid.cells.filter((x) => x.d < 8).map((x) => x.i); let k = 0;
  while (g.d.pop < TIERS[3].pop) g.place(cells[k++ % cells.length], 'casa');
  assert.equal(g.s.tier, 2); // sin agua no sube
  while (g.s.tier === 2 && k < 400) { const i = cells[k++ % cells.length]; if (!g.s.cells[i]) g.place(i, 'fuente'); }
  assert.equal(g.s.tier, 3);
});

test('ganancias sin conexión: a la mitad y con tope', () => {
  const g = rich(); g.place(g.grid.cells.find((x) => x.d < 1).i, 'casa'); const now = Date.now(); g.s.last = now - 3600e3;
  assert.ok(Math.abs(offlineGain(g.s, g.d, now).coins - g.d.income * 1800) < 1e-6 * g.d.income + 1e-6);
  g.s.last = now - 1e9; assert.equal(offlineGain(g.s, g.d, now).secs, 8 * 3600); g.s.last = now + 1e6; assert.equal(offlineGain(g.s, g.d, now).coins, 0);
});

test('zarpar reinicia la ciudad y conserva las conchas', () => {
  const g = rich({ earned: 5e7 * 16 }); assert.ok(g.canSail()); const seed = g.s.seed; g.sail();
  assert.equal(g.s.shells, 4); assert.equal(g.s.tier, 0); assert.deepEqual(g.s.cells, {}); assert.notEqual(g.s.seed, seed); assert.ok(g.d.mult > 1.39);
});

test('los datos son coherentes', () => {
  for (const [k, T] of Object.entries(TYPES)) { assert.ok(T.tier < TIERS.length); assert.ok(costOf(k, 0) > 0); if (!T.max) assert.ok(costOf(k, 5) > costOf(k, 0)); }
  assert.equal(new Set(UPGRADES.map((u) => u.id)).size, UPGRADES.length); assert.equal(RING_RADIUS.length, RING_COST.length);
  for (const t of TIERS) for (const n of t.needs) assert.ok(Object.values(TYPES).some((x) => x.svc === n && x.tier < TIERS.indexOf(t)), `${n} se pide antes de poder construirse`);
});

import { roadPath, roadNetwork, isRoad } from '../src/core/economy.js';
const line = (g, type, n) => { // vía recta de n tramos desde el centro, por lados comunes
  let i = g.grid.cells.find((c) => c.d < 1).i; const out = [i]; g.place(i, type);
  while (out.length < n) { i = g.grid.cells[i].n.filter((j) => j >= 0 && !out.includes(j) && g.grid.cells[j].n.filter((k) => out.includes(k)).length === 1).sort((a, b) => g.grid.cells[b].x - g.grid.cells[a].x)[0]; g.place(i, type); out.push(i); }
  return out;
};
const beside = (g, i, not = []) => g.grid.cells[i].n.find((j) => j >= 0 && !g.s.cells[j] && !not.includes(j));

test('los servicios viajan por las vías más allá de su radio', () => {
  for (const [type, reaches] of [[null, false], ['camino', false], ['carretera', true]]) {
    const g = rich({ tier: 4 }), road = type ? line(g, type, 9) : line(rich({ tier: 4 }), 'camino', 9), a = beside(g, road[0], road), b = beside(g, road[8], road);
    const A = g.grid.cells[a], B = g.grid.cells[b]; assert.ok(Math.hypot(A.x - B.x, A.z - B.z) > 4.5);
    g.place(a, 'fuente'); g.place(b, 'casa'); assert.equal(!!g.d.homes[0].has.agua, reaches, String(type));
  }
});
test('con dos paradas el alcance por la red se duplica', () => {
  const g = rich({ tier: 4 }), road = line(g, 'camino', 9), a = beside(g, road[0], road); g.place(a, 'fuente'); const b = beside(g, road[8], road); g.place(b, 'casa');
  assert.ok(!g.d.homes[0].has.agua); for (const k of [3, 6]) assert.ok(g.place(beside(g, road[k], road), 'parada')); assert.equal(g.d.maxStops, 2); assert.ok(g.d.homes[0].has.agua);
});
test('la carretera ayuda al comercio pero no a las viviendas de al lado', () => {
  const g = rich({ tier: 4 }), road = line(g, 'carretera', 3), a = beside(g, road[0], road); assert.equal(g.d.net.link(a, true), 0); assert.equal(g.d.net.link(a, false), TYPES.carretera.link);
  const q = rich({ tier: 4 }), r2 = line(q, 'calle', 3); assert.equal(q.d.net.link(beside(q, r2[0], r2), true), TYPES.calle.link);
});
test('reglas de vías, puentes, palafitos y paradas', () => {
  const g = rich({ tier: 4 }), [i, , , j] = line(g, 'camino', 4), free = beside(g, i); assert.equal(g.place(i, 'casa'), false); assert.equal(g.place(i, 'puente'), false);
  assert.ok(g.place(i, 'calle')); assert.equal(g.s.cells[i][0][0], 'calle'); g.undo(); assert.equal(g.s.cells[i][0][0], 'camino'); assert.ok(isRoad(g.s, j));
  const sea = seaSides(g.s, g.grid, free); const n = g.grid.cells[free].n.find((k) => k >= 0 && !g.s.cells[k]); assert.ok(g.place(n, 'puente')); assert.equal(seaSides(g.s, g.grid, free), sea, 'el puente deja pasar el mar');
  assert.ok(g.place(free, 'palafito')); const far = g.grid.cells.find((c) => c.d < 8 && !g.s.cells[c.i] && !c.n.some((k) => g.s.cells[k])).i; assert.equal(g.place(far, 'parada'), false);
});
test('trazar una vía no deja huecos y se deshace de una vez', () => {
  const g = rich({ tier: 4 }), a = g.grid.cells.find((c) => c.d < 1).i, b = g.grid.cells[a].around.find((k) => !g.grid.cells[a].n.includes(k)), start = g.s.coins;
  g.place(a, 'calle', -1, 1); for (const k of roadPath(g.s, g.grid, g.d, a, b, 'calle')) g.place(k, 'calle', -1, 1);
  assert.ok(g.d.count.calle >= 3); assert.equal(new Set(roadNetwork(g.s, g.grid).comp.values()).size, 1); g.undo(); assert.equal(g.d.count.calle, 0); assert.ok(Math.abs(g.s.coins - start) < 1e-3);
});
test('las viviendas nuevas suman vecinos y la casita trae su propio verde', () => {
  const g = rich({ tier: 3 }), [a, b] = g.grid.cells.filter((c) => c.d < 3).map((c) => c.i); g.place(a, 'casita'); assert.equal(g.d.pop, 5); assert.equal(g.d.happy, 0.5); g.place(b, 'casa'); assert.equal(g.d.pop, 9);
});

import { progress, GOALS } from '../src/ui/tutorial.js';
test('el tutorial reconoce cada gesto de cámara y no los confunde', () => {
  const was = { dist: 20, az: 3.1, pol: 0.9, moved: 0 }, now = (o) => ({ ...was, ...o });
  for (const id of Object.keys(GOALS)) assert.equal(progress(id, was, now({})), 0);
  assert.equal(progress('mover', was, now({ moved: 5 })), 1); assert.equal(progress('mover', was, now({ dist: 40, az: 1 })), 0);
  assert.equal(progress('zoom', was, now({ dist: 12 })), 1); assert.equal(progress('zoom', was, now({ dist: 30 })), 1); assert.ok(progress('zoom', was, now({ dist: 21 })) < 0.3);
  assert.ok(progress('girar', was, now({ az: -3.1 })) < 0.3, 'dar la vuelta por detrás no cuenta como un giro enorme'); assert.equal(progress('girar', was, now({ az: 2.4 })), 1); assert.equal(progress('girar', was, now({ dist: 5, moved: 9 })), 0);
});
