// Parcours complet dans Chromium : un « téléphone » et un « PC » partagent une
// fausse base. Lancer : node test/e2e.js [dossier de captures]
const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const SITE = path.join(__dirname, '../site'), OUT = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const store = {}, pages = [];
const push = (c) => Promise.all(pages.filter((p) => !p.cut && !p.isClosed()).map((p) =>
  p.evaluate(([c, docs]) => window.__push && window.__push(c, docs), [c, store[c] || {}]).catch(() => {})));

async function device(browser, port, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.route(/fonts\.g/, (r) => r.abort());
  await page.exposeFunction('__write', async (p, body) => {
    if (page.cut) return false;
    const [c, id] = p.split('/'); store[c] ??= {};
    if (body) store[c][id] = body; else delete store[c][id];
    await push(c); return true;
  });
  await page.exposeFunction('__read', (c) => store[c] || {});
  await page.addInitScript(() => {
    const subs = {};
    const snap = (docs) => ({ metadata: { fromCache: false }, docs: Object.entries(docs).map(([id, d]) => ({ id, data: () => d })) });
    window.__push = (c, docs) => (subs[c] || []).forEach((f) => f(snap(docs)));
    const write = async (p, b) => { if (!(await window.__write(p, b))) throw { code: 'unavailable' }; };
    window.claude = { use: async () => ({
      doc: (p) => ({ set: (d) => write(p, d), delete: () => write(p, null) }),
      collection: (c) => ({ onSnapshot: async (f) => { (subs[c] ??= []).push(f); f(snap(await window.__read(c))); } }),
    }) };
  });
  pages.push(page);
  await page.goto(`http://localhost:${port}/`);
  return page;
}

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
  const synced = (p) => p.waitForFunction(() => document.querySelector('#sync').textContent === 'Synchronisé');

  // PC : programme avec remplacement prévu et exercice créé à la main
  await shot(pc, '1-vide-pc');
  await act(pc, 'prog-new');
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
  await act(tel, 'validate'); await tel.waitForSelector('#rest:not([hidden])');
  await shot(tel, '4-seance-tel');

  // Un changement sur PC n'efface pas la saisie en cours sur le téléphone
  await tel.fill('#w', '77'); await pc.fill('#p-note', 'depuis le PC'); await synced(pc);
  await pc.waitForTimeout(300);
  assert.equal(await tel.inputValue('#w'), '77');

  // Réseau coupé, machine prise : remplacement, puis rechargement de l'appli
  tel.cut = true;
  await act(tel, 'swap'); await shot(tel, '5-remplacer-tel'); await act(tel, 'pick');
  assert.match(await tel.textContent('#main'), /Hack squat/);
  await tel.fill('#w', 'abc'); await act(tel, 'validate');
  assert.equal(await tel.locator('.bad').count(), 1, 'poids refusé');
  await tel.fill('#w', '60'); await act(tel, 'validate');
  await tel.waitForFunction(() => /Hors ligne/.test(document.querySelector('#sync').textContent));
  await tel.reload();
  assert.match(await tel.textContent('.sets'), /60 kg × 10/, 'série gardée après rechargement hors ligne');
  tel.cut = false; await tel.evaluate(() => dispatchEvent(new Event('online')));
  await synced(tel);
  let live = Object.values(store.sessions)[0];
  assert.deepEqual(live.items[0].sets.map((s) => [s.x, s.w, s.r]), [['c-presse-a-cuisses', 103, 10], ['c-hack-squat', 60, 10]]);

  // La séance en cours s'ouvre aussi sur PC ; correction d'une série
  await pc.goto(`http://localhost:${port}/#seance`); await pc.waitForSelector('.exos');
  await act(pc, 'open'); await shot(pc, '6-seance-pc');
  await act(pc, 'set-edit'); await pc.fill('#r', '9'); await act(pc, 'validate'); await synced(pc);
  assert.equal(Object.values(store.sessions)[0].items[0].sets[0].r, 9);

  // Fin, historique, puis séance suivante proposée
  await act(tel, 'finish'); await tel.fill('#s-note', 'Bonne séance'); await act(tel, 'finish-ok');
  await tel.waitForSelector('text=Bonne séance'); await shot(tel, '7-detail-tel');
  await tel.click('[data-tab=seance]');
  assert.match(await tel.textContent('.hero h1'), /Séance B/);
  await tel.locator('.list [data-act=start]').first().click();
  assert.match(await tel.textContent('.head'), /Dernière fois/);
  assert.equal(await tel.inputValue('#w'), '103'); await shot(tel, '8-derniere-fois-tel');
  await act(tel, 'finish'); await act(tel, 'finish-ok'); await synced(tel);
  assert.equal(Object.values(store.sessions).length, 1, 'une séance vide est jetée');

  // Suppression et annulation
  await tel.click('[data-tab=historique]'); await tel.locator('.list a').first().click();
  await act(tel, 'sess-del'); await tel.waitForSelector('text=apparaîtront ici');
  await act(tel, 'undo'); await synced(tel);
  assert.equal(Object.values(store.sessions).length, 1);
  await tel.setViewportSize({ width: 360, height: 700 });
  for (const h of ['programmes', 'historique', 'seance', 'programme-' + Object.keys(store.programs)[0]]) {
    await tel.evaluate((x) => { location.hash = x; }, h); await tel.waitForTimeout(80); await shot(tel, '9-360-' + h.slice(0, 10));
  }
  assert.deepEqual([...pc.errors, ...tel.errors], []);
  console.log('Parcours complet : OK');
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
