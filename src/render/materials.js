import * as THREE from 'three';

export const uniforms = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uGlow: { value: new THREE.Color('#ffc977') },
  uSky: { value: new THREE.Color('#cfe9f2') },
  uPopA: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, -1)) },
  uPopS: { value: Array.from({ length: 6 }, () => new THREE.Vector2(1, 1)) },
};

const VERT_HEAD = /* glsl */`
attribute vec3 aInfo; varying vec3 vInfo; varying vec3 vW;
uniform float uTime; uniform vec4 uPopA[6]; uniform vec2 uPopS[6];
`;
const VERT_BODY = /* glsl */`
vInfo = aInfo;
for (int i = 0; i < 6; i++) if (abs(aInfo.z - uPopA[i].w) < 0.5 && transformed.y > uPopA[i].y - 0.06) {
  transformed.y = uPopA[i].y + (transformed.y - uPopA[i].y) * uPopS[i].y;
  transformed.xz = uPopA[i].xz + (transformed.xz - uPopA[i].xz) * uPopS[i].x;
}
if (abs(aInfo.x - 5.0) < 0.5) transformed.x += sin(uTime * 1.3 + transformed.x * 1.7 + transformed.z * 2.1) * 0.022 * max(0.0, transformed.y - 0.4);
vW = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;
const FRAG_HEAD = /* glsl */`
varying vec3 vInfo; varying vec3 vW; uniform float uNight; uniform float uTime; uniform vec3 uGlow; uniform vec3 uSky;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
`;
const FRAG_COLOR = /* glsl */`
float k = floor(vInfo.x + 0.5);
float along = vW.x * 0.8 + vW.z * 1.1;
if (k == 2.0) { // tejas
  float ry = vW.y * 11.0, row = floor(ry), f = fract(ry);
  float cx = along * 7.0 + mod(row, 2.0) * 0.5;
  float fade = 1.0 - smoothstep(22.0, 46.0, distance(cameraPosition, vW));
  float t = h21(vec2(floor(cx), row));
  diffuseColor.rgb *= 1.0 + fade * ((t - 0.5) * 0.16 - 0.22 * smoothstep(0.25, 0.0, f) + 0.05);
} else if (k == 4.0) { // ladrillo
  float ry = vW.y * 13.0, row = floor(ry), cx = (vW.x + vW.z) * 6.0 + mod(row, 2.0) * 0.5;
  float fade = 1.0 - smoothstep(18.0, 40.0, distance(cameraPosition, vW));
  float j = min(smoothstep(0.0, 0.14, fract(ry)), smoothstep(0.0, 0.08, fract(cx)));
  diffuseColor.rgb *= mix(1.0, (0.93 + 0.12 * h21(vec2(floor(cx), row))) * mix(0.88, 1.0, j), fade);
} else if (k == 6.0) { // losas
  vec2 p = mat2(0.88, -0.47, 0.47, 0.88) * vW.xz * 3.4 + vInfo.y * 7.0; p.x += mod(floor(p.y + vW.y * 5.0), 2.0) * 0.5; p.y += vW.y * 5.0;
  float fade = 1.0 - smoothstep(20.0, 44.0, distance(cameraPosition, vW));
  vec2 f = fract(p); float j = min(smoothstep(0.0, 0.07, f.x), smoothstep(0.0, 0.07, f.y));
  diffuseColor.rgb *= mix(1.0, (0.94 + 0.12 * h21(floor(p))) * mix(0.9, 1.0, j), fade);
} else if (k == 7.0) { // cal
  diffuseColor.rgb *= 0.95 + 0.1 * vn(vec2(along * 2.3, vW.y * 2.6)) ;
} else if (k == 1.0) {
  diffuseColor.rgb = mix(diffuseColor.rgb, uSky, 0.35 + 0.25 * fract(vW.y * 1.7));
}
`;
const FRAG_EMIT = /* glsl */`
if (k == 1.0) {
  float on = smoothstep(0.0, 0.08, uNight * 1.05 - fract(vInfo.y * 7.13) * 0.9 - 0.12);
  totalEmissiveRadiance += uGlow * on * (0.95 + 0.05 * sin(uTime * 2.0 + vInfo.y * 40.0));
}
if (k == 3.0) totalEmissiveRadiance += diffuseColor.rgb * (0.18 + uNight * 0.9);
`;

export function cityMaterial(opts = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...opts });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + VERT_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_BODY);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>' + FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + FRAG_EMIT);
  };
  return m;
}

export function toGeometry(w) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(w.pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(w.nrm), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(w.col), 3));
  g.setAttribute('aInfo', new THREE.BufferAttribute(new Float32Array(w.info), 3));
  return g;
}

export const SHORE_SIZE = 48;
export const waterUniforms = {
  uShore: { value: null },
  uDeep: { value: new THREE.Color('#3f9fb0') }, uShallow: { value: new THREE.Color('#8edccf') },
  uFoam: { value: new THREE.Color('#ffffff') }, uHorizon: { value: new THREE.Color('#dff1ee') },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color('#fff') },
  uTime: uniforms.uTime, uNight: uniforms.uNight,
};
export function waterMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, waterUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec3 vW; uniform sampler2D uShore; uniform vec3 uDeep, uShallow, uFoam, uHorizon, uSunDir, uSunCol; uniform float uTime, uNight;
      vec2 h22(vec2 p){ vec3 a = fract(p.xyx * vec3(.1031,.1030,.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
      float h1(vec2 p){ return h22(p).x; }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
    `).replace('#include <color_fragment>', /* glsl */`
      vec2 p = vW.xz; float t = uTime;
      vec2 uv = p / ${SHORE_SIZE.toFixed(1)} + 0.5;
      float d = (uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) ? texture2D(uShore, uv).r * 6.0 : 6.0;
      float dist = distance(cameraPosition, vW);
      float n = vn(p * 0.35 + vec2(t * 0.06, -t * 0.04)) * 0.65 + vn(p * 0.9 - vec2(t * 0.09, t * 0.05)) * 0.35;
      vec3 col = mix(uShallow, uDeep, smoothstep(0.1, 3.4, d + (n - 0.5) * 1.1));
      col = mix(col, uDeep * 0.9, smoothstep(12.0, 60.0, length(p)) * 0.6);
      col *= 0.95 + 0.12 * n;
      // Rizos suaves, como pinceladas
      vec2 q = p * vec2(0.9, 2.6) + vec2(t * 0.12 + n * 1.6, n * 1.2);
      float stroke = smoothstep(0.78, 0.86, vn(q)) * (1.0 - smoothstep(20.0, 55.0, dist));
      col = mix(col, mix(uShallow, uFoam, 0.5), stroke * 0.16);
      // Espuma en la orilla: un borde fijo y ondas que se alejan
      float wob = (vn(p * 2.4 + t * 0.15) - 0.5) * 0.16;
      float foam = 1.0 - smoothstep(0.05, 0.11, d + wob * 0.7);
      float ph = d * 1.9 - t * 0.22 + wob * 2.2;
      foam += smoothstep(0.86, 0.94, sin(ph * 6.2831) * 0.5 + 0.5) * smoothstep(1.25, 0.25, d) * 0.55 * step(0.02, d);
      col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.85);
      diffuseColor.rgb = col;
    `).replace('#include <emissivemap_fragment>', /* glsl */`
      vec3 V = normalize(cameraPosition - vW);
      vec3 N = normalize(vec3((vn(p * 5.2 + t * 0.6) - 0.5) * 0.5, 1.0, (vn(p * 5.2 + 17.0 - t * 0.5) - 0.5) * 0.5));
      float sp = pow(max(0.0, dot(N, normalize(V + uSunDir))), 260.0);
      totalEmissiveRadiance += uSunCol * smoothstep(0.35, 0.7, sp) * 0.3 * (1.0 - foam);
    `).replace('#include <opaque_fragment>', /* glsl */`
      float far = smoothstep(45.0, 135.0, length(vW.xz));
      outgoingLight = mix(outgoingLight, uHorizon, far);
      #include <opaque_fragment>`);
  };
  return m;
}
