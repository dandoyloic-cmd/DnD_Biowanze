import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classOf, filterSpells } from '../js/spells.js';

const all = [{ n: 'Éclair de feu', l: 0, c: ['Magicien'] }, { n: 'Soins', l: 1, c: ['Clerc', 'Rôdeur'] }];
test('la classe est reconnue dans « race et classe »', () => {
  const classes = ['Clerc', 'Magicien', 'Rôdeur'];
  assert.equal(classOf('Eladrin, rôdeur (Maître des bêtes)', classes), 'Rôdeur');
  assert.equal(classOf('Elfe, magicienne', classes), 'Magicien');
  assert.equal(classOf('Kenku, roublard', classes), '');
});
test('les sorts se filtrent par nom, classe et niveau', () => {
  assert.deepEqual(filterSpells(all, { query: 'eclair' }).map((s) => s.n), ['Éclair de feu']);
  assert.equal(filterSpells(all, { cls: 'Clerc', level: '0' }).length, 0);
  assert.equal(filterSpells(all, { level: '0' }).length, 1);
});
test('la liste fournie est complète et bien formée', () => {
  const spells = JSON.parse(readFileSync(new URL('../data/sorts.json', import.meta.url)));
  assert.equal(spells.length, 319);
  assert.equal(new Set(spells.map((s) => s.n)).size, 319);
  for (const s of spells) {
    assert.ok(s.n && s.l >= 0 && s.l <= 9 && s.e && s.c.length, s.n);
    for (const k of ['Temps d’incantation : ', 'Portée : ', 'Composantes : ', 'Durée : ']) assert.ok(s.t.split('\n').some((l) => l.startsWith(k)), `${s.n} : ${k}`);
  }
});
