import { icon } from './icons.js';
import { num, rate, pct, time } from './format.js';
import { TYPES, TYPE_KEYS, TABS, TIERS, TIER_HAPPINESS, UPGRADES, SERVICES, SERVICE_KEYS, HOUSE_COLORS, COLOR_NAMES, PRESTIGE_TIER, SHELL_BONUS } from '../core/data.js';
import { ringCost, shellsFor } from '../core/economy.js';
import { VERSION } from '../update.js';
import { isNative } from '../native.js';
import { patch } from './ionic.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const TOUCH = matchMedia('(pointer: coarse)').matches;
/* Al cerrarse, Ionic devuelve la ventana a su sitio en la página: se quita justo después */
const discard = (o) => o.addEventListener('didDismiss', (e) => { if (e.target === o) setTimeout(() => o.remove(), 50); });
/* En vertical los paneles son hojas de Ionic que se arrastran; con sitio a los lados, un panel fijo */
const narrow = () => innerWidth <= 760;

/* La interfaz solo lee del juego y llama a `act`; no toca el estado por su cuenta. */
export class UI {
  constructor(root, game, act, prefs) {
    Object.assign(this, { root, app: root.closest('ion-app'), game, act, prefs }); this.tab = 'hogar'; this.tool = null; this.color = -1; this.sheet = null; this.thumbs = {}; this.cloud = { status: 'off', user: null }; this.last = {}; this.queue = []; this.seenTabs = new Set(['hogar']);
    root.innerHTML = `
      <div class="hud off">
        <section class="plate tile" aria-label="Tu ciudad">
          <h1><button data-a="rename" title="Cambiar el nombre"><span id="nm"></span>${icon('lapiz')}</button></h1>
          <p class="rank" id="rk"></p>
          <div class="stats"><span title="Vecinos">${icon('vecino')}<span class="n" id="pp"></span></span><span title="Bienestar: servicios que tienen cerca" id="hpw">${icon('corazon')}<span class="n" id="hp"></span></span></div>
          <div class="bar"><i id="tb"></i></div><p class="next" id="nx"></p>
        </section>
        <details class="quests tile" open><summary>Encargos</summary><ul id="qs"></ul></details>
        <div class="purse tile" id="purse">${icon('moneda')}<div><b class="n" id="co"></b><small class="n">+<span id="ra"></span><span class="lg"> por segundo</span><span class="sm">/s</span></small></div></div>
        <nav class="side">
          <button class="round tile" data-sheet="mejoras" title="Mejoras" aria-label="Mejoras">${icon('mejora')}<span class="badge" id="ub" hidden></span></button>
          <button class="round tile" data-sheet="servicios" title="Servicios" aria-label="Servicios">${icon('mapa')}<span class="badge" id="sb" hidden>!</span></button>
          <button class="round tile" data-sheet="ajustes" title="Ajustes y cuenta" aria-label="Ajustes y cuenta">${icon('ajustes')}</button>
          <button class="round tile" data-a="mute" title="Silenciar (M)" aria-label="Silenciar" id="mu"></button>
        </nav>
        <div class="dock">
          <div class="tools"><button class="round tile" data-tool="" title="Explorar (Esc)" aria-label="Explorar">${icon('mano')}</button><button class="round tile" data-tool="demoler" title="Demoler (X)" aria-label="Demoler">${icon('demoler')}</button><button class="round tile" data-a="undo" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" id="un">${icon('deshacer')}</button></div>
          <div class="info tile" id="info" hidden></div>
          <div class="shelf tile"><ion-segment class="tabs" scrollable value="hogar" data-seg="tab" aria-label="Edificios">${TABS.map((t) => `<ion-segment-button value="${t.id}" data-tab="${t.id}"><ion-label>${t.name}<i class="dot" hidden></i></ion-label></ion-segment-button>`).join('')}</ion-segment><div class="cards" id="cards"></div></div>
        </div>
      </div>`;
    // Avisos, hojas y ventanas cuelgan de ion-app, por encima del juego
    this.toasts = el('<div class="toasts" role="status" aria-live="polite"></div>'); this.app.append(this.toasts);
    this.$ = (id) => this.app.querySelector('#' + id); this.hud = root.querySelector('.hud');
    if (innerWidth <= 760 || innerHeight < 700) root.querySelector('.quests').open = false;
    this.app.addEventListener('click', (e) => this.click(e));
    this.app.addEventListener('ionInput', (e) => { const p = e.target.dataset.pref; if (p) { this.prefs[p] = e.detail.value; this.act.prefs(); } });
    this.app.addEventListener('ionChange', (e) => { const g = e.target.dataset.seg, v = e.detail.value; if (!g) return; this.act.sound('tap'); if (g === 'tab') { this.tab = v; this.seenTabs.add(v); this.renderShelf(); } else { this.prefs.cycle = v; this.act.prefs(); this.renderSheet(); } });
    addEventListener('resize', () => { if (this.sheet && this.sheetNarrow !== narrow()) this.openSheet(this.sheet); }); // al girar el teléfono
    this.$('cards').addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { this.$('cards').scrollLeft += e.deltaY; } }, { passive: true });
    addEventListener('keydown', (e) => this.key(e));
    game.on('deny', (m) => { this.toast(m); this.act.sound('deny'); });
  }

  // ---------- Portada ----------
  title(hasSave) {
    const s = this.game.s;
    this.titleEl = el(`<div class="title"><div class="sign tile"><h1>Mareta</h1><p>Un pueblo pequeño sobre el mar</p></div>
      <div class="start"><ion-button class="sun" data-a="start">${hasSave ? `Volver a ${esc(s.name)}` : 'Empezar'}</ion-button><ion-button class="soft" data-a="google" id="tg" hidden>${icon('google')}Entrar con Google</ion-button><ion-button class="soft" data-a="update" id="tu" hidden>Instalar la nueva versión</ion-button><small id="ts"></small></div></div>`);
    this.root.append(this.titleEl); this.renderAccount(); this.renderUpdate();
  }
  leaveTitle() { if (!this.titleEl) return; this.titleEl.classList.add('out'); const t = this.titleEl; this.titleEl = null; setTimeout(() => t.remove(), 750); this.hud.classList.remove('off'); this.renderAll(); }

  // ---------- Eventos ----------
  click(e) {
    const b = e.target.closest('button, ion-button, ion-item.button'); if (!b) return; const d = b.dataset;
    if (!d.type && !d.up) this.act.sound('tap');
    if (d.type) this.pickTool(d.type === this.tool ? null : d.type);
    else if (d.locked) this.toast(`Se desbloquea al llegar a ${d.locked}`);
    else if (d.tool !== undefined) this.pickTool(d.tool || null);
    else if (d.sheet) this.openSheet(this.sheet === d.sheet ? null : d.sheet);
    else if (d.up) this.game.buyUpgrade(d.up);
    else if (d.color) { this.color = +d.color; this.act.tool(this.tool, this.color); this.renderInfo(); }
    else if (d.svc) { this.svc = this.svc === d.svc ? null : d.svc; this.act.showService(this.svc); this.renderSheet(); }
    else if (d.pick) { const r = this.resolve; this.closeModal(); r?.(d.pick); }
    else if (d.a) this[`on_${d.a}`]?.(b);
  }
  on_start() { this.act.start(); }
  on_google() { this.act.signIn(); } on_signout() { this.act.signOut(); }
  on_delaccount() { this.confirm('¿Borrar tu cuenta?', 'Se borran tu cuenta de Mareta y la partida guardada en la nube. El pueblo de este dispositivo se queda como está. Google te pedirá confirmar que eres tú.', 'Conservarla', 'Borrar mi cuenta', () => this.act.deleteAccount(), 'destructive'); }
  /* Botón atrás de Android: cierra lo que haya abierto; devuelve false si no queda nada */
  back() {
    if (this.modalEl) { if (!this.resolve) this.closeModal(); return true; }
    if (this.spotEl) { this.closeSpot(); return true; }
    if (this.sheet) { this.openSheet(null); return true; }
    if (this.tool) { this.pickTool(null); return true; }
    return false;
  }
  on_undo() { this.act.undo(); } on_expand() { this.game.expand(); }
  on_mute() { this.prefs.mute = !this.prefs.mute; this.act.prefs(); this.renderMute(); }
  on_close() { this.openSheet(null); } on_closespot() { this.closeSpot(); } on_ok() { this.closeModal(); }
  on_razespot() { const i = this.spotCell; this.act.demolish(i); if (this.game.s.cells[i]) this.showSpot(i); else this.closeSpot(); }
  on_rename() {
    const save = (v) => { if (v.trim()) { this.game.s.name = v.trim(); this.act.save(); } this.renderAll(); };
    const a = this.alert({ header: 'Nombre del pueblo', inputs: [{ name: 'nombre', value: this.game.s.name, attributes: { maxlength: 22, enterkeyhint: 'done', autocapitalize: 'words', 'aria-label': 'Nombre del pueblo' } }], buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Guardar', handler: (v) => save(v.nombre) }] });
    a?.shown.then(() => { const i = a.querySelector('input'); i.focus(); i.select(); i.onkeydown = (e) => { if (e.key === 'Enter') { save(i.value); this.closeModal(); } }; });
  }
  on_code() { this.modal(`<h2>Copia de la partida</h2><p>Guarda este código donde quieras. Pégalo aquí en otro navegador para seguir jugando.</p><textarea id="cd" aria-label="Código de la partida" spellcheck="false">${this.act.exportCode()}</textarea><div class="btns"><ion-button data-a="copycode">Copiar código</ion-button><ion-button class="soft" data-a="loadcode">Cargar el código pegado</ion-button><ion-button class="soft" data-a="ok">Cerrar</ion-button></div>`); }
  async on_copycode(b) { const t = this.$('cd'); try { await navigator.clipboard.writeText(t.value); b.textContent = 'Código copiado'; } catch { t.select(); this.toast('No se pudo copiar: selecciónalo y cópialo a mano'); } }
  on_loadcode() { if (this.act.importCode(this.$('cd').value)) { this.closeModal(); this.toast('Partida cargada', true); } else this.toast('Ese código no es de una partida de Mareta'); }
  on_tutorial() { this.openSheet(null); this.act.tutorial(); }
  on_reset() { this.confirm('¿Empezar de cero?', 'Perderás este pueblo y todas sus conchas. No se puede deshacer.', 'Conservar mi pueblo', 'Borrar y empezar', () => { this.openSheet(null); this.act.reset(); }, 'destructive'); }
  on_sail() { const n = shellsFor(this.game.s); this.confirm('Zarpar a otra cala', `Dejas este pueblo y empiezas en una cala nueva, con otra forma. Te llevas ${num(n)} ${n === 1 ? 'concha' : 'conchas'}: cada una hace que ganes un ${pct(SHELL_BONUS)} más para siempre.`, 'Quedarme', 'Zarpar', () => { this.openSheet(null); this.game.sail(); }); }

  key(e) {
    if (e.target.matches?.('input, textarea, ion-range') || this.titleEl) return;
    if (this.modalEl) { if (e.key === 'Escape' && !this.resolve) this.closeModal(); return; }
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); this.on_undo(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'escape') { if (this.spotEl) this.closeSpot(); else if (this.sheet) this.openSheet(null); else this.pickTool(null); }
    else if (k === 'x') this.pickTool('demoler'); else if (k === 'm') this.on_mute(); else if (k === 'z') this.on_undo();
    else if (/^[1-9]$/.test(k)) { const t = this.root.querySelectorAll('.card')[+k - 1]; t?.click(); }
  }
  pickTool(t) { this.tool = t; if (t && TYPES[t]) this.tab = TYPES[t].tab; this.closeSpot(); this.act.tool(t, this.color); this.renderShelf(); if (t && narrow()) this.openSheet(null); }

  // ---------- Dibujo ----------
  renderAll() { this.last = {}; this.renderShelf(); this.renderMute(); this.frame(true); this.renderSheet(); }
  set(id, v) { if (this.last[id] !== v) { this.last[id] = v; this.$(id).textContent = v; } }
  /* Refresco ligero, varias veces por segundo */
  frame(full) {
    const { s, d } = this.game; if (this.hud.classList.contains('off') && !full) return;
    this.set('nm', s.name); this.set('co', num(s.coins)); this.set('ra', rate(d.income)); this.set('pp', num(d.pop)); this.set('hp', pct(d.happy)); this.$('hpw').classList.toggle('low', d.happy < TIER_HAPPINESS);
    const nx = TIERS[s.tier + 1]; this.set('rk', TIERS[s.tier].name + (s.shells ? `, con ${num(s.shells)} ${s.shells === 1 ? 'concha' : 'conchas'}` : ''));
    const p = nx ? Math.min(1, d.pop / nx.pop) : 1; if (this.last.p !== p) { this.last.p = p; this.$('tb').style.width = p * 100 + '%'; }
    this.set('nx', !nx ? 'Has llegado a lo más alto' : p >= 1 ? `Sube el bienestar al ${pct(TIER_HAPPINESS)} para ser ${nx.name}` : `${nx.name} con ${num(nx.pop)} vecinos`);
    const qs = this.game.activeQuests(), qk = qs.map((q) => q.id + Math.min(q.goal, q.get(d, s))).join() + (full ? Math.random() : '');
    if (this.last.q !== qk) { this.last.q = qk; this.$('qs').innerHTML = qs.map((q) => `<li><span>${q.text}</span><span class="rw n">${icon('moneda')}${num(this.game.questReward(q))}</span>${q.goal > 1 ? `<small class="n">${num(Math.min(q.goal, q.get(d, s)))} de ${num(q.goal)}${q.pct ? ' %' : ''}</small>` : ''}</li>`).join('') || '<li>Todos cumplidos. La cala es tuya.</li>'; }
    const av = UPGRADES.filter((u) => !s.up.includes(u.id) && u.tier <= s.tier && u.cost <= s.coins).length; if (this.last.u !== av) { this.last.u = av; const b = this.$('ub'); b.hidden = !av; b.textContent = av; if (this.sheet === 'mejoras') this.renderSheet(); }
    const miss = d.homes.length > 0 && d.needs.some((k) => d.svcPop[k] < d.pop * 0.6); this.$('sb').hidden = !miss; this.$('un').disabled = !this.game.history.length;
    // Precios
    for (const c of this.cardEls || []) { const poor = s.coins < c.cost; if (c.poor !== poor) { c.poor = poor; c.el.classList.toggle('poor', poor); } }
    if (this.waitEl) { const c = this.game.cost(this.tool), w = c > s.coins ? (d.income > 0 ? `Podrás pagarla en ${time((c - s.coins) / d.income)}` : 'Aún no hay monedas') : ''; if (this.waitEl.textContent !== w) this.waitEl.textContent = w; }
    if (this.sheet === 'servicios' && (this.svcT = (this.svcT || 0) + 1) % 8 === 0) this.renderSheet();
  }
  renderMute() { this.$('mu').innerHTML = icon(this.prefs.mute ? 'mudo' : 'sonido'); }
  renderShelf() {
    const { s, d } = this.game; this.root.querySelector('.tabs').value = this.tab; this.root.querySelectorAll('.tabs [data-tab]').forEach((b) => { const on = b.dataset.tab === this.tab; b.querySelector('.dot').hidden = on || this.seenTabs.has(b.dataset.tab) || !TYPE_KEYS.some((t) => TYPES[t].tab === b.dataset.tab && TYPES[t].tier <= s.tier); });
    const box = this.$('cards'), sc = this.shelfTab === this.tab ? box.scrollLeft : 0; this.shelfTab = this.tab; box.innerHTML = ''; this.cardEls = [];
    for (const t of TYPE_KEYS) {
      const T = TYPES[t]; if (T.tab !== this.tab) continue;
      if (T.tier > s.tier) { box.append(el(`<button class="card lock" data-locked="${TIERS[T.tier].name}"><img alt="" src="${this.thumbs[t] || ''}"><span class="nm">${T.name}</span><span class="pr">${TIERS[T.tier].name}</span></button>`)); continue; }
      const full = T.max && d.count[t] >= T.max, cost = this.game.cost(t), img = T.colors && this.color >= 0 ? this.thumbs[t + this.color] : this.thumbs[t];
      const c = el(`<button class="card" data-type="${t}" aria-pressed="${this.tool === t}"><img alt="" src="${img || ''}"><span class="ct n">${d.count[t] || ''}</span><span class="nm">${T.name}</span><span class="pr n">${full ? 'Completo' : icon('moneda') + num(cost)}</span></button>`); box.append(c); if (!full) this.cardEls.push({ el: c, cost });
    }
    if (this.tab === 'hogar' && ringCost(s) < Infinity) { const c = el(`<button class="card" data-a="expand" title="Aleja las boyas para construir más lejos"><span class="big">${icon('boya')}</span><span class="nm">Ampliar bahía</span><span class="pr n">${icon('moneda')}${num(ringCost(s))}</span></button>`); box.append(c); this.cardEls.push({ el: c, cost: ringCost(s) }); }
    box.scrollLeft = sc; this.root.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', (b.dataset.tool || null) === this.tool)); this.renderInfo();
  }
  renderInfo() {
    const i = this.$('info'), T = TYPES[this.tool]; this.waitEl = null; i.hidden = !this.tool; if (!this.tool) return;
    if (!T) { i.innerHTML = '<b>Demoler</b><span class="ds">Quita la planta de arriba y recupera la mitad de lo que cuesta.</span>'; return; }
    i.innerHTML = `<b>${T.name}</b><span class="ds">${T.desc}${T.road ? ' <b class="tip">Arrastra para trazarla.</b>' : ''}</span>${T.colors ? `<span class="swatches"><button class="sw auto" data-color="-1" title="Color al azar" aria-label="Color al azar" aria-pressed="${this.color < 0}"></button>${HOUSE_COLORS.map((c, k) => `<button class="sw" style="background:${c}" data-color="${k}" title="${COLOR_NAMES[k]}" aria-label="${COLOR_NAMES[k]}" aria-pressed="${this.color === k}"></button>`).join('')}</span>` : ''}<span class="muted n" id="wt"></span>`;
    this.waitEl = this.$('wt');
  }

  openSheet(n) {
    if (this.sheet === 'servicios' && n !== 'servicios' && this.svc) { this.svc = null; this.act.showService(null); }
    this.sheet = n; this.closeSpot(); const old = this.sheetEl, keep = n && old && this.sheetNarrow === narrow();
    if (!keep) { this.sheetEl = null; if (old?.shown) old.shown.then(() => old.dismiss()); else old?.remove(); if (n) this.sheetEl = narrow() ? this.sheetModal() : this.sheetPanel(); }
    this.root.querySelectorAll('[data-sheet]').forEach((b) => b.classList.toggle('on', b.dataset.sheet === n)); this.renderSheet(true);
  }
  sheetPanel() { this.sheetNarrow = false; const p = el(`<aside class="sheet tile"><header><h2></h2><button class="x" data-a="close" aria-label="Cerrar">${icon('cerrar')}</button></header><div class="body"></div></aside>`); this.sheetBox = p; this.hud.append(p); return p; }
  /* Hoja que se arrastra: a media altura no tapa el pueblo ni bloquea la cámara; hacia abajo, se cierra */
  sheetModal() {
    this.sheetNarrow = true; const m = document.createElement('ion-modal'); this.sheetBox = el(`<div><ion-header><ion-toolbar><ion-title></ion-title><ion-buttons slot="end"><ion-button data-a="close" aria-label="Cerrar">${icon('cerrar')}</ion-button></ion-buttons></ion-toolbar></ion-header><ion-content><div class="body"></div></ion-content></div>`);
    Object.assign(m, { component: this.sheetBox, breakpoints: [0, 0.55, 0.92], initialBreakpoint: 0.55, backdropBreakpoint: 0.55, expandToScroll: false, focusTrap: false, handleBehavior: 'cycle' }); m.className = 'hoja';
    m.addEventListener('willDismiss', (e) => { if (e.target === m && this.sheetEl === m) { this.sheetEl = null; this.openSheet(null); } }); discard(m);
    this.app.append(m); m.shown = m.present(); return m;
  }
  renderSheet(top) {
    if (!this.sheetEl) return; const { s, d } = this.game, body = this.sheetBox.querySelector('.body'), h = this.sheetBox.querySelector('h2, ion-title'); let html = '';
    if (this.sheet === 'mejoras') {
      h.textContent = 'Mejoras'; const own = UPGRADES.filter((u) => s.up.includes(u.id)), list = UPGRADES.filter((u) => !s.up.includes(u.id) && u.tier <= s.tier).sort((a, b) => a.cost - b.cost), nx = UPGRADES.filter((u) => u.tier === s.tier + 1);
      html = (list.length && `<ion-list lines="full">${list.map((u) => `<ion-item><ion-label><h3>${u.name}</h3><p>${u.desc}</p></ion-label><ion-button slot="end" class="sun n ${u.cost > s.coins ? 'poor' : ''}" data-up="${u.id}">${icon('moneda')}${num(u.cost)}</ion-button></ion-item>`).join('')}</ion-list>`) || `<p class="muted">${s.tier ? 'Has comprado todas las mejoras disponibles.' : `Las mejoras llegan cuando seas ${TIERS[1].name}.`}</p>`;
      if (s.tier && nx.length) html += `<p class="done">Al llegar a ${TIERS[s.tier + 1].name} habrá ${nx.length} más.</p>`;
      if (own.length) html += `<div class="sec"><h3>Compradas</h3><p class="muted">${own.map((u) => u.name).join(', ')}.</p></div>`;
      if (s.tier >= PRESTIGE_TIER - 1 || s.shells) { const n = shellsFor(s), ok = this.game.canSail(); html += `<div class="sec"><h3>Zarpar a otra cala</h3><p>Empieza un pueblo nuevo y llévate conchas. Cada una suma un ${pct(SHELL_BONUS)} de ganancias para siempre.${s.shells ? ` Tienes ${num(s.shells)}.` : ''}</p><div class="btns"><ion-button ${ok ? 'data-a="sail"' : 'disabled'}>${icon('concha')}${ok ? `Zarpar con ${num(n)} ${n === 1 ? 'concha' : 'conchas'} más` : s.tier < PRESTIGE_TIER ? `Disponible en ${TIERS[PRESTIGE_TIER].name}` : 'Aún no hay conchas'}</ion-button></div></div>`; }
    } else if (this.sheet === 'servicios') {
      h.textContent = 'Servicios'; html = `<p class="muted" style="margin-bottom:8px">Los vecinos pagan más con cada servicio que tienen cerca. Toca uno para ver a quién le falta.</p><ion-list lines="none">` + SERVICE_KEYS.map((k) => { const S = SERVICES[k], t = TYPE_KEYS.find((x) => TYPES[x].svc === k), lock = TYPES[t].tier > s.tier, need = d.needs.includes(k), c = d.pop ? d.svcPop[k] / d.pop : 0; return `<ion-item button detail="false" class="button svc ${need && c < 0.6 ? 'miss' : ''} ${this.svc === k ? 'on' : ''}" ${lock ? 'disabled' : `data-svc="${k}"`}><span slot="start" class="ic">${icon(lock ? 'candado' : S.icon)}</span><ion-label><h3>${S.name}<small class="n">${lock ? `En ${TIERS[TYPES[t].tier].name}` : c < 1 && need ? `${pct(c)}, lo necesitan` : pct(c)}</small></h3><ion-progress-bar value="${c.toFixed(3)}" aria-label="${S.name}"></ion-progress-bar></ion-label></ion-item>`; }).join('') + '</ion-list>';
    } else {
      h.textContent = 'Ajustes'; const P = this.prefs; html = `<ion-list lines="none">${[['music', 'Música'], ['sfx', 'Sonidos']].map(([k, n]) => `<ion-item><ion-range label="${n}" label-placement="start" min="0" max="1" step="0.05" value="${P[k]}" data-pref="${k}"></ion-range></ion-item>`).join('')}</ion-list>
      <div class="row"><span>Luz</span><ion-segment data-seg="cycle" value="${P.cycle}" aria-label="Luz">${[['auto', 'Ciclo'], ['dia', 'Día'], ['tarde', 'Tarde'], ['noche', 'Noche']].map(([k, n]) => `<ion-segment-button value="${k}"><ion-label>${n}</ion-label></ion-segment-button>`).join('')}</ion-segment></div>
      <div class="sec" id="acc"></div>
      <div class="sec"><h3>Esta partida</h3><p class="muted n">${time(s.play)} jugados, ${num(s.earned)} monedas ganadas${s.voyages ? `, ${s.voyages} ${s.voyages === 1 ? 'travesía' : 'travesías'}` : ''}.</p><div class="btns"><ion-button class="soft" data-a="code">Copia con código</ion-button><ion-button class="red" data-a="reset">Empezar de cero</ion-button></div></div>
      ${isNative ? '<div class="sec" id="ver"></div>' : ''}
      <div class="sec"><h3>Cómo se maneja</h3><div class="btns" style="margin:0 0 11px"><ion-button class="soft" data-a="tutorial">Repetir el tutorial</ion-button></div><p class="muted">${TOUCH ? 'Arrastra para moverte, pellizca para acercarte y desliza dos dedos para girar. Con una vía elegida, un dedo la dibuja y dos mueven la vista.' : 'Arrastra o usa WASD para moverte, rueda o pellizco para acercarte, botón derecho o dos dedos para girar. Con una vía elegida, arrastrar la dibuja: muévete con WASD, el botón central o dos dedos. Teclas: 1 a 9 eligen edificio, X demuele, Z deshace, M silencia y Esc suelta.'}</p></div>`;
    }
    patch(body, html); if (top) { if (this.sheetNarrow) this.sheetBox.querySelector('ion-content').scrollToTop?.(); else body.scrollTop = 0; } if (this.sheet === 'ajustes') { this.renderAccount(); this.renderUpdate(); }
  }
  /* Actualizaciones de la app: aviso en la portada y detalle en Ajustes */
  setUpdate(s) { this.update = s; if (s === 'lista' && !this.titleEl) this.toast('Hay una versión nueva: se instalará al volver a abrir el juego', true); this.renderUpdate(); }
  renderUpdate() {
    const t = this.$('tu'), v = this.$('ver'); if (t) t.hidden = this.update !== 'lista'; if (!v) return;
    const TXT = { buscando: 'Buscando versiones nuevas…', 'al-dia': 'Tienes la última versión.', descargando: 'Descargando la versión nueva…', lista: 'La versión nueva ya está descargada. Se instala al volver a abrir el juego.', reinstalar: 'Hay una versión nueva que hay que instalar a mano. Descárgala del mismo sitio que esta.', 'sin-conexion': 'No se ha podido buscar versiones nuevas. Se reintentará solo.' };
    patch(v, `<h3>Versión</h3><p class="muted">Mareta ${VERSION}. ${TXT[this.update] || 'Se actualiza sola.'}</p>${this.update === 'lista' ? '<div class="btns"><ion-button class="sun" data-a="update">Instalar ahora</ion-button></div>' : ''}`);
  }
  on_update() { this.act.updateNow(); }
  setCloud(c) { Object.assign(this.cloud, c); this.renderAccount(); }
  renderAccount() {
    const { status, user, configured, error, authMsg } = this.cloud, g = this.$('tg'), t = this.$('ts');
    if (g) { g.hidden = !configured || !!user; t.textContent = !user && authMsg ? authMsg : user ? `Sesión de ${user.name || user.email}` : configured ? 'Con tu cuenta, tu pueblo te sigue a cualquier dispositivo' : 'Tu pueblo se guarda solo en este dispositivo'; }
    const a = this.$('acc'); if (!a) return; let html;
    if (!configured) html = `<h3>Guardado</h3><p class="muted">La partida se guarda sola en este dispositivo.</p>`;
    else if (!user) html = `<h3>Guardado</h3><p class="muted">${esc(authMsg || 'Entra con Google para seguir tu pueblo desde cualquier dispositivo.')}</p><div class="btns"><ion-button class="soft" data-a="google">${icon('google')}Entrar con Google</ion-button></div>`;
    else html = `<h3>Guardado en tu cuenta</h3><div class="who"><span class="av">${esc((user.name || user.email || '?')[0].toUpperCase())}</span><span><b>${esc(user.name || user.email)}</b><br><span class="muted">${{ syncing: 'Guardando…', ok: `Guardado${this.cloud.savedAt ? ' a las ' + new Date(this.cloud.savedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : ''}. Se guarda solo cada minuto y al salir.`, error: error || 'No se pudo guardar. Se reintentará solo.' }[status] || ''}</span></span></div><div class="btns"><ion-button class="soft" data-a="signout">Cerrar sesión</ion-button><ion-button class="red" data-a="delaccount">Borrar cuenta</ion-button></div>`;
    patch(a, html);
  }

  // ---------- Ficha, avisos y ventanas ----------
  showSpot(i) {
    const { s, d, grid } = this.game, f = s.cells[i]; this.closeSpot(); if (!f) return; this.spotCell = i; const c = grid.cells[i], h = d.homes.find((x) => x.i === i), n = {}; for (const [t] of f) n[t] = (n[t] || 0) + 1;
    const shop = d.shops.filter((x) => x.i === i), top = f[f.length - 1][0];
    this.spotEl = el(`<section class="spot tile"><button class="x" data-a="closespot" aria-label="Cerrar">${icon('cerrar')}</button><h2>${f.length > 1 ? `Edificio de ${f.length} plantas` : TYPES[top].name}</h2>
      <ul style="margin-top:7px">${f.length > 1 ? Object.entries(n).map(([t, k]) => `<li><span>${TYPES[t].name}</span><span class="n">${k}</span></li>`).join('') : ''}${h ? `<li><span>Vecinos</span><b class="n">${h.n}</b></li>` : ''}${shop.filter((x) => x.near !== undefined).map((x) => `<li><span>Clientes cerca</span><b class="n">${x.near} de ${TYPES[x.t].customers}</b></li>`).join('')}${shop.filter((x) => x.sea !== undefined).map((x) => `<li><span>Lados al mar</span><b class="n">${x.sea}</b></li>`).join('')}${shop.filter((x) => x.jewels !== undefined).map((x) => `<li><span>Joyas que atraen turistas</span><b class="n">${x.jewels}</b></li>`).join('')}${h || shop.length || TYPES[top].svc ? `<li><span>Conectado</span><b>${this.link(i, !!h)}</b></li>` : ''}${d.per[i] ? `<li><span>Gana</span><b class="n">${rate(d.per[i])} por segundo</b></li>` : ''}</ul>
      ${!h && !d.per[i] ? `<p style="font-size:14px" class="muted">${TYPES[top].desc}</p>` : ''}${h ? `<div class="chips">${SERVICE_KEYS.map((k) => `<span class="${h.has[k] ? '' : d.needs.includes(k) ? 'no' : 'off'}" title="${SERVICES[k].name}: ${h.has[k] ? 'sí' : 'no llega'}">${icon(SERVICES[k].icon)}</span>`).join('')}</div>${d.needs.some((k) => !h.has[k]) ? `<p style="font-size:13px" class="muted">${SERVICES[d.needs.find((k) => !h.has[k])].hint} cerca.</p>` : ''}` : ''}
      <button class="btn red" data-a="razespot">Demoler ${f.length > 1 ? 'una planta' : ''}, +${num(this.game.refund(i))}</button></section>`);
    this.hud.append(this.spotEl); const p = this.act.screen(c.x, 1.4, c.z), r = this.spotEl.getBoundingClientRect(), o = this.root.getBoundingClientRect(); p.x -= o.left; p.y -= o.top; this.spotEl.style.left = Math.max(12, Math.min(innerWidth - r.width - 84, p.x + 46)) + 'px'; this.spotEl.style.top = Math.max(Math.min(98, innerHeight - r.height - 12), Math.min(innerHeight - r.height - 190, p.y - r.height / 2)) + 'px';
  }
  /* Mejor vía que toca la parcela y lo que aporta */
  link(i, home) {
    const net = this.game.d.net, vs = this.game.grid.cells[i].n.map((j) => net.roads.get(j)).filter(Boolean); if (!vs.length) return 'Sin vía';
    const v = net.link(i, home), T = vs.sort((a, b) => b.link - a.link)[0]; return v ? `${vs.find((x) => x.link === v)?.name || T.name}, +${pct(v)}` : `${T.name}, con ruido`;
  }
  closeSpot() { this.spotEl?.remove(); this.spotEl = null; }
  toast(m, good) { if (!m) return; const b = this.toasts; if (b.lastElementChild?.textContent === m && !b.lastElementChild.classList.contains('out')) return; const t = el(`<div class="toast ${good ? 'good' : ''}"></div>`); t.textContent = m; b.append(t); if (b.children.length > 3) b.firstElementChild.remove(); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 2600); }
  fly(x, y, text) { const f = el(`<span class="fly n">${icon('moneda')}</span>`); const o = this.root.getBoundingClientRect(); f.append(text); f.style.left = x - o.left + 'px'; f.style.top = y - o.top + 'px'; this.root.append(f); setTimeout(() => f.remove(), 1100); }
  hit() { const p = this.$('purse'); p.classList.remove('hit'); void p.offsetWidth; p.classList.add('hit'); }
  /* Ventanas y avisos de Ionic, de uno en uno: si ya hay algo abierto, el siguiente espera su turno */
  present(make, resolve) {
    if (this.modalEl) { this.queue.push([make, resolve]); return null; }
    const o = this.modalEl = make(); this.resolve = resolve; o.addEventListener('willDismiss', (e) => { if (e.target === o) this.release(o); }); discard(o);
    this.app.append(o); o.shown = o.present(); return o;
  }
  release(o) { if (this.modalEl !== o) return; this.modalEl = null; this.resolve = null; const n = this.queue.shift(); if (n) this.present(...n); }
  closeModal() { const o = this.modalEl; if (!o) return; this.release(o); o.shown.then(() => o.dismiss()); }
  modal(html, resolve) { return this.present(() => Object.assign(document.createElement('ion-modal'), { className: 'dialogo', component: el(`<div class="modal">${html}</div>`), backdropDismiss: !resolve }), resolve); } // con `resolve` hay que elegir
  alert(options) { return this.present(() => Object.assign(document.createElement('ion-alert'), options)); }
  confirm(header, message, no, yes, handler, role) { this.alert({ header, message, buttons: [{ text: no, role: 'cancel' }, { text: yes, role, handler: () => { handler(); } }] }); }
  tierUp(t) {
    const k = TIERS.indexOf(t), nw = TYPE_KEYS.filter((x) => TYPES[x].tier === k), need = t.needs.filter((x) => !TIERS[k - 1].needs.includes(x));
    this.modal(`<h2>${esc(this.game.s.name)} ya es ${t.name}</h2><p>Toda la ciudad gana un 25 % más.</p>${nw.length ? `<div class="news">${nw.map((x) => `<div><img alt="" src="${this.thumbs[x]}">${TYPES[x].name}</div>`).join('')}</div>` : ''}${need.length ? `<p class="ask">Ahora los vecinos también esperan <b>${need.map((x) => SERVICES[x].name.toLowerCase()).join(', ')}</b>. ${need.map((x) => SERVICES[x].hint).join('. ')}.</p>` : ''}<div class="btns"><ion-button class="sun" data-a="ok">Seguir construyendo</ion-button></div>`);
  }
  offline(g) { this.modal(`<h2>Qué bien que hayas vuelto</h2><p>En ${time(g.secs)}, ${esc(this.game.s.name)} ha reunido:</p><div class="gains n">${icon('moneda')}${num(g.coins)}</div><div class="btns"><ion-button class="sun" data-a="ok">Guardar en la caja</ion-button></div>`); }
  askConflict(a, b) { const side = (t, x, k) => `<button data-pick="${k}"><b>${t}</b>${esc(x.name)}, ${TIERS[x.tier].name}<br>${num(x.pop)} vecinos<br>${time(x.play)} jugados</button>`; return new Promise((r) => this.modal(`<h2>Hay dos pueblos guardados</h2><p>Elige con cuál sigues. El otro se perderá.</p><div class="versus">${side('Este dispositivo', a, 'local')}${side('Tu cuenta', b, 'remote')}</div>`, r)); }
}
