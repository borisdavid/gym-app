// Écrit toute la base Firestore sur la sortie standard, dans le format brut de l'API.
// Une seule requête sans nom de collection : une future collection est prise en compte d'elle-même.
// Rien de personnel ne doit aller sur la sortie d'erreur : le journal GitHub est public.
import { api } from './firestore.mjs';

const rows = await api('runQuery', { structuredQuery: { from: [{ allDescendants: true }] } });
const failed = rows.find((r) => r.error);
if (failed) throw new Error('Lecture interrompue : ' + failed.error.status);
const docs = rows.filter((r) => r.document).map(({ document: d }) =>
  ({ path: d.name.split('/documents/')[1], fields: d.fields || {} }));
if (!docs.length) throw new Error('La base est vide : sauvegarde refusée.');
process.stdout.write(JSON.stringify({ format: 'encore-une-firestore', version: 1, date: new Date().toISOString(), docs }));
