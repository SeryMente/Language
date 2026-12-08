const CACHE = "abdf-public-assets-v4";
const PUBLIC = new Set(["/manifest.webmanifest","/abdf/logo.svg","/abdf/logo-inverso.svg","/abdf/logo-compacto.svg","/abdf/favicon.svg","/abdf/icon-192.png","/abdf/icon-512.png","/abdf/maskable-512.png","/abdf/apple-touch-icon.png"]);
// This worker is not an offline expediente. Never intercept navigation,
// API requests, uploads, media originals, authenticated or ranged requests.
const publicRequest = request => {
  const url = new URL(request.url);
  return request.method === "GET" && request.mode !== "navigate" &&
    url.origin === self.location.origin && !url.search &&
    !request.headers.has("Authorization") && !request.headers.has("Range") &&
    (PUBLIC.has(url.pathname) || url.pathname.startsWith("/_next/static/"));
};
const cacheable = response => response.status === 200 && !response.redirected &&
  !["opaque","opaqueredirect","error"].includes(response.type) &&
  !response.headers.get("Cache-Control")?.match(/private|no-store/i) &&
  response.headers.get("Vary") !== "*";
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all([...PUBLIC].map(async path => {
      const request = new Request(new URL(path, self.location.origin), {cache:"reload",credentials:"same-origin"});
      const response = await fetch(request);
      if (!response.ok) throw Error("Public asset unavailable");
      if (cacheable(response)) await cache.put(request,response);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key =>
      (key.startsWith("learning-lab-shell-") || key.startsWith("abdf-public-assets-")) && key !== CACHE
    ).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  if (!publicRequest(event.request)) return;
  const network = fetch(event.request).then(response => ({response,copy:cacheable(response)?response.clone():null}));
  event.waitUntil(network.then(async ({copy}) => {
    if (copy) await (await caches.open(CACHE)).put(event.request,copy);
  }).catch(() => undefined));
  event.respondWith(network.then(({response}) => response).catch(async () => {
    // Never search unrelated or stale caches from this origin.
    try {return (await (await caches.open(CACHE)).match(event.request)) || Response.error();}
    catch {return Response.error();}
  }));
});
