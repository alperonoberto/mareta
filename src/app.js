import { Game, newState } from './core/game.js';
import { derive, canPlace, isRoad, roadPath } from './core/economy.js';
import { createGrid } from './core/grid.js';
import { demoTown } from './core/demo.js';
import { TYPES } from './core/data.js';
import { World } from './render/world.js';
import { AudioEngine } from './audio/audio.js';
import { UI } from './ui/ui.js';
import { setupIonic } from './ui/ionic.js';
import { Tutorial } from './ui/tutorial.js';
import { num } from './ui/format.js';
import { CloudSync, store, loadLocal, saveLocal, isFresh, encode, decode } from './cloud/sync.js';
import { configured, createFirebase } from './cloud/firebase.js';
import { isNative, ready, haptic, onNative } from './native.js';
import { BUILD, watch, resumed, updateNow } from './update.js';

setupIonic();
const $canvas = document.getElementById('mar');
const saved = loadLocal(), fresh = isFresh(saved);
let mine = fresh ? newState() : saved;                 // partida de la persona
const game = new Game(fresh ? demoTown() : saved);      // en la portada, si no hay partida, se ve la ciudad de muestra
let playing = false;

const prefs = { music: 0.7, sfx: 0.8, mute: false, cycle: 'auto', ...store.get('mareta.prefs') };
const audio = new AudioEngine();
const world = new World($canvas, game);
const applyPrefs = () => { audio.setMusic(prefs.mute ? 0 : prefs.music); audio.setSfx(prefs.mute ? 0 : prefs.sfx); world.setCycle(prefs.cycle); store.set('mareta.prefs', prefs); };

// ---------- Guardado ----------
const persist = () => { if (playing) saveLocal(game.s); };
const loadState = (s) => { mine = s; if (playing) { game.load(s); welcome(); persist(); } else { if (!isFresh(s)) game.load(s); saveLocal(s); ui.titleEl?.remove(); ui.title(!isFresh(s)); } };
const summary = (s) => ({ name: s.name, tier: s.tier, play: s.play, pop: derive(s, s.seed === game.grid.seed ? game.grid : createGrid(s.seed)).pop });
let fb = null, sync = null;
async function setupCloud() {
  ui.setCloud({ configured: configured() }); if (!configured()) return;
  try {
    fb = await createFirebase();
    sync = new CloudSync({ adapter: fb, getState: () => (playing ? game.s : mine), summary, apply: loadState, ask: (a, b) => ui.askConflict(a, b), onStatus: (status, e) => ui.setCloud({ status, ...(status === 'ok' && { savedAt: Date.now() }), error: { unavailable: 'Sin conexión. Se reintentará solo.', newer: 'Tu partida es de una versión más nueva. Actualiza el juego.' }[e?.code] || null }) });
    fb.onUser((user) => { ui.setCloud({ user }); if (user) sync.login(user); else sync.logout(); });
  } catch (e) { console.warn(e); ui.setCloud({ configured: false }); }
}
const OFF = 'El acceso con Google no está activado en el proyecto de Firebase';
const AUTH_MSG = {
  'auth/operation-not-allowed': OFF, 'auth/configuration-not-found': OFF, 'auth/admin-restricted-operation': OFF,
  'auth/popup-blocked': 'El navegador ha bloqueado la ventana de Google. Permítela y prueba otra vez',
  'auth/unauthorized-domain': 'Este dominio no está autorizado en Firebase',
  'auth/network-request-failed': 'No hay conexión con Google. Un bloqueador de anuncios también puede causarlo',
  'auth/internal-error': 'No se pudo cargar Google. Desactiva el bloqueador de anuncios en esta página y prueba otra vez',
  'auth/web-storage-unsupported': 'El navegador bloquea las cookies que necesita Google para entrar',
};
AUTH_MSG['auth/user-mismatch'] = 'Has elegido otra cuenta. Usa la misma con la que entraste';
const authError = (e) => {
  const code = e.code || '', text = `${code} ${e.message || ''}`;
  // Antes que «cancelado»: Google da estos errores cuando no reconoce el paquete o la huella SHA-1 de la app
  if (/\[16\]|reauth failed|28444|28404|OAuth is not configured|Developer console|\b10:/i.test(text)) return `Google no reconoce esta app: revisa su registro en Firebase (${/\[16\]|reauth/i.test(text) ? '16' : '28444'})`;
  if (/closed-by-user|cancell?ed|cancell?ed by user/i.test(text)) return 'No se ha terminado de entrar con Google';
  return `${AUTH_MSG[code] || 'No se pudo entrar con Google'} (${code || String(e.message).slice(0, 90)})`;
};
async function deleteAccount() {
  ui.setCloud({ status: 'syncing' });
  const user = ui.cloud.user;
  try {
    await fb.reauth(); sync.forget();         // deja de guardar antes de borrar
    await fb.deleteAccount(); ui.toast('Cuenta borrada. Tu pueblo sigue en este dispositivo', true);
  } catch (e) { console.warn('Borrar cuenta:', e); ui.setCloud({ status: 'ok' }); ui.toast(authError(e)); if (user && !sync.user) sync.login(user); }
}
function signIn() {
  ui.setCloud({ authMsg: 'Abriendo Google…' });
  fb.signIn().then(() => ui.setCloud({ authMsg: null })).catch((e) => {
    console.warn('Acceso con Google:', e);
    ui.setCloud({ authMsg: authError(e) });
  });
}

const ui = new UI(document.getElementById('ui'), game, {
  start, sound: (n) => audio[n]?.(), prefs: applyPrefs, save: persist,
  tool: (t, c) => { world.setTool(t, c); $canvas.classList.toggle('build', !!t); world.setPainting(!!TYPES[t]?.road); },
  undo: () => game.undo(), demolish: (i) => game.demolish(i), showService: (k) => { world.showSvc = k; world.syncMarks(); }, screen: (x, y, z) => world.screen(x, y, z),
  exportCode: () => encode(game.s), importCode: (t) => { const s = decode(t); if (!s) return false; loadState(s); return true; },
  reset: () => { game.load(newState()); ui.renderAll(); persist(); sync?.push(true); },
  tutorial: () => tutorial.start(), signIn, deleteAccount, updateNow: () => { persist(); updateNow(); },
  signOut: async () => { persist(); await sync?.push(true); await fb?.signOut(); }, 
}, prefs);
Object.assign(ui.thumbs, world.thumbnails());

function welcome() { const away = game.collectOffline(); if (away.secs > 300 && away.coins > 1) ui.offline(away); ui.renderAll(); }
function start() {
  audio.start(); applyPrefs(); playing = true;
  if (game.s !== mine) game.load(mine);
  world.titleView = false; world.resize(); ui.leaveTitle(); welcome(); intro.on = true; intro.t = 0; $canvas.focus({ preventScroll: true });
  if (isFresh(game.s) && !prefs.tutorial) tutorial.start();
  else if (isFresh(game.s)) { ui.pickTool('casa'); ui.toast('Toca el agua para construir tu primera casa', true); }
}

const tutorial = new Tutorial({ ui, game, world, sound: (n) => audio[n]?.(), onEnd: () => { prefs.tutorial = true; applyPrefs(); if (isFresh(game.s)) ui.pickTool('casa'); } });

// ---------- Reacciones ----------
let citySoon = false; const soon = () => { citySoon = true; };
// ---------- Guardado automático en la cuenta ----------
const CLOUD_EVERY = 60, CLOUD_SOON = 10; // segundos: siempre cada minuto, y a los pocos segundos de un cambio en la ciudad
let cloudIn = CLOUD_EVERY, hiddenAt = 0;
const saveSoon = () => { cloudIn = Math.min(cloudIn, CLOUD_SOON); };
for (const ev of ['built', 'demolished', 'undone', 'upgraded', 'expanded', 'tier', 'quest']) game.on(ev, saveSoon);
const leaving = () => { hiddenAt = Date.now(); persist(); if (playing) { cloudIn = CLOUD_EVERY; sync?.push(true); } };
const returning = () => { if (hiddenAt && Date.now() - hiddenAt > 30e3) sync?.refresh(); hiddenAt = 0; };
addEventListener('online', () => sync?.push());
game.on('load', () => { world.rebuildGrid(); world.hideHover(); world.life.bottle.visible = false; });
game.on('built', (e) => { haptic(); soon(); world.pop(e.i, e.lvl, TYPES[e.type].kind === 'ground'); audio.build(e.lvl, e.mode === 'new'); const c = game.grid.cells[e.i], p = world.screen(c.x, 1 + e.lvl * 0.8, c.z); if (!e.stroke || strokes !== e.stroke || e.i % 3 === 0) ui.fly(p.x, p.y - 18, '−' + num(e.cost)); ui.renderShelf(); });
game.on('demolished', (e) => { soon(); world.puff(e.i, e.lvl); audio.demolish(); const c = game.grid.cells[e.i], p = world.screen(c.x, 1 + e.lvl * 0.8, c.z); ui.fly(p.x, p.y, '+' + num(e.coins)); ui.renderShelf(); });
game.on('undone', (e) => { soon(); world.puff(e.i, 0); audio.tap(); ui.renderShelf(); });
game.on('upgraded', (u) => { audio.fanfare(); ui.toast(`${u.name}: ${u.desc[0].toLowerCase() + u.desc.slice(1)}`, true); ui.hit(); ui.renderAll(); });
game.on('expanded', () => { audio.fanfare(); world.syncLines(); ui.toast('Las boyas se alejan: hay más sitio para construir', true); ui.renderShelf(); });
game.on('quest', ({ q, reward }) => { audio.coin(4); ui.hit(); ui.toast(`Encargo cumplido: ${q.text[0].toLowerCase() + q.text.slice(1)}. +${num(reward)}`, true); });
game.on('tier', (t) => { haptic('success'); audio.fanfare(); world.confetti(); ui.tierUp(t); ui.renderShelf(); persist(); });
game.on('bottle', (v) => { audio.coin(5); ui.hit(); world.sparkle(world.life.bottle.position); const b = world.life.bottle.position, p = world.screen(b.x, 0.6, b.z); ui.fly(p.x, p.y, '+' + num(v)); world.life.bottle.visible = false; bottleIn = 55 + Math.random() * 50; });
game.on('sailed', (n) => { audio.fanfare(); world.confetti(); ui.renderAll(); ui.toast(`Cala nueva. Llevas ${num(n)} ${n === 1 ? 'concha' : 'conchas'} contigo`, true); persist(); sync?.push(true); });

// ---------- Puntero: tocar construye, arrastrar mueve la cámara ----------
let down = null; const fingers = new Set();
$canvas.addEventListener('pointerdown', (e) => { fingers.add(e.pointerId); world.fly = null; if (fingers.size > 1) endStroke(); down = fingers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), b: e.button, moved: false } : null; intro.on = false; });
addEventListener('pointerup', (e) => { endStroke(); fingers.delete(e.pointerId); $canvas.classList.remove('drag'); });
const endStroke = () => { if (stroke) { stroke = null; world.syncLines(); if (!matchMedia('(hover:hover)').matches) world.hideHover(); } };
addEventListener('pointercancel', (e) => { endStroke(); fingers.delete(e.pointerId); down = null; });
let hoverAt = null, mouse = null;

// ---------- Trazar vías: con una vía elegida, arrastrar dibuja en vez de mover ----------
let stroke = null, strokes = 0;
function paint(x, y) {
  const s = stroke, n = Math.max(1, Math.ceil(Math.hypot(x - s.x, y - s.y) / 8)), x0 = s.x, y0 = s.y; s.x = x; s.y = y;
  for (let k = 1; k <= n && !s.broke; k++) {
    const { cell } = world.pick(x0 + (x - x0) * k / n, y0 + (y - y0) * k / n);
    if (cell === undefined || cell < 0 || cell === s.last) continue; s.last = cell;
    const ok = (i) => canPlace(game.s, game.grid, game.d, i, ui.tool).ok;
    if (!ok(cell) && !isRoad(game.s, cell)) continue; // salta casas y lo que no se puede
    const path = s.prev >= 0 ? roadPath(game.s, game.grid, game.d, s.prev, cell, ui.tool) : [cell];
    for (const i of path.length ? path : [cell]) if (ok(i) && !game.place(i, ui.tool, -1, s.id)) { s.broke = true; break; }
    s.prev = cell; world.syncCity();
  }
}

// ---------- WASD: mover la cámara mientras se mantienen pulsadas ----------
const MOVE = { w: [0, 1], a: [-1, 0], s: [0, -1], d: [1, 0] }, held = new Set();
addEventListener('keydown', (e) => {
  const k = e.key?.toLowerCase();
  if (!MOVE[k] || e.ctrlKey || e.metaKey || e.altKey || !playing || ui.modalEl || e.target.matches?.('textarea, input:not([type=range])')) return;
  held.add(k);
});
addEventListener('keyup', (e) => { held.delete(e.key?.toLowerCase()); });
addEventListener('blur', () => held.clear());
function moveCamera(dt) {
  if (ui.modalEl) held.clear();
  let x = 0, y = 0; for (const k of held) { x += MOVE[k][0]; y += MOVE[k][1]; }
  if (world.glide(x, y, dt) && mouse) hoverAt = mouse; // la parcela bajo el ratón cambia al moverse
}
$canvas.addEventListener('pointermove', (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > (e.pointerType === 'touch' ? 11 : 6)) { if (!down.moved && down.b === 0 && playing && TYPES[ui.tool]?.road && !e.shiftKey) { stroke = { id: ++strokes, x: down.x, y: down.y, last: -1, prev: -1 }; try { $canvas.setPointerCapture(e.pointerId); } catch { /* ya se ha soltado */ } const p = world.pick(down.x, down.y); if (p.cell >= 0) paint(down.x, down.y); } down.moved = true; if (!stroke) $canvas.classList.add('drag'); }
  if (stroke && down) { paint(e.clientX, e.clientY); hoverAt = [e.clientX, e.clientY]; }
  if (e.pointerType !== 'touch' && !e.buttons) hoverAt = mouse = [e.clientX, e.clientY]; });
$canvas.addEventListener('pointerleave', () => { hoverAt = mouse = null; world.hideHover(); });
$canvas.addEventListener('contextmenu', (e) => e.preventDefault());
$canvas.addEventListener('pointerup', (e) => {
  const d = down; down = null; if (!playing || !d || d.moved || performance.now() - d.t > 700 || e.button !== d.b) return;
  const r = world.pick(e.clientX, e.clientY); if (r.bottle) { game.collectBottle(); return; } if (r.cell < 0) { ui.closeSpot(); return; }
  if (d.b === 2 || ui.tool === 'demoler') { if (game.s.cells[r.cell]) game.demolish(r.cell); }
  else if (ui.tool) game.place(r.cell, ui.tool, ui.color);
  else if (game.s.cells[r.cell]) { audio.tap(); ui.showSpot(r.cell); tutorial.event('spot'); } else ui.closeSpot();
});

// ---------- Bucle ----------
const intro = { on: false, t: 0 }; let last = performance.now(), uiT = 0, tutoT = 0, saveT = 0, bottleIn = 40;
function frame(now) {
  requestAnimationFrame(frame); if (world.locked) return;
  const real = (now - last) / 1000; last = now; step(Math.min(real, 0.1), real); world.render();
}
function step(dt, real = dt) {
  if (playing) {
    if (real > 5) { const g = game.collectOffline(); if (g.secs > 300 && g.coins > 1) ui.offline(g); } else game.tick(real);
    if (!world.life.bottle.visible && (bottleIn -= dt) < 0) { world.spawnBottle(); bottleIn = 30; }
    tutoT += dt; if ((uiT += dt) > 0.12) { uiT = 0; ui.frame(); tutorial.tick(tutoT); tutoT = 0; audio.layers = Math.min(4, 1 + game.s.tier); audio.night = world.night || 0; }
    if ((saveT += dt) > 8) { saveT = 0; persist(); } if ((cloudIn -= Math.min(real, 5)) < 0) { cloudIn = CLOUD_EVERY; sync?.push(); }
  }
  if (citySoon) { citySoon = false; world.syncCity(); world.syncLines(); world.refreshHover(); if (ui.spotEl && !game.s.cells[ui.spotCell]) ui.closeSpot(); }
  if (playing) moveCamera(dt);
  if (hoverAt && playing) { const h = hoverAt; hoverAt = null; const r = world.pick(...h); $canvas.style.cursor = r.bottle ? 'pointer' : ''; world.setHover(r.bottle ? -1 : r.cell); }
  if (!playing) { const a = 0.05 * dt, p = world.camera.position, x = p.x; p.x = x * Math.cos(a) - p.z * Math.sin(a); p.z = x * Math.sin(a) + p.z * Math.cos(a); }
  else if (intro.on && (intro.t += dt) < 2.4) { const p = world.camera.position, T = world.controls.target, want = isFresh(game.s) || game.s.ring < 1 ? 19 : 26, d = p.distanceTo(T), k = 1 + (want / d - 1) * Math.min(1, dt * 1.8); p.sub(T).multiplyScalar(k).add(T); }
  world.update(dt);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) leaving(); else returning(); });
addEventListener('pagehide', persist); addEventListener('resize', () => world.resize());
world.controls.listenToKeyEvents($canvas);

ui.title(!fresh); applyPrefs(); setupCloud();
world.titleView = true; world.camera.position.multiplyScalar(fresh ? 1.12 : 0.85 + game.s.ring * 0.13); world.resize();
if (import.meta.env.DEV) window.mareta = { tutorial, game, world, ui, audio, step, get sync() { return sync; } };
requestAnimationFrame(frame);

if (isNative) {
  let left = 0;
  onNative({
    back: () => ui.back(),
    pause: () => { audio.ctx?.suspend(); left = Date.now(); },
    resume: () => { audio.ctx?.resume(); resumed(left ? Date.now() - left : 0); },
    night: () => world.night > 0.6,
  });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    ready(); watch((s) => ui.setUpdate(s));
    const before = store.get('mareta.build'); if (before && before < BUILD) ui.toast('Mareta se ha actualizado', true); store.set('mareta.build', BUILD);
  })); // quita la pantalla de carga cuando ya se ve el mar
}
