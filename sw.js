// Fonctionnement hors ligne : tout est servi depuis le cache, puis l'ensemble
// des fichiers est rafraîchi en bloc. Une mise à jour apparaît donc à l'ouverture suivante.
const CACHE = 'ecran-mj';
const FONTS = ['FoxitDingbats.pfb', 'FoxitFixed.pfb', 'FoxitFixedBold.pfb', 'FoxitFixedBoldItalic.pfb',
  'FoxitFixedItalic.pfb', 'FoxitSerif.pfb', 'FoxitSerifBold.pfb', 'FoxitSerifBoldItalic.pfb',
  'FoxitSerifItalic.pfb', 'FoxitSymbol.pfb', 'LiberationSans-Bold.ttf', 'LiberationSans-BoldItalic.ttf',
  'LiberationSans-Italic.ttf', 'LiberationSans-Regular.ttf'];
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'data/sorts.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['account', 'app', 'character', 'cloud', 'firebase-config', 'model', 'claude', 'claude-view', 'combat', 'combat-view', 'db', 'fiches', 'scenario', 'spells', 'statblock', 'text', 'ui'].map((f) => `js/${f}.js`),
  ...['app', 'auth', 'firestore'].map((f) => `vendor/firebase/firebase-${f}.js`),
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
  ...FONTS.map((f) => `vendor/pdfjs/standard_fonts/${f}`)];

async function refresh() {
  const got = await Promise.all(FILES.map(async (f) => {
    const r = await fetch(f, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${f} : ${r.status}`);
    return [f, r];
  }));
  const cache = await caches.open(CACHE);
  await Promise.all(got.map(([f, r]) => cache.put(f, r)));
}

self.addEventListener('install', (e) => e.waitUntil(refresh().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // Attendre que la page ait fini de charger, pour ne pas mélanger deux versions.
    e.waitUntil(new Promise((ok) => setTimeout(ok, 5000)).then(refresh).catch(() => {}));
  }
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit ?? fetch(e.request)));
});
