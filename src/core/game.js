import { createGrid } from './grid.js';
import { TYPES, TIERS, UPGRADE_BY_ID, QUESTS, START_COINS, PRESTIGE_TIER, HOUSE_COLORS } from './data.js';
import { derive, canPlace, canTierUp, costOf, ringCost, bottleValue, shellsFor, offlineGain } from './economy.js';
import { hash } from './rng.js';

export const SAVE_VERSION = 1;
export const newSeed = () => 1 + Math.floor(Math.random() * 1e9);

export function newState(seed = newSeed(), carry = {}) {
  return {
    v: SAVE_VERSION, seed, name: 'Mareta', coins: START_COINS, earned: 0, cells: {}, up: [], ring: 0, tier: 0,
    quests: [], shells: 0, voyages: 0, bottles: 0, play: 0, last: Date.now(), ...carry,
  };
}

/* Estado + acciones. Emite eventos para que render, audio e interfaz reaccionen sin conocerse. */
export class Game {
  constructor(state = newState()) {
    this.handlers = {};
    this.load(state);
  }
  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); return this; }
  emit(ev, data) { for (const fn of this.handlers[ev] || []) fn(data); }

  load(state) {
    this.s = state;
    if (!this.grid || this.grid.seed !== state.seed) this.grid = createGrid(state.seed);
    this.history = [];
    this.refresh();
    this.emit('load');
  }
  refresh() { this.d = derive(this.s, this.grid); this.dirty = true; }

  tick(dt) {
    const gain = this.d.income * dt;
    this.s.coins += gain; this.s.earned += gain; this.s.play += dt; this.s.last = Date.now();
    this.checkProgress();
  }

  cost(type) { return costOf(type, this.d.count[type]); }

  place(i, type, color = -1, stroke = null) {
    const r = canPlace(this.s, this.grid, this.d, i, type);
    if (!r.ok) { this.emit('deny', r.why); return false; }
    const cost = this.cost(type);
    if (this.s.coins < cost) { this.emit('deny', 'Aún no hay monedas suficientes'); return false; }
    const before = this.s.cells[i] ? this.s.cells[i].map((f) => f.slice()) : null;
    this.s.coins -= cost;
    if (r.mode === 'stack') this.s.cells[i].push([type, this.pickColor(i, type, color)]);
    else this.s.cells[i] = [[type, this.pickColor(i, type, color)]];
    this.remember({ i, before, coins: cost, stroke });
    this.refresh();
    this.emit('built', { i, type, lvl: r.lvl, mode: r.mode, cost, stroke });
    this.checkProgress();
    return true;
  }
  pickColor(i, type, color) {
    if (!TYPES[type].colors) return 0;
    if (color >= 0) return color;
    const below = this.s.cells[i]?.filter((f) => TYPES[f[0]].colors).pop();
    if (below) return below[1];
    return Math.floor(hash(i, this.s.seed) * HOUSE_COLORS.length);
  }

  refund(i) {
    const floors = this.s.cells[i];
    if (!floors) return 0;
    const t = floors[floors.length - 1][0];
    return Math.floor(costOf(t, this.d.count[t] - 1) * 0.5);
  }
  demolish(i) {
    const floors = this.s.cells[i];
    if (!floors) return false;
    const before = floors.map((f) => f.slice()), coins = this.refund(i), type = floors[floors.length - 1][0];
    floors.pop();
    if (!floors.length) delete this.s.cells[i];
    this.s.coins += coins;
    this.remember({ i, before, coins: -coins });
    this.refresh();
    this.emit('demolished', { i, type, lvl: before.length - 1, coins });
    return true;
  }
  remember(h) { this.history.push(h); if (this.history.length > 80) this.history.shift(); }
  undo() {
    const h = this.history[this.history.length - 1];
    if (!h) return false;
    if (this.s.coins + h.coins < 0) { this.emit('deny', 'Ya te has gastado esas monedas'); return false; }
    this.history.pop();
    this.s.coins += h.coins;
    if (h.before) this.s.cells[h.i] = h.before; else delete this.s.cells[h.i];
    // Una vía trazada de un tirón se deshace entera
    while (h.stroke && this.history.at(-1)?.stroke === h.stroke) {
      const p = this.history.pop(); this.s.coins += p.coins;
      if (p.before) this.s.cells[p.i] = p.before; else delete this.s.cells[p.i];
    }
    this.refresh();
    this.emit('undone', { i: h.i });
    return true;
  }

  buyUpgrade(id) {
    const u = UPGRADE_BY_ID[id];
    if (!u || this.s.up.includes(id) || u.tier > this.s.tier) return false;
    if (this.s.coins < u.cost) { this.emit('deny', 'Aún no hay monedas suficientes'); return false; }
    this.s.coins -= u.cost; this.s.up.push(id);
    this.refresh(); this.emit('upgraded', u); this.checkProgress();
    return true;
  }
  expand() {
    const c = ringCost(this.s);
    if (this.s.coins < c) { this.emit('deny', 'Aún no hay monedas suficientes'); return false; }
    this.s.coins -= c; this.s.ring++;
    this.refresh(); this.emit('expanded', this.s.ring); this.checkProgress();
    return true;
  }
  collectBottle() {
    const v = bottleValue(this.d);
    this.s.coins += v; this.s.earned += v; this.s.bottles++;
    this.emit('bottle', v); this.checkProgress();
    return v;
  }
  collectOffline(now = Date.now()) {
    const g = offlineGain(this.s, this.d, now);
    this.s.coins += g.coins; this.s.earned += g.coins; this.s.last = now;
    return g;
  }

  activeQuests() { return QUESTS.filter((q) => !this.s.quests.includes(q.id)).slice(0, 3); }
  questReward(q) { return q.reward ?? Math.max(500, this.d.income * q.secs); }
  checkProgress() {
    let again = true;
    while (again) {
      again = false;
      if (canTierUp(this.s, this.d)) {
        this.s.tier++; this.refresh(); this.emit('tier', TIERS[this.s.tier]); again = true;
      }
      for (const q of this.activeQuests()) {
        if (q.get(this.d, this.s) >= q.goal) {
          const r = this.questReward(q);
          this.s.quests.push(q.id); this.s.coins += r; this.s.earned += r;
          this.emit('quest', { q, reward: r }); again = true;
        }
      }
    }
  }

  canSail() { return this.s.tier >= PRESTIGE_TIER && shellsFor(this.s) > 0; }
  sail() {
    if (!this.canSail()) return false;
    const shells = this.s.shells + shellsFor(this.s);
    this.load(newState(newSeed(), { name: this.s.name, shells, voyages: this.s.voyages + 1, bottles: this.s.bottles, play: this.s.play, quests: this.s.quests }));
    this.emit('sailed', shells);
    return true;
  }
}

export { TYPES };
