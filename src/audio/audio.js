/*
  Banda sonora generativa: no hay ningún archivo de audio.
  Piano de fieltro, colchón, contrabajo, caja de música y escobillas; las capas entran según crece la ciudad
  y todo se vuelve más lento y grave de noche. Los sonidos de construir usan notas del acorde que suena.
*/
const F = (m) => 440 * 2 ** ((m - 69) / 12);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// raíz (en semitonos desde Do) + intervalos + escala de la melodía
const CH = {
  F: [5, [0, 4, 7, 11, 14]], Em: [4, [0, 3, 7, 10]], Dm: [2, [0, 3, 7, 10, 14]], C: [0, [0, 4, 7, 11, 14]], Am: [9, [0, 3, 7, 10, 14]],
  G: [7, [0, 5, 7, 10, 14]], Fm: [5, [0, 3, 7, 9]], A: [9, [0, 5, 7, 10]], Bb: [10, [0, 4, 7, 11]], C6: [0, [0, 4, 7, 9]],
};
const PROGS = [['F', 'Em', 'Dm', 'C'], ['C', 'Am', 'F', 'G'], ['Dm', 'G', 'Em', 'A'], ['F', 'Fm', 'C', 'Am'], ['C', 'Em', 'F', 'Fm'], ['Am', 'F', 'C6', 'G'], ['Bb', 'F', 'Dm', 'C6']];
const SCALE = [0, 2, 4, 7, 9]; // pentatónica: nada suena fuera de sitio
const RHYTHMS = [[0, 3, 4, 7, 10], [0, 2, 6, 8, 11, 14], [2, 4, 6, 12], [0, 6, 8, 14], [0, 3, 6, 8, 12], [4, 6, 7, 12, 14], [0, 8, 10, 12]];

export class AudioEngine {
  constructor() { this.music = 0.7; this.sfx = 0.8; this.layers = 1; this.night = 0; this.key = 0; this.chord = CH.C; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    const out = c.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 3; out.release.value = 0.3; out.connect(c.destination);
    const warm = c.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 7200; warm.connect(out);
    this.busM = c.createGain(); this.busM.gain.value = 0; this.busM.connect(warm);
    this.busS = c.createGain(); this.busS.gain.value = this.sfx * 0.9; this.busS.connect(out);
    // Reverberación de habitación grande sintetizada
    const len = c.sampleRate * 3, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.4 * i / len); d[i] = lp * (1 - i / len) ** 2.6; } }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.5; this.rev.connect(rg); rg.connect(this.busM);
    const rs = c.createConvolver(); rs.buffer = ir; this.revS = rs; const rsg = c.createGain(); rsg.gain.value = 0.3; rs.connect(rsg); rsg.connect(this.busS);
    // Eco suave para la caja de música
    this.echo = c.createDelay(1); this.echo.delayTime.value = 0.42; const fb = c.createGain(); fb.gain.value = 0.34; const ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 2200; this.echo.connect(ef); ef.connect(fb); fb.connect(this.echo); ef.connect(this.busM);
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.sea();
    this.setMusic(this.music); this.setSfx(this.sfx);
    this.step = 0; this.bar = 0; this.next = c.currentTime + 0.4; this.newSection(true);
    this.timer = setInterval(() => this.schedule(), 60);
    document.addEventListener('visibilitychange', () => (document.hidden ? c.suspend() : c.resume()));
  }
  setMusic(v) { this.music = v; if (this.ctx) this.busM.gain.setTargetAtTime(v * 1.45, this.ctx.currentTime, 0.4); }
  setSfx(v) { this.sfx = v; if (this.ctx) this.busS.gain.setTargetAtTime(v * 0.9, this.ctx.currentTime, 0.05); }

  sea() {
    const c = this.ctx, mk = (f, q, g, rate) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.5; const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; const a = c.createGain(); a.gain.value = g; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = rate; lg.gain.value = g * 0.7; l.connect(lg); lg.connect(a.gain); s.connect(b); b.connect(a); a.connect(this.busS); s.start(); l.start(); };
    mk(420, 0.4, 0.035, 0.09); mk(1300, 0.3, 0.009, 0.13);
  }

  // ---------- Composición ----------
  newSection(first) {
    if (!first && Math.random() < 0.55) this.key = pick([-3, -2, 0, 2, 3, 5]);
    this.prog = pick(PROGS.filter((p) => p !== this.prog)); this.rest = !first && Math.random() < 0.2;
    // Motivo de dos compases que vuelve con variaciones (A A' B A)
    const mk = () => [pick(RHYTHMS), pick(RHYTHMS)].map((r) => r.map((s) => [s, Math.floor(Math.random() * 5) - 2]));
    this.A = mk(); this.B = mk(); this.deg = 5 + Math.floor(Math.random() * 3);
  }
  tempo() { return 72 - 10 * this.night; }
  schedule() {
    const c = this.ctx; if (c.state !== 'running') return;
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.1;
    while (this.next < c.currentTime + 0.25) {
      const s16 = 60 / this.tempo() / 4; const swing = this.step % 2 ? s16 * 0.18 : 0;
      this.tickStep(this.step, this.next + swing, s16);
      this.next += s16; if (++this.step === 16) { this.step = 0; if (++this.bar % 8 === 0) this.newSection(); }
    }
  }
  tickStep(s, t, s16) {
    const L = this.layers, n = this.night, bar = this.bar % 8;
    if (s === 0) {
      this.chord = CH[this.prog[bar % 4]]; const [r, iv] = this.chord, root = 48 + this.key + r - (r > 7 ? 12 : 0), len = s16 * 16;
      // Acorde arpegiado, como quien apoya la mano
      iv.slice(0, 4).forEach((k, i) => this.felt(root + k + (i === 0 ? 0 : 12 * (k < 3 ? 1 : 0)), t + i * 0.045 + Math.random() * 0.012, 0.1 - n * 0.02, 2.6));
      if (L >= 2) iv.slice(0, 4).forEach((k) => this.pad(root + 12 + k, t, len, 0.013 + n * 0.005));
      if (L >= 2) this.bass(root - 12, t, len * 0.45, 0.17);
    }
    if (s === 10 && L >= 2 && Math.random() < 0.7) this.bass(48 + this.key + this.chord[0] - (this.chord[0] > 7 ? 12 : 0) - 12 + (Math.random() < 0.5 ? 7 : 0), t, s16 * 5, 0.11);
    if ((s === 6 || s === 12) && Math.random() < 0.6) { const [r, iv] = this.chord, root = 60 + this.key + r - (r > 7 ? 12 : 0); for (const k of iv.slice(1, 3)) this.felt(root + k, t + Math.random() * 0.015, 0.045, 1.4); }
    // Melodía
    if (!this.rest) {
      const form = bar < 4 ? this.A : bar < 6 ? this.B : this.A;
      for (const [st, mv] of form[bar % 2]) if (st === s && Math.random() > 0.12 + n * 0.25) {
        this.deg = Math.max(2, Math.min(11, this.deg + mv + (this.deg > 9 ? -1 : this.deg < 4 ? 1 : 0)));
        const m = 60 + this.key + SCALE[this.deg % 5] + 12 * Math.floor(this.deg / 5);
        if (L >= 4 && bar >= 4) this.box(m + 12, t, 0.05); else this.felt(m, t + Math.random() * 0.02, 0.13 - n * 0.03, 1.9, true);
      }
    }
    if (L >= 3 && bar % 2 === 1 && (s === 8 || s === 11 || s === 14) && Math.random() < 0.45) this.box(72 + this.key + this.chord[0] % 12 + pick(this.chord[1]), t, 0.026);
    // Escobillas muy discretas
    if (L >= 4 && n < 0.8) { if (s === 0 || (s === 7 && bar % 2)) this.kick(t, 0.2); if (s === 4 || s === 12) this.brush(t, 0.028, 0.16, 1800); if (s % 2 === 0) this.brush(t, s % 4 === 2 ? 0.011 : 0.006, 0.05, 6000); }
  }

  // ---------- Instrumentos ----------
  env(t, a, g, d) { const e = this.ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0004, t + a + d); return e; }
  osc(type, f, t, end, to, g = 1, det = 0) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; let d = to; if (g !== 1) { d = this.ctx.createGain(); d.gain.value = g; d.connect(to); } o.connect(d); o.start(t); o.stop(end); return o; }
  felt(m, t, g, d, lead, bus = this.busM, rev = this.rev) {
    const c = this.ctx, f = F(m), e = this.env(t, 0.012, g, d), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(5200, f * (lead ? 7 : 5)), t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.6), t + d * 0.6);
    const end = t + d + 0.1; this.osc('triangle', f, t, end, lp, 0.75, -3); this.osc('sine', f, t, end, lp, 0.6, 3); this.osc('sine', f * 2.003, t, t + d * 0.5, lp, 0.16);
    lp.connect(e); e.connect(bus); const s = c.createGain(); s.gain.value = 0.5; e.connect(s); s.connect(rev);
    const n = c.createBufferSource(); n.buffer = this.noise; const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; const ne = this.env(t, 0.003, g * 0.12, 0.05); n.connect(nf); nf.connect(ne); ne.connect(bus); n.start(t, Math.random() * 3); n.stop(t + 0.1);
  }
  pad(m, t, len, g) {
    const c = this.ctx, e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 1.3); e.gain.setValueAtTime(g, t + len - 0.2); e.gain.linearRampToValueAtTime(0, t + len + 1.6);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1000, t + len * 0.5); lp.frequency.linearRampToValueAtTime(500, t + len + 1);
    this.osc('sawtooth', F(m), t, t + len + 1.7, lp, 0.6, -7); this.osc('triangle', F(m), t, t + len + 1.7, lp, 1.2, 6); lp.connect(e); e.connect(this.busM); e.connect(this.rev);
  }
  bass(m, t, d, g) { const e = this.env(t, 0.02, g, d + 0.4); this.osc('sine', F(m), t, t + d + 0.5, e); this.osc('triangle', F(m), t, t + d + 0.5, e, 0.18); e.connect(this.busM); }
  box(m, t, g, bus = this.busM, rev = this.rev) { const f = F(m), e = this.env(t, 0.002, g, 1.3); this.osc('sine', f, t, t + 1.4, e); this.osc('sine', f * 4.01, t, t + 0.3, e, 0.16); e.connect(bus); e.connect(rev); if (bus === this.busM) e.connect(this.echo); }
  kick(t, g) { const e = this.env(t, 0.004, g, 0.22), o = this.osc('sine', 95, t, t + 0.3, e); o.frequency.exponentialRampToValueAtTime(44, t + 0.12); e.connect(this.busM); }
  brush(t, g, d, f, bus = this.busM) { const c = this.ctx, n = c.createBufferSource(); n.buffer = this.noise; const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 0.6; const e = this.env(t, 0.012, g, d); n.connect(b); b.connect(e); e.connect(bus); n.start(t, Math.random() * 3); n.stop(t + d + 0.1); }

  // ---------- Efectos ----------
  on() { return this.ctx && this.ctx.state === 'running' && this.sfx > 0.01; }
  tone(i) { const [r, iv] = this.chord, k = iv[i % iv.length], o = Math.floor(i / iv.length); return 60 + this.key + (r > 7 ? r - 12 : r) + k + 12 * o; }
  build(lvl, water) {
    if (!this.on()) return; const t = this.ctx.currentTime, m = this.tone(Math.min(9, lvl + Math.floor(Math.random() * 2)));
    this.felt(m, t, 0.3, 0.7, true, this.busS, this.revS); this.box(m + 12, t + 0.05, 0.05, this.busS, this.revS);
    const e = this.env(t, 0.004, 0.32, 0.13), o = this.osc('sine', 210 + lvl * 26, t, t + 0.2, e); o.frequency.exponentialRampToValueAtTime(90 + lvl * 10, t + 0.1); e.connect(this.busS);
    if (water) { this.brush(t + 0.02, 0.16, 0.32, 900, this.busS); this.brush(t + 0.1, 0.07, 0.4, 2400, this.busS); }
  }
  demolish() { if (!this.on()) return; const t = this.ctx.currentTime; this.felt(this.tone(2) - 12, t, 0.2, 0.4, false, this.busS, this.revS); this.felt(this.tone(0) - 12, t + 0.09, 0.2, 0.5, false, this.busS, this.revS); this.brush(t, 0.12, 0.2, 600, this.busS); }
  coin(n = 3) { if (!this.on()) return; const t = this.ctx.currentTime; for (let i = 0; i < n; i++) this.box(this.tone(i + 5), t + i * 0.07, 0.085, this.busS, this.revS); }
  tap() { if (!this.on()) return; const t = this.ctx.currentTime, e = this.env(t, 0.002, 0.09, 0.05); this.osc('sine', 640, t, t + 0.08, e); e.connect(this.busS); }
  deny() { if (!this.on()) return; const t = this.ctx.currentTime; for (const [d, m] of [[0, 50], [0.09, 47]]) { const e = this.env(t + d, 0.006, 0.17, 0.12); this.osc('triangle', F(m), t + d, t + d + 0.2, e); e.connect(this.busS); } }
  fanfare() { if (!this.on()) return; const t = this.ctx.currentTime; [0, 1, 2, 3, 5, 6, 8].forEach((k, i) => { this.felt(this.tone(k), t + i * 0.1, 0.2, 1.6, true, this.busS, this.revS); this.box(this.tone(k) + 12, t + i * 0.1 + 0.02, 0.06, this.busS, this.revS); }); }
}
