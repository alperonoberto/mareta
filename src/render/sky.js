import * as THREE from 'three';

/* Ciclo de día. t en [0,1): amanecer → mañana → tarde dorada → noche. */
const KEYS = [
  [0.00, '#f7c9b8', '#fde6cf', '#ffd0a0', 2.0, '#ffeee4', '#d9bfb4', 1.95, '#69adb9', '#b9e4d6', 0.35],
  [0.12, '#8fd0e6', '#eaf6ee', '#fff0d2', 2.9, '#f0f8ff', '#e6d3bd', 2.35, '#5fb9c6', '#a9ead9', 0],
  [0.40, '#7cc8e4', '#e4f4ee', '#fff4dd', 3.0, '#f0f8ff', '#ead6be', 2.4, '#58b4c4', '#a4e8da', 0],
  [0.54, '#f0b58e', '#ffe3b8', '#ffcf9c', 2.6, '#fff0e6', '#dcb4a6', 2.1, '#73aebd', '#c9ddd6', 0.12],
  [0.63, '#8d7fb5', '#f7b6a0', '#ff9d7a', 1.2, '#e4cfe8', '#a487a0', 1.75, '#5f7eab', '#a0bdd0', 0.7],
  [0.70, '#2e3f73', '#6c7bb0', '#c4ccff', 1.0, '#bcc3ea', '#78769c', 1.6, '#6585a8', '#9bbccb', 1],
  [0.93, '#2f4279', '#7a86b8', '#c4ccff', 1.0, '#bcc3ea', '#78769c', 1.6, '#6888ab', '#9dbecd', 1],
  [1.00, '#f7c9b8', '#fde6cf', '#ffd0a0', 2.0, '#ffeee4', '#d9bfb4', 1.95, '#69adb9', '#b9e4d6', 0.35],
].map((k) => k.map((v) => (typeof v === 'string' ? new THREE.Color(v) : v)));

export const DAY_SECONDS = 540;
export const MOMENTS = { dia: 0.28, tarde: 0.545, noche: 0.8 };

export function sampleSky(t, out) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= t) i++;
  const a = KEYS[i], b = KEYS[i + 1], f = THREE.MathUtils.smoothstep(t, a[0], b[0]);
  const names = ['top', 'horizon', 'sun', 'sunI', 'hemiSky', 'hemiGround', 'hemiI', 'deep', 'shallow', 'night'];
  names.forEach((n, j) => {
    const x = a[j + 1], y = b[j + 1];
    if (typeof x === 'number') out[n] = x + (y - x) * f; else (out[n] ||= new THREE.Color()).copy(x).lerp(y, f);
  });
  const day = t < 0.66, u = day ? t / 0.66 : (t - 0.66) / 0.34;
  const az = day ? 2.75 - u * 1.9 : 2.3 - u * 0.8, el = 0.55 + Math.sin(u * Math.PI) * 0.35;
  out.fade = Math.min(1, u * 9 + 0.12, (1 - u) * 9 + 0.12);
  (out.dir ||= new THREE.Vector3()).set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  return out;
}

export function skyDome() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 uTop, uHor; uniform float uNight, uTime;
      float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      void main(){ vec3 d = normalize(vP); float y = max(0.0, d.y);
        vec3 c = mix(uHor, uTop, pow(smoothstep(0.0, 0.75, y), 0.7));
        vec2 g = vec2(atan(d.z,d.x)*40.0, d.y*60.0); vec2 id = floor(g); vec2 f = fract(g)-0.5;
        float s = step(0.965, h(id)) * smoothstep(0.16, 0.02, length(f)) * (0.6+0.4*sin(uTime*1.5+h(id+3.0)*30.0));
        c += s * uNight * smoothstep(0.08,0.3,y);
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 20), m);
  mesh.renderOrder = -10;
  return mesh;
}
