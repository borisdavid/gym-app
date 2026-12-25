// Outils communs aux parcours dans Chromium : site servi en local, appareils, connexion, lecture de la base.
const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const SITE = path.join(__dirname, '../site');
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
const login = async (page, who, name) => {
  const uid = await page.evaluate(async ([who, name]) => {
    const token = JSON.stringify({ sub: who, email: who + '@example.com', email_verified: true, name });
    return (await firebase.auth().signInWithCredential(firebase.auth.GoogleAuthProvider.credential(token))).user.uid;
  }, [who, name]);
  await page.waitForFunction(() => document.querySelector('#sync').dataset.state === 'Synchronisé');
  return uid;
};

const start = async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(SITE, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] }); 
    // server.release : simule la mise en ligne d'une nouvelle version
    r.end(f.endsWith('sw.js') ? String(fs.readFileSync(f)).replace('__VERSION__', server.release || 'v1') : fs.readFileSync(f));
  }).listen(0);
  const port = server.address().port;
  const browser = await chromium.launch();
  return { server, port, browser };
};

module.exports = { device, login, stored, start };
