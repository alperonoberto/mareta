import { icon } from './icons.js';
import { num, rate, pct, time } from './format.js';
import { TYPES, TYPE_KEYS, TABS, TIERS, TIER_HAPPINESS, UPGRADES, SERVICES, SERVICE_KEYS, HOUSE_COLORS, COLOR_NAMES, PRESTIGE_TIER, SHELL_BONUS } from '../core/data.js';
import { ringCost, shellsFor } from '../core/economy.js';
import { VERSION } from '../update.js';
import { isNative } from '../native.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

/* La interfaz solo lee del juego y llama a `act`; no toca el estado por su cuenta. */
export class UI {
  constructor(root, game, act, prefs) {
    Object.assign(this, { root, game, act, prefs }); this.tab = 'hogar'; this.tool = null; this.color = -1; this.sheet = null; this.thumbs = {}; this.cloud = { status: 'off', user: null }; this.last = {}; this.queue = []; this.seenTabs = new Set(['hogar']);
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
          <div class="shelf tile"><div class="tabs" role="tablist">${TABS.map((t) => `<button role="tab" data-tab="${t.id}">${t.name}<i class="dot" hidden></i></button>`).join('')}</div><div class="cards" id="cards"></div></div>
        </div>
      </div>
      <div class="toasts" role="status" aria-live="polite"></div>`;
    this.$ = (id) => root.querySelector('#' + id); this.hud = root.querySelector('.hud');
    if (innerWidth <= 760 || innerHeight < 700) root.querySelector('.quests').open = false;
    root.addEventListener('click', (e) => this.click(e));
    root.addEventListener('input', (e) => { const p = e.target.dataset.pref; if (p) { this.prefs[p] = +e.target.value; this.act.prefs(); } });
    this.$('cards').addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { this.$('cards').scrollLeft += e.deltaY; } }, { passive: true });
    addEventListener('keydown', (e) => this.key(e));
    game.on('deny', (m) => { this.toast(m); this.act.sound('deny'); });
  }

  // ---------- Portada ----------
  title(hasSave) {
    const s = this.game.s;
    this.titleEl = el(`<div class="title"><div class="sign tile"><h1>Mareta</h1><p>Un pueblo pequeño sobre el mar</p></div>
      <div class="start"><button class="btn sun" data-a="start">${hasSave ? `Volver a ${esc(s.name)}` : 'Empezar'}</button><button class="btn" data-a="google" id="tg" hidden></button><button class="btn soft" data-a="update" id="tu" hidden>Instalar la nueva versión</button><small id="ts"></small></div></div>`);
    this.root.append(this.titleEl); this.renderAccount(); this.renderUpdate();
  }
  leaveTitle() { if (!this.titleEl) return; this.titleEl.classList.add('out'); const t = this.titleEl; this.titleEl = null; setTimeout(() => t.remove(), 750); this.hud.classList.remove('off'); this.renderAll(); }

  // ---------- Eventos ----------
  click(e) {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (!d.type && !d.up) this.act.sound('tap');
    if (d.type) this.pickTool(d.type === this.tool ? null : d.type);
    else if (d.locked) this.toast(`Se desbloquea al llegar a ${d.locked}`);
    else if (d.tool !== undefined) this.pickTool(d.tool || null);
    else if (d.tab) { this.tab = d.tab; this.seenTabs.add(d.tab); this.renderShelf(); }
    else if (d.sheet) this.openSheet(this.sheet === d.sheet ? null : d.sheet);
    else if (d.up) this.game.buyUpgrade(d.up);
    else if (d.color) { this.color = +d.color; this.act.tool(this.tool, this.color); this.renderInfo(); }
    else if (d.svc) { this.svc = this.svc === d.svc ? null : d.svc; this.act.showService(this.svc); this.renderSheet(); }
    else if (d.cycle) { this.prefs.cycle = d.cycle; this.act.prefs(); this.renderSheet(); }
    else if (d.pick) { const r = this.resolve; this.closeModal(); r?.(d.pick); }
    else if (d.a) this[`on_${d.a}`]?.(b);
  }
  on_start() { this.act.start(); }
  on_google() { this.act.signIn(); } on_signout() { this.act.signOut(); }
  on_delaccount() { this.modal('<h2>¿Borrar tu cuenta?</h2><p>Se borran tu cuenta de Mareta y la partida guardada en la nube. El pueblo de este dispositivo se queda como está. Google te pedirá confirmar que eres tú.</p><div class="btns"><button class="btn red" data-a="dodelaccount">Borrar mi cuenta</button><button class="btn" data-a="ok">Conservarla</button></div>'); }
  on_dodelaccount() { this.closeModal(); this.act.deleteAccount(); }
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
  on_rename() { this.modal(`<h2>Nombre del pueblo</h2><p><input class="txt" id="rn" maxlength="22" aria-label="Nombre del pueblo" value="${esc(this.game.s.name)}"></p><div class="btns"><button class="btn" data-a="saverename">Guardar nombre</button></div>`); const i = this.$('rn'); i.focus(); i.select(); i.onkeydown = (e) => { if (e.key === 'Enter') this.on_saverename(); }; }
  on_saverename() { const v = this.$('rn').value.trim(); if (v) { this.game.s.name = v; this.act.save(); } this.closeModal(); this.renderAll(); }
  on_code() { this.modal(`<h2>Copia de la partida</h2><p>Guarda este código donde quieras. Pégalo aquí en otro navegador para seguir jugando.</p><textarea id="cd" aria-label="Código de la partida" spellcheck="false">${this.act.exportCode()}</textarea><div class="btns"><button class="btn" data-a="copycode">Copiar código</button><button class="btn soft" data-a="loadcode">Cargar el código pegado</button><button class="btn soft" data-a="ok">Cerrar</button></div>`); this.$('cd').select(); }
  async on_copycode(b) { const t = this.$('cd'); try { await navigator.clipboard.writeText(t.value); b.textContent = 'Código copiado'; } catch { t.select(); this.toast('No se pudo copiar: selecciónalo y cópialo a mano'); } }
  on_loadcode() { if (this.act.importCode(this.$('cd').value)) { this.closeModal(); this.toast('Partida cargada', true); } else this.toast('Ese código no es de una partida de Mareta'); }
  on_tutorial() { this.openSheet(null); this.act.tutorial(); }
  on_reset() { this.modal('<h2>¿Empezar de cero?</h2><p>Perderás este pueblo y todas sus conchas. No se puede deshacer.</p><div class="btns"><button class="btn red" data-a="doreset">Borrar y empezar</button><button class="btn" data-a="ok">Conservar mi pueblo</button></div>'); }
  on_doreset() { this.closeModal(); this.openSheet(null); this.act.reset(); }
  on_sail() { const n = shellsFor(this.game.s); this.modal(`<h2>Zarpar a otra cala</h2><p>Dejas este pueblo y empiezas en una cala nueva, con otra forma. Te llevas <b>${num(n)} ${n === 1 ? 'concha' : 'conchas'}</b>: cada una hace que ganes un ${pct(SHELL_BONUS)} más para siempre.</p><div class="btns"><button class="btn sun" data-a="dosail">Zarpar</button><button class="btn soft" data-a="ok">Quedarme</button></div>`); }
  on_dosail() { this.closeModal(); this.openSheet(null); this.game.sail(); }

  key(e) {
    if (e.target.matches?.('input,textarea') || this.titleEl) return;
    if (this.modalEl) { if (e.key === 'Escape' && !this.resolve) this.closeModal(); return; }
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); this.on_undo(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'escape') { if (this.spotEl) this.closeSpot(); else if (this.sheet) this.openSheet(null); else this.pickTool(null); }
    else if (k === 'x') this.pickTool('demoler'); else if (k === 'm') this.on_mute(); else if (k === 'z') this.on_undo();
    else if (/^[1-9]$/.test(k)) { const t = this.root.querySelectorAll('.card')[+k - 1]; t?.click(); }
  }
  pickTool(t) { this.tool = t; if (t && TYPES[t]) this.tab = TYPES[t].tab; this.closeSpot(); this.act.tool(t, this.color); this.renderShelf(); if (t && innerWidth <= 760) this.openSheet(null); }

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
    const { s, d } = this.game; this.root.querySelectorAll('.tabs button').forEach((b) => { const on = b.dataset.tab === this.tab; b.setAttribute('aria-selected', on); b.querySelector('.dot').hidden = on || this.seenTabs.has(b.dataset.tab) || !TYPE_KEYS.some((t) => TYPES[t].tab === b.dataset.tab && TYPES[t].tier <= s.tier); });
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

  openSheet(n) { if (this.sheet === 'servicios' && n !== 'servicios' && this.svc) { this.svc = null; this.act.showService(null); } this.sheet = n; this.closeSpot(); this.sheetEl?.remove(); this.sheetEl = null; if (n) { this.sheetEl = el(`<aside class="sheet tile"><header><h2></h2><button class="x" data-a="close" aria-label="Cerrar">${icon('cerrar')}</button></header><div class="body"></div></aside>`); this.hud.append(this.sheetEl); } this.root.querySelectorAll('[data-sheet]').forEach((b) => b.classList.toggle('on', b.dataset.sheet === n)); this.renderSheet(); }
  renderSheet() {
    if (!this.sheetEl) return; const { s, d } = this.game, body = this.sheetEl.querySelector('.body'), h = this.sheetEl.querySelector('h2'); let html = '';
    if (this.sheet === 'mejoras') {
      h.textContent = 'Mejoras'; const own = UPGRADES.filter((u) => s.up.includes(u.id)), list = UPGRADES.filter((u) => !s.up.includes(u.id) && u.tier <= s.tier).sort((a, b) => a.cost - b.cost), nx = UPGRADES.filter((u) => u.tier === s.tier + 1);
      html = list.map((u) => `<div class="up"><b>${u.name}</b><small>${u.desc}</small><button class="btn sun n" data-up="${u.id}" aria-disabled="${u.cost > s.coins}">${icon('moneda')}${num(u.cost)}</button></div>`).join('') || `<p class="muted">${s.tier ? 'Has comprado todas las mejoras disponibles.' : `Las mejoras llegan cuando seas ${TIERS[1].name}.`}</p>`;
      if (s.tier && nx.length) html += `<p class="done">Al llegar a ${TIERS[s.tier + 1].name} habrá ${nx.length} más.</p>`;
      if (own.length) html += `<div class="sec"><h3>Compradas</h3><p class="muted">${own.map((u) => u.name).join(', ')}.</p></div>`;
      if (s.tier >= PRESTIGE_TIER - 1 || s.shells) { const n = shellsFor(s), ok = this.game.canSail(); html += `<div class="sec"><h3>Zarpar a otra cala</h3><p>Empieza un pueblo nuevo y llévate conchas. Cada una suma un ${pct(SHELL_BONUS)} de ganancias para siempre.${s.shells ? ` Tienes ${num(s.shells)}.` : ''}</p><div class="btns"><button class="btn" ${ok ? 'data-a="sail"' : 'aria-disabled="true"'}>${icon('concha')}${ok ? `Zarpar con ${num(n)} ${n === 1 ? 'concha' : 'conchas'} más` : s.tier < PRESTIGE_TIER ? `Disponible en ${TIERS[PRESTIGE_TIER].name}` : 'Aún no hay conchas'}</button></div></div>`; }
    } else if (this.sheet === 'servicios') {
      h.textContent = 'Servicios'; html = `<p class="muted" style="margin-bottom:8px">Los vecinos pagan más con cada servicio que tienen cerca. Toca uno para ver a quién le falta.</p>` + SERVICE_KEYS.map((k) => { const S = SERVICES[k], t = TYPE_KEYS.find((x) => TYPES[x].svc === k), lock = TYPES[t].tier > s.tier, need = d.needs.includes(k), c = d.pop ? d.svcPop[k] / d.pop : 0; return `<button class="svc ${need && c < 0.6 ? 'miss' : ''}" ${lock ? 'disabled style="opacity:.5"' : `data-svc="${k}"`} aria-pressed="${this.svc === k}"><span class="ic">${icon(lock ? 'candado' : S.icon)}</span><b>${S.name}</b><small class="n">${lock ? `En ${TIERS[TYPES[t].tier].name}` : c < 1 && need ? `${pct(c)}, lo necesitan` : pct(c)}</small><span class="bar"><i style="width:${c * 100}%"></i></span></button>`; }).join('');
    } else {
      h.textContent = 'Ajustes'; const P = this.prefs; html = `<div class="row"><label for="pm">Música</label><input id="pm" type="range" min="0" max="1" step="0.05" value="${P.music}" data-pref="music"></div><div class="row"><label for="px">Sonidos</label><input id="px" type="range" min="0" max="1" step="0.05" value="${P.sfx}" data-pref="sfx"></div>
      <div class="row"><span>Luz</span><span class="seg">${[['auto', 'Ciclo'], ['dia', 'Día'], ['tarde', 'Tarde'], ['noche', 'Noche']].map(([k, n]) => `<button data-cycle="${k}" aria-pressed="${P.cycle === k}">${n}</button>`).join('')}</span></div>
      <div class="sec" id="acc"></div>
      <div class="sec"><h3>Esta partida</h3><p class="muted n">${time(s.play)} jugados, ${num(s.earned)} monedas ganadas${s.voyages ? `, ${s.voyages} ${s.voyages === 1 ? 'travesía' : 'travesías'}` : ''}.</p><div class="btns"><button class="btn soft" data-a="code">Copia con código</button><button class="btn red" data-a="reset">Empezar de cero</button></div></div>
      ${isNative ? '<div class="sec" id="ver"></div>' : ''}
      <div class="sec"><h3>Cómo se maneja</h3><div class="btns" style="margin:0 0 11px"><button class="btn soft" data-a="tutorial">Repetir el tutorial</button></div><p class="muted">Arrastra o usa WASD para moverte, rueda o pellizco para acercarte, botón derecho o dos dedos para girar. Con una vía elegida, arrastrar la dibuja: muévete con WASD, el botón central o dos dedos. Teclas: 1 a 9 eligen edificio, X demuele, Z deshace, M silencia y Esc suelta.</p></div>`;
    }
    if (body.innerHTML !== html) { const y = body.scrollTop; body.innerHTML = html; body.scrollTop = y; } if (this.sheet === 'ajustes') { this.renderAccount(); this.renderUpdate(); }
  }
  /* Actualizaciones de la app: aviso en la portada y detalle en Ajustes */
  setUpdate(s) { this.update = s; if (s === 'lista' && !this.titleEl) this.toast('Hay una versión nueva: se instalará al volver a abrir el juego', true); this.renderUpdate(); }
  renderUpdate() {
    const t = this.root.querySelector('#tu'), v = this.root.querySelector('#ver'); if (t) t.hidden = this.update !== 'lista'; if (!v) return;
    const TXT = { buscando: 'Buscando versiones nuevas…', 'al-dia': 'Tienes la última versión.', descargando: 'Descargando la versión nueva…', lista: 'La versión nueva ya está descargada. Se instala al volver a abrir el juego.', reinstalar: 'Hay una versión nueva que hay que instalar a mano. Descárgala del mismo sitio que esta.', 'sin-conexion': 'No se ha podido buscar versiones nuevas. Se reintentará solo.' };
    v.innerHTML = `<h3>Versión</h3><p class="muted">Mareta ${VERSION}. ${TXT[this.update] || 'Se actualiza sola.'}</p>${this.update === 'lista' ? '<div class="btns"><button class="btn sun" data-a="update">Instalar ahora</button></div>' : ''}`;
  }
  on_update() { this.act.updateNow(); }
  setCloud(c) { Object.assign(this.cloud, c); this.renderAccount(); }
  renderAccount() {
    const { status, user, configured, error, authMsg } = this.cloud, g = this.root.querySelector('#tg'), t = this.root.querySelector('#ts');
    if (g) { g.hidden = !configured || !!user; g.className = 'btn soft'; g.innerHTML = icon('google') + 'Entrar con Google'; t.textContent = !user && authMsg ? authMsg : user ? `Sesión de ${user.name || user.email}` : configured ? 'Con tu cuenta, tu pueblo te sigue a cualquier dispositivo' : 'Tu pueblo se guarda solo en este dispositivo'; }
    const a = this.root.querySelector('#acc'); if (!a) return;
    if (!configured) a.innerHTML = `<h3>Guardado</h3><p class="muted">La partida se guarda sola en este dispositivo.</p>`;
    else if (!user) a.innerHTML = `<h3>Guardado</h3><p class="muted">${esc(authMsg || 'Entra con Google para seguir tu pueblo desde cualquier dispositivo.')}</p><div class="btns"><button class="btn soft" data-a="google">${icon('google')}Entrar con Google</button></div>`;
    else a.innerHTML = `<h3>Guardado en tu cuenta</h3><div class="who"><span class="av">${esc((user.name || user.email || '?')[0].toUpperCase())}</span><span><b>${esc(user.name || user.email)}</b><br><span class="muted">${{ syncing: 'Guardando…', ok: `Guardado${this.cloud.savedAt ? ' a las ' + new Date(this.cloud.savedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : ''}. Se guarda solo cada minuto y al salir.`, error: error || 'No se pudo guardar. Se reintentará solo.' }[status] || ''}</span></span></div><div class="btns"><button class="btn soft" data-a="signout">Cerrar sesión</button><button class="btn red" data-a="delaccount">Borrar cuenta</button></div>`;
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
  toast(m, good) { if (!m) return; const b = this.root.querySelector('.toasts'); if (b.lastElementChild?.textContent === m && !b.lastElementChild.classList.contains('out')) return; const t = el(`<div class="toast ${good ? 'good' : ''}"></div>`); t.textContent = m; b.append(t); if (b.children.length > 3) b.firstElementChild.remove(); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 2600); }
  fly(x, y, text) { const f = el(`<span class="fly n">${icon('moneda')}</span>`); const o = this.root.getBoundingClientRect(); f.append(text); f.style.left = x - o.left + 'px'; f.style.top = y - o.top + 'px'; this.root.append(f); setTimeout(() => f.remove(), 1100); }
  hit() { const p = this.$('purse'); p.classList.remove('hit'); void p.offsetWidth; p.classList.add('hit'); }
  modal(html, resolve) { if (this.modalEl) { this.queue.push([html, resolve]); return; } this.resolve = resolve; this.modalEl = el(`<div class="veil"><div class="modal tile" role="dialog" aria-modal="true">${html}</div></div>`); this.root.append(this.modalEl); this.modalEl.querySelector('.btn, .versus button')?.focus({ preventScroll: true }); }
  closeModal() { this.modalEl?.remove(); this.modalEl = null; this.resolve = null; const n = this.queue.shift(); if (n) this.modal(...n); }
  tierUp(t) {
    const k = TIERS.indexOf(t), nw = TYPE_KEYS.filter((x) => TYPES[x].tier === k), need = t.needs.filter((x) => !TIERS[k - 1].needs.includes(x));
    this.modal(`<h2>${esc(this.game.s.name)} ya es ${t.name}</h2><p>Toda la ciudad gana un 25 % más.</p>${nw.length ? `<div class="news">${nw.map((x) => `<div><img alt="" src="${this.thumbs[x]}">${TYPES[x].name}</div>`).join('')}</div>` : ''}${need.length ? `<p class="ask">Ahora los vecinos también esperan <b>${need.map((x) => SERVICES[x].name.toLowerCase()).join(', ')}</b>. ${need.map((x) => SERVICES[x].hint).join('. ')}.</p>` : ''}<div class="btns"><button class="btn sun" data-a="ok">Seguir construyendo</button></div>`);
  }
  offline(g) { this.modal(`<h2>Qué bien que hayas vuelto</h2><p>En ${time(g.secs)}, ${esc(this.game.s.name)} ha reunido:</p><div class="gains n">${icon('moneda')}${num(g.coins)}</div><div class="btns"><button class="btn sun" data-a="ok">Guardar en la caja</button></div>`); }
  askConflict(a, b) { const side = (t, x, k) => `<button data-pick="${k}"><b>${t}</b>${esc(x.name)}, ${TIERS[x.tier].name}<br>${num(x.pop)} vecinos<br>${time(x.play)} jugados</button>`; return new Promise((r) => this.modal(`<h2>Hay dos pueblos guardados</h2><p>Elige con cuál sigues. El otro se perderá.</p><div class="versus">${side('Este dispositivo', a, 'local')}${side('Tu cuenta', b, 'remote')}</div>`, r)); }
}
