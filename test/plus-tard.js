// Machine prise : reporter un exercice, faire les autres, puis y revenir.
//   firebase emulators:exec --project demo-gym "node test/plus-tard.js [dossier de captures]"
const path = require('node:path'), assert = require('node:assert/strict');
const { device, login, stored, start } = require('./outils.js');
const OUT = process.argv[2];

(async () => {
  const { server, port, browser } = await start();
  const p = await device(browser, port, { viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const shot = async (n) => {
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' déborde');
    if (OUT) await p.screenshot({ path: path.join(OUT, n + '.png') });
  };
  const act = (n, more = '') => p.locator(`[data-act="${n}"]${more} >> visible=true`).first().click();
  const has = async (q, re) => assert.match(await p.textContent(q), re), none = async (q) => assert.equal(await p.locator(q).count(), 0, q);
  const choose = async (q) => { await p.fill('#q', q); await act('pick'); };
  const did = async (w) => { await p.fill('#w', String(w)); await p.fill('#r', '8'); await act('validate'); };
  const uid = await login(p, 'plus-tard');
  await act('prog-new'); await act('prog-empty');
  for (const q of ['presse a cuisses', 'hack', 'curl marteau', 'rowing barre', 'squat barre']) { await act('item-add'); await choose(q); await p.fill('[data-f="i.sets"]', '2'); await p.locator('[data-f="i.sets"]').blur(); }
  await act('item-open', ' >> nth=3'); await p.selectOption('[data-f="i.duo"]', { index: 4 }); await has('.duo', /Rowing.*Squat/s);
  await p.click('[data-tab=seance]'); await act('start');

  // Reporté avant la première série, annulé, puis reporté pour de bon
  await has('h1', /Presse/); await shot('p1-machine-prise');
  const under = await p.evaluate(() => document.querySelector('[data-act=later]').getBoundingClientRect().bottom < document.querySelector('#rest').getBoundingClientRect().top); assert.ok(under, 'bouton visible sans défiler');
  await act('later'); await has('h1', /Hack/); await has('#toast', /Presse à cuisses : reporté/);
  await has('#rest', /Trouve ta machine : Hack/); await act('undo'); await has('h1', /Presse/); await none('.back'); await has('#rest', /Trouve ta machine : Presse/);
  // Échauffement commencé : il s'arrête avec le report, et n'est pas compté comme un repos dû
  await act('rest-stop'); await has('#rest', /Échauffement/); await act('later'); await shot('p2-reporte'); await act('rest-stop'); await has('#rest', /Échauffement : Hack/);
  await has('.back', /Reporté : Presse à cuisses/);
  await act('exos'); await has('dialog .late', /Reporté/); await shot('p3-liste'); await act('close');

  // Reporté après une série : elle reste, le repos continue
  await did(60); await none('.back'); await act('later'); await has('h1', /Curl/);
  assert.equal(await p.locator('.back').count(), 2); await has('#rest', /Trouve ta machine : Curl/);
  await did(10); await p.reload(); await p.waitForSelector('.entry'); await did(10);

  // Bi-set interrompu : reporté entier, repris par l'exercice en retard
  await has('h1', /Rowing/); await did(50); await has('h1', /Squat/); await act('later'); await has('#toast', /Bi-set : reporté/);
  await has('h1', /Presse/); await act('open', ' >> text=Y revenir >> nth=-1'); await has('h1', /Squat/); await did(80);
  await has('h1', /Rowing/); await did(50); await did(80); await has('h1', /Presse/);
  await did(100); await did(100); await has('h1', /Hack/); await has('.done', /60 kg/); await has('#rest', /Trouve ta machine : Hack/);
  await act('rest-stop'); await has('#rest', /Repos : Hack/);
  await none('[data-act=later]'); await did(60); await has('section', /Bravo/); await none('.back');
  await act('finish'); await act('finish-ok'); await p.waitForSelector('text=soulevés'); await p.waitForTimeout(900);
  await p.waitForFunction(() => document.querySelector('#sync').dataset.state === 'Synchronisé');
  const [s] = await stored(uid, 'sessions');
  assert.deepEqual(s.items.map((i) => i.sets.length), [2, 2, 2, 2, 2]); assert.ok(s.items.every((i) => !i.later));
  assert.equal(s.log.filter((e) => e.k === 'find' && e.i === s.items[1].id).length, 2, 'la machine est cherchée à nouveau au retour');
  assert.deepEqual(p.errors, []);
  console.log('Exercice reporté : OK');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
