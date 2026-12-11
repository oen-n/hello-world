// Service worker des devis : l'appli s'ouvre sans réseau.
const CACHE = "devis-v2";
const SHELL = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "../releve/style.css", "../releve/icons/icon.svg", "../releve/icons/icon-192.png", "../malin/fonts/plus-jakarta-sans.woff2", "../commun/config.js", "../commun/cloud.js"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("devis-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(async () => (await caches.match(e.request)) || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error()))
  );
});
