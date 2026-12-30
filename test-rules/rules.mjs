// À lancer avec l'émulateur Firestore (voir README).
import test, { after, before } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where } from 'firebase/firestore';

const OWNER = 'xhI4id5iCXTuHAdfwVQsM40ScGT2';
let env;
const as = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const GM_ONLY = ['monsters', 'lore', 'sessions', 'scenario', 'characters_gm'];

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'regles',
    firestore: { host: 'localhost', port: 8085, rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'roles/lia'), { role: 'joueur', name: 'Lia' });
    await setDoc(doc(db, 'roles/tom'), { role: 'joueur', name: 'Tom' });
    await setDoc(doc(db, 'roles/aide'), { role: 'mj', name: 'Aide' });
    for (const coll of [...GM_ONLY, 'public_lore', 'public_sessions']) await setDoc(doc(db, `${coll}/x`), { id: 'x' });
    await setDoc(doc(db, 'characters/pl'), { id: 'pl', name: 'Lia', owner: 'lia' });
    await setDoc(doc(db, 'characters/pt'), { id: 'pt', name: 'Tom', owner: 'tom' });
    await setDoc(doc(db, 'characters/libre'), { id: 'libre' });
  });
});
after(() => env.cleanup());

for (const [who, uid] of [['anonyme', null], ['inconnu', 'zed'], ['joueur', 'lia']]) {
  test(`${who} : rien de ce qui est réservé au MJ`, async () => {
    for (const coll of GM_ONLY) {
      await assertFails(getDoc(doc(as(uid), `${coll}/x`)));
      await assertFails(getDocs(collection(as(uid), coll)));
      await assertFails(setDoc(doc(as(uid), `${coll}/y`), { id: 'y' }));
      await assertFails(deleteDoc(doc(as(uid), `${coll}/x`)));
    }
    await assertFails(getDocs(collection(as(uid), 'characters')));
    await assertFails(getDocs(collection(as(uid), 'roles')));
    await assertFails(getDocs(collection(as(uid), 'requests')));
    await assertFails(setDoc(doc(as(uid), 'public_lore/x'), { id: 'x' }));
    await assertFails(setDoc(doc(as(uid), `roles/${uid ?? 'a'}`), { role: 'mj' }));
    await assertFails(setDoc(doc(as(uid), 'autre/x'), { id: 'x' }));
  });
}
test('sans rôle, les copies publiques sont fermées', async () => {
  for (const uid of [null, 'zed']) await assertFails(getDocs(collection(as(uid), 'public_lore')));
});
test('joueur : copies publiques et son personnage seulement', async () => {
  const db = as('lia');
  await assertSucceeds(getDocs(collection(db, 'public_lore')));
  await assertSucceeds(getDocs(collection(db, 'public_sessions')));
  await assertSucceeds(getDocs(query(collection(db, 'characters'), where('owner', '==', 'lia'))));
  await assertFails(getDocs(query(collection(db, 'characters'), where('owner', '==', 'tom'))));
  await assertFails(getDoc(doc(db, 'characters/pt')));
  await assertSucceeds(updateDoc(doc(db, 'characters/pl'), { hpNow: 3 }));
  await assertFails(updateDoc(doc(db, 'characters/pl'), { owner: 'tom' }));
  await assertFails(updateDoc(doc(db, 'characters/pt'), { hpNow: 3 }));
  await assertFails(updateDoc(doc(db, 'characters/libre'), { owner: 'lia' }));
  await assertFails(deleteDoc(doc(db, 'characters/pl')));
  await assertFails(setDoc(doc(db, 'characters/neuf'), { id: 'neuf', owner: 'lia' }));
});
test('demandes : la sienne, avec un nom correct', async () => {
  const db = as('zed');
  await assertFails(setDoc(doc(db, 'requests/autre'), { name: 'Zed' }));
  await assertFails(setDoc(doc(db, 'requests/zed'), { name: 'x'.repeat(61) }));
  await assertFails(setDoc(doc(db, 'requests/zed'), { name: 'Zed', role: 'mj' }));
  await assertSucceeds(setDoc(doc(db, 'requests/zed'), { name: 'Zed' }));
  await assertFails(getDoc(doc(as('lia'), 'requests/zed')));
});
test('assistant MJ : tout le contenu, mais pas les accès', async () => {
  const db = as('aide');
  for (const coll of GM_ONLY) await assertSucceeds(getDocs(collection(db, coll)));
  await assertSucceeds(updateDoc(doc(db, 'characters/pl'), { hpNow: 9 }));
  await assertFails(setDoc(doc(db, 'roles/zed'), { role: 'mj' }));
  await assertFails(deleteDoc(doc(db, 'roles/lia')));
  await assertFails(getDocs(collection(db, 'requests')));
});
test('compte principal : tout, et un accès retiré se ferme', async () => {
  const db = as(OWNER);
  for (const coll of [...GM_ONLY, 'characters', 'roles', 'requests']) await assertSucceeds(getDocs(collection(db, coll)));
  await assertSucceeds(deleteDoc(doc(db, 'roles/tom')));
  await assertFails(getDoc(doc(as('tom'), 'characters/pt')));
  await assertFails(getDocs(collection(as('tom'), 'public_lore')));
});
