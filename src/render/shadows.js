import * as THREE from 'three';

/*
  Algunos motores gráficos (por ejemplo, el simulador de iOS) comparan mal la profundidad y dejan todo en sombra.
  Antes de empezar se pinta una escena mínima, medio suelo al sol y medio tapado, y se usa el primer método que acierta.
*/
export function chooseShadows(renderer) {
  const map = renderer.shadowMap;
  map.enabled = true;
  for (const type of [THREE.PCFShadowMap, THREE.BasicShadowMap]) if (works(renderer, type)) return type;
  map.enabled = false;
  return null;
}

function works(renderer, type) {
  const map = renderer.shadowMap, auto = map.autoUpdate, target = new THREE.WebGLRenderTarget(16, 16);
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff', 3);
  sun.position.set(0.2, 5, 0.3); sun.castShadow = true; sun.shadow.mapSize.set(256, 256); sun.shadow.bias = -0.002;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 10 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial()); floor.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4, 0.4, 8).translate(2, 1.5, 0), new THREE.MeshLambertMaterial()); roof.castShadow = true;
  scene.add(sun, sun.target, floor, roof);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 5); cam.up.set(0, 0, -1); cam.position.set(0, 0.6, 0); cam.lookAt(0, 0, 0); // por debajo del techo
  map.type = type; map.autoUpdate = true;
  const px = new Uint8Array(16 * 16 * 4);
  renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, 16, 16, px); renderer.setRenderTarget(null);
  map.autoUpdate = auto;
  const at = (x) => px[(8 * 16 + x) * 4], ok = at(2) > 60 && at(13) < at(2) * 0.5;
  for (const m of [floor, roof]) { m.geometry.dispose(); m.material.dispose(); } sun.shadow.dispose(); target.dispose();
  return ok;
}
