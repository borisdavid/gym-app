// Parcours complet dans Chromium avec les émulateurs Firebase, donc avec les
// vraies règles d'accès. Lancer :
//   firebase emulators:exec --project demo-gym "node test/e2e.js [dossier de captures]"
const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const SITE = path.join(__dirname, '../site'), OUT = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };

// Documents d'une personne, lus directement dans l'émulateur.
const val = (v) => ('mapValue' in v ? obj(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(val)
  : 'integerValue' in v ? +v.integerValue : 'nullValue' in v ? null : Object.values(v)[0]);
const obj = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, val(v)]));
const stored = async (uid, coll) => {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-gym/databases/(default)/documents/users/${uid}/${coll}?pageSize=300`, { headers: { authorization: 'Bearer owner' } });
  return ((await r.json()).documents || []).map((d) => obj(d.fields));
};

async function device(browser, port, opts, init) {
  const ctx = await browser.newContext(opts);
  if (init) await ctx.addInitScript(init);
  await ctx.addInitScript(() => { window.__GYM_EMULATOR = true; });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`http://localhost:${port}/`);
  await page.waitForSelector('[data-act=login]');
  return page;
}
const login = async (page, who) => {
  const uid = await page.evaluate(async (who) => {
    const token = JSON.stringify({ sub: who, email: who + '@example.com', email_verified: true });
    return (await firebase.auth().signInWithCredential(firebase.auth.GoogleAuthProvider.credential(token))).user.uid;
  }, who);
  await page.waitForFunction(() => document.querySelector('#sync').dataset.state === 'Synchronisé');
  return uid;
};

(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(SITE, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] }); r.end(fs.readFileSync(f));
  }).listen(0);
  const port = server.address().port;
  const browser = await chromium.launch();
  const pc = await device(browser, port, { viewport: { width: 1280, height: 850 } });
  const tel = await device(browser, port, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' });
  const shot = async (p, n) => {
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, n + ' déborde de ' + wide + 'px');
    if (OUT) await p.screenshot({ path: path.join(OUT, n + '.png') });
  };
  const act = (p, a, more = '') => p.locator(`[data-act="${a}"]${more}`).first().click();
  const choose = async (p, q) => { await p.fill('#q', q); await act(p, 'pick'); };
  const synced = (p) => p.waitForFunction(() => document.querySelector('#sync').dataset.state === 'Synchronisé');

  await shot(pc, '0-connexion-pc'); await shot(tel, '0-connexion-tel');
  const uid = await login(pc, 'boris'); assert.equal(await login(tel, 'boris'), uid);

  // PC : programme avec remplacement prévu et exercice créé à la main
  await shot(pc, '1-vide-pc');
  await act(pc, 'prog-new'); await shot(pc, '1b-modeles-pc'); await act(pc, 'prog-empty');
  await pc.fill('#p-name', 'Force <b>été</b>');
  await act(pc, 'item-add'); await choose(pc, 'presse a cuisses');
  await act(pc, 'alt-add'); await choose(pc, 'hack');
  await pc.locator('[data-f="i.repMin"]').fill('15'); await pc.locator('[data-f="i.repMin"]').blur();
  assert.equal(await pc.locator('[data-f="i.repMax"]').inputValue(), '15', 'max suit min');
  await pc.locator('[data-f="i.repMin"]').fill('10'); await pc.locator('[data-f="i.sets"]').fill('2');
  await pc.locator('[data-f="i.note"]').fill('Siège cran 4');
  await act(pc, 'item-add'); await pc.fill('#q', 'Machine maison');
  await act(pc, 'chip', '[data-m="Dos"]'); await act(pc, 'create');
  await synced(pc); await shot(pc, '2-programme-pc');
  await act(pc, 'day-add');
  await act(pc, 'item-add', ' >> nth=1'); await choose(pc, 'curl marteau');
  await synced(pc);

  // Téléphone : le programme est là, la séance se fait
  await tel.waitForSelector('[data-act=start]');
  await shot(tel, '3-accueil-tel'); await shot(pc, '2b-programme-pc');
  await act(tel, 'start');
  assert.equal(await tel.inputValue('#r'), '10');
  await tel.fill('#w', '100,5'); await act(tel, 'step', '[data-t=w][data-s="1"]');
  assert.equal(await tel.inputValue('#w'), '103');
  assert.equal(await tel.textContent('[data-act=validate]'), 'Valider 103 kg × 10');
  await act(tel, 'validate'); await tel.waitForSelector('#rest:not([hidden])');
  await shot(tel, '4-seance-tel');

  // Un changement sur PC n'efface pas la saisie en cours sur le téléphone
  await tel.fill('#w', '77'); await pc.fill('#p-name', 'Force été'); await pc.waitForTimeout(1500); await synced(pc);
  assert.equal(await tel.inputValue('#w'), '77');

  // Réseau coupé, machine prise : remplacement, puis rechargement de l'appli
  await synced(tel); await tel.evaluate(() => navigator.serviceWorker.ready);
  await tel.context().setOffline(true);
  await act(tel, 'swap'); await shot(tel, '5-remplacer-tel'); await act(tel, 'pick');
  assert.match(await tel.textContent('#main'), /Hack squat/);
  await tel.fill('#w', 'abc'); await act(tel, 'validate');
  assert.equal(await tel.locator('.bad').count(), 1, 'poids refusé');
  await tel.fill('#w', '60'); await act(tel, 'validate');
  assert.match(await tel.textContent('h1'), /Machine maison/, 'enchaîne seul sur la suite');
  await act(tel, 'exos'); await shot(tel, '5b-liste-tel'); await act(tel, 'open', ' >> visible=true');
  await tel.waitForFunction(() => /Hors ligne/.test(document.querySelector('#sync').textContent));
  await tel.reload(); await tel.waitForSelector('.done');
  assert.match(await tel.textContent('.done'), /60 kg × 10/, 'série gardée après rechargement hors ligne');
  await tel.context().setOffline(false);
  await synced(tel);
  const live = (await stored(uid, 'sessions'))[0];
  assert.deepEqual(live.items[0].sets.map((s) => [s.x, s.w, s.r]), [['c-presse-a-cuisses', 103, 10], ['c-hack-squat', 60, 10]]);

  // La séance en cours s'ouvre aussi sur PC ; correction d'une série
  await pc.goto(`http://localhost:${port}/#seance`); await pc.waitForSelector('.exos');
  await act(pc, 'open'); await shot(pc, '6-seance-pc');
  await act(pc, 'set-edit'); await pc.fill('#r', '9'); await act(pc, 'validate'); await pc.waitForTimeout(900); await synced(pc);
  assert.equal((await stored(uid, 'sessions'))[0].items[0].sets[0].r, 9);

  // Fin, historique, puis séance suivante proposée
  await act(tel, 'finish'); await tel.fill('#s-note', 'Bonne séance'); await act(tel, 'finish-ok');
  await tel.waitForSelector('text=Bonne séance'); await shot(tel, '7-detail-tel');
  await tel.click('[data-tab=seance]');
  assert.match(await tel.textContent('.hero h1'), /Séance B/);
  await tel.click('summary'); await tel.locator('.list [data-act=start]').first().click();
  assert.match(await tel.textContent('.entry'), /Dernière fois/);
  assert.equal(await tel.inputValue('#w'), '103'); await shot(tel, '8-derniere-fois-tel');
  await act(tel, 'finish'); await act(tel, 'finish-ok'); await synced(tel);
  await tel.waitForTimeout(900); await synced(tel);
  assert.equal((await stored(uid, 'sessions')).length, 1, 'une séance vide est jetée');

  // Suppression et annulation
  await tel.click('[data-tab=historique]'); await tel.locator('.list a').first().click();
  await act(tel, 'sess-del'); await tel.waitForSelector('text=apparaîtront ici');
  await act(tel, 'undo'); await tel.waitForTimeout(900); await synced(tel);
  assert.equal((await stored(uid, 'sessions')).length, 1);

  // Un proche : carnet vide, aucun accès à celui de Boris
  const ami = await device(browser, port, { viewport: { width: 390, height: 844 } });
  const autre = await login(ami, 'ami'); assert.notEqual(autre, uid);
  assert.match(await ami.textContent('.hero h1'), /première séance/);
  const refus = (f) => ami.evaluate(`(${f})(${JSON.stringify(uid)}).then(() => 'accepté', (e) => e.code)`);
  assert.match(await refus((u) => firebase.firestore().collection('users/' + u + '/sessions').get()), /permission-denied/);
  assert.match(await refus((u) => firebase.firestore().doc('users/' + u + '/programs/x').set({ id: 'x', updatedAt: 1 })), /permission-denied/);
  // Un envoi dépassé est refusé par la base
  const vieux = (p) => pc.evaluate(async ([u, id]) => { const r = firebase.firestore().doc('users/' + u + '/programs/' + id);
    const d = (await r.get()).data(); return r.set({ ...d, updatedAt: 5 }).then(() => 'accepté', (e) => e.code); }, [uid, p.id]);
  assert.match(await vieux((await stored(uid, 'programs'))[0]), /permission-denied/);

  // Types de séries : réglés dans le programme, guidés pendant la séance
  const ty = await device(browser, port, { viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  const tid = await login(ty, 'types'); const text = (q) => ty.textContent(q);
  await act(ty, 'prog-new'); await act(ty, 'prog-empty');
  const add = async (q, type) => { await act(ty, 'item-add'); await choose(ty, q); await ty.selectOption('[data-f="i.type"]', type); };
  await add('squat barre', 'top'); await ty.selectOption('[data-f="i.dropn"]', '1');
  await ty.fill('[data-f="i.backs"]', '1'); await ty.fill('[data-f="i.back.repMin"]', '15'); await ty.locator('[data-f="i.back.repMin"]').blur();
  assert.equal(await ty.inputValue('[data-f="i.back.repMax"]'), '15'); assert.equal(await ty.inputValue('[data-f="i.repMin"]'), '5');
  assert.match(await text('.item.open .sum'), /Top set 5 à 8, puis 1 × 15 \+ 1 drop/);
  await ty.locator('.item.open').scrollIntoViewIfNeeded(); await shot(ty, '11-type-top');
  await add('pec deck', 'myo'); await ty.fill('[data-f="i.sets"]', '2');
  assert.equal(await ty.locator('[data-f="i.dropn"]').count(), 0, 'pas de drop avec un myo match');
  await shot(ty, '11-type-myo');
  await add('curl machine', 'restpause'); await ty.selectOption('[data-f="i.pause"]', '45');
  await ty.click('[data-tab=seance]'); await shot(ty, '11-accueil-types'); await act(ty, 'start');
  const did = async (r, w) => { if (w) await ty.fill('#w', w); await ty.fill('#r', String(r)); await act(ty, 'validate'); };
  const clock = async () => (await ty.locator('#rest').isVisible()) ? (await text('#rest .lbl')) + ' ' + (await text('#rest b')) : 'rien';
  assert.match(await text('.entry'), /Top set.*Vise 5 à 8/s); await did(6, '100');
  assert.match(await text('.entry'), /Back-off 1 sur 1.*Vise 15 reps/s); assert.equal(await ty.inputValue('#w'), '85');
  await did(15); assert.match(await text('.entry'), /Drop 1 sur 1/); assert.equal(await clock(), 'rien', 'un drop part sans repos');
  assert.equal(await ty.inputValue('#w'), '67,5'); await shot(ty, '12-drop'); await did(9);
  assert.match(await text('h1'), /Pec deck/); assert.match(await text('.entry'), /RPE 9 à 10/); await did(14, '40');
  assert.match(await text('.entry'), /Refais 14 reps/); await did(9);
  assert.match(await text('.entry'), /Encore 5 reps.*Déjà 9 sur 14/s); assert.match(await clock(), /Pause.*0:1[45]/s);
  assert.equal(await ty.locator('#w').count(), 0); await shot(ty, '12-myo'); await ty.reload(); await ty.waitForSelector('.entry');
  assert.match(await text('.entry'), /Encore 5 reps/, 'la série en cours survit au rechargement'); await did(5);
  assert.match(await text('h1'), /Curl machine/); await did(12, '30'); assert.match(await clock(), /Pause.*0:4[45]/s);
  await act(ty, 'set-stop'); assert.match(await text('section'), /Toutes tes séries sont faites/);
  await act(ty, 'finish'); await act(ty, 'finish-ok'); assert.equal(await ty.locator('#toast').isVisible(), false, 'plus rien à annuler une fois la séance finie'); await ty.waitForSelector('text=soulevés'); await shot(ty, '12-detail');
  assert.match(await text('#main'), /85 kg × 15, puis 67,5 kg × 9/); assert.match(await text('#main'), /40 kg × 14 \(9\+5\)/);
  await ty.waitForTimeout(900); await synced(ty);
  assert.ok((await stored(tid, 'sessions'))[0].items.every((i) => i.sets.every((x) => !x.open)));
  await ty.click('[data-tab=seance]'); await act(ty, 'start'); await did(6);
  assert.equal(await ty.inputValue('#w'), '85'); assert.match(await text('.entry'), /Dernière fois : 85 kg × 15, puis 67,5 kg × 9/);
  assert.equal(await ty.inputValue('#r'), '15');
  await act(ty, 'past'); assert.match(await text('dialog'), /Squat barre.*Séance A.*100 kg × 6.*85 kg × 15, puis 67,5 kg × 9/s);
  await shot(ty, '13-toutes-les-seances'); await act(ty, 'close');
  assert.deepEqual(ty.errors, []);

  // Dans l'appli Android : le téléphone est prévenu du repos, et l'écran reste allumé
  const apk = await device(browser, port, { viewport: { width: 390, height: 844 } }, () => {
    window.calls = [];
    const log = (n) => (a) => { window.calls.push([n, a]); return Promise.resolve({}); };
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      Companion: Object.fromEntries(['rest', 'stopRest', 'awake', 'askNotifications', 'save', 'signOut'].map((n) => [n, log(n)])),
      App: { getInfo: async () => ({ build: '1' }), addListener: (e, f) => { window.back = f; }, minimizeApp: log('minimize') } } };
  });
  await apk.route(/api\.github\.com/, (r) => r.fulfill({ json: { tag_name: 'android-2' }, headers: { 'access-control-allow-origin': '*' } }));
  await login(apk, 'apk'); await act(apk, 'prog-new'); await act(apk, 'prog-tpl');
  await shot(apk, '10-accueil-apk'); await act(apk, 'start'); await apk.fill('#w', '40'); await act(apk, 'validate');
  await apk.waitForTimeout(700);
  let calls = await apk.evaluate(() => window.calls.splice(0));
  assert.deepEqual(calls.map((c) => c[0]), ['awake', 'askNotifications', 'awake', 'rest']);
  assert.equal(calls[3][1].text, 'Presse à cuisses, série 2 sur 3 : 40 kg × 8');
  await act(apk, 'rest-stop'); await act(apk, 'finish'); await apk.evaluate(() => window.back());
  assert.equal(await apk.evaluate(() => document.querySelector('#sheet').open), false, 'retour ferme la fenêtre');
  await apk.evaluate(() => window.back()); await act(apk, 'finish'); await act(apk, 'finish-ok'); await apk.waitForTimeout(400);
  assert.deepEqual((await apk.evaluate(() => window.calls)).map((c) => c[0]), ['stopRest', 'minimize', 'awake']);
  assert.deepEqual(apk.errors, []);

  // Sauvegarde : exportée par Boris, importée chez son proche
  await act(tel, 'account'); await shot(tel, '8b-compte-tel');
  const [dl] = await Promise.all([tel.waitForEvent('download'), act(tel, 'export')]);
  const json = fs.readFileSync(await dl.path()); await act(tel, 'close');
  await act(ami, 'account');
  await ami.setInputFiles('#import', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await ami.waitForSelector('text=pas une sauvegarde');
  await ami.setInputFiles('#import', { name: 'x.json', mimeType: 'application/json', buffer: json });
  await ami.waitForSelector('.hero h1:has-text("Séance B")'); await ami.waitForTimeout(900); await synced(ami);
  assert.equal((await stored(autre, 'sessions')).length, 1);

  // Déconnexion : plus aucune donnée sur l'appareil
  await act(ami, 'account'); await act(ami, 'logout'); await ami.waitForSelector('[data-act=login]');
  assert.deepEqual(await ami.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('muscu'))), []);
  assert.deepEqual(ami.errors, []);
  await tel.setViewportSize({ width: 360, height: 700 });
  for (const h of ['programmes', 'historique', 'seance', 'programme-' + (await stored(uid, 'programs'))[0].id]) {
    await tel.evaluate((x) => { location.hash = x; }, h); await tel.waitForTimeout(80); await shot(tel, '9-360-' + h.slice(0, 10));
  }
  assert.deepEqual([...pc.errors, ...tel.errors], []);
  console.log('Parcours complet : OK');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
