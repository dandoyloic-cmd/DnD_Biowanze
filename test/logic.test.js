import test from 'node:test';
import assert from 'node:assert/strict';
import { fold, segments, linesToBlocks, snippet } from '../js/text.js';
import { parseStatblocks } from '../js/statblock.js';
import { newCombat, addCombatants, step, damage, heal, removeCombatant } from '../js/combat.js';

const GOBELIN = `Texte de la salle 3. CA élevée.
GOBELIN
Humanoïde (gobelinoïde) de taille P, neutre mauvais
Classe d’armure 15 (armure de cuir, bouclier)
Points de vie 7 (2d6)
Vitesse 9 m
FOR DEX CON INT SAG CHA
8 (−1) 14 (+2) 10 (+0) 10 (+0) 8 (−1) 8 (−1)
Compétences Discrétion +6
Sens vision dans le noir 18 m,
Perception passive 9
Langues commun, gobelin
Puissance 1/4 (50 PX)
Fuite agile. Le gobelin peut effectuer l’action Se désengager
ou Se cacher par une action bonus.
Actions
Cimeterre. Attaque au corps à corps avec une arme : +4 au tou-
cher. Touché : 5 (1d6 + 2) dégâts tranchants.
Arc court. Attaque à distance avec une arme : +4 au toucher.`;

test('fiche française avec texte autour', () => {
  const [m, ...rest] = parseStatblocks(GOBELIN);
  assert.equal(rest.length, 0);
  assert.equal(m.name, 'Gobelin');
  assert.match(m.type, /taille P/);
  assert.equal(m.ac, '15 (armure de cuir, bouclier)');
  assert.equal(m.hp, '7 (2d6)');
  assert.deepEqual([m.str, m.dex, m.con, m.int, m.wis, m.cha], [8, 14, 10, 10, 8, 8]);
  assert.equal(m.senses, 'vision dans le noir 18 m, Perception passive 9');
  assert.equal(m.cr, '1/4 (50 PX)');
  assert.match(m.traits, /^Fuite agile\. .*Se désengager ou Se cacher/);
  assert.equal(m.actions.split('\n').length, 2);
  assert.match(m.actions, /au toucher\. Touché/);
});

test('fiche anglaise, caractéristiques sur plusieurs lignes, deux fiches', () => {
  const en = `Ogre\nLarge giant, chaotic evil\nArmor Class 11 (hide armor)\nHit Points 59 (7d10 + 21)\nSpeed 40 ft.
STR\n19 (+4)\nDEX\n8 (-1)\nCON\n16 (+3)\nINT\n5 (-3)\nWIS\n7 (-2)\nCHA\n7 (-2)\nChallenge 2 (450 XP)\nActions\nGreatclub. Hit.`;
  const all = parseStatblocks(`${en}\n${GOBELIN}`);
  assert.deepEqual(all.map((m) => m.name), ['Ogre', 'Gobelin']);
  assert.equal(all[0].str, 19);
  assert.equal(all[0].cha, 7);
  assert.equal(all[0].speed, '40 ft.');
  assert.doesNotMatch(all[0].actions, /GOBELIN/);
});

test('texte sans fiche', () => assert.deepEqual(parseStatblocks('Une taverne calme.'), []));

test('fold garde la longueur', () => {
  for (const s of ['Éléonore l’Œil', 'İstanbul', 'a😀b']) assert.equal(fold(s).length, s.length);
});

test('liens : accents, pluriel, nom le plus long, mots entiers, majuscule', () => {
  const terms = [{ text: 'Gobelin', href: 'g', anyCase: true }, { text: 'Gobelin roi', href: 'r', anyCase: true }, { text: 'Rose', href: 'x' }];
  const links = (t) => segments(t, terms).filter((s) => s.href).map((s) => [s.text, s.href]);
  assert.deepEqual(links('Trois gobelins et le gobelin roi. Rose voit une rose.'), [['gobelins', 'g'], ['gobelin roi', 'r'], ['Rose', 'x']]);
  assert.deepEqual(links('gobelinoïde'), []);
  assert.deepEqual(links('deux gobelins rois'), [['gobelins rois', 'r']]);
  assert.equal(segments('Trois gobelins.', terms).map((s) => s.text).join(''), 'Trois gobelins.');
});

test('extrait et paragraphes', () => {
  assert.equal(snippet('La forêt de Néverwinter', 'neverwinter'), 'La forêt de Néverwinter');
  const b = linesToBlocks([
    { s: 'La taverne', size: 16, gap: false }, { s: 'Une pièce som-', size: 10, gap: true }, { s: 'bre et enfumée.', size: 10, gap: false }, { s: 'Un nain dort.', size: 10, gap: true },
  ], 10);
  assert.deepEqual(b, [{ text: 'La taverne', head: true }, { text: 'Une pièce sombre et enfumée.', head: false }, { text: 'Un nain dort.', head: false }]);
});

test('combat : ordre, morts passés, rounds, numérotation', () => {
  const c = newCombat();
  addCombatants(c, { name: 'Orc', kind: 'ennemi', hp: 15, max: 15 }, 1, () => 10);
  addCombatants(c, { name: 'Orc', kind: 'ennemi', hp: 15, max: 15 }, 1, () => 12);
  addCombatants(c, { name: 'Lia', kind: 'pj', hp: 9, max: 9, init: 15 });
  assert.deepEqual(c.list.map((x) => x.name), ['Lia', 'Orc 2', 'Orc 1']);
  step(c);
  assert.equal(c.active, c.list[0].id);
  damage(c.list[1], 99);
  damage(c.list[0], 99);
  step(c);
  assert.equal(c.active, c.list[2].id);
  step(c);
  assert.equal(c.round, 2);
  assert.equal(c.active, c.list[0].id, 'un PJ à 0 PV garde son tour');
  step(c, -1);
  assert.equal(c.round, 1);
  removeCombatant(c, c.active);
  assert.equal(c.active, c.list[0].id);
});

test('dégâts, PV temporaires, concentration, soins', () => {
  const x = { hp: 20, max: 20, temp: 5, conds: ['Concentration'] };
  assert.equal(damage(x, 8), 10);
  assert.deepEqual([x.hp, x.temp], [17, 0]);
  heal(x, 50);
  assert.equal(x.hp, 20);
  assert.equal(damage(x, 30), 15);
});
