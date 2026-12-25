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

Mensurations et poids iront dans une nouvelle collection ; graphiques et conseils se calculent depuis `sessions`.

## Tests

    node --test test/logic.test.js
    npm i --no-save playwright firebase-tools && npx playwright install chromium
    npx firebase emulators:exec --project demo-gym "node test/e2e.js"   # Java 25 ou plus
    npx firebase emulators:exec --only firestore --project demo-gym "node test/sauvegarde.js"

## Mise en ligne

Chaque push sur `main` met `site/` en ligne sur GitHub Pages (`.github/workflows/pages.yml`).

## Sauvegarde

`.github/workflows/sauvegarde.yml` lit toute la base chaque nuit et dépose une copie chiffrée dans les artefacts de
l'action, gardée 90 jours. Le dépôt est public : seule la clé privée `cle-privee-sauvegarde.pem`, gardée hors du
dépôt, ouvre les copies. Sans elle, elles sont perdues.

- Installation, une fois, dans [Cloud Shell](https://shell.cloud.google.com) :
  `curl -sL https://raw.githubusercontent.com/borisdavid/gym-app/main/sauvegarde/installer.sh | bash`.
  GitHub obtient un accès en lecture seule, sans clé Google à conserver.
- Restaurer : télécharger la copie depuis l'onglet Actions, la dézipper, puis dans Cloud Shell, avec le dépôt et la clé :

      sauvegarde/dechiffrer.sh cle-privee-sauvegarde.pem base.json.gz.cms > base.json
      TOKEN=$(gcloud auth print-access-token) node sauvegarde/restaurer.mjs base.json

  Seuls les éléments absents sont remis, y compris ceux supprimés exprès. `--uid=<uid>` se limite à une personne,
  `--remplacer` reprend aussi l'ancienne version des éléments encore présents.
- Les comptes (adresses e-mail) ne sont pas dans la copie. Dans un nouveau projet Firebase, chacun aurait un nouvel uid.

## Appli Android

`android/` emballe `site/` avec Capacitor. `CompanionPlugin.java` et `Rest.java` ajoutent ce que le site ne peut pas
faire : compte à rebours et alerte sur l'écran verrouillé, écran allumé pendant la séance, connexion Google du téléphone.
`site/js/native.js` fait le lien.

- Essayer sur un émulateur : pousser sur la branche `android`.
- Publier une version : augmenter le numéro dans `android/version.txt` sur `main`. L'APK arrive dans les Releases,
  et les applis installées proposent la mise à jour.
- La clé de signature est dans le secret `ANDROID_SIGNING` (`motdepasse:keystore en base64`). La perdre oblige
  tout le monde à désinstaller puis réinstaller l'appli.
