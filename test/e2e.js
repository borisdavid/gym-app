// Parcours complet dans Chromium avec les émulateurs Firebase, donc avec les
// vraies règles d'accès. Lancer :
//   firebase emulators:exec --project demo-gym "node test/e2e.js [dossier de captures]"
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const { device, login, stored, start } = require('./outils.js');
const OUT = process.argv[2];

(async () => {
  const { server, port, browser } = await start();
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
  await synced(pc); await pc.selectOption('[data-f="i.warm"]', '60'); await synced(pc); await shot(pc, '2-programme-pc'); assert.equal((await stored(uid, 'programs'))[0].days[0].items[1].warm, 60);
  await act(pc, 'day-add');
  await act(pc, 'item-add', ' >> nth=1'); await choose(pc, 'curl marteau');
  await synced(pc);

  // Téléphone : le programme est là, la séance se fait
  await tel.waitForSelector('[data-act=start]');
  await shot(tel, '3-accueil-tel'); await shot(pc, '2b-programme-pc');
  await act(tel, 'start');
  assert.equal(await tel.inputValue('#r'), '10');
  // Étapes : trouver la machine, échauffement, puis la série ; un seul bouton à chaque fois
  const bar = (re) => tel.waitForFunction((r) => new RegExp(r).test(document.querySelector('#rest').innerText.replace(/\s+/g, ' ')), re);
  await bar('^Trouve ta machine : Presse à cuisses 0:01 J’y suis$'); await shot(tel, '3b-machine-tel');
  await act(tel, 'rest-stop'); await bar('^Échauffement : Presse à cuisses 1:5\\d \\+30 s Passer$'); await shot(tel, '3c-echauffement-tel');
  await tel.reload(); await bar('^Échauffement'); await act(tel, 'rest-stop');
  await tel.waitForSelector('#step:has-text("Série 0:01")'); assert.equal(await tel.locator('#rest').isVisible(), false);
  await shot(tel, '3d-serie-tel');
  await tel.fill('#w', '100,5'); await act(tel, 'step', '[data-t=w][data-s="1"]');
  assert.equal(await tel.inputValue('#w'), '103');
  assert.equal(await tel.textContent('[data-act=validate]'), 'Valider 103 kg × 10');
  await act(tel, 'validate'); await tel.waitForSelector('#rest:not([hidden])');
  const chrono = () => tel.textContent('#elapsed'), before = await chrono();
  assert.match(before, /^\d+:\d\d$/, 'chrono de séance visible');
  await tel.waitForFunction((t) => document.querySelector('#elapsed').textContent !== t, before);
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
  await tel.waitForSelector('text=Bonne séance'); await tel.click('.times summary'); await shot(tel, '7-detail-tel');
  assert.match(await tel.innerText('.times'), /Trouver la machine.*Échauffement.*Séries.*Repos.*Détail par exercice.*Presse à cuisses/s);
  await tel.waitForTimeout(900); await synced(tel);
  assert.deepEqual((await stored(uid, 'sessions'))[0].log.slice(0, 5).map((p) => [p.k, p.n]), [['find', 1], ['warm', 1], ['set', 1], ['rest', 2], ['find', 2]]);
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

  // Bi-set : lié dans le programme, puis une série de chaque à la suite
  const bi = await device(browser, port, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const bid = await login(bi, 'biset'), has = async (q, re) => assert.match(await bi.textContent(q), re);
  await act(bi, 'prog-new'); await act(bi, 'prog-empty');
  for (const q of ['developpe couche barre', 'squat barre', 'rowing barre']) { await act(bi, 'item-add'); await choose(bi, q); }
  const names = () => bi.locator('.item .line b').allTextContents();
  const [un, deux, trois] = await names();
  await act(bi, 'item-open'); await bi.selectOption('[data-f="i.duo"]', { label: 'Avec ' + trois });
  assert.deepEqual(await names(), [un, trois, deux]);
  await bi.fill('[data-f="i.sets"]', '2'); await bi.selectOption('[data-f="i.rest"]', '90');
  await has('.duo-tag', /Bi-set, repos 1 min 30 après les deux/); assert.match((await bi.locator('.duo .sum').allTextContents())[1], /^2 × 8 à 12 reps$/);
  await shot(bi, '14-biset-programme');
  await act(bi, 'item-open', ' >> nth=2'); await bi.selectOption('[data-f="i.duo"]', '+'); await act(bi, 'close');
  assert.equal(await bi.inputValue('[data-f="i.duo"]'), '', 'fenêtre fermée : rien ne change');
  await bi.click('[data-tab=seance]'); await bi.waitForSelector('.hero'); await shot(bi, '14-biset-accueil'); await act(bi, 'start');
  const serie = async (w, r) => { await bi.fill('#w', String(w)); await bi.fill('#r', String(r)); await act(bi, 'validate'); };
  const repos = () => bi.locator('#rest').isVisible();
  await has('h1', new RegExp(un)); await has('.entry', new RegExp('Puis ' + trois + ', sans repos')); await shot(bi, '15-biset-1');
  await serie(60, 10); await has('h1', new RegExp(trois)); await has('.entry', /Enchaîne tout de suite/); assert.equal(await repos(), false);
  await shot(bi, '15-biset-2'); await serie(50, 12); await has('h1', new RegExp(un)); assert.equal(await repos(), true); await shot(bi, '15-biset-3');
  await act(bi, 'open', `:has-text("${trois}"):visible`); await act(bi, 'set-edit'); await bi.fill('#r', '11'); await act(bi, 'validate');
  await act(bi, 'open', `:has-text("${un}"):visible`); await serie(60, 9); await bi.reload(); await bi.waitForSelector('.entry'); await has('h1', new RegExp(trois));
  await act(bi, 'exos'); await shot(bi, '15-biset-liste'); await act(bi, 'close');
  await serie(50, 10); await has('h1', new RegExp(deux)); await has('#toast', /Bi-set : terminé/);
  await act(bi, 'undo'); await has('h1', new RegExp(trois)); await serie(50, 10);
  await act(bi, 'finish'); await act(bi, 'finish-ok'); await bi.waitForSelector('text=soulevés'); await has('#main', /En bi-set avec/); await shot(bi, '16-biset-detail');
  await bi.waitForTimeout(900); await synced(bi);
  assert.deepEqual((await stored(bid, 'sessions'))[0].items.map((i) => i.sets.map((t) => t.r)), [[10, 9], [11, 10], []]);
  assert.deepEqual(bi.errors, []);

  // Myo-reps et AMRAP : réglés dans le programme, puis des mini-séries jusqu'à en rater une
  const my = await device(browser, port, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const myid = await login(my, 'myoreps'), voit = async (q, re) => assert.match(await my.textContent(q), re);
  await act(my, 'prog-new'); await act(my, 'prog-empty');
  const plus = async (q, type) => { await act(my, 'item-add'); await choose(my, q); await my.selectOption('[data-f="i.type"]', type); };
  await plus('developpe couche barre', 'topmyo'); await voit('.item.open .sum', /Top set 5 à 8, puis myo-reps 12 à 20 \+ séries de 8/);
  await my.locator('.item.open').scrollIntoViewIfNeeded(); await shot(my, '17-topmyo-programme');
  await plus('pec deck', 'myoreps'); await my.selectOption('[data-f="i.pause"]', '20'); await my.fill('[data-f="i.mini"]', '6');
  await my.fill('[data-f="i.mini"]', ''); await my.locator('[data-f="i.mini"]').blur(); assert.equal(await my.inputValue('[data-f="i.mini"]'), '6');
  await voit('.item.open .sum', /Myo-reps 12 à 20 \+ séries de 6/); await shot(my, '17-myoreps-programme');
  await plus('squat barre', 'straight'); await my.check('[data-f="i.amrap"]'); await voit('.item.open .sum', /3 × AMRAP/);
  assert.equal(await my.locator('[data-f="i.repMin"]').count(), 0); await my.fill('[data-f="i.sets"]', '1');
  await my.locator('[data-f="i.sets"]').blur(); assert.equal(await my.isChecked('[data-f="i.amrap"]'), true); await shot(my, '17-amrap-programme');
  await my.click('[data-tab=seance]'); await my.waitForSelector('.hero'); await shot(my, '17-myo-accueil'); await act(my, 'start');
  const fait = async (r, w) => { if (w) await my.fill('#w', w); if (r) await my.fill('#r', String(r)); await act(my, 'validate'); };
  const reste = () => my.textContent('#rest');
  await fait(6, '100'); await voit('.entry', /Myo-reps.*Vise 12 à 20 reps/s); assert.equal(await my.inputValue('#w'), '75'); await shot(my, '18-myo-1');
  await fait(14); await voit('.entry', /Mini-série 1.*Vise 8 reps.*15 s de pause/s); assert.match(await reste(), /Pause.*0:1[45]/s);
  assert.equal(await my.inputValue('#r'), '8'); await shot(my, '18-myo-2'); await fait(); await voit('.entry', /Mini-série 2/);
  await my.reload(); await my.waitForSelector('.entry'); await fait(); await shot(my, '18-myo-3');
  await act(my, 'set-edit', ' >> nth=1'); await shot(my, '18-myo-corriger'); await my.fill('#mini2', '7,5'); await act(my, 'validate');
  await voit('section', /75 kg × 14, puis 8\+7,5.*Exercice terminé/s); await act(my, 'open', '.pri');
  await voit('h1', /Pec deck/); await fait(15, '40'); assert.match(await reste(), /Pause.*0:(20|19)/s); await fait(6); await act(my, 'set-stop');
  await voit('h1', /Squat/); await voit('.entry', /AMRAP.*Autant de reps que possible/s); await shot(my, '18-amrap'); await fait(23, '60');
  await act(my, 'finish'); await act(my, 'finish-ok'); await my.waitForSelector('text=soulevés'); await shot(my, '18-myo-detail');
  await my.waitForTimeout(900); await synced(my);
  assert.deepEqual((await stored(myid, 'sessions'))[0].items.map((i) => i.sets.map((t) => [t.r, t.parts || 0, !!t.open])),
    [[[6, 0, false], [29.5, [14, 8, 7.5], false]], [[21, [15, 6], false]], [[23, 0, false]]]);
  await my.click('[data-tab=seance]'); await act(my, 'start'); await fait(6); await fait(); await voit('.entry', /Mini-série 1.*Dernière fois : 75 kg × 14, puis 8\+7,5/s);
  assert.deepEqual(my.errors, []);
  // Unités : mètres et secondes à la place des reps, et valeurs décimales
  const un1 = await device(browser, port, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const nid = await login(un1, 'unites'), lit = (q, re) => un1.textContent(q).then((t) => assert.match(t, re));
  await act(un1, 'prog-new'); await act(un1, 'prog-empty');
  await act(un1, 'item-add'); await un1.fill('#q', 'Marche lourde'); await act(un1, 'create');
  await un1.selectOption('[data-f="i.unit"]', 'm'); await lit('.item.open', /Mètres visés/);
  await un1.fill('[data-f="i.repMax"]', '150'); await un1.locator('[data-f="i.repMax"]').blur();
  await lit('.item.open .sum', /^3 × 20 à 150 m, repos 2 min$/);
  await un1.locator('.item.open').scrollIntoViewIfNeeded(); await shot(un1, '17-unite-programme');
  await act(un1, 'item-add'); await choose(un1, 'presse a cuisses');
  await un1.click('[data-tab=seance]'); await act(un1, 'start');
  await lit('.entry', /Vise 20 à 150 m.*tenir sur 20 à 150 m/s);
  await un1.fill('#w', '32,25'); await act(un1, 'step', '[data-t=r][data-s="1"]'); await lit('[data-act=validate]', /^Valider 32,25 kg × 25 m$/);
  await shot(un1, '18-unite-seance');
  await un1.selectOption('#unit', 's'); await lit('.entry', /Vise 30 à 60 s/); assert.equal(await un1.inputValue('#w'), '32,25', 'le poids tapé reste');
  await un1.selectOption('#unit', 'm'); await un1.fill('#r', '42.5'); await act(un1, 'validate');
  await lit('.done', /32,25 kg × 42,5 m/); assert.equal(await un1.locator('#unit').count(), 0);
  await act(un1, 'swap'); await choose(un1, 'hack'); await lit('.entry', /Vise 8 à 12 reps/); await act(un1, 'undo'); await lit('.entry', /Vise 20 à 40 m/);
  await act(un1, 'set-edit'); await un1.fill('#r', 'x'); await act(un1, 'validate'); await lit('#toast', /nombre de mètres/);
  await un1.fill('#r', '40'); await act(un1, 'validate'); await lit('.done', /32,25 kg × 40 m/);
  await act(un1, 'exos'); await act(un1, 'open', ':has-text("Presse"):visible'); await un1.fill('#w', '100'); await un1.fill('#r', '8,5'); await shot(un1, '18-decimales'); await act(un1, 'validate'); await lit('.done', /100 kg × 8,5/);
  await act(un1, 'exos'); await act(un1, 'live-add', ':visible'); await choose(un1, 'farmers'); await lit('.entry', /Vise 20 à 40 m/);
  await act(un1, 'finish'); await act(un1, 'finish-ok'); await un1.waitForSelector('text=soulevés'); await lit('#main', /850 kg soulevés.*32,25 kg × 40 m/s);
  await un1.waitForTimeout(900); await synced(un1);
  assert.deepEqual((await stored(nid, 'sessions'))[0].items.map((i) => i.sets.map((t) => [t.w, t.r, t.u])), [[[32.25, 40, 'm']], [[100, 8.5, undefined]], []]);
  assert.deepEqual(un1.errors, []);

  // Dans l'appli Android : le téléphone est prévenu du repos, et l'écran reste allumé
  const apk = await device(browser, port, { viewport: { width: 390, height: 844 } }, () => {
    window.calls = [];
    const log = (n) => (a) => { window.calls.push([n, a]); return Promise.resolve({}); };
    window.Capacitor = { isNativePlatform: () => true, Plugins: {
      Companion: Object.fromEntries(['rest', 'stopRest', 'awake', 'askNotifications', 'save', 'signOut', 'ready'].map((n) => [n, log(n)])
        .concat(['updateWeb', 'updateApk'].map((n) => [n, (a) => { log(n)(a); return new Promise((ok, no) => { window.installed = (e) => (e ? no(new Error(e)) : ok({})); }); }]))),
      App: { getInfo: async () => ({ build: '1' }), addListener: (e, f) => { window.back = f; }, minimizeApp: log('minimize') } } };
  });
  const A = 'a'.repeat(40), B = 'b'.repeat(40), cors = { 'access-control-allow-origin': '*' };
  let tag = 'android-1', web = { apk: 1, web: A };
  await apk.route(/version\.txt$/, (r) => r.fulfill({ body: A + '\n' }));
  await apk.route(/gym-app\/appli\.json$/, (r) => r.fulfill({ json: web, headers: cors }));
  await apk.route(/api\.github\.com/, (r) => (tag ? r.fulfill({ json: { tag_name: tag }, headers: cors }) : r.abort()));
  await login(apk, 'apk');
  await apk.reload(); await synced(apk);
  // Mise à jour : à jour, puis de nouveaux écrans, puis un APK sortent pendant que l'appli reste ouverte
  const maj = (t) => apk.waitForSelector('#maj >> text=' + t);
  await act(apk, 'account'); await act(apk, 'update-check'); await maj('Tu as la version la plus récente.');
  tag = null; await act(apk, 'update-check'); await maj('Recherche impossible');
  tag = 'android-1'; web = { apk: 2, web: B }; await act(apk, 'update-check'); await maj('Tu as la version la plus récente.'); // écrans en avance sur l'APK
  web = { apk: 1, web: B }; await act(apk, 'update-check'); await maj('Une nouvelle version est prête.'); await shot(apk, '10-mise-a-jour'); await act(apk, 'close');
  await shot(apk, '10-accueil-maj');
  const go = async (error) => {
    await act(apk, 'update-go', ':visible'); await apk.waitForSelector('#main button:disabled:has-text("Téléchargement…")');
    await apk.evaluate((e) => window.installed(e), error); await apk.waitForSelector('#main [data-act=update-go]:enabled');
    return apk.evaluate(() => window.calls.pop());
  };
  assert.deepEqual(await go(), ['updateWeb', { url: `https://borisdavid.github.io/gym-app/appli-${B}.zip`, id: B }]);
  await go('coupure'); await apk.waitForSelector('#toast >> text=La mise à jour a échoué');
  tag = 'android-3'; await apk.evaluate(() => { const t = Date.now(); window.realNow = Date.now; Date.now = () => t + 7e5; document.dispatchEvent(new Event('visibilitychange')); });
  await act(apk, 'account'); await maj('Android te demandera de confirmer.'); await act(apk, 'close'); await apk.evaluate(() => { Date.now = window.realNow; });
  const [quoi, { url }] = await go(); assert.equal(quoi, 'updateApk'); assert.match(url, /latest\/download\/encore-une\.apk$/);
  assert.equal(await apk.evaluate(() => { const n = window.calls.length; window.calls = window.calls.filter((c) => c[0] !== 'ready'); return n - window.calls.length; }), 1, 'écrans confirmés au démarrage');
  await act(apk, 'prog-new'); await act(apk, 'prog-tpl');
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

  // Site : une version mise en ligne pendant que la page est ouverte
  await act(tel, 'account'); await act(tel, 'update-check'); await tel.waitForSelector('#maj >> text=Tu as la version la plus récente.');
  server.release = 'v2'; await act(tel, 'update-check'); await tel.waitForSelector('#maj [data-act=update-go]');
  await Promise.all([tel.waitForEvent('load'), act(tel, 'update-go', ':visible')]); await synced(tel);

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
