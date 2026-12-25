# Carnet de musculation

Appli web de musculation, sans étape de build : le dossier `site/` se sert tel quel.

- `site/js/catalog.js` : exercices proposés et muscles
- `site/js/logic.js` : règles (dernière perf, valeurs proposées, fusion entre appareils)
- `site/js/store.js` : copie locale, file d'attente et base partagée. Seul fichier lié à l'hébergement
- `site/js/app.js` : écrans et actions

## Données

Trois collections, un document par élément, chacun avec `updatedAt` :

- `exercises` : nom, muscles (le principal en premier), pas de charge
- `programs` : séances (`days`) et leurs exercices, avec séries, reps, repos, commentaire, remplacements
- `sessions` : chaque série porte son exercice (`x`), son poids, ses reps et son heure.
  Une machine de remplacement a donc son propre historique.

Mensurations et poids iront dans une nouvelle collection ; graphiques et conseils se calculent depuis `sessions`.

## Tests

    node --test test/logic.test.js
    npm i --no-save playwright && npx playwright install chromium && node test/e2e.js
