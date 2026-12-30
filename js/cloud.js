// Synchronisation avec Firebase : connexion, écoute des changements, envoi des modifications.
import { config, OWNER } from './firebase-config.js';
import { MODEL, clean, diff, mergeInto, pagesToSource } from './model.js';
import { S, ENTITIES, get, put, localAll, setRemote } from './db.js';
import { textToDoc } from './claude.js';

export const session = { ready: false, user: null, owner: false, role: null, requests: [], roles: [], requested: false };
export const isPlayer = () => session.role === 'joueur';

let fb; // modules du SDK
let auth;
let db;
let hooks = { change() {}, error() {} };
let stops = [];
let positions = {};
const base = {}; // dernière version connue de chaque document, par collection
const timers = new Map();

async function sdk() {
  if (fb) return;
  const [app, a, f] = await Promise.all(['app', 'auth', 'firestore'].map((m) => import(`../vendor/firebase/firebase-${m}.js`)));
  const instance = app.initializeApp(config);
  auth = a.initializeAuth(instance, { persistence: a.indexedDBLocalPersistence });
  db = f.initializeFirestore(instance, { localCache: f.persistentLocalCache({ tabManager: f.persistentMultipleTabManager() }) });
  if (location.hostname === 'localhost' && localStorage.getItem('emulateur')) {
    a.connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    f.connectFirestoreEmulator(db, 'localhost', 8085);
  }
  fb = { ...a, ...f };
}

const MESSAGES = {
  'auth/invalid-credential': 'Adresse ou mot de passe incorrect.',
  'auth/wrong-password': 'Adresse ou mot de passe incorrect.',
  'auth/user-not-found': 'Adresse ou mot de passe incorrect.',
  'auth/invalid-email': 'Cette adresse e-mail n’est pas valide.',
  'auth/email-already-in-use': 'Un accès existe déjà avec cette adresse : connecte-toi.',
  'auth/weak-password': 'Mot de passe trop court : 6 caractères au minimum.',
  'auth/password-does-not-meet-requirements': 'Ce mot de passe est trop simple.',
  'auth/too-many-requests': 'Trop d’essais. Attends quelques minutes.',
  'auth/network-request-failed': 'Pas de réseau.',
  'permission-denied': 'Accès refusé par la base de données.',
};
export const explain = (e) => MESSAGES[e.code] ?? e.message;
const fail = (e) => hooks.error(explain(e));
const ref = (coll, id) => fb.doc(db, coll, id);

// ---- Enregistrement -------------------------------------------------------

const myParts = (store) => (isPlayer() ? MODEL[store].parts.slice(0, 1) : MODEL[store].parts);

function flush(store, id) {
  const key = `${store}/${id}`;
  clearTimeout(timers.get(key));
  timers.delete(key);
  const rec = S[store].get(id);
  if (!rec) return;
  const { copy } = MODEL[store];
  const main = MODEL[store].parts[0][0];
  const before = base[main].get(id);
  for (const [coll, part] of myParts(store)) {
    const next = clean(part(rec));
    const prev = base[coll].get(id);
    if (!prev) fb.setDoc(ref(coll, id), next).catch(fail);
    else {
      const d = diff(prev, next);
      if (!Object.keys(d).length) continue;
      for (const k of Object.keys(d)) if (d[k] === undefined) d[k] = fb.deleteField();
      fb.updateDoc(ref(coll, id), d).catch(fail);
    }
    base[coll].set(id, next);
  }
  if (copy && !isPlayer()) {
    const [coll, make] = copy;
    const was = before && make(before);
    const now = make(rec);
    if (now && Object.keys(diff(was ?? {}, now)).length) fb.setDoc(ref(coll, id), clean(now)).catch(fail);
    if (!now && was) fb.deleteDoc(ref(coll, id)).catch(fail);
  }
}
export function flushAll() {
  for (const key of [...timers.keys()]) flush(...key.split('/'));
}

const remote = {
  handles: (store, rec) => store !== 'docs' || Boolean(rec?.text),
  // On attend une pause dans la frappe : une écriture par lettre épuiserait le quota gratuit.
  save(store, rec) {
    if (store === 'docs') {
      positions[rec.id] = { page: rec.page, marks: rec.marks };
      put('kv', 'positions', positions).catch(fail);
    }
    const key = `${store}/${rec.id}`;
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => flush(store, rec.id), 800));
  },
  remove(store, id) {
    clearTimeout(timers.get(`${store}/${id}`));
    timers.delete(`${store}/${id}`);
    const { parts, copy } = MODEL[store];
    for (const coll of [...parts.map((p) => p[0]), ...(copy ? [copy[0]] : [])]) {
      base[coll]?.delete(id);
      fb.deleteDoc(ref(coll, id)).catch(fail);
    }
  },
};

// ---- Réception ------------------------------------------------------------

function readable(store, data) {
  if (store !== 'docs') return data;
  const { pages, outline } = textToDoc(data.source ?? '');
  const pos = positions[data.id] ?? { page: 1, marks: [] };
  return {
    ...data, text: true, mode: 'texte', body: 10, outline, count: pages.length,
    page: Math.min(pos.page, pages.length), marks: pos.marks.filter((p) => p <= pages.length),
  };
}

function receive(store, coll, primary, snap) {
  let changed = false;
  for (const c of snap.docChanges()) {
    const { id } = c.doc;
    if (c.type === 'removed') {
      base[coll].delete(id);
      if (primary) changed = S[store].delete(id) || changed;
      continue;
    }
    const data = { ...c.doc.data(), id };
    const before = base[coll].get(id) ?? {};
    base[coll].set(id, data);
    const rec = S[store].get(id);
    if (rec) {
      if (mergeInto(rec, before, data)) {
        changed = true;
        if (store === 'docs') Object.assign(rec, readable(store, rec));
      }
    } else if (primary) {
      S[store].set(id, readable(store, { ...base[MODEL[store].parts[1]?.[0]]?.get(id), ...data }));
      changed = true;
    }
  }
  if (changed) hooks.change(store);
}

// Résout quand la première réponse est arrivée, en précisant si elle vient du serveur.
const listen = (query, onSnap) => new Promise((ok) => {
  stops.push(fb.onSnapshot(query, (snap) => { onSnap(snap); ok(!snap.metadata.fromCache); }, (e) => { fail(e); ok(false); }));
});

async function startData() {
  positions = (await get('kv', 'positions')) ?? {};
  setRemote(remote);
  for (const s of ENTITIES) for (const [id, r] of S[s]) if (remote.handles(s, r)) S[s].delete(id);
  const watch = (store, coll, primary, query) => {
    base[coll] = new Map();
    return listen(query ?? fb.collection(db, coll), (snap) => receive(store, coll, primary, snap));
  };
  const first = isPlayer()
    ? [
      watch('players', 'characters', true, fb.query(fb.collection(db, 'characters'), fb.where('owner', '==', session.user.uid))),
      watch('lore', 'public_lore', true), watch('sessions', 'public_sessions', true),
    ]
    : Object.entries(MODEL).flatMap(([store, { parts }]) => parts.map(([coll], i) => watch(store, coll, i === 0)));
  if (session.owner) {
    const list = (coll, key) => listen(fb.collection(db, coll), (snap) => {
      session[key] = snap.docs.map((d) => ({ ...d.data(), uid: d.id }));
      hooks.change('acces');
    });
    list('requests', 'requests');
    list('roles', 'roles');
  }
  const online = await Promise.race([Promise.all(first).then((l) => l.every(Boolean)), new Promise((ok) => setTimeout(ok, 6000, false))]);
  if (session.owner) {
    if (online) await migrate();
    // le transfert se fera au prochain démarrage avec du réseau
  }
}

// Premier démarrage en ligne : envoie les fiches créées sur ce téléphone. Rien n'est effacé localement.
async function migrate() {
  if (await get('kv', 'transfere')) return;
  let n = 0;
  for (const store of ENTITIES) {
    for (const rec of await localAll(store)) {
      if (!remote.handles(store, rec) || S[store].has(rec.id)) continue;
      if (store === 'docs') {
        rec.source ??= pagesToSource((await get('pages', rec.id)) ?? []);
        positions[rec.id] = { page: rec.page, marks: rec.marks };
      }
      S[store].set(rec.id, store === 'docs' ? readable(store, rec) : rec);
      flush(store, rec.id);
      n++;
    }
  }
  await put('kv', 'positions', positions);
  await fb.waitForPendingWrites(db);
  await put('kv', 'transfere', true);
  if (n) hooks.error(`${n} fiches de ce téléphone sont maintenant en ligne.`);
}

// ---- Comptes --------------------------------------------------------------

// Démarre la connexion si elle a déjà servi sur cet appareil (ou si force).
export async function startCloud(h, force = false) {
  if (h) hooks = h;
  if (!force && !(await get('kv', 'en-ligne'))) return;
  await sdk();
  const user = await new Promise((ok) => { const stop = fb.onAuthStateChanged(auth, (u) => { stop(); ok(u); }); });
  if (user) await enter(user);
}

async function enter(user) {
  await put('kv', 'en-ligne', true);
  session.user = user;
  session.owner = user.uid === OWNER;
  if (session.owner) {
    session.role = 'mj';
    await startData();
    return;
  }
  // Le rôle peut arriver plus tard : l'écran d'attente se débloque dès que le MJ accepte.
  let started = false;
  await new Promise((ok) => {
    setTimeout(ok, 6000);
    stops.push(fb.onSnapshot(ref('roles', user.uid), async (snap) => {
      const role = snap.data()?.role ?? null;
      if (!snap.exists() && snap.metadata.fromCache) return;
      if (started && role !== session.role) { location.reload(); return; }
      session.role = role;
      if (role && !started) { started = true; await startData(); }
      hooks.change('session');
      ok();
    }, (e) => { fail(e); ok(); }));
    stops.push(fb.onSnapshot(ref('requests', user.uid), (snap) => {
      session.requested = snap.exists();
      hooks.change('session');
    }, () => {}));
  });
}

export async function signIn(email, password) {
  await sdk();
  await enter((await fb.signInWithEmailAndPassword(auth, email, password)).user);
}
export async function signUp(name, email, password) {
  await sdk();
  const { user } = await fb.createUserWithEmailAndPassword(auth, email, password);
  await put('kv', 'en-ligne', true);
  session.user = user;
  if (user.uid !== OWNER) await askAccess(name);
  await enter(user);
}
export const askAccess = (name) => fb.setDoc(ref('requests', session.user.uid), { name: name.trim().slice(0, 60) });
export async function resetPassword(email) {
  await sdk();
  await fb.sendPasswordResetEmail(auth, email);
}

// Renvoie faux si des modifications n'ont pas encore pu partir.
export async function pendingSent() {
  flushAll();
  return Promise.race([fb.waitForPendingWrites(db).then(() => true), new Promise((ok) => setTimeout(ok, 5000, false))]);
}
export async function signOut() {
  stops.forEach((stop) => stop());
  stops = [];
  await fb.signOut(auth);
  await fb.terminate(db);
  await fb.clearIndexedDbPersistence(db).catch(() => {}); // aucune donnée ne reste pour la personne suivante
  location.hash = '#/compte';
  location.reload();
}

export async function grant(request, role, characterId) {
  const batch = fb.writeBatch(db);
  batch.set(ref('roles', request.uid), { role, name: request.name });
  if (characterId) batch.update(ref('characters', characterId), { owner: request.uid });
  batch.delete(ref('requests', request.uid));
  await batch.commit();
}
export const refuse = (request) => fb.deleteDoc(ref('requests', request.uid));
export async function revoke(member) {
  const batch = fb.writeBatch(db);
  batch.delete(ref('roles', member.uid));
  for (const p of S.players.values()) if (p.owner === member.uid) batch.update(ref('characters', p.id), { owner: fb.deleteField() });
  await batch.commit();
}

addEventListener('pagehide', () => fb && flushAll());
document.addEventListener('visibilitychange', () => { if (fb && document.hidden) flushAll(); });
