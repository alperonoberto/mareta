import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.__BUILD__ = 100; globalThis.__VERSION__ = '1.2.0';
const { decide, newest } = await import('../src/update.js');
const info = { build: 200, nativo: 3, file: 'mareta-200.zip', checksum: 'a'.repeat(64) };

test('la app solo descarga versiones más nuevas y compatibles', () => {
  const me = { build: 100, native: 3 };
  assert.equal(decide(info, me), 'descargar'); assert.equal(decide({ ...info, build: 100 }, me), 'nada'); assert.equal(decide({ ...info, build: 50 }, me), 'nada');
  assert.equal(decide({ ...info, nativo: 4 }, me), 'reinstalar'); assert.equal(decide(info, { ...me, bad: 200 }), 'nada', 'una versión que falló no se reintenta');
  for (const x of [null, {}, { ...info, file: '../otra.zip' }, { ...info, file: 'https://otro.sitio/x.zip' }, { ...info, checksum: '' }, { ...info, build: 'x' }]) assert.equal(decide(x, me), 'nada');
});
test('de lo descargado estrena lo más nuevo que esté sano', () => {
  const b = (version, status = 'success') => ({ id: version, version, status });
  assert.equal(newest([b('150'), b('200'), b('90'), b('300', 'error'), b('250', 'downloading'), b('builtin')], 100).version, '200');
  assert.equal(newest([b('200')], 100, 200), null); assert.equal(newest([b('100')], 100), null); assert.equal(newest([], 100), null);
});
