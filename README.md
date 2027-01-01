# Écran du MJ

Application web pour téléphone, pour mener des parties de D&D 5e (2014).

- **Scénario** : import de PDF, lecture en texte adapté au téléphone ou page d'origine, sommaire, signets.
- **Ennemis** : fiches extraites d'une page du PDF, collées ou saisies à la main.
- **Combat** : initiative, points de vie, états, rounds.
- **Univers**, **Joueurs**, **Journal** : notes liées entre elles par les noms.
- **Depuis Claude** : une consigne à copier dans une conversation Claude, dont la réponse collée crée ou met à jour les fiches.
- Recherche dans tout le contenu, y compris le texte des PDF.

Sans compte, les données restent dans le navigateur. Avec un compte, les fiches sont synchronisées avec
Firebase et chaque joueur accède à son personnage, à ses sorts et à ce que le MJ a choisi de montrer.
Les PDF et le combat en cours restent toujours sur l'appareil. Rien de tout cela n'est ajouté à ce dépôt.

## Accès aux données

`firestore.rules` décide qui lit et écrit quoi. **Toute modification doit être recopiée dans la console
Firebase** (Firestore Database > Règles) : la publication du site ne le fait pas.
Les champs secrets sont dans des documents séparés, voir `js/model.js`.

## Développement

Pas d'étape de compilation : ce sont des fichiers statiques, à servir en HTTPS (ou sur `localhost`).

```bash
npm start   # http://localhost:8000
npm test
```

Tests des règles, avec l'émulateur Firebase (Java requis) :

```bash
npm install --no-save firebase @firebase/rules-unit-testing firebase-tools
npx firebase emulators:start --only auth,firestore --project ecran-du-mj
node --test test-rules/rules.mjs
```

Tout nouveau fichier doit être ajouté à la liste `FILES` de `sw.js` pour fonctionner hors ligne.

pdf.js 4.10.38 (licence Apache 2.0) est inclus dans `vendor/pdfjs`, et le SDK Firebase 12.19.0 (Apache 2.0)
dans `vendor/firebase`, où seule l'adresse d'import de `firebase-app.js` a été changée.

## Sorts

`data/sorts.json` contient les 319 sorts du SRD 5.1 (D&D 5e, 2014) en français. Ce travail comprend du contenu tiré du « System Reference Document 5.1 » de Wizards of the Coast LLC, distribué sous [licence Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/legalcode.fr). Mise en forme d'après [5e-cc-fr](https://5e-cc-fr.github.io/), modifiée pour l'app.
