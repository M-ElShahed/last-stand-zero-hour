/**
 * Persistent asset cache for Last Stand.
 *
 * Models are ~3.6 MB for the set. On a phone that is a visible wait the first time and nothing at
 * all afterwards, so the rule is: download once into Cache Storage, then serve from the device.
 *
 * Two things this must never do:
 *  - show the download overlay when everything is already cached (a repeat visit must be instant),
 *  - let an old cache survive a deploy. The cache name comes from the manifest version, which is a
 *    hash of the model contents, so a new build installs a new cache and the service worker deletes
 *    the old ones on activate.
 */

export interface AssetManifestEntry {
  path: string;
  url: string;
  hash: string;
  bytes: number;
  core: boolean;
  /** Lazy entries are cached the first time a game asks for them, never as part of the start-up pack. */
  lazy?: boolean;
}

export interface AssetManifest {
  version: string;
  generatedAt: string;
  totalBytes: number;
  /** Bytes the start-up pack covers, and the lazy bytes deliberately left out of it. */
  eagerBytes?: number;
  lazyBytes?: number;
  coreBytes: number;
  assets: AssetManifestEntry[];
}

export interface AssetCacheProgress {
  loadedBytes: number;
  totalBytes: number;
  loadedFiles: number;
  totalFiles: number;
}

const CACHE_PREFIX = 'ls-assets-';
const MANIFEST_URL = '/asset-manifest.json';

let manifestPromise: Promise<AssetManifest | null> | null = null;

export function supportsAssetCache(): boolean {
  return typeof window !== 'undefined' && typeof caches !== 'undefined';
}

export function loadAssetManifest(): Promise<AssetManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch(MANIFEST_URL, { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<AssetManifest>) : null))
      .catch(() => null);
  }
  return manifestPromise;
}

function cacheNameFor(manifest: AssetManifest | null): string {
  return manifest?.version ? `${CACHE_PREFIX}${manifest.version}` : `${CACHE_PREFIX}dev`;
}

/** Registers the service worker. Safe to call more than once; a failure is not fatal. */
export async function registerAssetCache(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    const manifest = await loadAssetManifest();
    if (manifest?.version) {
      const registration = await navigator.serviceWorker.ready;
      registration.active?.postMessage({ type: 'set-cache-version', version: manifest.version });
    }
  } catch {
    /* a missing worker only costs the offline cache, never the game */
  }
}

/** The entries the start-up pack downloads: everything that is not lazy. */
export function eagerAssets(manifest: AssetManifest): AssetManifestEntry[] {
  return manifest.assets.filter((asset) => !asset.lazy);
}

/** The lazy entries under a path prefix, which is how a game warms only its own models. */
export function lazyAssetsUnder(manifest: AssetManifest, pathPrefix: string): AssetManifestEntry[] {
  return manifest.assets.filter((asset) => asset.lazy && asset.path.startsWith(pathPrefix));
}

async function readCachedPaths(manifest: AssetManifest): Promise<Set<string>> {
  const cached = new Set<string>();
  if (!supportsAssetCache()) return cached;
  const cache = await caches.open(cacheNameFor(manifest));
  await Promise.all(
    manifest.assets.map(async (asset) => {
      const hit = await cache.match(asset.path);
      if (hit) cached.add(asset.path);
    })
  );
  return cached;
}

/** True when every model in the start-up pack is already on the device. */
export async function isAssetPackCached(): Promise<boolean> {
  const manifest = await loadAssetManifest();
  if (!manifest || manifest.assets.length === 0) return true;
  if (!supportsAssetCache()) return false;
  const cached = await readCachedPaths(manifest);
  return eagerAssets(manifest).every((asset) => cached.has(asset.path));
}

/**
 * Downloads whatever is missing into Cache Storage, reporting bytes as they arrive so the overlay can
 * show real progress rather than a spinner that means nothing.
 */
export async function preloadAssetPack(
  onProgress?: (progress: AssetCacheProgress) => void
): Promise<AssetCacheProgress> {
  const manifest = await loadAssetManifest();
  const empty: AssetCacheProgress = { loadedBytes: 0, totalBytes: 0, loadedFiles: 0, totalFiles: 0 };
  if (!manifest) return empty;
  // The start-up pack is the eager set only: Crownfall's models are lazy, so they must not appear in
  // the progress total or be downloaded in front of a Last Stand session.
  return downloadAssets(manifest, eagerAssets(manifest), onProgress);
}

/**
 * Downloads the lazy assets under a path prefix, for a game that wants its models warmed before it
 * starts. Crownfall's loading screen is the intended caller; until then the service worker caches
 * them on first request anyway, so nothing depends on this being called.
 */
export async function preloadLazyGroup(
  pathPrefix: string,
  onProgress?: (progress: AssetCacheProgress) => void
): Promise<AssetCacheProgress> {
  const manifest = await loadAssetManifest();
  const empty: AssetCacheProgress = { loadedBytes: 0, totalBytes: 0, loadedFiles: 0, totalFiles: 0 };
  if (!manifest) return empty;
  return downloadAssets(manifest, lazyAssetsUnder(manifest, pathPrefix), onProgress);
}

async function downloadAssets(
  manifest: AssetManifest,
  entries: AssetManifestEntry[],
  onProgress?: (progress: AssetCacheProgress) => void
): Promise<AssetCacheProgress> {
  const totalFiles = entries.length;
  const totalBytes = entries.reduce((sum, asset) => sum + asset.bytes, 0);
  let loadedBytes = 0;
  let loadedFiles = 0;
  const report = () => onProgress?.({ loadedBytes, totalBytes, loadedFiles, totalFiles });

  if (!supportsAssetCache()) return { loadedBytes: totalBytes, totalBytes, loadedFiles: totalFiles, totalFiles };

  const cache = await caches.open(cacheNameFor(manifest));
  const cached = await readCachedPaths(manifest);

  for (const asset of entries) {
    if (cached.has(asset.path)) {
      loadedBytes += asset.bytes;
      loadedFiles += 1;
      report();
      continue;
    }
    try {
      // Fetch the plain path, not the versioned URL: the service worker keys its cache by the plain
      // path, so fetching the versioned URL stored every model twice - once under each key.
      const res = await fetch(asset.path, { cache: 'reload' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // Stream so the number on screen is bytes actually received, not files guessed at.
      const reader = res.body?.getReader();
      const chunks: BlobPart[] = [];
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value as unknown as BlobPart);
            loadedBytes += value.byteLength;
            report();
          }
        }
      } else {
        const blob = await res.blob();
        chunks.push(blob);
        loadedBytes += blob.size;
      }
      // The lazy group carries .gltf, .bin and .png side-cars as well as .glb, so the stored type
      // follows the extension instead of assuming a binary glTF.
      const contentType = asset.path.endsWith('.png')
        ? 'image/png'
        : asset.path.endsWith('.bin')
          ? 'application/octet-stream'
          : asset.path.endsWith('.gltf')
            ? 'model/gltf+json'
            : 'model/gltf-binary';
      await cache.put(asset.path, new Response(new Blob(chunks), {
        headers: { 'Content-Type': contentType },
      }));
      loadedFiles += 1;
      report();
    } catch {
      // A missing file is not worth blocking the game for: the loader falls back to a plain fetch.
      loadedFiles += 1;
      loadedBytes += asset.bytes;
      report();
    }
  }

  return { loadedBytes, totalBytes, loadedFiles, totalFiles };
}

export function formatMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}
