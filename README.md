# Carnet de musculation

Appli web de musculation, sans étape de build : le dossier `site/` se sert tel quel.

- `site/js/catalog.js` : exercices proposés et muscles
- `site/js/logic.js` : règles (dernière perf, valeurs proposées, fusion entre appareils)
- `site/js/store.js` : copie locale, file d'attente et synchronisation, sauvegarde
- `site/js/cloud.js` : connexion Google et Firestore, seul fichier lié à Firebase
- `site/js/config.js` : projet Firebase (valeurs publiques)
- `site/sw.js` : ouverture sans réseau. Tout nouveau fichier de `site/` doit être ajouté à sa liste `FILES`
- `firestore.rules` : chacun n'accède qu'à son carnet. À publier dans la console Firebase après chaque modification
- `site/js/app.js` : écrans et actions

## Données

Sous `users/<uid>/`, trois collections, un document par élément, chacun avec `updatedAt` :

- `exercises` : nom, muscles (le principal en premier), pas de charge
- `programs` : séances (`days`) et leurs exercices, avec séries, reps, repos, commentaire, remplacements
- `sessions` : chaque série porte son exercice (`x`), son poids, ses reps et son heure.
  Une machine de remplacement a donc son propre historique.

Mensurations et poids iront dans une nouvelle collection ; graphiques et conseils se calculent depuis `sessions`.

## Tests

    node --test test/logic.test.js
    npm i --no-save playwright firebase-tools && npx playwright install chromium
    npx firebase emulators:exec --project demo-gym "node test/e2e.js"   # Java 25 ou plus

## Mise en ligne

Chaque push sur `main` met `site/` en ligne sur GitHub Pages (`.github/workflows/pages.yml`).
