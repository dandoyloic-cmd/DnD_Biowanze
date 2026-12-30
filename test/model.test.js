import test from 'node:test';
import assert from 'node:assert/strict';
import { MODEL, diff, mergeInto, pagesToSource } from '../js/model.js';
import { textToDoc } from '../js/claude.js';

test('les secrets ne sont jamais dans la partie ou la copie visible', () => {
  const p = { id: 'a', name: 'Lia', background: 'b', secret: 'SECRET', notes: 'SECRET' };
  const [[coll, pub], [gmColl, gm]] = MODEL.players.parts;
  assert.equal(coll, 'characters');
  assert.deepEqual(pub(p), { id: 'a', name: 'Lia', background: 'b' });
  assert.equal(gmColl, 'characters_gm');
  assert.deepEqual(gm(p), { id: 'a', secret: 'SECRET', notes: 'SECRET' });
  const lore = MODEL.lore.copy[1];
  assert.equal(lore({ id: 'l', name: 'x', secret: 'SECRET' }), null);
  assert.doesNotMatch(JSON.stringify(lore({ id: 'l', name: 'x', text: 't', secret: 'SECRET', public: true })), /SECRET/);
  assert.doesNotMatch(JSON.stringify(MODEL.sessions.copy[1]({ id: 's', name: 'x', summary: 'ok', prep: 'SECRET', notes: 'SECRET', public: true })), /SECRET/);
});
test('fusion : la saisie en cours gagne, le reste est mis à jour', () => {
  const rec = { id: 'a', name: 'Lia', hp: 12, old: 1 };
  assert.equal(mergeInto(rec, { id: 'a', name: 'Li', hp: 10, old: 1 }, { id: 'a', name: 'Léa', hp: 10, ac: 15 }), true);
  assert.deepEqual(rec, { id: 'a', name: 'Lia', hp: 12, ac: 15 });
  assert.deepEqual(diff({ a: 1, b: { x: 1 } }, { b: { x: 1 }, c: 2 }), { a: undefined, c: 2 });
});
test('anciens textes convertis sans perte', () => {
  const pages = textToDoc('## Un\nA\n## Deux\nB').pages;
  assert.deepEqual(textToDoc(pagesToSource(pages)).pages, pages);
});
