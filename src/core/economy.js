import {
  TYPES, TYPE_KEYS, TIERS, TIER_HAPPINESS, TIER_MULT, RING_RADIUS, RING_COST, FLOORS, UPGRADE_BY_ID,
  OFFLINE_HOURS, OFFLINE_RATE, SHELL_BONUS, SERVICE_KEYS,
} from './data.js';

/* Reglas del juego sin DOM ni 3D: el mismo código corre en el navegador, en los tests y en el simulador. */

export function effects(state) {
  const fx = { floors: 0, radius: 1, road: 1, bottle: 1, offline: OFFLINE_HOURS, all: 1 };
  for (const t of TYPE_KEYS) fx[t] = 1;
  for (const id of state.up) {
    const u = UPGRADE_BY_ID[id];
    if (!u) continue;
    for (const [k, v] of Object.entries(u.fx)) {
      if (k === 'floors' || k === 'radius' || k === 'road' || k === 'offline') fx[k] += v;
      else fx[k] *= v;
    }
  }
  fx.maxFloors = FLOORS[Math.min(fx.floors, FLOORS.length - 1)];
  return fx;
}

export function derive(state, grid) {
  const fx = effects(state);
  const count = Object.fromEntries(TYPE_KEYS.map((t) => [t, 0]));
  const homes = [], shops = [], sources = [], plazas = new Set();
  let pop = 0, maxFloors = 0, maxMix = 0, roofGardens = 0, global = 1;

  for (const key in state.cells) {
    const i = +key, floors = state.cells[key], c = grid.cells[i];
    const per = {};
    floors.forEach(([t], lvl) => {
      count[t]++;
      per[t] = (per[t] || 0) + 1;
      if (t === 'jardin' && lvl > 0) roofGardens++;
    });
    const solid = floors.filter(([t]) => TYPES[t].kind === 'floor').length;
    maxFloors = Math.max(maxFloors, solid);
    if (solid) maxMix = Math.max(maxMix, Object.keys(per).length);
    if (per.plaza) plazas.add(i);
    let home = null;
    for (const t in per) if (TYPES[t].residents) {
      const T = TYPES[t]; home ||= { i, x: c.x, z: c.z, n: 0, base: 0, has: {} };
      home.n += T.residents * per[t];
      home.base += T.income * per[t] * (T.sea ? 1 + T.sea * seaSides(state, grid, i) : 1);
      if (T.own) home.has[T.own] = true;
    }
    if (home) { pop += home.n; homes.push(home); }
    for (const t in per) {
      const T = TYPES[t];
      if (T.svc) sources.push({ i, t, svc: T.svc, x: c.x, z: c.z, r: serviceRadius(t, per[t], fx) });
      if (T.income && !T.residents) shops.push({ i, t, x: c.x, z: c.z, n: per[t] });
      if (T.global) global += T.global * per[t];
    }
  }
  const net = roadNetwork(state, grid);
  const homeAt = new Map(homes.map((h) => [h.i, h]));
  // Viviendas a las que se llega desde la parcela i: en línea recta o siguiendo las vías
  const reachHomes = (i, x, z, r) => {
    const out = new Set(homes.filter((h) => Math.hypot(h.x - x, h.z - z) <= r));
    for (const j of net.reach(i, r * ROAD_REACH * fx.road)) { const h = homeAt.get(j); if (h) out.add(h); }
    return out;
  };
  for (const s of sources) for (const h of reachHomes(s.i, s.x, s.z, s.r)) h.has[s.svc] = true;

  const needs = TIERS[state.tier].needs;
  let happySum = 0;
  const svcPop = Object.fromEntries(SERVICE_KEYS.map((k) => [k, 0]));
  for (const h of homes) {
    let ok = 0, extra = 0;
    for (const k of SERVICE_KEYS) if (h.has[k]) { svcPop[k] += h.n; extra++; if (needs.includes(k)) ok++; }
    h.happy = needs.length ? ok / needs.length : 1;
    h.svc = extra;
    happySum += h.happy * h.n;
  }
  const happy = pop ? happySum / pop : 1;
  const tierMult = TIER_MULT ** state.tier;
  const mult = global * fx.all * tierMult * (1 + SHELL_BONUS * state.shells);
  const boost = (i, home) => 1 + TYPES.plaza.boost * Math.min(4, grid.cells[i].around.filter((j) => plazas.has(j)).length) + net.link(i, home);
  const jewels = Object.keys(TYPES).reduce((n, t) => n + (TYPES[t].global ? count[t] : 0), 0);

  const per = {};
  let income = 0;
  const add = (i, v) => { per[i] = (per[i] || 0) + v; income += v; };
  for (const h of homes) {
    h.income = h.base * (0.4 + 0.6 * h.happy) * (1 + 0.25 * h.svc) * fx.casa * boost(h.i, true) * mult;
    add(h.i, h.income);
  }
  const mood = 0.5 + 0.5 * happy;
  for (const s of shops) {
    const T = TYPES[s.t];
    let k = 1;
    if (T.customers) {
      const R = T.reach || T.radius * fx.radius;
      let near = 0;
      for (const h of reachHomes(s.i, s.x, s.z, R)) near += h.n;
      s.near = near;
      k = 0.15 + 0.85 * Math.min(1, near / T.customers);
    } else if (T.tourism) {
      s.jewels = jewels; k = 1 + 0.25 * jewels;
    } else if (s.t === 'lonja') {
      s.sea = seaSides(state, grid, s.i);
      k = s.sea;
    }
    s.income = T.income * s.n * k * fx[s.t] * boost(s.i) * mood * mult;
    add(s.i, s.income);
  }
  return { fx, count, pop, happy, needs, homes, shops, sources, svcPop, mult, income, per, maxFloors, maxMix, roofGardens, net, roads: net.size, linked: net.linked, maxStops: net.maxStops };
}

export const serviceRadius = (t, floors, fx) => TYPES[t].radius * fx.radius * (1 + 0.18 * (floors - 1));

const typeAt = (state, i) => (i >= 0 && state.cells[i] ? state.cells[i][0][0] : null);
export const isRoad = (state, i) => { const t = typeAt(state, i); return !!t && !!TYPES[t].road; };
/* Lados que dan al mar. Los puentes y los palafitos dejan pasar el agua por debajo. */
export function seaSides(state, grid, i) {
  return grid.cells[i].n.filter((j) => { const t = typeAt(state, j); return !t || TYPES[t].water; }).length;
}

/*
  Red de vías. Dos vías se unen si comparten un lado, y un edificio está conectado si toca una.
  `reach` recorre la red desde una parcela con un presupuesto: cada tramo gasta más o menos según lo rápida que sea la vía.
*/
export const ROAD_REACH = 1.5;
export function roadNetwork(state, grid) {
  const roads = new Map(), comp = new Map(), stops = [];
  for (const k in state.cells) if (isRoad(state, +k)) roads.set(+k, TYPES[state.cells[k][0][0]]);
  for (const s of roads.keys()) {
    if (comp.has(s)) continue;
    const id = stops.length, q = [s]; stops.push(new Set()); comp.set(s, id);
    while (q.length) for (const j of grid.cells[q.pop()].n) {
      if (roads.has(j) && !comp.has(j)) { comp.set(j, id); q.push(j); }
      if (typeAt(state, j) === 'parada') stops[id].add(j);
    }
  }
  let linked = 0;
  for (const k in state.cells) if (!roads.has(+k) && grid.cells[k].n.some((j) => roads.has(j))) linked++;
  const bus = (i) => stops[comp.get(i)]?.size >= 2;
  const reach = (i, budget) => {
    const best = new Map(), out = new Set(), q = [];
    const add = (j, t) => { if (t <= (bus(j) ? budget * 2 : budget) && !(best.get(j) <= t)) { best.set(j, t); q.push(j); } };
    for (const j of grid.cells[i].n) if (roads.has(j)) add(j, roads.get(j).step);
    while (q.length) { // la red es pequeña: basta con relajar hasta que no mejore
      const j = q.shift(), t = best.get(j);
      for (const m of grid.cells[j].n) if (roads.has(m)) add(m, t + roads.get(m).step); else if (m >= 0 && m !== i && state.cells[m]) out.add(m);
    }
    return out;
  };
  const link = (i, home) => Math.max(0, ...grid.cells[i].n.map((j) => { const T = roads.get(j); return !T || (home && T.noisy) ? 0 : T.link; }));
  return { roads, comp, reach, link, bus, linked, size: roads.size, maxStops: Math.max(0, ...stops.map((s) => s.size)) };
}

export function costOf(type, count) {
  const T = TYPES[type];
  const raw = T.base * T.g ** count;
  if (raw < 100) return Math.round(raw);
  const mag = 10 ** (Math.floor(Math.log10(raw)) - 2);
  return Math.round(raw / mag) * mag;
}

export const inBay = (state, cell) => cell.d <= RING_RADIUS[state.ring];
export const ringCost = (state) => (state.ring + 1 < RING_RADIUS.length ? RING_COST[state.ring + 1] : Infinity);

/*
  Parcelas para llevar una vía de `from` a `to` sin huecos. Dos parcelas que solo se tocan por una esquina no se unen,
  así que busca el camino más corto que pase por lados comunes. Devuelve [] si no hay uno razonable.
*/
export function roadPath(state, grid, d, from, to, type, max = 9) {
  const prev = new Map([[from, -1]]), q = [[from, 0]], free = (i) => isRoad(state, i) || canPlace(state, grid, d, i, type).ok;
  if (!free(to)) return [];
  while (q.length) {
    const [i, n] = q.shift();
    if (i === to) { const out = []; for (let k = i; k !== from; k = prev.get(k)) out.unshift(k); return out; }
    if (n < max) for (const j of grid.cells[i].n) if (j >= 0 && !prev.has(j) && free(j)) { prev.set(j, i); q.push([j, n + 1]); }
  }
  return [];
}

/* ¿Se puede construir `type` en la celda i? Devuelve la razón en lenguaje de jugador si no. */
export function canPlace(state, grid, d, i, type) {
  const T = TYPES[type], cell = grid.cells[i];
  if (!cell) return { ok: false, why: '' };
  if (T.tier > state.tier) return { ok: false, why: `Se desbloquea al llegar a ${TIERS[T.tier].name}` };
  if (T.max && d.count[type] >= T.max) return { ok: false, why: T.max === 1 ? 'Solo cabe una en la ciudad' : `Ya tienes ${T.max}, el máximo` };
  if (!inBay(state, cell)) return { ok: false, why: 'Fuera de la bahía: amplíala para construir aquí' };
  const floors = state.cells[i];
  const need = (type === 'lonja' || type === 'palafito') && seaSides(state, grid, i) === 0 ? `${T.name}: necesita tocar el mar`
    : T.transit && !cell.n.some((j) => isRoad(state, j)) ? 'La parada va junto a una vía' : '';
  if (!floors) return need ? { ok: false, why: need } : { ok: true, mode: 'new', lvl: 0 };
  if (T.water) return { ok: false, why: `${T.name}: se construye sobre el mar, en una parcela libre` };
  if (T.road && isRoad(state, i)) return floors[0][0] === type ? { ok: false, why: '' } : floors[0][0] === 'puente' ? { ok: false, why: 'El puente ya funciona como una calle' } : { ok: true, mode: 'replace', lvl: 0 };
  const top = TYPES[floors[floors.length - 1][0]];
  if (floors.length === 1 && floors[0][0] === 'plaza' && type !== 'plaza') {
    return need ? { ok: false, why: need } : { ok: true, mode: 'replace', lvl: 0 };
  }
  if (T.kind === 'ground') return { ok: false, why: `${T.name}: necesita una parcela libre o una plaza` };
  if (top.kind === 'ground') return { ok: false, why: 'Aquí encima no se puede construir' };
  if (top.kind === 'cap') return { ok: false, why: 'El jardín corona este edificio' };
  if (T.kind === 'floor' && floors.length >= d.fx.maxFloors) return { ok: false, why: `Máximo ${d.fx.maxFloors} plantas. Hay mejoras que lo amplían` };
  return { ok: true, mode: 'stack', lvl: floors.length };
}

export function canTierUp(state, d) {
  const next = TIERS[state.tier + 1];
  return !!next && d.pop >= next.pop && d.happy >= TIER_HAPPINESS;
}

export function offlineGain(state, d, now) {
  const secs = Math.max(0, Math.min((now - state.last) / 1000, d.fx.offline * 3600));
  return { secs, coins: secs < 5 ? 0 : d.income * secs * OFFLINE_RATE };
}

export const bottleValue = (d) => Math.max(12, d.income * 30) * d.fx.bottle;
export const shellsFor = (state) => Math.floor(Math.sqrt(state.earned / 5e7));
