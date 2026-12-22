import * as THREE from 'three';

const MAX = 420;
/* Un único sistema de partículas para humo, confeti, chispas, gotas y notas. */
export class Particles {
  constructor() {
    this.list = [];
    const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uPx: { value: 800 } },
      vertexShader: `attribute vec4 aCol; attribute vec2 aSize; varying vec4 vC; varying float vS; uniform float uPx;
        void main(){ vC=aCol; vS=aSize.y; vec4 m = modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*m; gl_PointSize = aSize.x*uPx/-m.z; }`,
      fragmentShader: `varying vec4 vC; varying float vS;
        void main(){ vec2 p = gl_PointCoord-0.5; float a;
          if (vS < 0.5) a = smoothstep(0.5,0.15,length(p));
          else if (vS < 1.5) a = step(max(abs(p.x),abs(p.y)*1.7),0.42);
          else { float head = smoothstep(0.17,0.13,length((p-vec2(-0.12,0.24))*vec2(0.85,1.15))); float stem = step(abs(p.x-0.02),0.03)*step(-0.4,p.y)*step(p.y,0.24); float flag = step(abs(p.y+0.33-(p.x-0.02)*0.7),0.07)*step(0.0,p.x)*step(p.x,0.26); a = max(max(head,stem),flag); }
          if (a*vC.a < 0.01) discard; gl_FragColor = vec4(vC.rgb, a*vC.a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.c = new THREE.Color();
  }
  emit(o) {
    if (this.list.length >= MAX) return;
    const c = this.c.set(o.color || '#fff');
    this.list.push({ x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, g: o.g || 0, r: c.r, gc: c.g, b: c.b, a: o.a ?? 1, s: o.size || 0.1, grow: o.grow || 0, life: o.life || 1, t: 0, shape: o.shape || 0, drag: o.drag || 0 });
  }
  burst(x, y, z, n, colors, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = (o.speed || 1.6) * (0.4 + Math.random() * 0.8);
      this.emit({ x, y, z, vx: Math.cos(a) * v * 0.6, vz: Math.sin(a) * v * 0.6, vy: (o.up || 2) * (0.6 + Math.random() * 0.7), g: o.g ?? -5, life: (o.life || 0.9) * (0.7 + Math.random() * 0.6), size: (o.size || 0.12) * (0.7 + Math.random() * 0.6), color: colors[i % colors.length], shape: o.shape || 0, drag: o.drag || 0.5 });
    }
  }
  update(dt) {
    const P = this.g.attributes.position.array, C = this.g.attributes.aCol.array, S = this.g.attributes.aSize.array;
    let n = 0;
    this.list = this.list.filter((p) => (p.t += dt) < p.life);
    for (const p of this.list) {
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const f = p.t / p.life;
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z;
      C[n * 4] = p.r; C[n * 4 + 1] = p.gc; C[n * 4 + 2] = p.b; C[n * 4 + 3] = p.a * Math.min(1, f * 8) * (1 - f * f);
      S[n * 2] = p.s + p.grow * p.t; S[n * 2 + 1] = p.shape; n++;
    }
    this.g.setDrawRange(0, n);
    for (const a of ['position', 'aCol', 'aSize']) this.g.attributes[a].needsUpdate = true;
  }
}
