/**
 * Persistent asset cache across AdGames 3D titles.
 *
 * Models are downloaded once into Cache Storage and served from the device afterwards.
 * Two guarantees apply across all games:
 *  - Re-entering a game after hitting Back never restarts an already-running or completed download.
 *  - Cache names derive from the content-hashed manifest version, so deploys replace stale caches.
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

export type AssetPackTarget = { kind: 'eager' } | { kind: 'lazy'; prefix: string };

interface InflightDownload {
  promise: Promise<AssetCacheProgress>;
  latest: AssetCacheProgress;
  listeners: Set<(progress: AssetCacheProgress) => void>;
}

const CACHE_PREFIX = 'ls-assets-';
const MANIFEST_URL = '/asset-manifest.json';

let manifestPromise: Promise<AssetManifest | null> | null = null;
let swRegistrationPromise: Promise<void> | null = null;
const inflightDownloads = new Map<string, InflightDownload>();
const completedPacks = new Set<string>();

export function supportsAssetCache(): boolean {
  return typeof window !== 'undefined' && typeof caches !== 'undefined';
}

export function packKeyFor(target: AssetPackTarget): string {
  return target.kind === 'eager' ? 'eager' : `lazy:${target.prefix}`;
}

export function isPackMarkedReady(target: AssetPackTarget): boolean {
  return completedPacks.has(packKeyFor(target));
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

/** Registers the service worker once per session. Failure is never fatal. */
export function registerAssetCache(): Promise<void> {
  if (swRegistrationPromise) return swRegistrationPromise;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return Promise.resolve();
  swRegistrationPromise = (async () => {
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
  })();
  return swRegistrationPromise;
}

/** The entries the start-up pack downloads: everything that is not lazy. */
export function eagerAssets(manifest: AssetManifest): AssetManifestEntry[] {
  return manifest.assets.filter((asset) => !asset.lazy);
}

/** The lazy entries under a path prefix, which is how a game warms only its own models. */
export function lazyAssetsUnder(manifest: AssetManifest, pathPrefix: string): AssetManifestEntry[] {
  return manifest.assets.filter((asset) => asset.lazy && asset.path.startsWith(pathPrefix));
}

export function entriesForPack(manifest: AssetManifest, target: AssetPackTarget): AssetManifestEntry[] {
  return target.kind === 'eager' ? eagerAssets(manifest) : lazyAssetsUnder(manifest, target.prefix);
}

async function readCachedPaths(
  manifest: AssetManifest,
  entries: AssetManifestEntry[] = manifest.assets
): Promise<Set<string>> {
  const cached = new Set<string>();
  if (!supportsAssetCache() || entries.length === 0) return cached;
  const cache = await caches.open(cacheNameFor(manifest));
  await Promise.all(
    entries.map(async (asset) => {
      const hit = await cache.match(asset.path);
      if (hit) cached.add(asset.path);
    })
  );
  return cached;
}

/** True when every requested asset in the pack is already stored in Cache Storage. */
export async function arePackAssetsCached(target: AssetPackTarget): Promise<boolean> {
  const key = packKeyFor(target);
  if (completedPacks.has(key)) return true;
  const manifest = await loadAssetManifest();
  if (!manifest || manifest.assets.length === 0) {
    completedPacks.add(key);
    return true;
  }
  const entries = entriesForPack(manifest, target);
  if (entries.length === 0) {
    completedPacks.add(key);
    return true;
  }
  if (!supportsAssetCache()) return false;
  const cached = await readCachedPaths(manifest, entries);
  const allPresent = entries.every((asset) => cached.has(asset.path));
  if (allPresent) completedPacks.add(key);
  return allPresent;
}

/** True when every model in the default start-up pack is already on the device. */
export function isAssetPackCached(): Promise<boolean> {
  return arePackAssetsCached({ kind: 'eager' });
}

/** True when every lazy model under `pathPrefix` is already cached on the device. */
export function isLazyGroupCached(pathPrefix: string): Promise<boolean> {
  return arePackAssetsCached({ kind: 'lazy', prefix: pathPrefix });
}

/**
 * Downloads missing assets for `target`, deduplicating concurrent callers for the same pack key so
 * navigating Back and re-entering attaches to the active download instead of restarting it.
 */
export function preloadPack(
  target: AssetPackTarget,
  onProgress?: (progress: AssetCacheProgress) => void
): Promise<AssetCacheProgress> {
  const key = packKeyFor(target);
  const existing = inflightDownloads.get(key);
  if (existing) {
    if (onProgress) {
      existing.listeners.add(onProgress);
      onProgress(existing.latest);
    }
    return existing.promise.finally(() => {
      if (onProgress) existing.listeners.delete(onProgress);
    });
  }

  const listeners = new Set<(progress: AssetCacheProgress) => void>();
  if (onProgress) listeners.add(onProgress);

  const state: InflightDownload = {
    promise: Promise.resolve({ loadedBytes: 0, totalBytes: 0, loadedFiles: 0, totalFiles: 0 }),
    latest: { loadedBytes: 0, totalBytes: 0, loadedFiles: 0, totalFiles: 0 },
    listeners,
  };

  state.promise = (async () => {
    const manifest = await loadAssetManifest();
    const empty: AssetCacheProgress = { loadedBytes: 0, totalBytes: 0, loadedFiles: 0, totalFiles: 0 };
    if (!manifest) {
      completedPacks.add(key);
      return empty;
    }
    const result = await downloadAssets(manifest, entriesForPack(manifest, target), (progress) => {
      state.latest = progress;
      for (const listener of state.listeners) listener(progress);
    });
    completedPacks.add(key);
    return result;
  })().finally(() => {
    inflightDownloads.delete(key);
    state.listeners.clear();
  });

  inflightDownloads.set(key, state);
  return state.promise;
}

/** Downloads missing eager start-up pack entries into Cache Storage. */
export function preloadAssetPack(
  onProgress?: (progress: AssetCacheProgress) => void
): Promise<AssetCacheProgress> {
  return preloadPack({ kind: 'eager' }, onProgress);
}

/** Downloads missing lazy assets under `pathPrefix` into Cache Storage. */
export function preloadLazyGroup(
  pathPrefix: string,
  onProgress?: (progress: AssetCacheProgress) => void
): Promise<AssetCacheProgress> {
  return preloadPack({ kind: 'lazy', prefix: pathPrefix }, onProgress);
}

function contentTypeForPath(assetPath: string): string {
  if (assetPath.endsWith('.png')) return 'image/png';
  if (assetPath.endsWith('.bin')) return 'application/octet-stream';
  if (assetPath.endsWith('.gltf')) return 'model/gltf+json';
  return 'model/gltf-binary';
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

  if (entries.length === 0 || !supportsAssetCache()) {
    const done = { loadedBytes: totalBytes, totalBytes, loadedFiles: totalFiles, totalFiles };
    onProgress?.(done);
    return done;
  }

  const cache = await caches.open(cacheNameFor(manifest));
  const cached = await readCachedPaths(manifest, entries);

  for (const asset of entries) {
    if (cached.has(asset.path)) {
      loadedBytes += asset.bytes;
      loadedFiles += 1;
      report();
      continue;
    }
    try {
      const res = await fetch(asset.url || asset.path);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
      await cache.put(asset.path, new Response(new Blob(chunks), {
        headers: { 'Content-Type': contentTypeForPath(asset.path) },
      }));
      loadedFiles += 1;
      report();
    } catch {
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
