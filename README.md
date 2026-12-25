# Encore Une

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
  Les valeurs proposées sont celles de la dernière fois dans la même séance du même programme (`lastPerf`).

Types de séries (`TYPES` dans `logic.js`) : un exercice de programme porte `type` (`straight` si absent, `top`,
`restpause`, `myo`), puis `back` (back-off), `pause` (secondes) et `drop` selon le type. Une série faite note son rôle
(`k`), ses morceaux séparés par des pauses (`parts`, dont `r` est le total) et ses baisses de charge (`drops`).

Mensurations et poids iront dans une nouvelle collection ; graphiques et conseils se calculent depuis `sessions`.

## Tests

    node --test test/logic.test.js
    npm i --no-save playwright firebase-tools && npx playwright install chromium
    npx firebase emulators:exec --project demo-gym "node test/e2e.js"   # Java 25 ou plus

## Mise en ligne

Chaque push sur `main` met `site/` en ligne sur GitHub Pages (`.github/workflows/pages.yml`).

## Appli Android

`android/` emballe `site/` avec Capacitor. `CompanionPlugin.java` et `Rest.java` ajoutent ce que le site ne peut pas
faire : compte à rebours et alerte sur l'écran verrouillé, écran allumé pendant la séance, connexion Google du téléphone.
`site/js/native.js` fait le lien.

- Essayer sur un émulateur : pousser sur la branche `android`.
- Publier une version : augmenter le numéro dans `android/version.txt` sur `main`. L'APK arrive dans les Releases,
  et les applis installées proposent la mise à jour.
- La clé de signature est dans le secret `ANDROID_SIGNING` (`motdepasse:keystore en base64`). La perdre oblige
  tout le monde à désinstaller puis réinstaller l'appli.
