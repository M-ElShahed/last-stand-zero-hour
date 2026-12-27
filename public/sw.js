/* Last Stand asset cache.
 *
 * Models are downloaded once and kept on the device. The cache is named after the manifest version,
 * so a new build installs a new cache and the activate step deletes every older one. That is what
 * stops a stale cache from serving an old build: the version comes from the manifest, which is
 * served no-cache, and the manifest's version is a hash of the model contents.
 *
 * Deliberately narrow: this worker only handles /models/ and /assets/. Navigation and the HTML
 * shell are left to the network so a deploy is picked up immediately.
 */
const CACHE_PREFIX = 'ls-assets-';
const CACHE_NAME_FALLBACK = `${CACHE_PREFIX}dev`;

let cacheName = CACHE_NAME_FALLBACK;

async function readManifest() {
  try {
    const res = await fetch('/asset-manifest.json', { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const manifest = await readManifest();
      if (manifest?.version) cacheName = `${CACHE_PREFIX}${manifest.version}`;
      const cache = await caches.open(cacheName);
      const core = (manifest?.assets || []).filter((a) => a.core).map((a) => a.url || a.path);
      if (core.length) {
        // Best effort: a failed precache must never block activation, the app falls back to fetching.
        await Promise.all(
          core.map(async (url) => {
            try {
              await cache.add(new Request(url, { cache: 'reload' }));
            } catch {
              /* ignored */
            }
          })
        );
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (cacheName === CACHE_NAME_FALLBACK) {
        const manifest = await readManifest();
        if (manifest?.version) cacheName = `${CACHE_PREFIX}${manifest.version}`;
      }
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== cacheName).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'set-cache-version' && typeof event.data.version === 'string') {
    cacheName = `${CACHE_PREFIX}${event.data.version}`;
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith('/models/') && !url.pathname.startsWith('/assets/')) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const hit = await cache.match(request, { ignoreSearch: false });
      if (hit) return hit;
      const response = await fetch(request);
      if (response && response.ok) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })()
  );
});
