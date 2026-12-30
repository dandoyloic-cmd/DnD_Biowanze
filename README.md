# Écran du MJ

Application web pour téléphone, pour mener des parties de D&D 5e (2014).

- **Scénario** : import de PDF, lecture en texte adapté au téléphone ou page d'origine, sommaire, signets.
- **Ennemis** : fiches extraites d'une page du PDF, collées ou saisies à la main.
- **Combat** : initiative, points de vie, états, rounds.
- **Univers**, **Joueurs**, **Journal** : notes liées entre elles par les noms.
- **Depuis Claude** : une consigne à copier dans une conversation Claude, dont la réponse collée crée ou met à jour les fiches.
- Recherche dans tout le contenu, y compris le texte des PDF.

Les données (PDF compris) restent dans le navigateur de l'appareil et ne sont jamais envoyées ni
ajoutées à ce dépôt. La sauvegarde se fait depuis les réglages de l'app.

## Développement

Pas d'étape de compilation : ce sont des fichiers statiques, à servir en HTTPS (ou sur `localhost`).

```bash
npm start   # http://localhost:8000
npm test
```

Tout nouveau fichier doit être ajouté à la liste `FILES` de `sw.js` pour fonctionner hors ligne.

pdf.js 4.10.38 (licence Apache 2.0) est inclus dans `vendor/pdfjs`.
