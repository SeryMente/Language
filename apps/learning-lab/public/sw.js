const CACHE = "abdf-public-assets-v2";
const PUBLIC = new Set(["/manifest.webmanifest","/abdf/logo.svg","/abdf/logo-inverso.svg","/abdf/favicon.svg","/abdf/icon-192.png","/abdf/icon-512.png","/abdf/maskable-512.png","/abdf/apple-touch-icon.png"]);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...PUBLIC])));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key =>
    (key.startsWith("learning-lab-shell-") || key.startsWith("abdf-public-assets-")) && key !== CACHE
  ).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin ||
      !(PUBLIC.has(url.pathname) || url.pathname.startsWith("/_next/static/"))) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok && !response.headers.get("Cache-Control")?.match(/private|no-store/i)) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy)));
    }
    return response;
  }).catch(async () => (await caches.match(event.request)) || Response.error()));
});