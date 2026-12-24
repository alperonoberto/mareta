import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Builder, QUAY, FLOOR } from './builder.js';
import { Writer } from './writer.js';
import { cityMaterial, waterMaterial, waterUniforms, uniforms, toGeometry, SHORE_SIZE } from './materials.js';
import { sampleSky, skyDome, DAY_SECONDS, MOMENTS } from './sky.js';
import { Particles } from './particles.js';
import { Life } from './life.js';
import { TYPES, RING_RADIUS, HOUSE_COLORS } from '../core/data.js';
import { cellAt } from '../core/grid.js';
import { canPlace, serviceRadius } from '../core/economy.js';
import { chooseShadows } from './shadows.js';
import { rng } from '../core/rng.js';

const V3 = THREE.Vector3;

export class World {
  constructor(canvas, game) {
    this.canvas = canvas; this.game = game;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1;
    r.shadowMap.autoUpdate = false; this.shadows = chooseShadows(r); console.info('Sombras:', this.shadows);
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    const s = this.scene = new THREE.Scene();
    s.fog = new THREE.Fog('#dff1ee', 45, 130);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 400);
    this.camera.position.set(15, 14, 19);
    const c = this.controls = new MapControls(this.camera, canvas);
    Object.assign(c, { enableDamping: true, dampingFactor: 0.08, minDistance: 7, maxDistance: 62, minPolarAngle: 0.3, maxPolarAngle: 1.36, zoomToCursor: true, panSpeed: 1.1, rotateSpeed: 0.6, zoomSpeed: 0.9 });
    c.target.set(0, 0.6, 0);

    this.sun = new THREE.DirectionalLight('#fff', 2.5); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03; this.sun.shadow.radius = 4;
    this.hemi = new THREE.HemisphereLight('#fff', '#ccc', 1.5);
    s.add(this.sun, this.sun.target, this.hemi);
    this.sky = skyDome(); s.add(this.sky);
    this.water = new THREE.Mesh(new THREE.CircleGeometry(185, 64).rotateX(-Math.PI / 2), waterMaterial()); this.water.receiveShadow = true; s.add(this.water);
    this.mat = cityMaterial();
    this.city = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); this.city.castShadow = this.city.receiveShadow = true; this.city.frustumCulled = false; s.add(this.city);
    this.glow = this.makeGlow(); s.add(this.glow);
    this.fx = new Particles(); s.add(this.fx.points);
    this.life = new Life(s, this.mat, this.fx);
    this.backdrop();
    this.makeHelpers();
    this.time = 0; this.tod = 0.1; this.cycle = 'auto'; this.state = {}; this.shadowT = 0; this.pops = []; this.frames = [];
    this.hover = -1; this.tool = null;
    this.rebuildGrid();
    this.resize();
  }

  // ---------- Fondo ----------
  backdrop() {
    const w = new Writer(-2), R = rng(42), fake = new Builder({ vertices: [], cells: [] }, 1);
    for (let i = 0; i < 9; i++) { // islas lejanas
      const a = i / 9 * 6.283 + R() * 0.4, d = 62 + R() * 34, x = Math.cos(a) * d, z = Math.sin(a) * d, n = 2 + Math.floor(R() * 3);
      for (let j = 0; j < n; j++) w.with(5, 0.1, () => w.blob(x + (R() - 0.5) * 15, -1.5, z + (R() - 0.5) * 15, 5 + R() * 6, ['#8fb89a', '#9cc4a0', '#a7b98c'][j % 3], i + j * 3, 0.62));
    }
    for (let i = 0; i < 8; i++) { // peñascos con pinos
      const a = i / 8 * 6.283 + R() * 0.6, d = 24 + R() * 10, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.8 + R() * 0.9;
      w.blob(x, -0.1, z, s, '#b9a994', i, 0.6); w.blob(x + s * 0.9, -0.15, z + 0.3, s * 0.55, '#a99a88', i + 4, 0.6); w.blob(x, s * 0.36, z, s * 0.62, '#8dbb6c', i + 2, 0.35);
      if (R() > 0.3) fake.tree(w, x, z, s * 0.5, 1.4, 0.75 + R() * 0.2); if (R() > 0.5) fake.tree(w, x + 0.35, z - 0.2, s * 0.45, 1, 0.2);
    }
    const m = new THREE.Mesh(toGeometry(w), this.mat); this.scene.add(m);
    // Nubes
    const cw = new Writer(-2);
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + R(), d = 75 + R() * 45, y = 17 + R() * 16, x = Math.cos(a) * d, z = Math.sin(a) * d; for (let j = 0; j < 4; j++) cw.blob(x + (j - 1.5) * 4.4 * Math.sin(a), y + R() * 1.2, z - (j - 1.5) * 4.4 * Math.cos(a), 2.6 + R() * 2.6, '#ffffff', i * 4 + j, 0.55); }
    this.cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25, fog: false, transparent: true, opacity: 0.9 });
    this.clouds = new THREE.Mesh(toGeometry(cw), this.cloudMat); this.scene.add(this.clouds);
    // Boyas que marcan la zona edificable
    const bw = new Writer(-2); bw.cyl(0, 0, -0.1, 0.08, 0.13, 0.15, 8, '#e8604c'); bw.cyl(0, 0, 0.08, 0.24, 0.13, 0.05, 8, '#fff8ec'); bw.with(3, 0, () => bw.blob(0, 0.29, 0, 0.045, '#ffd166'));
    this.buoys = new THREE.InstancedMesh(toGeometry(bw), this.mat, 60); this.buoys.frustumCulled = false; this.scene.add(this.buoys);
    this.bayR = RING_RADIUS[0];
  }
  makeGlow() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,214,140,.9)'); g.addColorStop(0.3, 'rgba(255,190,110,.35)'); g.addColorStop(1, 'rgba(255,170,90,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.glowMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uMap: { value: new THREE.CanvasTexture(c) }, uPx: { value: 800 }, uN: { value: 0 } },
      vertexShader: 'attribute float aS; uniform float uPx; void main(){ vec4 m = modelViewMatrix*vec4(position,1.0); m.z += 0.25; gl_Position = projectionMatrix*m; gl_PointSize = aS*uPx*1.25/-m.z; }',
      fragmentShader: 'uniform sampler2D uMap; uniform float uN; void main(){ gl_FragColor = texture2D(uMap, gl_PointCoord)*uN; }' });
    const p = new THREE.Points(new THREE.BufferGeometry(), this.glowMat); p.frustumCulled = false; return p;
  }

  // ---------- Ayudas de construcción ----------
  makeHelpers() {
    const lm = this.lineMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uC: { value: new V3() }, uA: { value: 0 } },
      vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vW; uniform vec3 uC; uniform float uA; void main(){ float a = smoothstep(5.5,0.5,distance(vW.xz,uC.xz)); gl_FragColor = vec4(1.0,1.0,1.0,(0.12+a*0.6)*uA); }' });
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), lm); this.lines.frustumCulled = false; this.scene.add(this.lines);
    this.outlineMat = new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    this.outline = new THREE.Mesh(new THREE.BufferGeometry(), this.outlineMat); this.outline.renderOrder = 5; this.outline.visible = false; this.outline.frustumCulled = false; this.scene.add(this.outline);
    this.ghostMat = cityMaterial({ transparent: true, opacity: 0.62, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostMat); this.ghost.visible = false; this.ghost.frustumCulled = false; this.scene.add(this.ghost);
    this.disc = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.9, depthTest: false, toneMapped: false, fog: false })); this.disc.renderOrder = 4;
    this.discFill = new THREE.Mesh(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.13, depthWrite: false, depthTest: false, toneMapped: false, fog: false })); this.discFill.renderOrder = 3;
    this.disc.visible = this.discFill.visible = false; this.scene.add(this.disc, this.discFill);
    const tex = (ok) => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = ok ? '#2f8f6b' : '#fffaf0'; x.strokeStyle = ok ? '#ffffff' : '#d9483b'; x.lineWidth = 6; x.beginPath(); x.arc(32, 32, 26, 0, 7); x.fill(); x.stroke(); x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); if (ok) { x.moveTo(20, 33); x.lineTo(29, 42); x.lineTo(45, 23); } else { x.moveTo(23, 23); x.lineTo(41, 41); x.moveTo(41, 23); x.lineTo(23, 41); } x.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    this.marks = [true, false].map((ok) => { const p = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: tex(ok), size: 22 * Math.min(2, window.devicePixelRatio || 1), sizeAttenuation: false, transparent: true, depthTest: false, toneMapped: false, fog: false })); p.renderOrder = 6; p.visible = false; p.frustumCulled = false; this.scene.add(p); return p; });
  }

  rebuildGrid() {
    this.grid = this.game.grid; this.builder = new Builder(this.grid, this.game.s.seed); this.cache = new Map(); this.bayR = Math.min(19, RING_RADIUS[this.game.s.ring]);
    this.syncCity(); this.syncLines();
  }
  syncLines() {
    const p = [], g = this.grid, s = this.game.s;
    for (const e of g.edges) {
      if (!e.cells.some((i) => g.cells[i].d <= RING_RADIUS[s.ring]) || e.cells.some((i) => s.cells[i])) continue;
      const a = g.vertices[e.a], b = g.vertices[e.b]; p.push(a.x, 0.03, a.z, b.x, 0.03, b.z);
    }
    this.lines.geometry.dispose(); this.lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  }

  /* Reconstruye solo las celdas cuya firma ha cambiado y vuelca todo en una única malla. */
  syncCity() {
    const cells = this.game.s.cells, b = this.builder; b.prepare(cells);
    let n = 0; const list = [];
    for (const k in cells) {
      const i = +k, sig = b.signature(i); let e = this.cache.get(i);
      if (!e || e.sig !== sig) { const w = b.build(i); e = { sig, w, pos: new Float32Array(w.pos), nrm: new Float32Array(w.nrm), col: new Float32Array(w.col), info: new Float32Array(w.info) }; w.pos = w.nrm = w.col = w.info = null; this.cache.set(i, e); }
      n += e.pos.length; list.push(e);
    }
    for (const i of this.cache.keys()) if (!cells[i]) this.cache.delete(i);
    const A = ['pos', 'nrm', 'col', 'info'].map(() => new Float32Array(n)); let o = 0;
    const extras = { smoke: [], anim: [] }, lamps = [], ls = [];
    for (const e of list) { A[0].set(e.pos, o); A[1].set(e.nrm, o); A[2].set(e.col, o); A[3].set(e.info, o); o += e.pos.length; extras.smoke.push(...e.w.smoke); extras.anim.push(...e.w.anim); for (const l of e.w.lamps) { lamps.push(l[0], l[1], l[2]); ls.push(l[3]); } }
    const g = new THREE.BufferGeometry(); ['position', 'normal', 'color', 'aInfo'].forEach((k, i) => g.setAttribute(k, new THREE.BufferAttribute(A[i], 3)));
    this.city.geometry.dispose(); this.city.geometry = g; this.city.visible = n > 0;
    this.glow.geometry.dispose(); this.glow.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3)).setAttribute('aS', new THREE.Float32BufferAttribute(ls, 1)); this.glow.visible = ls.length > 0;
    this.life.sync(this.game, extras); this.syncShore(); this.syncMarks(); this.renderer.shadowMap.needsUpdate = true;
  }

  // Campo de distancias a la costa → color del agua y espuma
  syncShore() {
    const N = 256, S = SHORE_SIZE;
    if (!this.shoreCv) { this.shoreCv = document.createElement('canvas'); this.shoreCv.width = this.shoreCv.height = N; this.shoreData = new Uint8Array(N * N * 4); const t = this.shoreTex = new THREE.DataTexture(this.shoreData, N, N); t.magFilter = t.minFilter = THREE.LinearFilter; waterUniforms.uShore.value = t; }
    const x = this.shoreCv.getContext('2d', { willReadFrequently: true }), g = this.grid; x.fillStyle = '#000'; x.fillRect(0, 0, N, N); x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 0.6;
    const T = (v) => (v / S + 0.5) * N;
    for (const k in this.game.s.cells) { if (TYPES[this.game.s.cells[k][0][0]].water) continue; x.beginPath(); g.cells[k].v.forEach((v, j) => { const V = g.vertices[v]; j ? x.lineTo(T(V.x), T(V.z)) : x.moveTo(T(V.x), T(V.z)); }); x.closePath(); x.fill(); x.stroke(); }
    const im = x.getImageData(0, 0, N, N).data, D = new Float32Array(N * N), u = S / N;
    for (let i = 0; i < N * N; i++) D[i] = im[i * 4] > 127 ? 0 : im[i * 4] > 0 ? (1 - im[i * 4] / 255) * 1 : 1e3;
    const a = 1, b = Math.SQRT2, at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 1e3 : D[j * N + i]);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; D[k] = Math.min(D[k], at(i - 1, j) + a, at(i, j - 1) + a, at(i - 1, j - 1) + b, at(i + 1, j - 1) + b); }
    for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = j * N + i; D[k] = Math.min(D[k], at(i + 1, j) + a, at(i, j + 1) + a, at(i + 1, j + 1) + b, at(i - 1, j + 1) + b); }
    for (let i = 0; i < N * N; i++) this.shoreData[i * 4] = Math.min(255, D[i] * u / 6 * 255);
    this.shoreTex.needsUpdate = true;
  }

  // ---------- Herramienta activa ----------
  setTool(tool, color = -1) { this.tool = tool; this.toolColor = color; this.syncMarks(); this.refreshHover(true); }
  syncMarks() {
    if (TYPES[this.tool]?.road && !this.showSvc) { // con una vía elegida: qué edificios están conectados
      const d = this.game.d, L = [[], []]; for (const k in this.game.s.cells) { const i = +k; if (d.net.roads.has(i) || ['plaza', 'jardin'].includes(this.game.s.cells[k][0][0])) continue; const c = this.grid.cells[i]; L[c.n.some((j) => d.net.roads.has(j)) ? 0 : 1].push(c.x, this.topOf(i) + 0.5, c.z); }
      this.marks.forEach((m, k) => { m.visible = L[k].length > 0; m.geometry.dispose(); m.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L[k], 3)); });
      return;
    }
    const svc = this.showSvc || (this.tool && TYPES[this.tool]?.svc), y = (i) => QUAY + this.builder.height[i] * FLOOR + 0.75;
    const L = [[], []]; if (svc) for (const h of this.game.d.homes) L[h.has[svc] ? 0 : 1].push(h.x, y(h.i), h.z);
    this.marks.forEach((m, k) => { m.visible = !!svc && L[k].length > 0; m.geometry.dispose(); m.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L[k], 3)); });
  }
  pick(px, py) {
    const r = this.canvas.getBoundingClientRect(), ndc = new THREE.Vector2(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    const rc = this.rc ||= new THREE.Raycaster(); rc.setFromCamera(ndc, this.camera); const ray = rc.ray, g = this.grid, hit = new V3(), A = new V3(), B = new V3(), C = new V3(), D = new V3();
    if (this.life.bottle.visible && ray.distanceToPoint(this.life.bottle.position) < 0.55) return { bottle: true };
    let best = Infinity, cell = -1;
    const tri = (a, b, c) => { if (ray.intersectTriangle(a, b, c, false, hit)) { const d = hit.distanceTo(ray.origin); if (d < best) { best = d; return true; } } return false; };
    for (const k in this.game.s.cells) {
      const i = +k, c = g.cells[i], h = this.topOf(i), mid = A.set(c.x, h / 2, c.z); if (ray.distanceToPoint(mid) > Math.hypot(h / 2, 1.1)) continue;
      const P = c.v.map((v) => g.vertices[v]), a = P[0], b = P[1], e = P[2], f = P[3];
      if (tri(A.set(a.x, h, a.z), B.set(b.x, h, b.z), C.set(e.x, h, e.z))) cell = i; if (tri(A.set(a.x, h, a.z), B.set(e.x, h, e.z), C.set(f.x, h, f.z))) cell = i;
      for (let q = 0; q < 4; q++) { const s = P[q], t = P[(q + 1) % 4]; A.set(s.x, 0, s.z); B.set(t.x, 0, t.z); C.set(t.x, h, t.z); D.set(s.x, h, s.z); if (tri(A, B, C)) cell = i; if (tri(A, C, D)) cell = i; }
    }
    if (cell < 0) { const p = ray.intersectPlane(new THREE.Plane(new V3(0, 1, 0), 0), hit); if (p) { cell = cellAt(g, p.x, p.z); this.waterPoint = p.clone(); } }
    return { cell };
  }
  topOf(i) { const h = this.builder.height[i], f = this.game.s.cells[i], t = f[f.length - 1][0]; return QUAY + h * FLOOR + (TYPES[t].kind === 'floor' ? 0.3 : { plaza: 0.02, campanario: 3.6, faro: 3.5, noria: 2.6, observatorio: 2, molino: 1.8, camino: 0.02, calle: 0.02, carretera: 0.02, puente: 0.1, casita: 0.9, palafito: 0.95, palacete: 1.8, ayuntamiento: 2.2, huerto: 0.2, invernadero: 0.8 }[t] ?? 0.5); }

  setHover(cell) { if (cell === this.hover) return; this.hover = cell; this.refreshHover(); }
  refreshHover() {
    const i = this.hover, g = this.grid, s = this.game.s, show = i >= 0 && this.tool && (this.tool === 'demoler' || this.tool === 'mirar' ? !!s.cells[i] : g.cells[i].d <= RING_RADIUS[s.ring] + 1.2);
    this.outline.visible = !!show; this.ghost.visible = false; this.disc.visible = this.discFill.visible = false;
    if (!show) { this.pulseT = 0; return; }
    const build = !!TYPES[this.tool], c = g.cells[i], r = build ? canPlace(s, g, this.game.d, i, this.tool) : { ok: true };
    const afford = !build || s.coins >= this.game.cost(this.tool), floors = s.cells[i];
    const lvl = build ? (r.lvl || 0) : Math.max(0, (floors?.length || 1) - 1);
    const y = (lvl === 0 ? (floors ? QUAY + 0.03 : 0.06) : QUAY + lvl * FLOOR);
    this.outlineMat.color.set(this.tool === 'demoler' || !r.ok ? '#ff7a68' : !afford ? '#ffd98a' : '#ffffff');
    const pos = [], P = c.v.map((v) => g.vertices[v]), k = (p, f) => [c.x + (p.x - c.x) * f, y, c.z + (p.z - c.z) * f];
    for (let q = 0; q < 4; q++) { const a = k(P[q], 1.02), b = k(P[(q + 1) % 4], 1.02), d = k(P[q], 0.9), e = k(P[(q + 1) % 4], 0.9); pos.push(...a, ...b, ...e, ...a, ...e, ...d); }
    this.outline.geometry.dispose(); this.outline.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (build && r.ok) {
      const gb = this.ghostB ||= new Builder(g, s.seed); gb.grid = g; gb.seed = s.seed;
      const col = this.game.pickColor(i, this.tool, this.toolColor), next = r.mode === 'stack' ? [...floors, [this.tool, col]] : [[this.tool, col]];
      gb.prepare({ ...s.cells, [i]: next }); const w = gb.build(i); this.ghost.geometry.dispose(); this.ghost.geometry = toGeometry(w); this.ghost.visible = true; this.ghostMat.opacity = afford ? 0.72 : 0.4;
      const T = TYPES[this.tool]; let R = 0;
      if (T.svc) R = serviceRadius(this.tool, (floors?.filter((f) => f[0] === this.tool).length || 0) + 1, this.game.d.fx); else if (T.reach) R = T.reach;
      if (R) { for (const m of [this.disc, this.discFill]) { m.visible = true; m.position.set(c.x, 0.4, c.z); m.scale.set(R, 1, R); } }
    }
  }
  hideHover() { this.hover = -1; this.refreshHover(); }

  // ---------- Reacciones ----------
  pop(i, lvl, big = true) {
    const c = this.grid.cells[i], y = lvl === 0 ? -0.1 : QUAY + lvl * FLOOR; this.pops = this.pops.filter((p) => p.i !== i).slice(-5);
    this.pops.push({ i, x: c.x, z: c.z, y, t: 0 });
    const py = lvl === 0 ? 0.2 : y;
    if (lvl === 0) this.fx.burst(c.x, 0.1, c.z, 16, ['#ffffff', '#d8f5f2'], { speed: 2.4, up: 2.2, size: 0.13, life: 0.7, g: -6 });
    this.fx.burst(c.x, py + 0.3, c.z, big ? 9 : 5, ['#fff3d6', '#ffffff'], { speed: 2.2, up: 1, size: 0.2, life: 0.55, g: -1, drag: 3 });
  }
  puff(i, lvl) { const c = this.grid.cells[i]; this.fx.burst(c.x, QUAY + lvl * FLOOR + 0.3, c.z, 14, ['#e9dfd0', '#ffffff', '#d9cfbf'], { speed: 1.8, up: 1, size: 0.26, life: 0.7, g: -0.6, drag: 2.5 }); }
  confetti(n = 110) { const t = this.controls.target; for (let i = 0; i < n; i++) this.fx.emit({ x: t.x + (Math.random() - 0.5) * 12, y: 7 + Math.random() * 4, z: t.z + (Math.random() - 0.5) * 12, vx: (Math.random() - 0.5) * 1.4, vz: (Math.random() - 0.5) * 1.4, vy: -0.4, g: -0.7, drag: 0.6, life: 3 + Math.random() * 1.6, size: 0.16, shape: 1, color: ['#e8604c', '#f5c64b', '#4f9d9a', '#5b82b8', '#ff8fa3', '#ffffff'][i % 6] }); }
  sparkle(p) { this.fx.burst(p.x, 0.3, p.z, 26, ['#ffd166', '#fff3b8', '#ffffff'], { speed: 2.2, up: 3, size: 0.14, life: 1 }); }
  screen(x, y, z) { const v = new V3(x, y, z).project(this.camera), r = this.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, off: v.z > 1 }; }
  spawnBottle() {
    const s = this.game.s, R = RING_RADIUS[s.ring];
    for (let k = 0; k < 60; k++) { const a = Math.random() * 6.283, d = Math.random() * (R + 1), x = Math.cos(a) * d, z = Math.sin(a) * d, i = cellAt(this.grid, x, z); if ((i < 0 || !s.cells[i]) && !(i >= 0 && this.grid.cells[i].around.some((j) => s.cells[j]) && k < 40)) { this.life.bottle.position.set(x, 0, z); this.life.bottle.visible = true; return true; } }
    return false;
  }
  /* Al trazar vías, el botón izquierdo o un dedo dibujan; la cámara se mueve con el botón central, dos dedos o WASD. */
  setPainting(on) {
    const c = this.controls; c.mouseButtons = { LEFT: on ? null : THREE.MOUSE.PAN, MIDDLE: on ? THREE.MOUSE.PAN : THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    c.touches = { ONE: on ? null : THREE.TOUCH.PAN, TWO: on ? THREE.TOUCH.DOLLY_PAN : THREE.TOUCH.DOLLY_ROTATE };
  }
  /* Lleva la vista con suavidad hasta que un punto del suelo quede a la altura y (de 0 arriba a 1 abajo) de la pantalla */
  focus(x, z, y = 0.5) {
    y = 1 - 2 * (y + (this.camera.view?.enabled ? this.camera.view.offsetY / this.camera.view.fullHeight : 0));
    const c = this.controls, D = Math.min(22, Math.max(18, this.camera.position.distanceTo(c.target))), tilt = c.getPolarAngle(), az = c.getAzimuthalAngle();
    const down = Math.max(0.25, Math.PI / 2 - tilt - Math.atan(y * Math.tan(this.camera.fov * Math.PI / 360))), off = Math.min(D * 0.7, D * Math.cos(tilt) / Math.tan(down) - D * Math.sin(tilt));
    this.fly = { x: x + Math.sin(az) * off, z: z + Math.cos(az) * off, D, t: 0 };
  }
  allowed(i, type) { return canPlace(this.game.s, this.grid, this.game.d, i, type).ok; }
  setCycle(c) { this.cycle = c; }
  /* Desplaza la cámara según hacia dónde mira: x derecha, y adelante. Más deprisa cuanto más lejos está. Devuelve si se mueve. */
  glide(x, y, dt) {
    const v = this.pan ||= { x: 0, y: 0 }, l = Math.hypot(x, y) || 1, k = 1 - Math.exp(-dt * 10);
    v.x += (x / l - v.x) * k; v.y += (y / l - v.y) * k;
    if (Math.hypot(v.x, v.y) < 0.002) { v.x = v.y = 0; return false; }
    const p = this.camera.position, T = this.controls.target, dx = T.x - p.x, dz = T.z - p.z, h = Math.hypot(dx, dz) || 1;
    const s = p.distanceTo(T) * 0.65 * dt, fx = dx / h, fz = dz / h, mx = (fx * v.y - fz * v.x) * s, mz = (fz * v.y + fx * v.x) * s;
    p.x += mx; p.z += mz; T.x += mx; T.z += mz;
    return true;
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.fov = w < h ? 42 : 30; this.camera.setViewOffset(w, h, 0, Math.round(h * (this.titleView ? -0.07 : w < h ? 0.09 : 0.05)), w, h); // centra la ciudad en el hueco libre de la interfaz
    this.camera.updateProjectionMatrix();
    const px = h * this.ratio / (2 * Math.tan(this.camera.fov * Math.PI / 360)); this.fx.mat.uniforms.uPx.value = this.glowMat.uniforms.uPx.value = px;
  }

  update(dt) {
    this.time += dt; const t = this.time; uniforms.uTime.value = t;
    if (this.cycle === 'auto') this.tod = (this.tod + dt / DAY_SECONDS) % 1; else { let d = MOMENTS[this.cycle] - this.tod; if (d < -0.5) d += 1; if (d > 0.5) d -= 1; this.tod = (this.tod + d * Math.min(1, dt * 1.6) + 1) % 1; }
    const k = sampleSky(this.tod, this.state);
    this.night = k.night; uniforms.uNight.value = k.night; uniforms.uSky.value.copy(k.top).lerp(k.horizon, 0.5);
    this.sun.color.copy(k.sun); this.sun.intensity = k.sunI * k.fade; this.hemi.color.copy(k.hemiSky); this.hemi.groundColor.copy(k.hemiGround); this.hemi.intensity = k.hemiI;
    this.scene.fog.color.copy(k.horizon); const u = this.sky.material.uniforms; u.uTop.value.copy(k.top); u.uHor.value.copy(k.horizon); u.uNight.value = k.night; u.uTime.value = t;
    waterUniforms.uDeep.value.copy(k.deep); waterUniforms.uShallow.value.copy(k.shallow); waterUniforms.uHorizon.value.copy(k.horizon); waterUniforms.uSunDir.value.copy(k.dir); waterUniforms.uSunCol.value.copy(k.sun).multiplyScalar(k.fade); waterUniforms.uFoam.value.set('#ffffff').lerp(k.hemiSky, k.night * 0.5);
    this.glowMat.uniforms.uN.value = Math.max(0, k.night - 0.15) * 0.85; this.cloudMat.color.copy(k.horizon).lerp(this.white ||= new THREE.Color('#fff'), 0.4 * (1 - k.night)); this.cloudMat.emissive.copy(k.horizon); this.clouds.rotation.y = t * 0.0025;
    // Cámara
    if (this.fly) { const f = this.fly, T = this.controls.target, k = Math.min(1, dt * 4), dx = (f.x - T.x) * k, dz = (f.z - T.z) * k; T.x += dx; T.z += dz; this.camera.position.x += dx; this.camera.position.z += dz; const P = this.camera.position, d = P.distanceTo(T); P.sub(T).multiplyScalar(1 + (f.D / d - 1) * k).add(T); if ((f.t += dt) > 1.6) this.fly = null; }
    const c = this.controls, T = c.target, lim = RING_RADIUS[this.game.s.ring] + 3, l = Math.hypot(T.x, T.z);
    if (l > lim) { const f = 1 - lim / l; this.camera.position.x -= T.x * f; this.camera.position.z -= T.z * f; T.x -= T.x * f; T.z -= T.z * f; }
    if (T.y !== 0.6) { this.camera.position.y += (0.6 - T.y); T.y = 0.6; }
    c.update(); this.sky.position.copy(this.camera.position).setY(0);
    // Luz que sigue a la vista
    const S = Math.min(24, 8 + this.camera.position.distanceTo(T) * 0.5), sc = this.sun.shadow.camera; if (Math.abs(sc.right - S) > 1.5) { sc.left = sc.bottom = -S; sc.right = sc.top = S; sc.near = 1; sc.far = 90; sc.updateProjectionMatrix(); this.renderer.shadowMap.needsUpdate = true; }
    this.shadowT += dt; if (this.shadowT > 0.06) { this.shadowT = 0; this.sun.target.position.copy(T); this.sun.position.copy(T).addScaledVector(k.dir, 42); this.renderer.shadowMap.needsUpdate = true; }
    // Rebotes
    for (let i = 0; i < 6; i++) { const p = this.pops[i], A = uniforms.uPopA.value[i], Q = uniforms.uPopS.value[i]; if (!p) { A.w = -1; continue; } p.t += dt; const x = p.t, e = Math.exp(-7 * x), w = Math.cos(x * 17); A.set(p.x, p.y, p.z, p.i); Q.set(1 + 0.16 * e * w, Math.max(0.05, 1 - 0.62 * e * w)); }
    this.pops = this.pops.filter((p) => p.t < 0.9);
    // Boyas
    const R = RING_RADIUS[this.game.s.ring] + 0.9; this.bayR += (R - this.bayR) * Math.min(1, dt * 1.2); const n = Math.min(60, Math.round(this.bayR * 2.6)), o = this.o ||= new THREE.Object3D(); this.buoys.count = n;
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832; o.position.set(Math.cos(a) * this.bayR, Math.sin(t * 1.3 + i * 1.7) * 0.05, Math.sin(a) * this.bayR); o.rotation.set(Math.sin(t + i) * 0.14, 0, Math.cos(t * 0.9 + i) * 0.14); o.updateMatrix(); this.buoys.setMatrixAt(i, o.matrix); } this.buoys.instanceMatrix.needsUpdate = true;
    const la = this.lineMat.uniforms, want = this.tool && TYPES[this.tool] ? 1 : 0; la.uA.value += (want - la.uA.value) * Math.min(1, dt * 6); this.lines.visible = la.uA.value > 0.01; if (this.hover >= 0) la.uC.value.lerp(new V3(this.grid.cells[this.hover].x, 0, this.grid.cells[this.hover].z), Math.min(1, dt * 14)); else if (!matchMedia('(hover:hover)').matches) la.uC.value.copy(T);
    if (this.outline.visible) this.outlineMat.opacity = 0.75 + Math.sin(t * 5) * 0.2;
    this.life.update(t, dt, k.night); this.fx.update(dt);
    this.adapt(dt);
  }
  // Baja la resolución si el equipo no da para más
  adapt(dt) {
    if (document.hidden || this.locked) return; this.frames.push(dt); if (this.frames.length < 90) return;
    const avg = this.frames.sort((a, b) => a - b)[45]; this.frames = [];
    if (avg > 0.03 && this.ratio > 0.75) { this.ratio = Math.max(0.75, this.ratio * 0.8); this.resize(); }
  }
  render() { this.renderer.render(this.scene, this.camera); }

  // ---------- Miniaturas de la tienda, con la misma geometría del juego ----------
  thumbnails(size = 168, pad = 1) {
    const r = this.renderer, out = {}, s = 0.56, vs = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, z], i) => ({ i, x, z, cells: [0], edges: [i, (i + 3) % 4] }));
    const grid = { vertices: vs, edges: [0, 1, 2, 3].map((i) => ({ i, a: i, b: (i + 1) % 4, cells: [0] })), cells: [{ i: 0, v: [0, 1, 2, 3], e: [0, 1, 2, 3], n: [-1, -1, -1, -1], around: [], x: 0, z: 0, r: s, d: 0 }] };
    const sc = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff3dc', 2.6); sun.position.set(3, 5, 4); sc.add(sun, new THREE.HemisphereLight('#eef8ff', '#d8c9ae', 1.7));
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50), cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d');
    r.setPixelRatio(1); r.setSize(size, size, false); r.setClearColor(0, 0); const night = uniforms.uNight.value; uniforms.uNight.value = 0; const sh = r.shadowMap.enabled; r.shadowMap.enabled = false;
    const mat = cityMaterial(); r.clippingPlanes = [new THREE.Plane(new V3(0, 1, 0), -0.02)];
    const shot = (key, floors, seed = 11, road = false) => {
      const b = new Builder(grid, seed); if (road) b.road = (i) => i === -2; grid.cells[0].n = road ? [-1, -2, -1, -2] : [-1, -1, -1, -1]; b.prepare({ 0: floors }); const w = b.build(0), g = new THREE.Group(); g.add(new THREE.Mesh(toGeometry(w), mat));
      for (const a of w.anim) { const m = a.t === 'sails' ? new THREE.Mesh(this.life.geo.blades, mat) : a.t === 'wheel' ? new THREE.Mesh(this.life.geo.wheel, mat) : null; if (m) { m.position.set(a.x, a.y, a.z); m.rotation.y = -a.a + (a.t === 'sails' ? Math.PI / 2 : 0); m.rotation.z = 0.4; g.add(m); } }
      sc.add(g); const bx = new THREE.Box3().setFromObject(g); bx.min.y = 0; const ctr = bx.getCenter(new V3()), h = bx.max.y - bx.min.y, q = Math.max(h * 0.62, 0.95) * pad; Object.assign(cam, { left: -q, right: q, top: q, bottom: -q }); cam.updateProjectionMatrix(); cam.position.set(ctr.x + 6, ctr.y + 5, ctr.z + 8); cam.lookAt(ctr.x, ctr.y, ctr.z);
      r.render(sc, cam); x.clearRect(0, 0, size, size); x.drawImage(r.domElement, 0, 0, size, size); out[key] = cv.toDataURL('image/png'); sc.remove(g);
    };
    for (const t in TYPES) { shot(t, [[t, TYPES[t].colors ? { casita: 2, palafito: 0, pisos: 3 }[t] ?? 1 : 0]], t === 'molino' ? 5 : 11, !!TYPES[t].road); if (TYPES[t].colors) HOUSE_COLORS.forEach((_, i) => shot(t + i, [[t, i]])); }
    uniforms.uNight.value = night; r.shadowMap.enabled = sh; r.clippingPlanes = []; this.resize(); return out;
  }
}
