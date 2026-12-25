import { icon } from './icons.js';

/*
  Tutorial interactivo. Cada paso explica una sola cosa, la dibuja sobre el juego y espera a que la persona la haga.
  No simula nada: mira la cámara y los eventos reales, así que lo aprendido funciona igual fuera del tutorial.
*/
const TOUCH = [
  { id: 'mover', title: 'Muévete por la cala', text: 'Arrastra con un dedo sobre el mar.', hand: 'uno' },
  { id: 'zoom', title: 'Acércate y aléjate', text: 'Pellizca con dos dedos: sepáralos para acercarte, júntalos para alejarte.', hand: 'pellizco' },
  { id: 'girar', title: 'Gira la vista', text: 'Desliza dos dedos juntos hacia un lado. Hacia arriba o abajo cambias la inclinación.', hand: 'dos' },
];
const MOUSE = [
  { id: 'mover', title: 'Muévete por la cala', text: 'Arrastra con el botón izquierdo o usa las teclas WASD.', hand: 'uno' },
  { id: 'zoom', title: 'Acércate y aléjate', text: 'Gira la rueda del ratón.', hand: 'rueda' },
  { id: 'girar', title: 'Gira la vista', text: 'Arrastra con el botón derecho.', hand: 'uno' },
];
const GAME = [
  { id: 'casa', title: 'Tu primera casa' },
  { id: 'planta', title: 'Hazla crecer' },
  { id: 'ficha', title: 'Conoce tus edificios' },
  { id: 'monedas', title: 'Las monedas llegan solas', text: 'Tus vecinos pagan alquiler cada segundo, también cuando cierras el juego. Con más vecinos y servicios cerca, pagan más.', ring: '#purse', next: 'Entendido' },
  { id: 'encargos', title: 'Sigue los encargos', text: 'Te dicen qué hacer ahora y te dan monedas al cumplirlos. Cuando no sepas por dónde seguir, míralos.', ring: '.quests', next: 'Entendido' },
  { id: 'fin', title: 'La cala es tuya', next: 'A construir' },
];
/* Cuánto hay que moverse para dar un gesto por aprendido */
export const GOALS = { mover: 1.8, zoom: 0.25, girar: 0.4 };

/* Avance de un gesto de cámara, de 0 a 1. Función pura, para poder probarla. */
export function progress(id, was, now) {
  if (id === 'mover') return Math.min(1, now.moved / GOALS.mover);
  if (id === 'zoom') return Math.min(1, Math.abs(Math.log(now.dist / was.dist)) / GOALS.zoom);
  let a = now.az - was.az; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  return Math.min(1, Math.max(a, Math.abs(now.pol - was.pol) * 1.6) / GOALS.girar);
}

const HANDS = {
  uno: '<i class="dot-f a"></i>', dos: '<i class="dot-f a"></i><i class="dot-f b"></i>', pellizco: '<i class="dot-f a"></i><i class="dot-f b"></i>',
  rueda: '<svg viewBox="0 0 40 60"><rect x="3" y="3" width="34" height="54" rx="17"/><path class="w" d="M20 14v9"/></svg>', toque: '<i class="dot-f a"></i>',
};

export class Tutorial {
  constructor({ ui, game, world, sound, onEnd }) {
    Object.assign(this, { ui, game, world, sound, onEnd }); this.on = false;
    game.on('built', (e) => this.event('built', e)); game.on('load', () => this.stop());
  }
  start() {
    this.stop(); this.touch = matchMedia('(pointer: coarse)').matches; this.steps = [...(this.touch ? TOUCH : MOUSE), ...GAME];
    this.on = true; this.cell = -1; this.ui.openSheet(null); this.ui.closeSpot(); this.ui.pickTool(null);
    const root = this.root = document.createElement('div'); root.className = 'tuto';
    root.innerHTML = `<div class="ring" hidden></div><div class="hand" hidden></div>
      <section class="coach tile" role="dialog" aria-label="Tutorial"><header><span class="steps" aria-hidden="true">${this.steps.map(() => '<i></i>').join('')}</span><button data-t="skip">Saltar tutorial</button></header>
      <h2></h2><p aria-live="polite"></p><div class="bar"><i></i></div><button class="btn sun" data-t="next"></button><button class="later" data-t="next">Pasar al siguiente</button></section>`;
    root.addEventListener('click', (e) => { const t = e.target.closest('[data-t]')?.dataset.t; if (t) { this.sound('tap'); if (t === 'skip') this.finish(); else this.advance(); } });
    this.ui.root.append(root); this.ui.root.classList.add('con-tuto'); this.$ = (q) => root.querySelector(q); this.go(0);
  }
  stop() { if (!this.on) return; this.on = false; clearTimeout(this.timer); this.ui.root.classList.remove('con-tuto'); this.root.remove(); }
  finish() { this.stop(); this.onEnd(); }
  get step() { return this.steps[this.i]; }
  camera() { const c = this.world.controls, t = c.target; return { x: t.x, z: t.z, dist: this.world.camera.position.distanceTo(t), az: c.getAzimuthalAngle(), pol: c.getPolarAngle(), moved: this.moved }; }

  go(i) {
    if (i >= this.steps.length) return this.finish();
    this.ui.closeSpot(); this.i = i; this.won = false; this.moved = 0; this.was = this.last = this.camera(); this.since = 0; const s = this.step;
    this.root.querySelectorAll('.steps i').forEach((d, k) => { d.className = k < i ? 'ok' : k === i ? 'now' : ''; });
    this.$('.coach').classList.remove('won'); this.$('.coach').classList.toggle('gesto', s.id in GOALS); this.$('h2').textContent = s.title; this.$('.bar').hidden = !(s.id in GOALS); this.$('.bar i').style.width = 0;
    const next = this.$('.btn'); next.hidden = !s.next; next.textContent = s.next || ''; this.$('.later').hidden = true;
    if (s.id === 'encargos') this.quests(true); if (s.id === 'fin') this.quests(false);
    if (s.id === 'casa') this.cell = this.freeCell(); this.hand = null; this.lost = 0; this.tick(0); if (['casa', 'planta', 'ficha'].includes(s.id)) this.frame();
  }
  advance() { clearTimeout(this.timer); this.go(this.i + 1); }
  win() { // celebra un momento antes de seguir
    if (this.won) return; this.won = true; this.sound('coin'); this.$('.coach').classList.add('won'); this.$('p').innerHTML = `${icon('tick')} ¡Eso es!`; this.$('.bar i').style.width = '100%'; this.$('.later').hidden = true;
    if (this.step.id === 'ficha') { this.$('p').textContent = 'Esta es su ficha. Ábrela siempre que quieras saber qué le falta a un edificio.'; const b = this.$('.btn'); b.hidden = false; b.textContent = 'Seguir'; return; } // deja leerla con calma
    this.timer = setTimeout(() => this.on && this.advance(), 1100);
  }
  quests(open) { const q = this.ui.root.querySelector('.quests'); if (open) this.wasOpen = q.open; q.open = open || this.wasOpen; }

  /* Encuadra la parcela señalada en el hueco que queda por encima de la tarjeta */
  frame() {
    if (this.cell < 0) return; const c = this.game.grid.cells[this.cell], H = innerHeight, top = this.above, short = H < 720, sea = !this.game.s.cells[this.cell], y = sea ? (H <= 520 ? top / 2 : Math.min(H * 0.33, (150 + top) / 2)) : Math.min(H * 0.55, top - (short ? 24 : 60)); // una casa necesita sitio por encima
    this.world.focus(c.x, c.z, y / H); this.lost = 0;
  }

  /* Parcela libre más cercana al centro: donde se propone la primera casa */
  freeCell() {
    const { s, grid } = this.game, free = grid.cells.filter((c) => !s.cells[c.i] && c.d < 9 && this.canBuild(c.i)).sort((a, b) => a.d - b.d);
    return free[0]?.i ?? -1;
  }
  canBuild(i) { return this.world.allowed(i, 'casa'); }
  event(name, e) {
    if (!this.on || this.won) return; const id = this.step.id;
    if (name === 'built' && e.type === 'casa' && id === 'casa') { this.cell = e.i; this.win(); }
    else if (name === 'built' && id === 'planta' && e.lvl > 0) { this.cell = e.i; this.win(); }
    else if (name === 'spot' && id === 'ficha') this.win();
  }

  /* Qué decir y qué señalar en los pasos de construir: depende de lo que ya se haya hecho */
  guide() {
    const { ui, game } = this, id = this.step.id, tap = this.touch ? 'toca' : 'haz clic en', short = game.s.coins < game.cost('casa');
    if (id === 'casa' || id === 'planta') {
      if (ui.tool !== 'casa') return ui.tab !== 'hogar' ? { text: 'Abre la pestaña Hogar.', ring: '[data-tab=hogar]' } : { text: 'Elige Casa en la estantería.', ring: '[data-type=casa]' };
      if (short) return { text: 'Espera un poco: tus vecinos están reuniendo las monedas que faltan.', ring: '#purse' };
      if (id === 'casa') return { text: `Ahora ${tap} el mar, en el sitio señalado o donde prefieras.`, cell: true };
      if (this.cell < 0 || !this.world.allowed(this.cell, 'casa')) return { text: `${this.touch ? 'Toca' : 'Haz clic en'} una casa para subirle otra planta.` };
      return { text: `${this.touch ? 'Toca' : 'Haz clic en'} la casa para subirle una planta: caben más vecinos.`, cell: true };
    }
    if (id === 'ficha') return ui.tool ? { text: 'Elige la lupa para dejar de construir y poder explorar.', ring: '.tools [data-tool=""]' } : { text: `Ahora ${tap} la casa: verás quién vive en ella, cuánto gana y qué servicios le faltan.`, cell: true };
    if (id === 'fin') return { text: `Pronto podrás trazar caminos${this.touch ? ': con uno elegido, un dedo dibuja y dos mueven la vista' : ' arrastrando el ratón'}. Si quieres repetir el tutorial, está en Ajustes.` };
    return this.step;
  }

  tick(dt) {
    if (!this.on) return; const s = this.step, now = this.camera(); this.since += dt;
    const still = Math.abs(now.az - this.last.az) + Math.abs(now.dist - this.last.dist) + Math.hypot(now.x - this.last.x, now.z - this.last.z) < 0.01; this.moved += Math.hypot(now.x - this.last.x, now.z - this.last.z); this.last = now; now.moved = this.moved;
    const g = this.guide(), quiet = !!this.ui.modalEl || !!this.ui.sheet; this.root.hidden = quiet; if (quiet) return;
    if (!this.won) {
      if (this.text !== g.text || !this.$('p').textContent) { this.text = g.text; this.$('p').textContent = g.text; }
      if (s.id in GOALS) { const p = progress(s.id, this.was, now); this.$('.bar i').style.width = p * 100 + '%'; if (p >= 1) this.win(); }
      this.$('.later').hidden = !!s.next || this.since < 12; // si algo se resiste, siempre se puede seguir
    } else this.text = null;
    this.place(g, s);
    // si la casa señalada se ha quedado fuera de la vista, se vuelve a encuadrar
    this.lost = g.cell && this.hidden && still && !this.won ? this.lost + dt : 0; if (this.lost > 1.2) this.frame();
  }
  /* Coloca la tarjeta sobre la estantería, el aro en lo señalado y la mano en el hueco libre */
  place(g, s) {
    const o = this.ui.root.getBoundingClientRect(), card = this.$('.coach'), dock = this.ui.root.querySelector('.dock').getBoundingClientRect(), h = card.offsetHeight;
    const spot = this.ui.spotEl?.getBoundingClientRect(), me = card.getBoundingClientRect(), floor = spot && spot.left < me.right && spot.top > innerHeight * 0.45 ? Math.min(dock.top, spot.top) : dock.top, side = innerHeight <= 520; // apaisado: la tarjeta va a un lado
    const above = side ? dock.top - o.top : Math.max(8, floor - o.top - h - 12); card.style.top = (side ? 8 : above) + 'px'; this.above = above;
    const ring = this.$('.ring'), found = !this.won && g.ring && this.ui.root.querySelector(g.ring), el = found && found.offsetWidth ? found : null; let hand = this.won ? null : s.hand || null, x = side ? (me.right - o.left + o.width - 60) / 2 : o.width / 2, y = side ? above / 2 : Math.max(150, (above + 150) / 2 + 20);
    if (el) { const r = el.getBoundingClientRect(), m = 5; el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); Object.assign(ring.style, { left: r.left - o.left - m + 'px', top: r.top - o.top - m + 'px', width: r.width + m * 2 + 'px', height: r.height + m * 2 + 'px', borderRadius: `${Math.min(parseFloat(getComputedStyle(el).borderRadius) || 0, r.height / 2) + m}px` }); }
    if (!this.won && g.cell && this.cell >= 0) { const c = this.game.grid.cells[this.cell], n = this.game.s.cells[this.cell]?.length || 0, p = this.world.screen(c.x, n ? 0.4 + n * 0.8 : 0.1, c.z); x = p.x - o.left; y = p.y - o.top; this.hidden = p.off || x < 20 || x > o.width - 20 || y < 40 || y > above - 14 || (side && x < me.right - o.left + 10); if (!this.hidden) hand = 'toque'; }
    ring.hidden = !el; const H = this.$('.hand'); H.hidden = !hand; if (hand !== this.hand) { this.hand = hand; H.className = `hand ${hand || ''} ${this.touch ? 'touch' : 'mouse'}`; H.innerHTML = HANDS[hand] || ''; }
    H.style.left = x + 'px'; H.style.top = y + 'px';
  }
}
