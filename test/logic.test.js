const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../site/js/logic.js');
const { CATALOG, MUSCLES, TEMPLATES } = require('../site/js/catalog.js');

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
  assert.deepEqual(L.prefill(item([set('p', 62.5, 10)]), last), { w: 65, r: 8 }, 'toujours la dernière séance, même si la charge du jour a changé');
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

test('modèles : chaque exercice et remplacement existe au catalogue', () => {
  const ids = new Set(CATALOG.map((c) => c.id));
  for (const t of TEMPLATES) for (const d of t.days) for (const i of d.items) {
    for (const x of [i.exId, ...i.alts]) assert.ok(ids.has(x), x);
    assert.ok(!i.alts.includes(i.exId) && i.repMin <= i.repMax);
  }
  const a = L.fromTemplate(TEMPLATES[0], 1), b = L.fromTemplate(TEMPLATES[0], 2);
  a.days[0].items[0].alts.push('x');
  assert.ok(!b.days[0].items[0].alts.includes('x') && a.days[0].id !== b.days[0].id);
});

test("exercice suivant : d'abord après, puis un oublié, sinon rien", () => {
  const it = (id, n) => ({ id, target: 1, sets: Array(n).fill({}) });
  assert.equal(L.nextItem([it('a', 0), it('b', 0), it('c', 0)], 'b').id, 'c');
  assert.equal(L.nextItem([it('a', 0), it('b', 0), it('c', 1)], 'b').id, 'a');
  assert.equal(L.nextItem([it('a', 1), it('b', 0)], 'b'), null);
});

const live = (type, more) => {
  const i = L.newItem('p'); L.setType(i, type); Object.assign(i, more);
  return L.toSessionItem(i);
};

test('top set puis back-off : charge allégée, puis celle de la dernière fois', () => {
  const i = live('top');
  assert.equal(i.target, 3);
  assert.equal(L.record(i, { w: 100, r: 6 }, 1), 'rest');
  assert.deepEqual(L.prefill(i, null), { w: 85, r: 8 });
  assert.deepEqual(L.goal(i, 1), { repMin: 8, repMax: 12 });
  const last = { sets: [{ x: 'p', w: 100, r: 5, k: 'top' }, { x: 'p', w: 80, r: 11, k: 'back' }] };
  assert.deepEqual(L.prefill(i, last), { w: 80, r: 11 });
  // même si le top set du jour a changé
  last.sets[0].w = 95;
  assert.equal(L.prefill(i, last).w, 80);
  // la dernière fois était en séries classiques : pas de back-off à la charge du top set
  assert.equal(L.prefill(i, { sets: [set('p', 100, 8), set('p', 100, 8)] }).w, 85);
});

test('rest-pause : pauses courtes jusqu\'au total, ou arrêt choisi', () => {
  const i = live('restpause', { sets: 2 });
  assert.equal(L.record(i, { w: 50, r: 12 }, 1), 'pause');
  assert.equal(L.isFull(i), false);
  assert.deepEqual(L.prefill(i, null), { w: 50, r: 6 });
  assert.equal(L.record(i, { w: 50, r: 5 }, 2), 'pause');
  assert.equal(L.prefill(i, null).r, 3);
  assert.equal(L.record(i, { w: 50, r: 3 }, 3), 'rest');
  assert.equal(L.fmtSet(i.sets[0]), '50 kg × 20 (12+5+3)');
  L.record(i, { w: 50, r: 10 }, 4); L.closeSet(i);
  assert.equal(L.isFull(i), true);
});

test('myo match : chaque série refait les reps de la première', () => {
  const i = live('myo');
  assert.equal(L.record(i, { w: 40, r: 15 }, 1), 'rest', 'la première est une série normale');
  assert.deepEqual(L.goal(i, 1), { repMin: 15, repMax: 15 });
  assert.deepEqual(L.prefill(i, null), { w: 40, r: 15 });
  assert.equal(L.record(i, { w: 40, r: 9 }, 2), 'pause');
  assert.equal(L.record(i, { w: 40, r: 6 }, 3), 'rest');
  assert.equal(L.record(i, { w: 40, r: 15 }, 4), 'rest');
  assert.equal(L.isFull(i), true);
});

test('drop set : seulement sur la dernière série, ou sur chacune', () => {
  const i = live('straight', { sets: 2, drop: { n: 2, pct: 20, each: false } });
  assert.equal(L.record(i, { w: 60, r: 10 }, 1), 'rest');
  assert.equal(L.record(i, { w: 60, r: 10 }, 2), 'drop');
  assert.deepEqual(L.prefill(i, null), { w: 47.5, r: 6 });
  assert.equal(L.record(i, { w: 47.5, r: 7 }, 3), 'drop');
  assert.equal(L.record(i, { w: 37.5, r: 6 }, 4), 'rest');
  assert.equal(L.isFull(i), true);
  assert.equal(L.fmtSet(i.sets[1]), '60 kg × 10, puis 47,5 kg × 7, puis 37,5 kg × 6');
  assert.equal(L.stats({ items: [i], startedAt: 0 }).volume, 600 + 600 + 47.5 * 7 + 37.5 * 6);
  const t = live('top', { drop: { n: 1, pct: 20, each: true } });
  assert.equal(L.record(t, { w: 100, r: 5 }, 1), 'rest', 'jamais après le top set');
  assert.equal(L.record(t, { w: 85, r: 10 }, 2), 'drop');
});

test('changer de type retire les réglages devenus inutiles', () => {
  const i = L.newItem('p'); i.drop = { n: 1, pct: 20 };
  L.setType(i, 'top'); assert.ok(i.back && i.drop);
  L.setType(i, 'myo'); assert.ok(!i.back && !i.drop && i.pause === 15);
  // un exercice d'avant les types reste classique
  assert.equal(L.summary({ sets: 3, repMin: 8, repMax: 12 }), '3 × 8 à 12 reps');
});

test('la référence est la dernière fois dans la même séance du même programme', () => {
  const it = (id, ...sets) => ({ id, exId: 'p', sets });
  const now = { id: 'n', startedAt: 9, programId: 'A', dayId: 'lourd', items: [it('1')] };
  const sessions = {
    a: sess('a', 1, [it('1', set('p', 100, 5))], { programId: 'A', dayId: 'lourd' }),
    b: sess('b', 2, [it('1', set('p', 60, 15))], { programId: 'A', dayId: 'léger' }),
    c: sess('c', 3, [it('1', set('p', 80, 10))], { programId: 'B', dayId: 'x' }),
    futur: sess('futur', 12, [it('1', set('p', 1, 1))], { programId: 'A', dayId: 'lourd' }),
  };
  const ref = (n) => L.lastPerf(sessions, 'p', n, n.items[0]).sets[0].w;
  assert.equal(ref(now), 100);
  assert.equal(ref({ ...now, dayId: 'nouveau' }), 60, 'sinon le même programme');
  assert.equal(ref({ ...now, programId: 'C' }), 80, 'sinon la plus récente');
  assert.deepEqual(L.history(sessions, 'p', now).map((h) => h.at), [3, 2, 1], 'toutes les séances, la plus récente d\'abord');
});

test('un exercice présent deux fois se compare à la même place', () => {
  const day = { programId: 'A', dayId: 'd' }, it = (id, ...sets) => ({ id, exId: 'p', sets });
  const old = { a: sess('a', 1, [it('1', set('p', 100, 5), set('p', 100, 4)), it('2', set('p', 60, 15))], day) };
  const now = { id: 'n', startedAt: 9, ...day, items: [it('x'), it('y')] };
  assert.deepEqual(L.lastPerf(old, 'p', now, now.items[1]).sets, [set('p', 60, 15)]);
  assert.equal(L.lastPerf(old, 'p', now, now.items[0]).sets.length, 2);
});

test('deuxième séance : chaque type repropose exactement la première', () => {
  for (const [type, more, done] of [
    ['straight', { drop: { n: 2, pct: 20, each: false } }, [[60, 12], [62.5, 10], [65, 8], [45, 9], [30, 11]]],
    ['top', {}, [[100, 6], [70, 13], [72.5, 9]]],
    ['restpause', {}, [[50, 11], [50, 6], [50, 3]]],
    ['myo', {}, [[40, 14], [40, 9], [40, 5], [40, 14]]],
  ]) {
    const first = live(type, more), second = live(type, more);
    done.forEach(([w, r], n) => L.record(first, { w, r }, n));
    assert.ok(L.isFull(first), type);
    for (const [w, r] of done) {
      const v = L.prefill(second, { sets: first.sets });
      assert.deepEqual(v, { w, r }, type);
      L.record(second, v, 0);
    }
  }
});
