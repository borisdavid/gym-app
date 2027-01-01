# Encore Une

Appli web de musculation, sans étape de build : le dossier `site/` se sert tel quel.

- `site/js/catalog.js` : exercices proposés et muscles
- `site/js/logic.js` : règles (dernière perf, valeurs proposées, fusion entre appareils)
- `site/js/store.js` : copie locale, file d'attente et synchronisation, sauvegarde
- `site/js/team.js` : séance en équipe, relie la séance en cours au document partagé
- `site/js/cloud.js` : connexion Google et Firestore, seul fichier lié à Firebase
- `site/js/config.js` : projet Firebase (valeurs publiques)
- `site/sw.js` : ouverture sans réseau. Tout nouveau fichier de `site/` doit être ajouté à sa liste `FILES`
- `firestore.rules` : chacun n'accède qu'à son carnet, aux séances en équipe et aux programmes partagés dont il a le code. À publier dans la console Firebase après chaque modification
- `site/js/app.js` : écrans et actions

## Données

Sous `users/<uid>/`, trois collections, un document par élément, chacun avec `updatedAt` :

- `exercises` : nom, muscles (le principal en premier), pas de charge
- `programs` : séances (`days`) et leurs exercices, avec séries, reps, repos, commentaire, remplacements
- `sessions` : chaque série porte son exercice (`x`), son poids, ses reps et son heure.
  Une machine de remplacement a donc son propre historique.
  Les valeurs proposées sont celles de la dernière fois dans la même séance du même programme (`lastPerf`).

Types de séries (`TYPES` dans `logic.js`) : un exercice de programme porte `type` (`straight` si absent, `top`,
`myoreps`, `topmyo`, `restpause`, `myo`), puis `back` (back-off, ou myo-reps après le top set), `pause` (secondes), `mini`
(reps des mini-séries) et `drop` selon le type. `amrap`, sur l'exercice ou sur `back`, remplace la fourchette de reps. Une série faite note son rôle
(`k`), ses morceaux séparés par des pauses (`parts`, dont `r` est le total) et ses baisses de charge (`drops`).

Unité (`UNITS` dans `logic.js`) : `unit` sur l'exercice de programme ou de séance (`m`, `s`, absent pour des reps) dit ce que
comptent `repMin`, `repMax` et `r`. Chaque série faite la note dans `u`. `unit` sur un document `exercises` n'est que l'unité
proposée quand on ajoute l'exercice. Reps et poids acceptent deux décimales.

Lieu et machine, facultatifs, notés par leur nom : `place` sur la séance, `m` sur chaque série. Une séance reprend le lieu de la
précédente, et un exercice la dernière machine utilisée dans ce lieu (`machineOf`) ; `machines`, sur l'exercice de séance, garde
ce qu'on a choisi le jour même. Une machine ne se compare qu'à elle-même, dans le même lieu : valeurs proposées, et plus tard
graphiques et conseils. Sans machine précisée, le lieu ne sépare rien : 60 kg sur une barre valent 60 kg partout.
En équipe, lieu et machines restent personnels.

Bi-set : deux exercices portent le même identifiant `duo`, dans le programme comme dans la séance. Ils partagent leur nombre
de séries et leur repos (`even`). Après une série, `after` dit où aller : l'autre exercice sans repos, puis repos.

Exercice reporté : `later` sur l'exercice de séance (et sur l'autre du bi-set). `nextItem` ne le propose qu'après tous les
autres, et une série faite l'efface. En équipe, chacun reporte pour soi ; les autres le voient seulement dans `members`.

Étapes d'une séance : `log` note chaque passage (`find` machine, `warm` échauffement, `set` série, `rest` repos ou pause,
`end` tout est fait), avec l'exercice (`i`, `x`) et le numéro de série (`n`). Une étape dure jusqu'à la suivante ; passé `until`,
un échauffement ou un repos devient la série, sans geste. `times` en tire le bilan de l'historique. `warm` sur un exercice est
son échauffement en secondes (2 min si absent, 0 pour aucun).

Séance en équipe : `teams/<code>` est le seul document partagé. Il porte la liste commune des exercices (`plan`, avec
`exos` pour leurs noms) et les séries de chaque membre (`members`). Chacun garde sa propre séance dans son carnet, liée par
`team.code`, et tout le document se recalcule depuis elle : une coupure de réseau ne perd rien. Ajouter, remplacer ou retirer
un exercice vaut pour tous, sauf si on y a déjà noté des séries ; les commentaires ne sont pas partagés. Le code ouvre la
séance pendant 12 heures, et le dernier qui termine efface le document. La séance finie garde les prénoms dans `with`.

Programme partagé : `shares/<code>` porte une copie du programme (`toShare`), commentaires compris, sans séances ni charges.
Le code reste noté dans le programme (`share`) : toucher à nouveau « Partager » met la même adresse à jour. Il marche jusqu'à
ce que son auteur le désactive ou supprime le programme. Qui le reçoit obtient sa propre copie (`fromShare`), sans lien ensuite.

Mensurations et poids iront dans une nouvelle collection ; graphiques et conseils se calculent depuis `sessions`.

## Tests

    node --test test/logic.test.js
    npm i --no-save playwright firebase-tools && npx playwright install chromium
    npx firebase emulators:exec --project demo-gym "node test/e2e.js && node test/equipe.js && node test/lieu.js && node test/plus-tard.js && node test/partage.js"   # Java 25 ou plus

## Mise en ligne

Chaque push sur `main` met `site/` en ligne sur GitHub Pages (`.github/workflows/pages.yml`).

## Appli Android

`android/` emballe `site/` avec Capacitor. `CompanionPlugin.java` et `Rest.java` ajoutent ce que le site ne peut pas
faire : compte à rebours et alerte sur l'écran verrouillé, écran allumé pendant la séance, connexion Google du téléphone,
mise à jour sans navigateur (`Update.java`).
`site/js/native.js` fait le lien.

- Essayer sur un émulateur : ouvrir une pull request qui touche à `android/`, ou pousser sur la branche `android`.
- Les applis installées proposent chaque nouveauté (accueil et « Mon compte »), vérifiée à chaque retour dans l'appli.
  - Changement dans `site/` seulement : ne pas toucher à `android/version.txt`. La mise en ligne publie aussi les écrans
    (`appli.json`, `appli-<version>.zip`) ; l'appli les télécharge et se recharge sur place. Si de nouveaux écrans
    ne démarrent pas, l'ouverture suivante revient à ceux de l'APK.
  - Changement dans `android/` (ou de Capacitor) : augmenter le numéro dans `android/version.txt`. L'APK arrive dans les
    Releases ; l'appli le télécharge, et Android demande de confirmer l'installation.
- La clé de signature est dans le secret `ANDROID_SIGNING` (`motdepasse:keystore en base64`). La perdre oblige
  tout le monde à désinstaller puis réinstaller l'appli.
