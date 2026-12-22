// Jugador automático: mide cuánto se tarda en alcanzar cada nivel con decisiones razonables.
import { Game, newState } from '../src/core/game.js';
import { TYPES, TYPE_KEYS, UPGRADES, TIERS, SERVICES } from '../src/core/data.js';
import { canPlace, ringCost, serviceRadius } from '../src/core/economy.js';

const g = new Game(newState(+(process.argv[2] || 7)));
const log = [];
let t = 0;
g.on('tier', (x) => log.push([t, `${x.name.padEnd(20)} ${g.d.income.toFixed(1)}/s  anillo ${g.s.ring}  vecinos ${g.d.pop}  parcelas ${Object.keys(g.s.cells).length}`]));
const HOURS = +(process.argv[3] || 6);
const fmt = (s) => `${Math.floor(s / 3600)}h${String(Math.floor(s / 60) % 60).padStart(2, '0')}m`;
const spots = (type) => g.grid.cells.filter((c) => canPlace(g.s, g.grid, g.d, c.i, type).ok);

function options() {
  const out = [];
  const svcOf = Object.fromEntries(TYPE_KEYS.filter((k) => TYPES[k].svc).map((k) => [TYPES[k].svc, k]));
  const base = g.d.income;
  const tryOne = (type, i) => {
    const before = g.s.cells[i];
    const next = before && !(before[0][0] === 'plaza') ? [...before, [type, 0]] : [[type, 0]];
    g.s.cells[i] = next; const old = g.d; g.refresh(); const inc = g.d.income, h = g.d.happy;
    if (before) g.s.cells[i] = before; else delete g.s.cells[i];
    g.d = old; return [inc - base, h - old.happy];
  };
  for (const type of TYPE_KEYS) {
    if (TYPES[type].tier > g.s.tier || type === 'plaza' || TYPES[type].road || TYPES[type].transit) continue; // juega sin vías: es el caso lento
    let sp = spots(type); if (!sp.length) continue;
    const cost = g.cost(type);
    if (TYPES[type].svc) {
      const un = g.d.homes.filter((h) => !h.has[TYPES[type].svc]);
      const R = serviceRadius(type, 1, g.d.fx);
      sp = sp.map((c) => [un.filter((h) => Math.hypot(h.x - c.x, h.z - c.z) <= R).length, c]).sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]);
    } else sp = sp.sort((a, b) => a.d - b.d).filter((c, k) => k % Math.ceil(sp.length / 4) === 0);
    let best = null;
    for (const c of sp) { const [di, dh] = tryOne(type, c.i); const v = di + (dh > 0 ? base * dh * 1.5 : 0) + (TYPES[type].residents ? base * 0.001 * TYPES[type].residents : 0); if (!best || v > best.v) best = { v, i: c.i }; }
    if (best && best.v > 0) out.push({ pay: cost / best.v, cost, go: () => g.place(best.i, type) });
  }
  for (const u of UPGRADES) if (!g.s.up.includes(u.id) && u.tier <= g.s.tier) {
    const old = g.d; g.s.up.push(u.id); g.refresh(); const di = g.d.income - base; g.s.up.pop(); g.d = old;
    out.push({ pay: u.cost / Math.max(di, base * 0.08), cost: u.cost, go: () => g.buyUpgrade(u.id) });
  }
  const free = g.grid.cells.filter((c) => canPlace(g.s, g.grid, g.d, c.i, 'casa').ok).length;
  if (free < 12) out.push({ pay: ringCost(g.s) / (base * 0.25 + 0.1), cost: ringCost(g.s), go: () => g.expand() });
  return out;
}
let next = 0, nextBottle = 60;
while (t < HOURS * 3600) {
  if (t >= next) {
    const o = options().sort((a, b) => (a.pay + Math.max(0, a.cost - g.s.coins) / (g.d.income + .1) * 2) - (b.pay + Math.max(0, b.cost - g.s.coins) / (g.d.income + .1) * 2))[0];
    if (o && o.cost <= g.s.coins) { o.go(); next = t + 1.5; }
    else next = t + (o ? Math.min(20, Math.max(1, (o.cost - g.s.coins) / (g.d.income + .1))) : 10);
  }
  if (t >= nextBottle) { g.collectBottle(); nextBottle = t + 75; }
  g.tick(0.5); t += 0.5;
  if (g.d.count.observatorio) { console.log(fmt(t), 'observatorio construido'); break; }
  if (t % 1800 === 0) console.log(fmt(t), 'nivel', g.s.tier, 'vecinos', g.d.pop, 'bienestar', g.d.happy.toFixed(2), 'monedas/s', g.d.income.toExponential(1), 'anillo', g.s.ring, 'mejoras', g.s.up.length, 'parcelas', Object.keys(g.s.cells).length);
}
console.log(log.map(([s, n]) => `${fmt(s)}  ${n}`).join('\n'));
console.log(g.d.count, 'encargos', g.s.quests.length);
