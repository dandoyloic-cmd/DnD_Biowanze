// Stockage local (IndexedDB). Les fiches sont gardées en mémoire dans S ;
// les PDF (files) et leur texte (pages) ne sont lus qu'à la demande.

export const ENTITIES = ['docs', 'monsters', 'lore', 'players', 'sessions'];
const STORES = [...ENTITIES, 'files', 'pages', 'kv'];
export const S = Object.fromEntries(ENTITIES.map((s) => [s, new Map()]));

let db;
const done = (req) => new Promise((ok, ko) => {
  req.onsuccess = () => ok(req.result);
  req.onerror = () => ko(req.error);
});

export async function openDb() {
  const req = indexedDB.open('ecran-mj', 1);
  req.onupgradeneeded = () => STORES.forEach((s) => req.result.createObjectStore(s));
  db = await done(req);
  for (const s of ENTITIES) for (const rec of await done(store(s).getAll())) S[s].set(rec.id, rec);
}

const store = (name, mode = 'readonly') => db.transaction(name, mode).objectStore(name);

export const get = (name, key) => done(store(name).get(key));
export const put = (name, key, value) => done(store(name, 'readwrite').put(value, key));
export const del = (name, key) => done(store(name, 'readwrite').delete(key));

// Une fois connecté, les fiches partent en ligne (cloud.js) au lieu d'IndexedDB.
let remote = null;
export const setRemote = (r) => { remote = r; };
export const localAll = (name) => done(store(name).getAll());

export async function save(name, rec) {
  S[name].set(rec.id, rec);
  if (remote?.handles(name, rec)) remote.save(name, rec);
  else await put(name, rec.id, rec);
}

export async function remove(name, id) {
  const rec = S[name].get(id);
  S[name].delete(id);
  if (remote?.handles(name, rec)) remote.remove(name, id);
  else await del(name, id);
}

export const sorted = (name) => [...S[name].values()]
  .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { numeric: true }));

// La sauvegarde contient tout sauf les fichiers PDF eux-mêmes (leur texte y est).
export async function exportAll() {
  const out = { app: 'ecran-mj', version: 1, date: new Date().toISOString(), pages: {} };
  for (const s of ENTITIES) out[s] = [...S[s].values()];
  for (const id of S.docs.keys()) out.pages[id] = await get('pages', id);
  out.combat = await get('kv', 'combat');
  return out;
}

export async function importAll(data) {
  const okList = (l) => Array.isArray(l) && l.every((r) => r && typeof r.id === 'string');
  if (data?.app !== 'ecran-mj' || data.version !== 1 || !ENTITIES.every((s) => okList(data[s]))) {
    throw new Error('Ce fichier n’est pas une sauvegarde de l’Écran du MJ.');
  }
  for (const s of ENTITIES) for (const rec of data[s]) await save(s, rec);
  for (const [id, pages] of Object.entries(data.pages ?? {})) if (pages) await put('pages', id, pages);
  if (data.combat) await put('kv', 'combat', data.combat);
}
