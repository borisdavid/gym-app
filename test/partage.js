// Programme partagé par code : deux comptes, avec les vraies règles d'accès.
//   firebase emulators:exec --project demo-gym "node test/partage.js [dossier de captures]"
const path = require('node:path'), assert = require('node:assert/strict');
const { device, login, stored, start } = require('./outils.js');
const OUT = process.argv[2];

(async () => {
  const { server, port, browser } = await start();
  const tel = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, permissions: ['clipboard-write', 'clipboard-read'] };
  const [a, b, x] = await Promise.all([0, 1, 2].map(() => device(browser, port, tel)));
  const shot = async (p, n) => {
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, n + ' déborde de ' + wide + 'px');
    if (OUT) await p.screenshot({ path: path.join(OUT, n + '.png') });
  };
  const act = (p, n, more = '') => p.locator(`[data-act="${n}"]${more} >> visible=true`).first().click();
  const see = (p, q, re) => p.waitForFunction(([q, s]) => new RegExp(s, 's').test((document.querySelector(q) || {}).textContent || ''), [q, re], { timeout: 10000 })
    .catch(async () => { throw new Error(`« ${re} » absent de ${q} : ${await p.locator(q).allTextContents()}`); });
  const choose = async (p, q) => { await p.fill('#q', q); await act(p, 'pick'); };
  const saved = async (p) => { await p.waitForTimeout(900); await p.waitForFunction(() => document.querySelector('#sync').dataset.state === 'Synchronisé'); };
  const ua = await login(a, 'partage-a', 'Boris Test'), ub = await login(b, 'partage-b', 'Paul Test');

  // A compose : exercice créé à la main, commentaire, remplacement, bi-set
  await act(a, 'prog-new'); await act(a, 'prog-empty'); await act(a, 'share'); await see(a, '#toast', 'Ajoute d’abord un exercice');
  await a.fill('#p-name', 'Haut & bas');
  await act(a, 'item-add'); await a.fill('#q', 'Machine maison'); await act(a, 'chip', '[data-m="Dos"]'); await act(a, 'create');
  await a.fill('[data-f="i.sets"]', '4'); await a.fill('[data-f="i.note"]', 'Cran 4');
  await act(a, 'item-add'); await choose(a, 'presse a cuisses'); await act(a, 'alt-add'); await choose(a, 'hack');
  await a.selectOption('[data-f="i.duo"]', { label: 'Avec Machine maison' });
  await act(a, 'item-add'); await a.fill('#q', 'Traineau maison'); await act(a, 'create'); await a.selectOption('[data-f="i.unit"]', 'm'); await a.fill('[data-f="i.repMax"]', '150');
  await shot(a, 'p1-programme'); await act(a, 'share'); await a.waitForSelector('dialog .code');
  const code = (await a.textContent('dialog .code')).trim(); assert.match(code, /^[A-Z2-9]{6}$/); await shot(a, 'p2-code');
  await a.evaluate(() => { navigator.share = undefined; }); await act(a, 'share-send');
  const text = await a.evaluate(() => navigator.clipboard.readText()); assert.match(text, new RegExp(`Haut & bas.*${code}.*#partage-${code}$`));

  // B se trompe, puis tape le code : sa copie est prête à démarrer
  await act(b, 'prog-new'); await shot(b, 'p3-choix'); await act(b, 'code'); await b.fill('#t-code', 'zzzzzz'); await act(b, 'code-ok');
  await see(b, '#t-err', 'Aucun programme avec ce code'); await b.fill('#t-code', code.toLowerCase()); await shot(b, 'p4-saisie'); await b.press('#t-code', 'Enter');
  await see(b, '.hero', 'Haut & bas.*Machine maison'); await see(b, '#toast', 'Programme ajouté : Haut & bas'); await shot(b, 'p5-recu');
  await act(b, 'undo'); await see(b, '.hero', 'première séance');
  await act(b, 'prog-new'); await act(b, 'code'); await b.fill('#t-code', code); await act(b, 'code-ok'); await see(b, '.hero', 'Machine maison');
  await saved(b); await saved(a);
  const [pa] = await stored(ua, 'programs'), [pb] = await stored(ub, 'programs');
  const bare = (p) => p.days.map((d) => d.items.map(({ id, duo, ...i }) => ({ ...i, duo: !!duo })));
  assert.deepEqual(bare(pb), bare(pa)); assert.notEqual(pa.id, pb.id); assert.ok(pa.share === code && !pb.share);
  assert.ok((await stored(ub, 'exercises')).some((e) => e.name === 'Machine maison'));
  assert.equal((await stored(ub, 'exercises')).find((e) => e.name === 'Traineau maison').unit, 'm'); assert.equal(pb.days[0].items[2].repMax, 150);

  // A change son programme et touche à nouveau Partager : même code, nouvelle version ; B garde la sienne
  await a.fill('#p-name', 'Version 2'); await act(a, 'share'); await see(a, 'dialog .code', code); await act(a, 'close');
  await act(a, 'prog-copy'); await see(a, '#main', 'Tous les programmes'); await saved(a);
  assert.equal((await stored(ua, 'programs')).filter((p) => p.share).length, 1, 'une copie n’hérite pas du code');

  // X ouvre le lien avant de se connecter
  await x.goto(text.split(' ').pop()); await x.reload(); await see(x, 'h1', 'On t’a envoyé un programme'); await login(x, 'partage-x', 'Xavier');
  await see(x, '.hero', 'Version 2'); await saved(x);
  await b.goto(`http://localhost:${port}/#partage-${code}`); await see(b, '#toast', 'Programme ajouté : Version 2'); await see(b, '#main', 'Tous les programmes');
  await a.goto(`http://localhost:${port}/#partage-${code}`); await see(a, '#toast', 'déjà le tien');

  // Règles : ni liste, ni modification, ni effacement par un autre
  const essai = (p, f) => p.evaluate(`(${f})(firebase.firestore(), ${JSON.stringify({ code, ua })}).then(() => 'accepté', (e) => e.code)`);
  for (const f of [(db) => db.collection('shares').get(), (db, o) => db.doc('shares/' + o.code).update({ program: {} }), (db, o) => db.doc('shares/' + o.code).delete(),
    (db, o) => db.doc('shares/BBBBBB').set({ id: 'BBBBBB', by: o.ua, program: {}, exos: {}, createdAt: firebase.firestore.FieldValue.serverTimestamp() }),
    (db, o) => db.collection('users/' + o.ua + '/programs').get()]) assert.equal(await essai(x, f), 'permission-denied', String(f));

  // Code repris d'une sauvegarde d'un autre compte : le partage en prend un neuf
  await x.evaluate((c) => { const p = Object.values(GymStore.data.programs)[0]; GymStore.put('programs', { ...p, share: c }); location.hash = 'programme-' + p.id; }, code);
  await act(x, 'share'); await x.waitForSelector('dialog .code'); assert.notEqual((await x.textContent('dialog .code')).trim(), code); await act(x, 'close');

  // Hors ligne : message clair. Puis le code désactivé ne marche plus
  await a.context().setOffline(true); await act(a, 'share'); await see(a, '#toast', 'Il faut du réseau'); await a.context().setOffline(false);
  await act(a, 'share'); await act(a, 'share-stop'); await see(a, '#toast', 'ne marche plus');
  await b.goto(`http://localhost:${port}/#partage-${code}`); await see(b, '#toast', 'Aucun programme avec ce code');

  // Supprimer un programme désactive aussi son code
  const seen = (c) => b.evaluate((c) => firebase.firestore().doc('shares/' + c).get({ source: 'server' }).then((s) => s.exists), c);
  await act(a, 'share'); await a.waitForSelector('dialog .code'); const last = (await a.textContent('dialog .code')).trim(); await act(a, 'close');
  assert.equal(await seen(last), true); await act(a, 'prog-del'); await a.waitForTimeout(700); assert.equal(await seen(last), false);
  assert.deepEqual([...a.errors, ...b.errors, ...x.errors], []);
  console.log('Partage de programme : OK');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
