import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firebaseConfig } from '../src/cloud/config.js';

test('la configuración de Firebase se exporta completa o vacía', () => {
  const v = ['apiKey', 'authDomain', 'projectId', 'appId'].map((k) => firebaseConfig[k]);
  assert.ok(v.every((x) => typeof x === 'string'));
  assert.ok(v.every(Boolean) || !v.some(Boolean), 'faltan valores');
});

test('config.js no contiene secretos de servidor', () => {
  assert.doesNotMatch(readFileSync(new URL('../src/cloud/config.js', import.meta.url), 'utf8'), /private_key|BEGIN [A-Z ]*PRIVATE|client_secret['"]?\s*:|GOCSPX-/);
});
