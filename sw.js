// Assistent d'estudi · service worker
// L'app funciona sense connexió. El model de veu (43 MB) no passa per aquesta memòria:
// el motor de veu el desa ell mateix dins el dispositiu el primer cop.
// Purgatònic i Cap de secció són a la mateixa adreça i comparteixen l'espai de memòries cau amb l'Assistent:
// el nom porta un prefix propi, i en actualitzar només s'esborren les d'aquesta app.
const PREFIX = 'assistent-estudi-';
const VERSION = PREFIX + 'v18-2026-12-27';
const isOwn = (k) => k.startsWith(PREFIX) || /^v\d+-\d{4}-\d\d-\d\d$/.test(k); // fins a la v16, el nom no duia prefix
const SHELL = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/store.js', './js/charts.js', './js/voice.js', './js/icons.js', './js/share.js', './js/native.js', './js/update.js',
  './fonts/serif.woff2', './fonts/serif-italic.woff2', './fonts/inter.woff2',
  './icons/icon-192.png', './icons/apple-touch-icon.png',
];
const LAZY = ['vendor/vosk.js', 'models/ca-words.txt.gz'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => isOwn(k) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/models/ca.tar.gz')) return; // directe a la xarxa
  if (url.pathname.includes('/instala/')) return; // la pàgina d'instal·lació, sempre la darrera
  const lazy = LAZY.some((p) => url.pathname.endsWith(p));
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) {
      // Actualitza en segon pla els fitxers de l'app
      if (!lazy) fetch(e.request).then((r) => r.ok && cache.put(e.request, r)).catch(() => {});
      return hit;
    }
    try {
      const r = await fetch(e.request);
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    } catch (err) {
      if (e.request.mode === 'navigate') return cache.match('./index.html');
      throw err;
    }
  })());
});
