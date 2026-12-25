// Sauvegarde puis restauration sur l'émulateur. Lancer :
//   firebase emulators:exec --only firestore --project demo-gym "node test/sauvegarde.js"
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = path.join(__dirname, '../sauvegarde'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sauvegarde-'));
const env = { ...process.env, PROJECT: 'demo-gym', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' };
const base = 'http://127.0.0.1:8080';
const root = 'projects/demo-gym/databases/(default)/documents';
const run = (file, ...args) => spawnSync('node', [path.join(dir, file), ...args], { env, encoding: 'utf8', maxBuffer: 1e9 });
const wipe = () => fetch(`${base}/emulator/v1/${root}`, { method: 'DELETE' });
const send = (method, body) => fetch(`${base}/v1/${root}:${method}`, {
  method: 'POST', headers: { authorization: 'Bearer owner' }, body: JSON.stringify(body) }).then((r) => r.json());
const seed = (docs) => send('batchWrite', { writes: docs.map(([p, fields]) => ({ update: { name: `${root}/${p}`, fields } })) });
const dump = () => { const r = run('lire.mjs'); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout).docs; };

(async () => {
  await wipe();
  const empty = run('lire.mjs');
  assert.notEqual(empty.status, 0); assert.equal(empty.stdout, '');

  const n = (v) => ({ integerValue: String(v) });
  const docs = [];
  for (const uid of ['a', 'b']) for (const coll of ['exercises', 'programs', 'sessions', 'measures']) for (let i = 0; i < 60; i++) {
    docs.push([`users/${uid}/${coll}/${i}`, { id: { stringValue: String(i) }, updatedAt: n(1000 + i), note: { stringValue: 'Développé couché, série n° ' + i },
      poids: { doubleValue: 82.5 }, vide: { nullValue: null }, items: { arrayValue: { values: [{ mapValue: { fields: { reps: n(8), fait: { booleanValue: true } } } }] } } }]);
  }
  await seed(docs);
  const before = dump();
  assert.equal(before.length, 480);

  const file = path.join(tmp, 'base.json');
  fs.writeFileSync(file, run('lire.mjs').stdout);
  await wipe();
  let r = run('restaurer.mjs', file, '--uid=a');
  assert.match(r.stdout, /240 remis, 0 déjà présents, 0 en échec/, r.stderr);
  assert.deepEqual(dump(), before.filter((d) => d.path.startsWith('users/a/')));
  r = run('restaurer.mjs', file);
  assert.match(r.stdout, /240 remis, 240 déjà présents, 0 en échec/, r.stderr);
  assert.deepEqual(dump(), before);

  // Un élément modifié depuis n'est repris que sur demande, et passe alors pour le plus récent.
  await seed([['users/a/programs/0', { id: { stringValue: '0' }, updatedAt: n(5000) }]]);
  run('restaurer.mjs', file);
  const one = () => dump().find((d) => d.path === 'users/a/programs/0').fields;
  assert.equal(one().note, undefined);
  assert.equal(run('restaurer.mjs', file, '--uid=a', '--remplacer').status, 0);
  assert.match(one().note.stringValue, /Développé/); assert.ok(+one().updatedAt.integerValue > 5000);
  await wipe();
  fs.rmSync(tmp, { recursive: true });
  console.log('Sauvegarde et restauration : ok');
})().catch((e) => { console.error(e); process.exit(1); });
