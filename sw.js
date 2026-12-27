// Guarda as telas no aparelho para o sistema abrir mesmo sem internet. Os dados não passam por aqui.
const CACHE = 'espetinho-__VERSAO__';
const TELAS = ['/', '/app.js', '/nuvem.js', '/logica.js', '/estilo.css', '/qr.js', '/manifest.webmanifest', '/icone-192.png', '/logo.webp', '/fontes/barlow-latin-500-normal.woff2', '/fontes/barlow-latin-600-normal.woff2', '/fontes/barlow-semi-condensed-latin-700-normal.woff2'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(TELAS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !TELAS.includes(u.pathname)) return;
  e.respondWith((async () => {
    const guardada = await caches.match(u.pathname);
    try {
      const r = await fetch(e.request, guardada ? { signal: AbortSignal.timeout(5000) } : {});
      if (r.ok || !guardada) return r;
    } catch (erro) { if (!guardada) throw erro; }
    return guardada;
  })());
});
