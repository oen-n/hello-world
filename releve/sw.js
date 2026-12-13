// Service worker du relevé de chantier : l'appli s'ouvre sans réseau (sous-sol, campagne…).
const CACHE = "releve-v10";
const SHELL = ["./", "index.html", "style.css", "app.js", "transcribe-worker.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "../malin/fonts/plus-jakarta-sans.woff2", "../commun/config.js", "../commun/cloud.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("releve-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Réseau d'abord (dernière version), cache si pas de réseau.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(async () => (await caches.match(e.request)) || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error()))
  );
});
