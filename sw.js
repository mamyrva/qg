// Cache du site : l'app s'ouvre tout de suite, et chaque nouvelle version arrive complète.
// Ne garde QUE les fichiers du site. Tes données (Supabase) ne sont jamais mises en cache.
const VERSION = "qg-202612082011";
const FICHIERS = [
  "./", "style.css?v=202612082011", "theme.js?v=202612082011", "app.js?v=202612082011", "donnees.js?v=202612082011", "config.js?v=202612082011",
  "vendor/supabase-2.120.0.js", "polices/funnel-sans-latin.woff2", "polices/funnel-sans-latin-ext.woff2",
  "icones/logo-256.png", "icones/app-180.png", "manifest.webmanifest",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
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
  if (e.request.mode === "navigate") {
    // La page : toujours la dernière si le réseau répond, sinon celle en cache (hors connexion).
    e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => {
      const copie = r.clone();
      caches.open(VERSION).then((c) => c.put("./", copie));
      return r;
    }).catch(() => caches.match("./")));
    return;
  }
  // Les fichiers portent un numéro de version : celui en cache est forcément le bon.
  e.respondWith(caches.match(e.request).then((enCache) => enCache || fetch(e.request).then((r) => {
    if (r.ok) { const copie = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copie)); }
    return r;
  })));
});
