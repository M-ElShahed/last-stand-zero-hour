/* Last Stand asset cache.
 *
 * Models are downloaded once and kept on the device. The cache is named after the manifest version,
 * so a new build installs a new cache and the activate step deletes every older one. That is what
 * stops a stale cache from serving an old build: the version comes from the manifest, which is
 * served no-cache, and the manifest's version is a hash of the model contents.
 *
 * Deliberately narrow: this worker only handles /models/ and /assets/. Navigation and the HTML
 * shell are left to the network so a deploy is picked up immediately.
 *
 * What gets precached is the manifest's core set: one hero and the base enemies, about 1.4 MB, which
 * is what a first Last Stand session cannot start without. Everything else, Crownfall's 18 MB of
 * models included, is cached lazily on first request - putting that in front of a first session
 * would be a download the player never asked for. Lazy entries are still in the manifest, so their
 * content hashes feed the manifest version, and a changed model still lands in a fresh cache.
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
      const core = (manifest?.assets || []).filter((a) => a.core);
      if (core.length) {
        // Fetch the versioned URL (that is what carries the hash and the immutable header) but store
        // it under the plain path, because that is the key the app and assetCache.ts look up. The
        // cache name is already versioned by the manifest, so a path key cannot go stale.
        await Promise.all(
          core.map(async (asset) => {
            try {
              const response = await fetch(asset.url || asset.path, { cache: 'reload' });
              if (response.ok) await cache.put(asset.path, response);
            } catch {
              /* best effort: a failed precache must never block activation */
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
      // A versioned URL (?v=hash) and the plain path are the same file. Matching with the search
      // ignored and storing under the plain path means one entry per model, so a versioned request
      // can never download and store a second copy of something already cached.
      const hit = await cache.match(request, { ignoreSearch: true });
      if (hit) return hit;
      const response = await fetch(request);
      if (response && response.ok) {
        cache.put(new Request(`${url.origin}${url.pathname}`), response.clone()).catch(() => {});
      }
      return response;
    })()
  );
});
