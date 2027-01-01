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

/* bi-sets */
const jour = () => { const l = ['a', 'b', 'c', 'd'].map(L.newItem); L.pair(l, l[0], l[2]); return l; };
const ids = (l) => l.map((i) => i.exId).join('');
test('bi-set : lier rapproche les deux et aligne séries et repos', () => {
  const l = ['a', 'b', 'c'].map(L.newItem); Object.assign(l[0], { sets: 4, rest: 60 }); L.setType(l[2], 'restpause');
  L.pair(l, l[0], l[2]);
  assert.equal(ids(l), 'acb'); assert.deepEqual([l[1].sets, l[1].rest], [4, 60]);
  L.pair(l, l[1], l[2]); // changer de partenaire libère l'ancien
  assert.equal(l[0].duo, undefined); assert.equal(L.partner(l, l[1]), l[2]);
  L.setType(l[1], 'top'); l[1].sets = 1; L.even(l, l[1]); assert.deepEqual([l[1].sets, l[2].sets], [2, 2]);
  L.unpair(l, l[2]); assert.ok(l.every((i) => !i.duo));
});
test('bi-set : on le déplace entier, ou on inverse ses deux exercices', () => {
  const go = (k, dir) => { const l = jour(); L.move(l, k, dir); return ids(l); };
  assert.equal(ids(jour()), 'acbd');
  assert.deepEqual([go(1, 1), go(2, -1), go(0, 1), go(1, -1), go(0, -1), go(3, 1)], ['bacd', 'bacd', 'cabd', 'cabd', 'acbd', 'acbd']);
});
test('bi-set : une série de chaque, repos après les deux, puis exercice suivant', () => {
  const s = L.newSession(null, { id: 'j', name: 'J', items: jour() }, 1), log = [];
  let i = s.items[0];
  while (i && i.exId !== 'b') { L.record(i, { w: 1, r: 8 }, 1); const a = L.after(s.items, i); log.push(i.exId + (a.chain ? '' : '.')); i = a.item; }
  assert.equal(log.join(''), 'ac.ac.ac.'); assert.equal(i.exId, 'b');
});
test('bi-set : commencer par le second, et séries en nombre différent', () => {
  const s = L.newSession(null, { id: 'j', name: 'J', items: jour() }, 1), [a, c] = s.items, did = (i) => { L.record(i, { w: 1, r: 8 }, 1); return L.after(s.items, i); };
  a.target = 1;
  assert.deepEqual(did(c), { item: a, chain: true }); assert.deepEqual(did(a), { item: c, chain: false });
  assert.deepEqual(did(c), { item: c, chain: false });
  L.dropItem(s, a, 1); assert.equal(L.partner(s.items, c), null);
});
test('bi-set : transmis à l’équipe, et le partenaire est vu sur le bon exercice', () => {
  const s = L.newSession(null, { id: 'j', name: 'J', items: jour() }, 1), plan = Object.fromEntries(s.items.map((i, n) => [i.id, L.toPlan(i, n)]));
  const lui = { ...s, items: L.planItems(plan) }; assert.equal(L.partner(lui.items, lui.items[0]).exId, 'c');
  L.record(lui.items[0], { w: 1, r: 8 }, 1); assert.equal(L.mateAt(L.toMate(lui, 'Paul'), plan).exId, 'c');
  assert.equal(L.fromPlan({ ...plan[s.items[0].id], duo: '<b>' }).duo, undefined);
});

/* séance en équipe */
const equipe = () => {
  const p = L.newProgram('P', 1); p.days[0].items = [L.newItem('a'), L.newItem('b')];
  const moi = { ...L.newSession(p, p.days[0], 1000), team: { code: 'ABC234', gone: {} } };
  const plan = Object.fromEntries(moi.items.map((i, n) => [i.id, L.toPlan(i, n)]));
  const lui = { ...L.newSession(null, null, 1000), items: L.planItems(plan), team: { code: 'ABC234', gone: {} } };
  return { moi, lui, plan };
};
const sync = (s, plan) => { const m = L.teamMerge(s, plan); Object.assign(plan, m.push); return m.session || s; };

test('équipe : même liste des deux côtés, rien à envoyer ni à changer au départ', () => {
  const { moi, lui, plan } = equipe();
  for (const s of [moi, lui]) assert.deepEqual(L.teamMerge(s, plan), { session: null, push: {}, news: [] });
  assert.deepEqual(lui.items.map((i) => i.exId), ['a', 'b']);
});
test('équipe : ajouts simultanés, remplacement, retrait et annulation arrivent chez l’autre', () => {
  let { moi, lui, plan } = equipe();
  const add = (s, x) => { const i = L.toSessionItem(L.newItem(x)); L.touch(i, 2000); s.items.push(i); };
  add(moi, 'c'); add(lui, 'd');
  moi = sync(moi, plan); lui = sync(lui, plan); moi = sync(moi, plan);
  assert.deepEqual(moi.items.map((i) => i.exId).sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(lui.items.map((i) => i.exId).sort(), ['a', 'b', 'c', 'd']);
  moi.items[0].exId = 'z'; L.touch(moi.items[0], 3000);
  moi = sync(moi, plan); lui = sync(lui, plan);
  assert.equal(lui.items[0].exId, 'z'); assert.equal(lui.items[0].planned, 'a');
  const b = lui.items[1]; L.dropItem(lui, b, 4000);
  lui = sync(lui, plan); moi = sync(moi, plan);
  assert.ok(!moi.items.some((i) => i.exId === 'b'));
  L.backItem(lui, b, 1, 4000);
  lui = sync(lui, plan); moi = sync(moi, plan);
  assert.ok(moi.items.some((i) => i.exId === 'b'));
  for (const s of [moi, lui]) assert.deepEqual(L.teamMerge(s, plan).push, {});
});
test('équipe : mes séries faites ou en cours ne sont jamais touchées', () => {
  let { moi, lui, plan } = equipe();
  lui.items[0].sets.push({ x: 'a', w: 50, r: 10, at: 1 }); lui.items[1].sets.push({ x: 'b', w: 5, r: 3, at: 2, open: 'pause' });
  L.dropItem(moi, moi.items[0], 5000); moi.items[0].exId = 'z'; L.touch(moi.items[0], 5000);
  moi = sync(moi, plan); lui = sync(lui, plan);
  assert.deepEqual(lui.items.map((i) => i.exId), ['a', 'b']); assert.equal(plan[lui.items[0].id].off, true, 'le retrait n’est pas annulé');
});
test('équipe : ce qui vient d’un autre compte est nettoyé', () => {
  assert.equal(L.fromPlan({ id: '"><img>', exId: 'a', planned: 'a' }), null);
  const i = L.fromPlan({ id: 'i', exId: 'a', planned: 'a', target: '<b>', repMin: 1e9, rest: null, type: 'top', alts: ['ok', '<x>'], note: 'privé', sets: [1] });
  assert.deepEqual([i.target, i.repMin, i.rest, i.alts, i.note, i.sets, i.back.repMin], [3, 100, 120, ['ok'], '', [], 8]);
  assert.equal(L.toPlan({ ...i, note: 'cran 4' }, 0).note, undefined);
  assert.equal(L.fromExo({ id: 'x', name: 3 }), null);
});
test('équipe : codes lus sans se soucier des espaces ni des minuscules', () => {
  assert.equal(L.readCode(' abc-234 '), 'ABC234'); assert.equal(L.readCode('ABC23'), null); assert.equal(L.readCode('ABC230'), null);
  assert.equal(L.readCode(L.teamCode([0, 30, 31, 100, 200, 255])).length, 6);
});
test('équipe : où en est le partenaire', () => {
  const { lui, plan } = equipe(), at = (here) => L.mateAt(L.toMate(lui, 'Paul'), plan, here), [a, b] = lui.items;
  assert.deepEqual([at().exId, at().n, at().last], ['a', 0, null]);
  a.sets = [1, 2, 3].map((k) => ({ x: 'a', w: 50, r: 10, at: k }));
  assert.equal(at().exId, 'b'); assert.equal(at(a.id).n, 3);
  b.sets = [4, 5, 6].map((k) => ({ x: 'b', w: 20, r: 9, at: k }));
  assert.equal(at(a.id).end, true);
});

test('partage : le programme arrive entier, avec de nouveaux identifiants', () => {
  const p = L.newProgram('Force', 1), d = p.days[0];
  for (const x of ['c-a', 'perso', 'c-b']) d.items.push(L.newItem(x));
  L.setType(d.items[0], 'top'); d.items[0].drop = { n: 2, pct: 20, each: true }; d.items[1].note = 'Cran 4'; d.items[1].alts = ['c-z'];
  L.pair(d.items, d.items[1], d.items[2]); p.share = 'ABCDEF';
  const sent = L.toShare(p, (id) => ({ id, name: 'Nom ' + id, muscles: ['Dos'], updatedAt: 5 }));
  assert.deepEqual(Object.keys(sent.exos), ['c-a', 'perso', 'c-z', 'c-b']); assert.equal(sent.exos.perso.updatedAt, undefined);
  const got = L.fromShare(sent, 9), bare = (q) => q.days.map((x) => [x.name, x.items.map(({ id, duo, ...i }) => i)]);
  assert.deepEqual(bare(got), bare(p)); assert.equal(got.order, 9); assert.equal(got.share, undefined);
  const [a, b, c] = got.days[0].items;
  assert.ok(!a.duo && b.duo && b.duo === c.duo && b.duo !== d.items[1].duo); assert.notEqual(b.id, d.items[1].id); assert.notEqual(got.id, p.id);
});

test('partage : ce qui vient d’un autre compte est nettoyé', () => {
  for (const bad of [null, {}, { program: { days: 'x' } }, { program: { days: [] } }]) assert.equal(L.fromShare(bad, 1), null);
  const g = L.fromShare({ program: { name: 5, days: [{ items: [null, { exId: '<b>' }, { exId: 'c-a', sets: 999, repMin: 20, repMax: 5, type: 'zzz', note: {}, duo: 'seul' }] }] } }, 1);
  assert.equal(g.name, 'Programme partagé'); assert.equal(g.days[0].items.length, 1);
  const i = g.days[0].items[0];
  assert.deepEqual([i.sets, i.repMin, i.repMax, i.type, i.note, i.duo], [20, 20, 20, 'straight', '', undefined]);
});

test('unités : mètres ou secondes à la place des reps', () => {
  const i = L.newItem('p', 'm');
  assert.equal(L.summary(i), '3 × 20 à 40 m');
  L.setType(i, 'top'); assert.equal(L.summary(i), 'Top set 20 à 40 m, puis 2 × 20 à 40 m', 'le type garde l’unité');
  L.setUnit(i, ''); assert.equal(L.summary(i), 'Top set 5 à 8, puis 2 × 8 à 12'); assert.ok(!('unit' in i));
  const w = L.toSessionItem(L.newItem('p', 'm'));
  L.record(w, { w: 32, r: 42.5 }, 1);
  assert.equal(L.fmtSet(w.sets[0]), '32 kg × 42,5 m');
  assert.equal(L.stats({ items: [w], startedAt: 0 }).volume, 0, 'des mètres ne font pas de kilos soulevés');
  const reps = L.toSessionItem(L.newItem('p'));
  assert.deepEqual(L.prefill(reps, { sets: w.sets }), { w: 32, r: 8 }, 'des mètres ne sont pas proposés comme des reps');
  assert.equal(L.fromPlan({ ...L.toPlan(w, 0), unit: 'constructor' }).unit, undefined);
});

test('unités : un remplaçant compté autrement change la fourchette, le retour la rend', () => {
  const i = L.toSessionItem({ ...L.newItem('p', 'm'), repMin: 50, repMax: 60 });
  L.swapTo(i, 'q', undefined); assert.deepEqual([i.unit, i.repMin, i.repMax], [undefined, 8, 12]);
  L.swapTo(i, 'p', undefined); assert.deepEqual([i.unit, i.repMin, i.repMax, i.orig], ['m', 50, 60, undefined]);
});

test('unités en équipe : le choix suit chez les autres, sauf séries déjà faites', () => {
  const i = { ...L.toSessionItem(L.newItem('p')), id: 'a', at: 1 };
  const plan = { a: L.toPlan({ ...i, unit: 'm', repMin: 20, repMax: 50, at: 5 }, 0) };
  const mine = (sets) => ({ items: [{ ...i, sets }], team: { code: 'X' } });
  const m = L.teamMerge(mine([]), plan);
  assert.deepEqual([m.session.items[0].unit, m.session.items[0].repMax, m.news], ['m', 50, [{ unit: 'p', to: 'm' }]]);
  assert.equal(L.teamMerge(mine([set('p', 10, 8)]), plan).session, null);
});

test('reps décimales : total et affichage sans erreur d’arrondi', () => {
  const i = live('restpause', { sets: 1, repMin: 1, repMax: 1 });
  L.record(i, { w: 50.25, r: 0.1 }, 1); L.record(i, { w: 50.25, r: 0.2 }, 2);
  assert.equal(L.fmtSet(i.sets[0]), '50,25 kg × 0,3 (0,1+0,2)');
  assert.deepEqual(L.prefill(i, null), { w: 50.25, r: 0.7 });
});

/* myo-reps et AMRAP */
test('myo-reps : des mini-séries jusqu’à en rater une, ou arrêt choisi', () => {
  const i = live('myoreps', { sets: 2 }), did = (r) => L.record(i, { w: 40, r }, 1);
  assert.equal(did(25), 'pause', 'même au-delà de la fourchette'); assert.deepEqual(L.prefill(i, null), { w: 40, r: 8 });
  assert.equal(did(8), 'pause'); assert.equal(did(9), 'pause'); assert.equal(did(5), 'rest');
  assert.equal(L.fmtSet(i.sets[0]), '40 kg × 25, puis 8+9+5'); assert.equal(i.sets[0].r, 47);
  assert.deepEqual(L.prefill(i, null), { w: 40, r: 25 }, 'la suivante repart de la série longue');
  did(15); L.closeSet(i); assert.equal(L.fmtSet(i.sets[1]), '40 kg × 15'); assert.ok(L.isFull(i));
});
test('myo-reps après le top set : plus léger, puis les valeurs de la dernière fois', () => {
  const i = live('topmyo', { mini: 6 });
  assert.equal(L.record(i, { w: 100, r: 6 }, 1), 'rest'); assert.deepEqual(L.prefill(i, null), { w: 75, r: 12 });
  assert.equal(L.prefill(i, { sets: [{ x: 'p', w: 100, r: 6, k: 'top' }, { x: 'p', w: 85, r: 9, k: 'back' }] }).w, 75, 'un back-off ne sert pas de référence');
  L.record(i, { w: 70, r: 14 }, 2); assert.equal(L.record(i, { w: 70, r: 6 }, 3), 'pause'); assert.equal(L.record(i, { w: 70, r: 4 }, 4), 'rest');
  assert.ok(L.isFull(i));
  const j = live('topmyo'); L.record(j, { w: 100, r: 6 }, 1); assert.deepEqual(L.prefill(j, { sets: i.sets }), { w: 70, r: 14 });
});
test('myo-reps : corriger une mini-série termine ou rouvre la série', () => {
  const i = live('myoreps'); for (const r of [15, 8, 8]) L.record(i, { w: 40, r }, 1);
  L.fixMini(i, 0, 42.5, [15, 8, 6]); assert.ok(L.isFull(i)); assert.deepEqual([i.sets[0].w, i.sets[0].r], [42.5, 29]);
  L.fixMini(i, 0, 42.5, [15, 8, 8]); assert.ok(L.openSet(i));
  L.closeSet(i); L.fixMini(i, 0, 40, [16, 8, 8]); assert.ok(L.isFull(i), 'un arrêt choisi reste un arrêt');
});
test('AMRAP remplace la fourchette, sauf en rest-pause', () => {
  const i = L.newItem('p'); i.amrap = true; assert.equal(L.summary(i), '3 × AMRAP');
  const s = L.toSessionItem(i); assert.equal(L.goal(s, 0).amrap, true); assert.equal(L.record(s, { w: 0, r: 31 }, 1), 'rest');
  L.setType(i, 'top'); assert.ok(!i.amrap); i.back.amrap = true; assert.equal(L.summary(i), 'Top set 5 à 8, puis 2 × AMRAP');
  const t = L.toSessionItem(i); assert.deepEqual([L.goal(t, 0).amrap, L.goal(t, 1).amrap], [undefined, true]);
});
test('myo-reps et AMRAP : transmis à l’équipe, relus champ par champ', () => {
  const i = live('topmyo', { mini: 6, pause: 20, amrap: true }); i.back.amrap = true;
  const { note, sets, at, ...got } = L.fromPlan(L.toPlan(i, 0)), { note: _, sets: __, ...want } = i; assert.deepEqual(got, want);
  const bad = L.fromPlan({ ...L.toPlan(i, 0), mini: '<b>', back: null, amrap: 'x', type: 'restpause' }); assert.deepEqual([bad.mini, bad.amrap], [undefined, undefined]);
  assert.equal(L.fromPlan({ ...L.toPlan(i, 0), mini: '<b>' }).mini, 8);
});
test('myo-reps et AMRAP : en secondes, avec des décimales', () => {
  const i = L.newItem('p', 's'); L.setType(i, 'topmyo'); i.back.amrap = true;
  assert.equal(L.summary(i), 'Top set 30 à 60 s, puis myo-reps AMRAP en secondes + séries de 10 s');
  const s = L.toSessionItem(i); L.record(s, { w: 20, r: 40 }, 1);
  L.record(s, { w: 10, r: 45.5 }, 2); assert.equal(L.record(s, { w: 10, r: 10.1 }, 3), 'pause'); assert.equal(L.record(s, { w: 10, r: 9.5 }, 4), 'rest');
  assert.equal(L.fmtSet(s.sets[1]), '10 kg × 45,5 s, puis 10,1+9,5 s'); assert.equal(s.sets[1].u, 's');
  L.fixMini(s, 1, 10, [45.5, 10.1, 9.6]); assert.equal(s.sets[1].r, 65.2);
  L.setUnit(i, ''); assert.deepEqual([i.mini, i.back.repMin, i.repMin], [8, 12, 5]);
  const t = L.toSessionItem(i); L.swapTo(t, 'q', 'm'); assert.equal(t.mini, 10); L.swapTo(t, 'p', ''); assert.equal(t.mini, 8);
});

test('partage : unités, myo-reps et AMRAP arrivent intacts', () => {
  const p = L.newProgram('Tout', 1), d = p.days[0];
  const t = L.newItem('c-a'), m = L.newItem('porte', 'm'); L.setType(t, 'topmyo'); t.back.amrap = true; t.mini = 6; m.repMax = 400;
  d.items.push(t, m, { ...L.newItem('c-b'), amrap: true, warm: 300 });
  const sent = L.toShare(p, (id) => ({ id, name: id, muscles: [], step: 2.5, ...(id === 'porte' && { unit: 'm' }) }));
  const bare = (q) => q.days[0].items.map(({ id, ...i }) => i);
  assert.deepEqual(bare(L.fromShare(sent, 2)), bare(p)); assert.equal(L.fromExo(sent.exos.porte).unit, 'm');
  sent.program.days[0].items[0].sets = 1; assert.equal(L.fromShare(sent, 2).days[0].items[0].sets, 2, 'la série de myo-reps reste');
});

test('exercice reporté : revient après tous les autres, bi-set compris', () => {
  const of = (x, duo) => ({ ...L.toSessionItem({ ...L.newItem(x), sets: 2, duo }), id: x }), fill = (i) => { while (!L.isFull(i)) L.record(i, { w: 1, r: 8 }, 1); };
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => of(x)), items = [a, b, c, d], next = (i) => (L.nextItem(items, i && i.id) || {}).id;
  assert.equal(next(), 'a');
  L.setLater(items, b, true); fill(d); fill(a); assert.equal(next(a), 'c'); assert.equal(next(d), 'c', 'un oublié passe avant un reporté');
  assert.deepEqual(L.postponed(items, c).map((i) => i.id), ['b']); assert.deepEqual(L.postponed(items, b), []);
  L.setLater(items, c, true); assert.equal(next(c), 'b'); assert.equal(next(b), 'c', 'deux reportés alternent');
  fill(c); assert.equal(next(b), undefined, 'plus rien d’autre à faire'); fill(b); assert.equal(next(), undefined);
  // Bi-set interrompu après une série du premier
  const [e, f, g] = [of('e', 'z'), of('f', 'z'), of('g')], bi = [e, f, g];
  L.record(e, { w: 1, r: 8 }, 1); L.setLater(bi, f, true); assert.ok(e.later && f.later);
  assert.equal(L.nextItem(bi, 'f').id, 'g'); assert.deepEqual(L.postponed(bi, g).map((i) => i.id), ['f'], 'reprend là où il en était');
  fill(g); assert.equal(L.nextItem(bi, 'g').id, 'f'); L.setLater(bi, f, false); assert.ok(!e.later && !f.later);
});
test('exercice reporté : en équipe, les autres le voient sans que leur liste change', () => {
  const { lui, plan } = equipe(), [a, b] = lui.items, at = () => L.mateAt(L.toMate(lui, 'Paul'), plan).id;
  assert.equal(at(), a.id); L.setLater(lui.items, a, true); assert.equal(at(), b.id);
  assert.equal(L.toPlan(a, 0).later, undefined);
  L.setLater(lui.items, a, false); L.record(a, { w: 1, r: 8 }, 1); L.setLater(lui.items, a, true); assert.equal(at(), b.id);
  assert.equal(L.mateAt({ ...L.toMate(lui, 'Paul'), later: 'x' }, plan).id, a.id);
});

test('deux machines ne mélangent ni leurs valeurs ni leur historique', () => {
  const on = (m, w, r) => ({ ...set('poulie', w, r), m }), now = (place, item) => ({ id: 'now', startedAt: 9, place, items: [item] });
  const item = (more) => ({ id: 'i', exId: 'poulie', repMin: 8, sets: [], ...more });
  const sessions = {
    a: sess('a', 1, [{ sets: [on('Poulie du fond', 40, 10)] }], { place: 'Basic-Fit' }),
    b: sess('b', 2, [{ sets: [on('Poulie double', 20, 12)] }], { place: 'Basic-Fit' }),
    c: sess('c', 3, [{ sets: [on('Poulie double', 70, 6)] }], { place: 'Maison' }),
  };
  const last = (place, i) => L.lastPerf(sessions, 'poulie', now(place, i), i);
  const auto = item(), fond = item({ machines: { poulie: 'poulie du FOND' } });
  assert.equal(L.machineOf(sessions, now('basic-fit', auto), auto), 'Poulie double', 'la dernière utilisée dans ce lieu');
  assert.deepEqual(last('Basic-Fit', auto).sets, [on('Poulie double', 20, 12)], 'pas celle de la maison, au même nom');
  assert.deepEqual(last('Basic-Fit', fond).sets, [on('Poulie du fond', 40, 10)]);
  assert.equal(last('Hôtel', auto), null, 'lieu inconnu : rien à proposer');
  assert.equal(last('Basic-Fit', item({ machines: { poulie: 'Neuve' } })), null);
  assert.deepEqual(L.machinesIn(sessions, now('Basic-Fit', auto), 'poulie'), { mine: ['Poulie double', 'Poulie du fond'], others: [] });
  assert.deepEqual(L.machinesIn(sessions, now('Basic-Fit', auto), 'autre').others, ['Poulie double', 'Poulie du fond']);
  // Changée en cours d'exercice : la série de l'autre machine ne sert pas de modèle
  assert.deepEqual(L.prefill(item({ sets: [on('Poulie double', 20, 12)] }), last('Basic-Fit', fond), 2.5, 'Poulie du fond'), { w: 40, r: 10 });
  assert.equal(L.readName('  poulie   du fond ', ['Poulie du fond']), 'Poulie du fond');
});

test('sans machine précisée, rien ne change ; la nommer reprend les valeurs d’avant', () => {
  const sessions = { a: sess('a', 1, [{ sets: [set('p', 40, 10)] }], { place: 'Basic-Fit' }) };
  const i = { id: 'i', exId: 'p', sets: [set('p', 42, 9)] }, now = (place) => ({ id: 'n', startedAt: 9, place, items: [i] });
  assert.deepEqual(L.lastPerf(sessions, 'p', now('Basic-Fit'), i), { at: 1, sets: [set('p', 40, 10)] });
  assert.equal(L.lastPerf(sessions, 'p', now('Maison'), i).from, 'Basic-Fit');
  L.setMachine(i, 'Poulie', '');
  assert.equal(i.sets[0].m, 'Poulie', 'la série déjà faite aujourd’hui aussi');
  assert.deepEqual(L.lastPerf(sessions, 'p', now('Basic-Fit'), i), { at: 1, unnamed: true, sets: [set('p', 40, 10)] });
  assert.equal(L.lastPerf(sessions, 'p', now('Maison'), i), null);
  L.setMachine(i, 'Autre', 'Poulie'); assert.equal(i.sets[0].m, 'Poulie', 'changer ne vaut que pour la suite');
  const s = now('Maison'); L.setPlace(s, 'Hôtel'); assert.equal(i.machines.p, 'Autre');
  s.items.push({ sets: [], machines: { p: 'x' } }); L.setPlace(s, ''); assert.ok(!('place' in s) && !s.items[1].machines);
  assert.ok(!/Poulie|Autre/.test(JSON.stringify([L.toMate(s, 'B'), L.toPlan(i, 0)])), 'reste personnel en équipe');
});

test('chrono de séance : minutes, heures, séance rouverte', () => {
  const at = (sec, extra) => L.elapsed({ startedAt: 1000, endedAt: null, ...extra }, 1000 + sec * 1000);
  assert.equal(at(0), '0:00');
  assert.equal(at(754), '12:34');
  assert.equal(at(3600 + 65), '1:01:05');
  assert.equal(at(-5), '0:00', 'horloges décalées entre deux appareils');
  assert.equal(at(90000, { endedAt: 1000 + 1800e3 }), '30:00', 'rouverte le lendemain : durée inchangée');
});

test('étapes : machine, échauffement, séries et repos mesurés sans geste superflu', () => {
  const i = { id: 'i', exId: 'a', sets: [] }, s = { startedAt: 0, endedAt: null, items: [i] }, S = (n) => n * 1000;
  assert.equal(L.phase(s, 0), undefined);
  L.mark(s, 'find', i, 0);
  L.mark(s, 'warm', i, S(40), 120);
  assert.equal(L.phase(s, S(100)).k, 'warm');
  assert.deepEqual([L.phase(s, S(170)).k, L.phase(s, S(170)).ms], ['set', S(10)], 'l’échauffement fini, la série 1 commence');
  i.sets.push({ x: 'a', r: 10 }); L.mark(s, 'rest', i, S(200), 90);
  L.startSet(s, i, S(310)); // repos prolongé de 20 s, puis « Je commence »
  i.sets.push({ x: 'a', r: 5, open: 'pause' }); L.mark(s, 'rest', i, S(340), 15);
  assert.equal(L.phase(s, S(365)).ms, S(40), 'la série reprise garde son temps, sans la pause');
  i.sets[1] = { x: 'a', r: 8 }; L.mark(s, 'end', null, S(365));
  s.endedAt = S(400);
  const t = L.times(s), ms = (l) => l.map((x) => x.ms / 1000);
  assert.deepEqual(t.total, { find: S(40), warm: S(120), set: S(80), rest: S(125) });
  assert.deepEqual([t.items.length, ms(t.items[0].set), ms(t.items[0].rest)], [1, [40, 40], [110, 15]]);
  L.mark(s, 'set', i, S(999)); assert.equal(s.log.length, 6, 'séance rouverte : les temps ne bougent plus');
  assert.deepEqual(L.times({ startedAt: 0, endedAt: 9 }).items, [], 'séances d’avant');
});

test('échauffement : 2 min par défaut, une fois par exercice ou par bi-set, partagé en équipe', () => {
  const a = { ...L.newItem('a'), sets: 3 }, b = L.newItem('b'), list = [a, b];
  assert.equal(L.warmOf(a), 120);
  a.warm = 0; L.pair(list, a, b); assert.equal(b.warm, 0);
  const [x, y] = list.map(L.toSessionItem);
  assert.equal(L.warmOf(x), 0);
  y.duo = x.duo = 'd'; assert.ok(L.isNew([x, y], y));
  x.sets.push({ x: 'a', r: 1 }); assert.ok(!L.isNew([x, y], y));
  assert.equal(L.fromPlan(L.toPlan({ ...x, warm: 300 }, 0)).warm, 300);
  assert.equal(L.fromPlan({ ...L.toPlan(x, 0), warm: 1e9 }).warm, 900);
  assert.ok(!('warm' in L.fromPlan(L.toPlan(L.toSessionItem(L.newItem('c')), 0))));
});
