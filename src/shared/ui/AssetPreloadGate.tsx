import React, { useEffect, useState } from 'react';
import {
  arePackAssetsCached,
  formatMegabytes,
  isPackMarkedReady,
  packKeyFor,
  preloadPack,
  registerAssetCache,
  supportsAssetCache,
  type AssetCacheProgress,
  type AssetPackTarget,
} from '../../platform/assetCache';

/**
 * Coordinates one-time Cache Storage asset downloads for any 3D game.
 * Re-entering a game after navigating Back returns `cacheReady: true` immediately when the pack
 * already finished, or attaches cleanly to an in-flight download without restarting it.
 */
export function useAssetPreload(target: AssetPackTarget): {
  cacheReady: boolean;
  assetProgress: AssetCacheProgress | null;
} {
  const targetKey = packKeyFor(target);
  const [cacheReady, setCacheReady] = useState<boolean>(
    () => !supportsAssetCache() || isPackMarkedReady(target)
  );
  const [assetProgress, setAssetProgress] = useState<AssetCacheProgress | null>(null);

  useEffect(() => {
    let alive = true;
    void registerAssetCache();

    if (!supportsAssetCache() || isPackMarkedReady(target)) {
      setCacheReady(true);
      setAssetProgress(null);
      return;
    }

    (async () => {
      if (await arePackAssetsCached(target)) {
        if (alive) {
          setAssetProgress(null);
          setCacheReady(true);
        }
        return;
      }
      if (!alive) return;
      setAssetProgress({ loadedBytes: 0, totalBytes: 0, loadedFiles: 0, totalFiles: 0 });
      await preloadPack(target, (progress) => {
        if (alive) setAssetProgress(progress);
      });
      if (alive) {
        setAssetProgress(null);
        setCacheReady(true);
      }
    })();

    return () => {
      alive = false;
    };
    // `targetKey` uniquely identifies `target`.
  }, [targetKey]);

  return { cacheReady, assetProgress };
}

export const AssetDownloadOverlay: React.FC<{
  progress: AssetCacheProgress | null;
  isAr: boolean;
}> = ({ progress, isAr }) => {
  if (!progress) return null;
  const pct =
    progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.loadedBytes / progress.totalBytes) * 100))
      : 0;

  return (
    <div className="ls-asset-download">
      <div className="ls-asset-download-card">
        <div className="ls-asset-download-title">
          {isAr ? 'جارٍ تنزيل موارد اللعبة' : 'Downloading Game Assets'}
        </div>
        <div className="ls-asset-download-bar">
          <div className="ls-asset-download-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="ls-asset-download-count">
          {formatMegabytes(progress.loadedBytes)} / {formatMegabytes(progress.totalBytes)} MB
        </div>
        <div className="ls-asset-download-note">
          {isAr ? 'مرة واحدة فقط، بعدها تُفتح اللعبة فوراً' : 'One time only. After this the game opens instantly.'}
        </div>
      </div>
    </div>
  );
};

export const SceneLoadingBadge: React.FC<{
  visible: boolean;
  isAr: boolean;
}> = ({ visible, isAr }) => {
  if (!visible) return null;
  return (
    <div className="ls-hero-loading">
      <span className="ls-hero-loading-ring" />
      <span>{isAr ? 'جارٍ التحميل…' : 'LOADING…'}</span>
    </div>
  );
};
