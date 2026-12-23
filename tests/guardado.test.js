import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
const { CloudSync, sanitize, encode, decode, saveLocal, loadLocal, isFresh } = await import('../src/cloud/sync.js');
const { newState } = await import('../src/core/game.js');
beforeEach(() => mem.clear());

class FakeCloud {
  doc = null; fail = false;
  async load() { if (this.fail) throw new Error('offline'); return this.doc && { ...this.doc }; }
  async save(d, base) { if (this.fail) throw new Error('offline'); const rev = this.doc?.rev || 0; if (rev !== base) throw Object.assign(new Error('conflict'), { code: 'conflict' }); this.doc = { ...d, rev: rev + 1 }; return rev + 1; }
}
const town = (play, name = 'A') => newState(3, { play, name, earned: 100 + play, cells: { 5: [['casa', 1]] } });
function device(cloud, state, pick) {
  const d = { state, asked: 0, status: '' };
  d.sync = new CloudSync({ adapter: cloud, getState: () => d.state, summary: (s) => ({ name: s.name, pop: 4, tier: s.tier, play: s.play }), apply: (s) => { d.state = s; }, ask: async () => { d.asked++; return pick; }, onStatus: (s) => { d.status = s; } });
  return d;
}
const user = { uid: 'u1' };

test('primera vez: sube la partida local', async () => { const c = new FakeCloud(), d = device(c, town(100)); await d.sync.login(user); assert.equal(c.doc.rev, 1); assert.equal(JSON.parse(c.doc.data).name, 'A'); assert.equal(d.status, 'ok'); });
test('dispositivo nuevo sin partida: baja la de la cuenta sin preguntar', async () => { const c = new FakeCloud(); c.doc = { rev: 4, data: JSON.stringify(town(900, 'Nube')) }; const d = device(c, newState(9)); await d.sync.login(user); assert.equal(d.state.name, 'Nube'); assert.equal(d.asked, 0); });
test('volver al mismo navegador: sigue la local y no pregunta', async () => { const c = new FakeCloud(), d = device(c, town(100)); await d.sync.login(user); d.state = town(500); const e = device(c, d.state); await e.sync.login(user); assert.equal(e.asked, 0); assert.equal(c.doc.rev, 2); assert.equal(JSON.parse(c.doc.data).play, 500); });
test('dos partidas distintas: pregunta y respeta la elección', async () => {
  for (const pick of ['local', 'remote']) { mem.clear(); const c = new FakeCloud(); c.doc = { rev: 2, data: JSON.stringify(town(900, 'Nube')) }; const d = device(c, town(300, 'Local'), pick); await d.sync.login(user); assert.equal(d.asked, 1); assert.equal(d.state.name, pick === 'local' ? 'Local' : 'Nube'); assert.equal(JSON.parse(c.doc.data).name, d.state.name); }
});
test('si otro dispositivo guardó mientras tanto, no se pisa', async () => { const c = new FakeCloud(), d = device(c, town(100), 'remote'); await d.sync.login(user); c.doc = { rev: 7, data: JSON.stringify(town(999, 'Otro')) }; d.state = town(400); await d.sync.push(); assert.equal(d.asked, 1); assert.equal(d.state.name, 'Otro'); assert.equal(c.doc.rev, 7); });
test('sin conexión: avisa, no pierde nada y luego se recupera', async () => { const c = new FakeCloud(), d = device(c, town(100)); await d.sync.login(user); c.fail = true; d.state = town(300); await d.sync.push(); assert.equal(d.status, 'error'); assert.equal(d.state.play, 300); c.fail = false; await d.sync.push(); assert.equal(d.status, 'ok'); assert.equal(JSON.parse(c.doc.data).play, 300); });
test('sin conexión al entrar: se reintenta en el siguiente guardado', async () => { const c = new FakeCloud(); c.fail = true; const d = device(c, town(100)); await d.sync.login(user); assert.equal(d.status, 'error'); c.fail = false; await d.sync.push(); assert.equal(c.doc?.rev, 1); });

test('la partida sobrevive al navegador y al código', () => { const s = town(50, 'Peñíscola'); saveLocal(s); assert.deepEqual(loadLocal(), s); assert.deepEqual(decode(encode(s)), s); assert.ok(isFresh(newState())); assert.ok(!isFresh(s)); });
test('los datos corruptos o manipulados se descartan', () => {
  for (const x of [null, {}, 'hola', { v: 99, seed: 1 }]) assert.equal(sanitize(x), null); assert.equal(decode('no-es-un-código'), null);
  const s = sanitize({ v: 1, seed: 3, coins: NaN, tier: 500, ring: -4, name: '<img onerror=x>'.repeat(9), up: ['nope', 'pint1', 'pint1'], cells: { 1: [['bomba', 0], ['casa', 99]], x: [['casa', 0]], 2: 'hola', 3: [['faro', 0], ['casa', 0]], __proto__: [['casa', 0]] } });
  assert.equal(s.coins, 0); assert.equal(s.tier, 8); assert.equal(s.ring, 0); assert.ok(s.name.length <= 22); assert.deepEqual(s.up, ['pint1']); assert.deepEqual(Object.keys(s.cells), ['1', '3']); assert.deepEqual(s.cells[1], [['casa', 7]]); assert.equal(s.cells[3].length, 1);
});

test('una partida de una versión más nueva no se carga ni se pisa', async () => { const c = new FakeCloud(); c.doc = { rev: 5, data: JSON.stringify({ ...town(900), v: 99 }) }; const d = device(c, town(300)); await d.sync.login(user); await d.sync.push(); assert.equal(c.doc.rev, 5); assert.equal(d.status, 'error'); assert.equal(d.state.play, 300); });

test('al volver, trae lo jugado en otro dispositivo sin preguntar; si no hay nada nuevo, sigue igual', async () => {
  const c = new FakeCloud(), d = device(c, town(100)); await d.sync.login(user); await d.sync.refresh(); assert.equal(d.state.name, 'A'); assert.equal(c.doc.rev, 1);
  c.doc = { rev: 2, data: JSON.stringify(town(700, 'Móvil')) }; await d.sync.refresh(); assert.equal(d.state.name, 'Móvil'); assert.equal(d.asked, 0);
  d.state = town(760, 'Móvil'); await d.sync.push(); assert.equal(c.doc.rev, 3);
});
