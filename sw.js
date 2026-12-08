// Cache du site : l'app s'ouvre tout de suite, puis se met à jour en arrière-plan.
// Ne garde QUE les fichiers du site (page, styles, scripts, police, icônes).
// Tes données (Supabase) ne sont jamais mises en cache : elles viennent toujours de la base.
const VERSION = "qg-2026-12-08-2";
const FICHIERS = [
  "./", "index.html", "style.css", "theme.js", "app.js", "donnees.js", "config.js",
  "vendor/supabase-2.120.0.js", "polices/funnel-sans-latin.woff2", "polices/funnel-sans-latin-ext.woff2",
  "icones/logo-256.png", "icones/app-180.png", "manifest.webmanifest",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // données : jamais en cache
  e.respondWith(
    caches.open(VERSION).then(async (c) => {
      const enCache = await c.match(e.request, { ignoreSearch: true });
      const reseau = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => enCache);
      return enCache || reseau;
    })
  );
});
