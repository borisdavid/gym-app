const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../site/js/logic.js');
const { CATALOG, MUSCLES } = require('../site/js/catalog.js');

const sess = (id, at, items, extra) => ({ id, status: 'done', startedAt: at, items, ...extra });
const set = (x, w, r) => ({ x, w, r });

test('nombres à la française', () => {
  assert.equal(L.parseNum('62,5'), 62.5);
  assert.equal(L.parseNum('0'), 0);
  for (const bad of ['', '-5', 'abc', '1,2,3', '.']) assert.equal(L.parseNum(bad), null);
  assert.equal(L.fmt(62.5), '62,5');
});

test('une machine de remplacement garde son propre historique', () => {
  const sessions = {
    a: sess('a', 1, [{ sets: [set('presse', 100, 10), set('presse', 100, 9)] }]),
    b: sess('b', 2, [{ sets: [set('presse', 105, 8), set('hack', 60, 10)] }]),
  };
  assert.deepEqual(L.lastPerf(sessions, 'hack').sets, [set('hack', 60, 10)]);
  assert.deepEqual(L.lastPerf(sessions, 'presse').sets, [set('presse', 105, 8)]);
  assert.equal(L.lastPerf(sessions, 'squat'), null);
  assert.equal(L.lastPerf(sessions, 'presse', sessions.b).at, 1);
});

test('valeurs proposées pour la série suivante', () => {
  const last = { sets: [set('p', 60, 10), set('p', 65, 8), set('p', 65, 7)] };
  const item = (sets) => ({ exId: 'p', repMin: 8, sets });
  assert.deepEqual(L.prefill(item([]), last), { w: 60, r: 10 });
  assert.deepEqual(L.prefill(item([set('p', 60, 10)]), last), { w: 65, r: 8 });
  assert.deepEqual(L.prefill(item([set('p', 62.5, 10)]), last), { w: 62.5, r: 8 });
  assert.deepEqual(L.prefill(item([]), null), { w: null, r: 8 });
  assert.deepEqual(L.prefill(item([set('autre', 20, 10)]), last), { w: 60, r: 10 });
});

test('la séance proposée suit la dernière faite et saute les jours vides', () => {
  const day = (id, n) => ({ id, items: Array(n).fill({}) });
  const programs = { p: { id: 'p', order: 1, days: [day('a', 1), day('vide', 0), day('b', 1)] } };
  assert.equal(L.nextDay(programs, {}).day.id, 'a');
  const s = (dayId) => ({ s: sess('s', 1, [], { programId: 'p', dayId }) });
  assert.equal(L.nextDay(programs, s('a')).day.id, 'b');
  assert.equal(L.nextDay(programs, s('b')).day.id, 'a');
  assert.equal(L.nextDay({}, s('a')), null);
});

test('fusion : le plus récent gagne, rien en attente ne se perd', () => {
  const d = (updatedAt, v) => ({ updatedAt, v });
  // modifié hors ligne, plus récent que le serveur
  assert.equal(L.merge({ x: d(5, 'tel') }, { x: d(3, 'pc') }, { x: { at: 5 } }, true).docs.x.v, 'tel');
  // le PC a modifié après : l'envoi en attente est abandonné
  const m = L.merge({ x: d(5, 'tel') }, { x: d(9, 'pc') }, { x: { at: 5 } }, true);
  assert.equal(m.docs.x.v, 'pc');
  assert.deepEqual(m.dropped, ['x']);
  // créé hors ligne, encore inconnu du serveur
  assert.ok(L.merge({ x: d(5) }, {}, { x: { at: 5 } }, true).docs.x);
  // supprimé ailleurs
  assert.equal(L.merge({ x: d(5) }, {}, {}, true).docs.x, undefined);
  // une réponse incomplète n'efface rien
  assert.ok(L.merge({ x: d(5) }, {}, {}, false).docs.x);
  // supprimé ici, pas encore envoyé
  assert.equal(L.merge({}, { x: d(3) }, { x: { at: 5, del: true } }, true).docs.x, undefined);
});

test('catalogue : ids uniques et muscles connus', () => {
  assert.equal(new Set(CATALOG.map((c) => c.id)).size, CATALOG.length);
  for (const c of CATALOG) for (const m of c.muscles) assert.ok(MUSCLES.includes(m), m);
});
