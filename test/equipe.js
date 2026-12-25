// Séance en équipe : deux comptes, deux téléphones, avec les vraies règles d'accès.
//   firebase emulators:exec --project demo-gym "node test/equipe.js [dossier de captures]"
const path = require('node:path'), assert = require('node:assert/strict');
const { device, login, stored, start } = require('./outils.js');
const OUT = process.argv[2];

const teams = async () => {
  const r = await fetch('http://127.0.0.1:8080/v1/projects/demo-gym/databases/(default)/documents/teams', { headers: { authorization: 'Bearer owner' } });
  return ((await r.json()).documents || []).map((d) => d.name.split('/').pop());
};

(async () => {
  const { server, port, browser } = await start();
  const tel = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, permissions: ['clipboard-write', 'clipboard-read'] };
  const [a, b, x] = await Promise.all([0, 1, 2].map(() => device(browser, port, tel)));
  const shot = async (p, n) => {
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, n + ' déborde de ' + wide + 'px');
    if (OUT) await p.screenshot({ path: path.join(OUT, n + '.png') });
  };
  const act = (p, n, more = '') => p.locator(`[data-act="${n}"]${more} >> visible=true`).first().click();
  const see = (p, q, re) => p.waitForFunction(([q, s]) => new RegExp(s, 's').test((document.querySelector(q) || {}).textContent || ''), [q, re], { timeout: 10000 })
    .catch(async () => { throw new Error(`« ${re} » absent de ${q} : ${await p.locator(q).allTextContents()}`); });
  const did = async (p, r, w) => { if (w) await p.fill('#w', w); await p.fill('#r', String(r)); await act(p, 'validate'); };
  const choose = async (p, q) => { await p.fill('#q', q); await act(p, 'pick'); };
  const ua = await login(a, 'equipe-a', 'Boris Test'); const ub = await login(b, 'equipe-b', 'Paul Test'); await login(x, 'equipe-x', 'Xavier');

  // A prépare un programme avec un exercice créé à la main, puis invite
  await act(a, 'prog-new'); await act(a, 'prog-empty');
  await act(a, 'item-add'); await a.fill('#q', 'Machine maison'); await act(a, 'chip', '[data-m="Dos"]'); await act(a, 'create');
  await a.fill('[data-f="i.sets"]', '2'); await a.fill('[data-f="i.note"]', 'Cran 4');
  await act(a, 'item-add'); await choose(a, 'presse a cuisses');
  await a.click('[data-tab=seance]'); await act(a, 'start'); await act(a, 'invite');
  const code = (await a.textContent('dialog .code')).trim();
  assert.match(code, /^[A-Z2-9]{6}$/); await shot(a, 'e1-invitation');
  await a.evaluate(() => { navigator.share = undefined; }); await act(a, 'team-send');
  const invite = await a.evaluate(() => navigator.clipboard.readText()); assert.match(invite, new RegExp(`#rejoindre-${code}$`));
  await shot(a, 'e2-attente');

  // B se trompe de code, puis rejoint ; son carnet est vide
  await shot(b, 'e3-accueil'); await act(b, 'join'); await b.fill('#t-code', 'zzzzzz'); await act(b, 'join-ok');
  await see(b, '#t-err', 'Aucune séance avec ce code'); await b.fill('#t-code', code.toLowerCase()); await shot(b, 'e4-code'); await act(b, 'join-ok');
  await see(b, 'h1', 'Machine maison'); await see(a, '#toast', 'Paul a rejoint'); await see(a, '.mates', 'Paul.*pas encore de série');
  assert.doesNotMatch(await b.textContent('#main'), /Cran 4/, 'les commentaires restent personnels');

  // Séries en direct, chacun ses charges
  await did(a, 10, '60'); await see(b, '.mates', 'Boris.*60 kg × 10'); await did(b, 12, '35'); await see(a, '.mates', 'Paul.*35 kg × 12');
  await shot(a, 'e5-en-direct');

  // Un remplacement, un ajout et un retrait valent pour les deux ; une saisie en cours n'est pas perdue
  await b.fill('#w', '37');
  await act(a, 'exos'); await a.locator('dialog [data-act=open]').nth(1).click(); await act(a, 'swap'); await choose(a, 'hack');
  await act(a, 'exos'); await a.locator('dialog [data-act=live-add]').click(); await choose(a, 'curl marteau');
  await b.waitForTimeout(1000); assert.equal(await b.inputValue('#w'), '37');
  await did(b, 11); await see(b, 'h1', 'Hack squat'); await see(b, '.where', 'sur 3'); await see(a, '.mates', 'Paul.*Hack squat');
  await act(b, 'exos'); await b.locator('dialog [data-act=open]').nth(2).click(); await see(b, 'h1', 'Curl marteau'); await act(b, 'live-del');
  await see(a, '#toast', 'Retiré pour l’équipe : Curl marteau'); await act(b, 'undo'); await see(a, '#toast', 'Ajouté pour l’équipe : Curl marteau');

  // Réseau coupé : B continue, tout arrive au retour, même après un rechargement
  await b.evaluate(() => navigator.serviceWorker.ready); await b.context().setOffline(true);
  await act(b, 'exos'); await b.locator('dialog [data-act=open]').nth(1).click(); await did(b, 8, '90');
  await b.reload(); await b.waitForSelector('.done'); await b.context().setOffline(false);
  await see(a, '.mates', 'Paul.*Hack squat.*90 kg × 8'); await shot(b, 'e6-retour-reseau');

  // Un inconnu sans le code ne liste rien, et un membre n'écrit pas les séries d'un autre
  const essai = (p, f) => p.evaluate(`(${f})(firebase.firestore(), ${JSON.stringify({ code, ua, ub })}).then(() => 'accepté', (e) => e.code)`);
  assert.equal(await essai(x, (db) => db.collection('teams').get()), 'permission-denied');
  assert.equal(await essai(x, (db, o) => db.doc('teams/' + o.code).update({ 'plan.x': {} })), 'permission-denied');
  assert.equal(await essai(x, (db, o) => db.doc('teams/' + o.code).delete()), 'permission-denied');
  assert.equal(await essai(b, (db, o) => db.doc('teams/' + o.code).update({ ['members.' + o.ua + '.name']: 'x' })), 'permission-denied');
  assert.equal(await essai(b, (db, o) => db.collection('users/' + o.ua + '/sessions').get()), 'permission-denied');
  // Passé 12 heures, le code ne sert plus qu'aux membres
  const old = { name: `projects/demo-gym/databases/(default)/documents/teams/VVVVVV`, fields: { id: { stringValue: 'VVVVVV' }, createdAt: { timestampValue: new Date(Date.now() - 13 * 36e5).toISOString() }, members: { mapValue: { fields: { [ub]: { mapValue: { fields: {} } } } } } } };
  await fetch('http://127.0.0.1:8080/v1/projects/demo-gym/databases/(default)/documents:commit', { method: 'POST', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ writes: [{ update: old }] }) });
  assert.equal(await essai(x, (db) => db.doc('teams/VVVVVV').get()), 'permission-denied'); assert.equal(await essai(b, (db) => db.doc('teams/VVVVVV').get()), 'accepté');
  await b.evaluate(() => firebase.firestore().doc('teams/VVVVVV').delete());

  // Un troisième arrive par le lien, puis repart
  await x.goto(invite.split(' ').pop()); await see(x, 'h1', 'Machine maison'); await see(a, '.mates', 'Xavier');
  await shot(a, 'e7-trois'); await act(x, 'invite'); await act(x, 'team-quit');
  await a.waitForFunction(() => !/Xavier/.test(document.querySelector('.mates').textContent)); assert.equal(await x.locator('.mates').count(), 0);

  // Fin : chacun son carnet, puis le document partagé disparaît
  await act(a, 'finish'); await act(a, 'finish-ok'); await see(a, '#main', 'Avec Paul'); await see(b, '.mates', 'Boris.*a terminé');
  assert.deepEqual(await teams(), [code]);
  await act(b, 'finish'); await act(b, 'finish-ok'); await see(b, '#main', 'Avec Boris'); await shot(b, 'e8-detail');
  await b.waitForTimeout(1200); assert.deepEqual(await teams(), []);
  const [sa] = await stored(ua, 'sessions'), [sb] = await stored(ub, 'sessions');
  assert.deepEqual([sa, sb].map((s) => s.items.flatMap((i) => i.sets.map((t) => t.w + 'x' + t.r))), [['60x10'], ['35x12', '37x11', '90x8']]);
  assert.ok(!sa.team && !sb.team); assert.equal(sa.programId, sb.programId); assert.deepEqual(sb.with, ['Boris']);
  assert.ok((await stored(ub, 'exercises')).some((e) => e.name === 'Machine maison')); assert.equal((await stored(ub, 'programs')).length, 0);
  assert.deepEqual([...a.errors, ...b.errors, ...x.errors], []);
  console.log('Séance en équipe : OK');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
