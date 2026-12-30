import test from 'node:test';
import assert from 'node:assert/strict';
import { parseClaude, textToDoc, PROMPT } from '../js/claude.js';

test('blocs, champs sur plusieurs lignes, champs vides et inconnus', () => {
  const r = parseClaude(`Voici :
\`\`\`
@@ENNEMI
@nom: **Ombre du moulin**
@for: 6
@Compétences: Discrétion +4
@langues:
@inconnu: x
suite ignorée
@actions:
**Toucher glacé.** Attaque : +4.

Fuite. Elle part.
@@UNIVERS
@nom: Aldric
@catégorie: pnj
@@SÉANCE
@nom: Séance 4
@date: demain
@@DRAGON
@nom: ignoré
@@UNIVERS
@description: sans nom
\`\`\`
Bonne partie !`);
  assert.deepEqual(r, [
    { kind: 'ennemi', values: { name: 'Ombre du moulin', str: '6', skills: 'Discrétion +4', actions: 'Toucher glacé. Attaque : +4.\nFuite. Elle part.' } },
    { kind: 'univers', values: { name: 'Aldric', type: 'PNJ' } },
    { kind: 'seance', values: { name: 'Séance 4' } },
  ]);
});

test('la consigne vide ne crée rien', () => assert.deepEqual(parseClaude(PROMPT), []));
test('texte libre : aucun bloc', () => assert.deepEqual(parseClaude('Écris à moi@exemple.be'), []));

test('scénario découpé par titres', () => {
  const { pages, outline } = textToDoc('# Acte 1\n## Le *moulin*\nIl fait **noir**.\n\n- une trappe\n---\n### Piège\nDD 12\n## La crypte\nFroid.');
  assert.deepEqual(pages.map((p) => p.map((l) => l.s)), [['Acte 1', 'Le moulin', 'Il fait noir.', '• une trappe', 'Piège', 'DD 12'], ['La crypte', 'Froid.']]);
  assert.deepEqual(outline.map((o) => o.page), [1, 1, 1, 2]);
});
