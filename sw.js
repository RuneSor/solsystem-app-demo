// Service worker for Solsystem. Follows knowledge-wiki/wiki/web/convention-service-worker-pattern.md,
// adapted for a Vite build: asset file names are hashed, so only the entry files are precached and
// everything else from our own origin is cached on first use.
// Bump CACHE on every change to the app shell.
const PREFIX = "solsystem-";
const CACHE = `${PREFIX}v9`;
// Textures get their own cache that survives app updates. Bump only when the texture files change.
const TEX_CACHE = `${PREFIX}tex-v1`;
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: "reload" })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Only delete our own caches: CacheStorage is shared by all apps on runesor.github.io.
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE && k !== TEX_CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Other origins (future Horizons proxy etc.) go straight to the network.
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes("/textures/")) {
    event.respondWith(cachedTexture(req));
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        // Navigations: network first so new deploys are picked up, cache as fallback.
        if (req.mode === "navigate") {
          try {
            const res = await fetch(req);
            if (res.ok) cache.put("./index.html", res.clone());
            return res;
          } catch {
            return (await cache.match("./index.html")) ?? Response.error();
          }
        }
        // Hashed assets: cache first, then network.
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch {
        return Response.error();
      }
    })(),
  );
});

// Textures: cache first, from their own cache. Offline and not cached: the scene keeps its plain colours.
async function cachedTexture(req) {
  try {
    const cache = await caches.open(TEX_CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch {
    return Response.error();
  }
}
