// Lieu et machine : précisés pendant la séance, retenus, et chaque machine garde ses poids.
//   firebase emulators:exec --project demo-gym "node test/lieu.js [dossier de captures]"
const path = require('node:path'), assert = require('node:assert/strict');
const { device, login, stored, start } = require('./outils.js');
const OUT = process.argv[2];

(async () => {
  const { server, port, browser } = await start();
  const p = await device(browser, port, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const shot = async (n) => {
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, n + ' déborde de ' + wide + 'px');
    if (OUT) await p.screenshot({ path: path.join(OUT, n + '.png') });
  };
  const act = (n, more = '') => p.locator(`[data-act="${n}"]${more} >> visible=true`).first().click();
  const see = async (q, re) => assert.match(await p.textContent(q), re);
  const did = async (r, w) => { if (w) await p.fill('#w', w); await p.fill('#r', String(r)); await act('validate'); };
  const named = async (what, v) => { await act(what); await p.fill('#n-name', v); await p.press('#n-name', 'Enter'); };
  const end = async () => { await act('finish'); await act('finish-ok'); await p.waitForSelector('text=soulevés'); };
  const again = async () => { await p.click('[data-tab=seance]'); await act('start'); };
  const uid = await login(p, 'lieu');
  await act('prog-new'); await act('prog-empty'); await act('item-add'); await p.fill('#q', 'Tirage corde'); await act('create');
  await act('item-add'); await p.fill('#q', 'Face pull test'); await act('create');

  // Première séance : rien n'est demandé, puis on précise ; ce qui est tapé reste
  await again(); await see('.live', /Préciser le lieu/); await shot('l1-rien-de-precise');
  await named('place', 'Basic-Fit'); await see('.live', /Lieu : Basic-Fit/);
  await did(10, '40'); await p.fill('#w', '42'); await named('machine', 'Poulie <b>du fond</b>');
  assert.equal(await p.inputValue('#w'), '42'); await see('section', /Machine : Poulie <b>du fond<\/b>/); await shot('l2-machine');
  await did(9);
  // Autre poulie en cours de route : pas de poids hérité, et une série se corrige seule
  await named('machine', 'Poulie double'); await see('#toast', /pour la suite/); assert.equal(await p.inputValue('#w'), '');
  await see('.entry', /Première fois sur cette machine/); await did(12, '20'); await see('h1', /Face pull/);
  await act('machine'); await see('dialog', /Poulie double.*Poulie <b>du fond/s); await shot('l3-choisir'); await act('name-pick'); await did(15, '10');
  await end(); await see('#main', /Lieu : Basic-Fit.*Machine : Poulie <b>du fond<\/b>\s*40 kg × 10\s*42 kg × 9.*Machine : Poulie double\s*20 kg × 12/s); await shot('l4-detail');

  // Séance suivante : lieu et machine reviennent seuls, avec les bonnes valeurs
  await again(); await see('.live', /Lieu : Basic-Fit/); await see('section', /Machine : Poulie double/); assert.equal(await p.inputValue('#w'), '20');
  await act('machine'); await act('name-pick', ':has-text("fond")'); assert.equal(await p.inputValue('#w'), '40'); await see('.entry', /Dernière fois : 40 kg × 10/);
  await shot('l5-seance-suivante'); await act('past'); await see('dialog', /Basic-Fit.*Poulie <b>du fond.*Poulie double/s); await shot('l6-toutes'); await act('close');
  await did(10); await act('set-edit'); await act('machine'); await act('name-pick', ':has-text("double")'); await act('set-cancel');
  await see('.done', /Poulie double : 40 kg × 10/);
  // Ailleurs : la machine de Basic-Fit ne suit pas
  await act('exos'); await p.locator('dialog [data-act=open]').nth(1).click();
  await see('section', /Machine : Poulie double/); await named('place', 'Maison');
  assert.doesNotMatch(await p.textContent('section'), /Machine :/); await see('.entry', /Première fois ici/); assert.equal(await p.inputValue('#w'), ''); await shot('l7-ailleurs');
  await act('place'); await shot('l8-lieux'); await act('name-pick', ':has-text("Basic")');
  await end(); await p.click('[data-tab=historique]'); await see('#main', /Basic-Fit/); await p.waitForTimeout(900);
  await p.waitForFunction(() => document.querySelector('#sync').dataset.state === 'Synchronisé');
  const s = (await stored(uid, 'sessions')).sort((a, b) => a.startedAt - b.startedAt);
  assert.deepEqual(s.map((x) => [x.place, x.items.map((i) => i.sets.map((t) => [t.m, t.w]))]), [
    ['Basic-Fit', [[['Poulie <b>du fond</b>', 40], ['Poulie <b>du fond</b>', 42], ['Poulie double', 20]], [['Poulie double', 10]]]],
    ['Basic-Fit', [[['Poulie double', 40]], []]]]);
  // Grand écran et petit téléphone, séance ouverte
  await again(); await shot('l9-tel'); await p.setViewportSize({ width: 360, height: 700 }); await shot('l9-360');
  await p.setViewportSize({ width: 1280, height: 850 }); await shot('l9-pc');
  assert.deepEqual(p.errors, []);
  console.log('Lieu et machine : OK');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
