// TOKEN=… node restaurer.mjs base.json [--uid=<uid>] [--remplacer]
// Remet les éléments absents de la base, sans toucher aux autres.
// --uid : une seule personne. --remplacer : reprend aussi l'ancienne version des éléments encore présents.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { api, root } from './firestore.mjs';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true, options: { uid: { type: 'string' }, remplacer: { type: 'boolean' } },
});
const backup = JSON.parse(readFileSync(positionals[0], 'utf8'));
if (backup.format !== 'encore-une-firestore' || backup.version !== 1) throw new Error('Ce fichier n’est pas une sauvegarde de la base.');
const docs = backup.docs.filter((d) => !opt.uid || d.path.startsWith(`users/${opt.uid}/`));
if (!docs.length) throw new Error('Aucun élément à remettre.');

const now = String(Date.now());
const write = ({ path, fields }) => ({
  // Une date récente, sinon les appareils garderaient leur copie locale.
  update: { name: `${root}/${path}`, fields: opt.remplacer ? { ...fields, updatedAt: { integerValue: now } } : fields },
  ...(!opt.remplacer && { currentDocument: { exists: false } }),
});
const ALREADY_EXISTS = 6;
let done = 0, kept = 0, failed = 0;
for (let i = 0; i < docs.length; i += 200) {
  const { status } = await api('batchWrite', { writes: docs.slice(i, i + 200).map(write) });
  for (const s of status) if (!s.code) done++; else if (s.code === ALREADY_EXISTS) kept++; else failed++;
}
console.log(`Sauvegarde du ${backup.date} : ${done} remis, ${kept} déjà présents, ${failed} en échec.`);
if (failed) process.exitCode = 1;
