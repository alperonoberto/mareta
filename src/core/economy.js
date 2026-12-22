import {
  TYPES, TYPE_KEYS, TIERS, TIER_HAPPINESS, TIER_MULT, RING_RADIUS, RING_COST, FLOORS, UPGRADE_BY_ID,
  OFFLINE_HOURS, OFFLINE_RATE, SHELL_BONUS, SERVICE_KEYS,
} from './data.js';

/* Reglas del juego sin DOM ni 3D: el mismo código corre en el navegador, en los tests y en el simulador. */

export function effects(state) {
  const fx = { floors: 0, radius: 1, bottle: 1, offline: OFFLINE_HOURS, all: 1 };
  for (const t of TYPE_KEYS) fx[t] = 1;
  for (const id of state.up) {
    const u = UPGRADE_BY_ID[id];
    if (!u) continue;
    for (const [k, v] of Object.entries(u.fx)) {
      if (k === 'floors' || k === 'radius' || k === 'offline') fx[k] += v;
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
    if (per.casa) { const n = per.casa * TYPES.casa.residents; pop += n; homes.push({ i, x: c.x, z: c.z, n, floors: per.casa, has: {} }); }
    for (const t in per) {
      const T = TYPES[t];
      if (T.svc) sources.push({ i, t, svc: T.svc, x: c.x, z: c.z, r: serviceRadius(t, per[t], fx) });
      if (T.income && t !== 'casa') shops.push({ i, t, x: c.x, z: c.z, n: per[t] });
      if (T.global) global += T.global * per[t];
    }
  }
  for (const s of sources) for (const h of homes) {
    if (Math.hypot(h.x - s.x, h.z - s.z) <= s.r) h.has[s.svc] = true;
  }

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
  const boost = (i) => 1 + TYPES.plaza.boost * Math.min(4, grid.cells[i].around.filter((j) => plazas.has(j)).length);

  const per = {};
  let income = 0;
  const add = (i, v) => { per[i] = (per[i] || 0) + v; income += v; };
  for (const h of homes) {
    h.income = TYPES.casa.income * h.floors * (0.4 + 0.6 * h.happy) * (1 + 0.25 * h.svc) * fx.casa * boost(h.i) * mult;
    add(h.i, h.income);
  }
  const mood = 0.5 + 0.5 * happy;
  for (const s of shops) {
    const T = TYPES[s.t];
    let k = 1;
    if (T.customers) {
      const R = T.reach || T.radius * fx.radius;
      let near = 0;
      for (const h of homes) if (Math.hypot(h.x - s.x, h.z - s.z) <= R) near += h.n;
      s.near = near;
      k = 0.15 + 0.85 * Math.min(1, near / T.customers);
    } else if (s.t === 'lonja') {
      s.sea = seaSides(state, grid, s.i);
      k = s.sea;
    }
    s.income = T.income * s.n * k * fx[s.t] * boost(s.i) * mood * mult;
    add(s.i, s.income);
  }
  return { fx, count, pop, happy, needs, homes, shops, sources, svcPop, mult, income, per, maxFloors, maxMix, roofGardens };
}

export const serviceRadius = (t, floors, fx) => TYPES[t].radius * fx.radius * (1 + 0.18 * (floors - 1));

export function seaSides(state, grid, i) {
  return grid.cells[i].n.filter((j) => j === -1 || !state.cells[j]).length;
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

/* ¿Se puede construir `type` en la celda i? Devuelve la razón en lenguaje de jugador si no. */
export function canPlace(state, grid, d, i, type) {
  const T = TYPES[type], cell = grid.cells[i];
  if (!cell) return { ok: false, why: '' };
  if (T.tier > state.tier) return { ok: false, why: `Se desbloquea al llegar a ${TIERS[T.tier].name}` };
  if (T.max && d.count[type] >= T.max) return { ok: false, why: T.max === 1 ? 'Solo cabe una en la ciudad' : `Ya tienes ${T.max}, el máximo` };
  if (!inBay(state, cell)) return { ok: false, why: 'Fuera de la bahía: amplíala para construir aquí' };
  const floors = state.cells[i];
  if (!floors) {
    if (type === 'lonja' && seaSides(state, grid, i) === 0) return { ok: false, why: 'La lonja necesita tocar el mar' };
    return { ok: true, mode: 'new', lvl: 0 };
  }
  const top = TYPES[floors[floors.length - 1][0]];
  if (floors.length === 1 && floors[0][0] === 'plaza' && type !== 'plaza') {
    if (type === 'lonja' && seaSides(state, grid, i) === 0) return { ok: false, why: 'La lonja necesita tocar el mar' };
    return { ok: true, mode: 'replace', lvl: 0 };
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
