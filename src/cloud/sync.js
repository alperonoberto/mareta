import { SAVE_VERSION } from '../core/game.js';
import { TYPES, UPGRADE_BY_ID, QUESTS, RING_RADIUS, TIERS, HOUSE_COLORS } from '../core/data.js';

const KEY = 'mareta.save', META = 'mareta.sync';

/* localStorage puede no existir o lanzar (modo privado, iframes): el juego sigue funcionando en memoria. */
export const store = {
  mirror: null, // en las apps, copia cada cambio en el almacenamiento nativo
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { const t = JSON.stringify(v); this.mirror?.(k, t); try { localStorage.setItem(k, t); return true; } catch { return false; } },
  del(k) { this.mirror?.(k, null); try { localStorage.removeItem(k); } catch { /* nada que borrar */ } },
};

/* Valida y normaliza una partida venga de donde venga (navegador, nube o código pegado). */
export function sanitize(s) {
  if (!s || typeof s !== 'object' || s.v !== SAVE_VERSION || !Number.isFinite(s.seed)) return null;
  const num = (v, d = 0, max = 1e300) => (Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : d), int = (v, max) => Math.floor(num(v, 0, max));
  const cells = {};
  for (const [k, f] of Object.entries(s.cells || {})) {
    if (!/^\d{1,4}$/.test(k) || !Array.isArray(f)) continue;
    const fl = f.filter((x) => Array.isArray(x) && Object.hasOwn(TYPES, x[0])).map((x) => [x[0], int(x[1], HOUSE_COLORS.length - 1)]);
    const cut = fl.findIndex(([t]) => TYPES[t].kind !== 'floor'), ok = cut < 0 ? fl : TYPES[fl[cut][0]].kind === 'cap' || cut === 0 ? fl.slice(0, cut + 1) : fl.slice(0, cut);
    if (ok.length) cells[k] = ok.slice(0, 12);
  }
  return {
    v: SAVE_VERSION, seed: int(s.seed, 2 ** 31), name: String(s.name || 'Mareta').slice(0, 22), coins: num(s.coins), earned: num(s.earned), cells,
    up: [...new Set((s.up || []).filter((u) => Object.hasOwn(UPGRADE_BY_ID, u)))], ring: int(s.ring, RING_RADIUS.length - 1), tier: int(s.tier, TIERS.length - 1),
    quests: (s.quests || []).filter((q) => QUESTS.some((x) => x.id === q)), shells: int(s.shells, 1e9), voyages: int(s.voyages, 1e6), bottles: int(s.bottles, 1e9), play: num(s.play), last: num(s.last, Date.now()),
  };
}
export const encode = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(s))));
export function decode(t) { try { return sanitize(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0))))); } catch { return null; } }

export const loadLocal = () => sanitize(store.get(KEY));
export const saveLocal = (s) => store.set(KEY, s);
export const isFresh = (s) => !s || (!Object.keys(s.cells).length && s.earned < 1 && !s.voyages);

/*
  Sincronización con la nube.
  meta = { uid, rev, play }: última versión que este navegador y la nube compartieron.
  - Nube sin partida → se sube la local.
  - La nube no ha cambiado desde entonces → sigue mandando la local.
  - La nube ha cambiado y aquí no se ha jugado → se baja.
  - Han cambiado las dos → decide la persona.
*/
export class CloudSync {
  constructor({ adapter, getState, summary, apply, ask, onStatus }) { Object.assign(this, { adapter, getState, summary, apply, ask, onStatus: onStatus || (() => {}) }); this.user = null; this.busy = null; }
  get meta() { return store.get(META) || {}; }
  set meta(m) { store.set(META, m); }

  login(user) { this.user = user; return this.retry(); }
  /* Compara con la nube; si falla (sin conexión), el siguiente guardado lo vuelve a intentar antes de escribir nada. */
  retry() { this.ready = false; this.base = undefined; this.onStatus('syncing'); return (this.pending ||= this.reconcile().catch((e) => this.fail(e)).finally(() => { this.pending = null; })); }
  /* Al volver al juego: si se ha jugado en otro dispositivo, trae ese pueblo antes de seguir guardando este. */
  async refresh() { if (!this.user || this.pending) return this.pending; await this.busy; return this.retry(); }
  forget() { store.del(META); this.logout(); }
  logout() { this.user = null; this.ready = false; this.onStatus('out'); }

  async reconcile() {
    const uid = this.user.uid, remote = await this.adapter.load(), local = this.getState(), m = this.meta;
    if (this.user?.uid !== uid) return;
    const data = remote && sanitize(typeof remote.data === 'string' ? JSON.parse(remote.data) : remote.data);
    // Partida de una versión más nueva del juego: ni se carga ni se pisa
    if (remote && !data) { const e = new Error('Partida ilegible'); e.code = 'newer'; throw e; }
    if (!data) { this.base = remote?.rev || 0; this.ready = true; if (!isFresh(local)) await this.push(true); else this.onStatus('ok'); return; }
    const known = m.uid === uid, touched = known ? Math.abs(local.play - m.play) > 20 : !isFresh(local);
    this.base = remote.rev;
    if (known && remote.rev === m.rev) { this.ready = true; if (touched) await this.push(true); else this.onStatus('ok'); return; }
    let use = 'remote'; if (touched) use = await this.ask(this.summary(local), this.summary(data));
    if (this.user?.uid !== uid) return;
    this.ready = true;
    if (use === 'remote') { this.apply(data); this.meta = { uid, rev: remote.rev, play: data.play }; this.onStatus('ok'); } else await this.push(true);
  }
  push(force) {
    if (!this.user) return Promise.resolve(); if (!this.ready) return this.pending || this.retry();
    if (this.busy) return this.busy;
    const s = this.getState(), uid = this.user.uid; if (!force && Math.abs(s.play - (this.meta.play || 0)) < 5) return Promise.resolve();
    this.onStatus('syncing'); const info = this.summary(s);
    this.busy = this.adapter.save({ data: JSON.stringify(s), name: s.name, pop: info.pop, tier: s.tier, play: Math.round(s.play) }, this.base)
      .then((rev) => { this.base = rev; this.meta = { uid, rev, play: s.play }; this.onStatus('ok'); })
      .catch((e) => { if (e.code === 'conflict') { this.busy = null; return this.retry(); } this.fail(e); })
      .finally(() => { this.busy = null; });
    return this.busy;
  }
  fail(e) { console.warn('Sincronización:', e); this.onStatus('error', e); }
}
