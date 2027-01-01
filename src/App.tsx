import { readStoredLang, storeLang } from './platform/languagePrefs';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { creditGuestGold, GUEST_LAST_STAND_KEY, planDailyClaim } from './platform/dailyReward';
import { AuthModal } from './components/AuthModal';
import { BugReportModal } from './components/BugReportModal';
import { DailyStreakModal } from './components/DailyStreakModal';
import {
  auth,
  grantLastStandGold,
  resolveAdminStatus,
  normalizeLocalhostUrl,
  onAuthStateChanged,
  savePlatformProfile,
  sendPresencePing,
  subscribeToCrownfallProfile,
  subscribeToPlatformProfile,
  subscribeToPlayerProfile,
  type PlatformProfileDoc,
  type User,
} from './firebase';
import {
  getTodayDateKey,
  getYesterdayDateKey,
  type Lang,
} from './shared/data/platformData';
import { sound } from './game/sound';
import { addBreadcrumb } from './telemetry';
import { AdGamesHub } from './platform/AdGamesHub';
import { isGamePlayable } from './platform/registry';
import {
  computePlatformLevel,
  type BugReportContext,
  type GameCardSummary,
  type PlayableGameId,
} from './platform/types';

const LastStandGame = lazy(() => import('./games/last-stand/LastStandGame'));
const CrownfallGame = lazy(() => import('./games/crownfall/CrownfallGame'));
const CrowdClashGame = lazy(() => import('./games/crowd-clash/CrowdClashGame'));
const HeroTowerMathGame = lazy(() => import('./games/hero-tower-math/HeroTowerMathGame'));
const PullThePinGame = lazy(() => import('./games/pull-the-pin/PullThePinGame'));
const BridgeSniperGame = lazy(() => import('./games/bridge-sniper/BridgeSniperGame'));

const PLATFORM_GUEST_KEY = 'adgames_platform_guest_v1';

function readGuestSummaries(): Partial<Record<PlayableGameId, GameCardSummary>> {
  const out: Partial<Record<PlayableGameId, GameCardSummary>> = {};
  try {
    const rawLs = localStorage.getItem('last_stand_guest_profile_v1');
    if (rawLs) {
      const p = JSON.parse(rawLs);
      out['last-stand'] = { highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, currency: p.gold ?? 100 };
    }
    const rawCf = localStorage.getItem('adgames_crownfall_guest_v1');
    if (rawCf) {
      const p = JSON.parse(rawCf);
      out.crownfall = { highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, currency: p.gold ?? 100 };
    }
    const rawHero = localStorage.getItem('adgames_hero_tower_math_v1');
    if (rawHero) {
      const p = JSON.parse(rawHero);
      out['hero-tower-math'] = { highestStage: p.highestStage || 1, totalStars: p.stars || 0, currency: p.coins ?? 120 };
    }
    const rawCc = localStorage.getItem('crowd_clash_save_v2') || localStorage.getItem('adgames_crowd_clash_guest_v1');
    if (rawCc) {
      const p = JSON.parse(rawCc);
      out['crowd-clash'] = { highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, currency: p.coins ?? 120 };
    } else {
      const legacyCc = Number(localStorage.getItem('crowd_clash_stage_v1')) || 0;
      if (legacyCc > 0) out['crowd-clash'] = { highestStage: legacyCc, totalStars: 0, currency: 120 };
    }
    const rawPtp = localStorage.getItem('adgames_pull_the_pin_guest_v1');
    if (rawPtp) {
      const p = JSON.parse(rawPtp);
      out['pull-the-pin'] = { highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, currency: p.coins ?? 0 };
    }
    const rawBs = localStorage.getItem('adgames_bridge_sniper_guest_v1');
    if (rawBs) {
      const p = JSON.parse(rawBs);
      out['bridge-sniper'] = { highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, currency: p.coins ?? 0 };
    }
  } catch { /* ignore */ }
  return out;
}

function createInitialPlatformProfile(uid = '', displayName = 'Player'): PlatformProfileDoc {
  return {
    ownerId: uid,
    displayName,
    platformXp: 0,
    platformLevel: 1,
    totalRunsPlayed: 0,
    gamesPlayed: [],
    dailyStreak: 0,
    avatarColor: '#38bdf8',
    updatedAt: new Date().toISOString(),
  };
}

export default function App() {
  // Read once, write on every change: a language choice that dies on reload is not a setting.
  const [lang, setLang] = useState<Lang>(() => readStoredLang());
  useEffect(() => {
    storeLang(lang);
  }, [lang]);
  const [activeGame, setActiveGame] = useState<PlayableGameId | null>(null);
  const [user, setUser] = useState<User | null>(null);

  const [platformProfile, setPlatformProfile] = useState<PlatformProfileDoc>(() => {
    try {
      const raw = localStorage.getItem(PLATFORM_GUEST_KEY);
      if (raw) return { ...createInitialPlatformProfile(), ...JSON.parse(raw), ownerId: '' };
    } catch {
      /* ignore */
    }
    return createInitialPlatformProfile();
  });

  const [summaries, setSummaries] = useState<Partial<Record<PlayableGameId, GameCardSummary>>>(() =>
    readGuestSummaries()
  );

  const [showAuth, setShowAuth] = useState(false);
  const [showDaily, setShowDaily] = useState(false);
  // What the last claim actually paid, so the modal can confirm both halves instead of the
  // player having to take "reward" on faith.
  const [dailyClaim, setDailyClaim] = useState<{ gold: number; xp: number } | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);
  // The server answers who is an admin; the bundle no longer carries the owner's address.
  const [isAdmin, setIsAdmin] = useState(false);
  const [bugCtx, setBugCtx] = useState<BugReportContext | null>(null);
  const [savingPlatform, setSavingPlatform] = useState(false);

  const platformRef = useRef(platformProfile);
  platformRef.current = platformProfile;
  const isAr = lang === 'ar';

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setIsAdmin(false);
      return () => { cancelled = true; };
    }
    void resolveAdminStatus().then((allowed) => {
      if (!cancelled) setIsAdmin(allowed);
    });
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  }, [lang, isAr]);

  useEffect(() => {
    normalizeLocalhostUrl();
  }, []);

  // Presence heartbeat on Hub
  useEffect(() => {
    if (activeGame !== null) return;
    sendPresencePing({ gameId: 'platform', mode: 'lobby', stage: 0 });
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') sendPresencePing({ gameId: 'platform', mode: 'lobby', stage: 0 });
    }, 30000);
    return () => window.clearInterval(id);
  }, [activeGame, user]);

  // Unified auth listener + Platform Profile + per-game summary sync
  useEffect(() => {
    let unsubPlat: (() => void) | null = null;
    let unsubLs: (() => void) | null = null;
    let unsubCf: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubPlat?.();
      unsubLs?.();
      unsubCf?.();
      unsubPlat = null;
      unsubLs = null;
      unsubCf = null;
      setUser(currentUser);

      if (!currentUser) {
        setSummaries(readGuestSummaries());
        return;
      }

      unsubPlat = subscribeToPlatformProfile(
        currentUser.uid,
        (remote) => {
          if (remote) {
            setPlatformProfile(remote);
            try { localStorage.removeItem(PLATFORM_GUEST_KEY); } catch { /* ignore */ }
          } else {
            const seed: PlatformProfileDoc = {
              ...platformRef.current,
              ownerId: currentUser.uid,
              displayName: (currentUser.displayName || 'Player').slice(0, 40),
            };
            setPlatformProfile(seed);
            savePlatformProfile(seed).catch(() => undefined);
          }
        },
        () => undefined
      );

      unsubLs = subscribeToPlayerProfile(
        currentUser.uid,
        (p) => {
          if (p) setSummaries((prev) => ({ ...prev, 'last-stand': { highestStage: p.highestStage, totalStars: p.totalStars, currency: p.gold } }));
        },
        () => undefined
      );

      unsubCf = subscribeToCrownfallProfile(
        currentUser.uid,
        (p) => {
          if (p) setSummaries((prev) => ({ ...prev, crownfall: { highestStage: p.highestStage, totalStars: p.totalStars, currency: p.gold } }));
        },
        () => undefined
      );




    });

    return () => {
      unsubAuth();
      unsubPlat?.();
      unsubLs?.();
      unsubCf?.();
    };
  }, []);

  const persistPlatform = useCallback(async (next: PlatformProfileDoc) => {
    setPlatformProfile(next);
    if (!auth.currentUser) {
      try { localStorage.setItem(PLATFORM_GUEST_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return;
    }
    setSavingPlatform(true);
    try {
      await savePlatformProfile({ ...next, ownerId: auth.currentUser.uid });
    } catch (err) {
      console.warn('Platform profile save skipped:', err);
    } finally {
      setSavingPlatform(false);
    }
  }, []);

  const handlePlatformRunComplete = useCallback(
    (gameId: PlayableGameId, xpGain: number) => {
      const cur = platformRef.current;
      const nextXp = (cur.platformXp || 0) + xpGain;
      const lvl = computePlatformLevel(nextXp).level;
      const games = Array.from(new Set([...(cur.gamesPlayed || []), gameId]));
      const next: PlatformProfileDoc = {
        ...cur,
        platformXp: nextXp,
        platformLevel: lvl,
        totalRunsPlayed: (cur.totalRunsPlayed || 0) + 1,
        gamesPlayed: games,
        updatedAt: new Date().toISOString(),
      };
      void persistPlatform(next);
    },
    [persistPlatform]
  );

  const todayKey = getTodayDateKey();
  const canClaimDaily = platformProfile.lastDailyClaimDate !== todayKey;
  const effectiveDailyStreak = useMemo(() => {
    if (!platformProfile.lastDailyClaimDate) return 0;
    if (
      platformProfile.lastDailyClaimDate === todayKey ||
      platformProfile.lastDailyClaimDate === getYesterdayDateKey()
    ) {
      return platformProfile.dailyStreak || 0;
    }
    return 0;
  }, [platformProfile.lastDailyClaimDate, platformProfile.dailyStreak, todayKey]);

  /**
   * Credits the claimed gold to the profile Last Stand actually reads.
   *
   * The modal has always promised gold; only XP was being written, so the promise was empty.
   * Guests get it in the guest save (merged over the defaults when the game loads, so a
   * partial write is safe), signed-in players get it through the same profile document the
   * game syncs, inside the delta firestore.rules allows.
   */
  const creditLastStandGold = useCallback(async (amount: number) => {
    if (amount <= 0) return;
    if (auth.currentUser) {
      try {
        const balance = await grantLastStandGold(amount);
        setSummaries((prev) => ({
          ...prev,
          'last-stand': {
            highestStage: prev['last-stand']?.highestStage ?? 1,
            totalStars: prev['last-stand']?.totalStars ?? 0,
            currency: balance,
          },
        }));
      } catch {
        /* the claim still pays XP; a failed credit must not break the modal */
      }
      return;
    }
    try {
      const { raw, balance } = creditGuestGold(localStorage.getItem(GUEST_LAST_STAND_KEY), amount);
      localStorage.setItem(GUEST_LAST_STAND_KEY, raw);
      setSummaries((prev) => ({
        ...prev,
        'last-stand': {
          highestStage: prev['last-stand']?.highestStage ?? 1,
          totalStars: prev['last-stand']?.totalStars ?? 0,
          currency: balance,
        },
      }));
    } catch {
      /* storage unavailable: nothing to credit */
    }
  }, []);

  const handleClaimPlatformDaily = () => {
    if (!canClaimDaily) return;
    const { nextDay, reward, xpGain, nextXp } = planDailyClaim(effectiveDailyStreak, platformProfile.platformXp || 0);
    sound.unlock();
    sound.playVictory();
    void persistPlatform({
      ...platformProfile,
      platformXp: nextXp,
      platformLevel: computePlatformLevel(nextXp).level,
      dailyStreak: nextDay,
      lastDailyClaimDate: todayKey,
      updatedAt: new Date().toISOString(),
    });
    void creditLastStandGold(reward.gold);
    setDailyClaim({ gold: reward.gold, xp: xpGain });
  };

  const refreshGuestSummaries = () => {
    setSummaries((prev) => {
      const guest = readGuestSummaries();
      if (auth.currentUser) {
        // Keep cloud summaries for cloud-synced games; refresh local-only ones
        return {
          ...prev,
          ...(guest['crowd-clash'] ? { 'crowd-clash': guest['crowd-clash'] } : {}),
          ...(guest['pull-the-pin'] ? { 'pull-the-pin': guest['pull-the-pin'] } : {}),
          ...(guest['bridge-sniper'] ? { 'bridge-sniper': guest['bridge-sniper'] } : {}),
        };
      }
      return guest;
    });
  };

  const handleExitToHub = () => {
    addBreadcrumb('nav:hub');
    sound.setMusicMode('none');
    setShowAuth(false);
    setShowDaily(false);
    setShowAdmin(false);
    setBugCtx(null);
    refreshGuestSummaries();
    setActiveGame(null);
  };

  const handleSelectGame = (id: PlayableGameId) => {
    if (!isGamePlayable(id)) return;
    addBreadcrumb(`nav:game:${id}`);
    sound.unlock();
    setShowAuth(false);
    setShowDaily(false);
    setShowAdmin(false);
    setBugCtx(null);
    setActiveGame(id);
  };

  const sharedGameProps = {
    user,
    lang,
    setLang,
    onExitToHub: handleExitToHub,
    onOpenAuth: () => setShowAuth(true),
    onOpenAdmin: () => setShowAdmin(true),
    onOpenBugReport: setBugCtx,
    onPlatformRunComplete: handlePlatformRunComplete,
    isAdmin,
  };

  const loadingFallback = (
    <div className="hub-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div className="modal-box" style={{ maxWidth: 280 }}>
        <div style={{ fontSize: 30, marginBottom: 6 }}>🎮</div>
        <div style={{ fontWeight: 900, fontSize: 15 }}>
          {isAr ? 'جاري تحميل اللعبة 3D...' : 'Loading 3D Game...'}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {activeGame === null && (
        <AdGamesHub
          key="adgames-hub"
          user={user}
          lang={lang}
          setLang={setLang}
          platformProfile={platformProfile}
          summaries={summaries}
          canClaimDaily={canClaimDaily}
          isAdmin={isAdmin}
          onSelectGame={handleSelectGame}
          onOpenAuth={() => setShowAuth(true)}
          onOpenDaily={() => setShowDaily(true)}
          onOpenAdmin={() => setShowAdmin(true)}
          onOpenBugReport={() => setBugCtx({ gameId: 'platform', stage: 0 })}
        />
      )}

      {activeGame === 'last-stand' && isGamePlayable('last-stand') && (
        <Suspense key="game-last-stand" fallback={loadingFallback}>
          <LastStandGame key="ls-instance" {...sharedGameProps} />
        </Suspense>
      )}

      {activeGame === 'crowd-clash' && isGamePlayable('crowd-clash') && (
        <Suspense key="game-crowd-clash" fallback={loadingFallback}>
          <CrowdClashGame key="cc-instance" {...sharedGameProps} />
        </Suspense>
      )}

      {activeGame === 'hero-tower-math' && isGamePlayable('hero-tower-math') && (
        <Suspense key="game-hero-tower-math" fallback={loadingFallback}>
          <HeroTowerMathGame key="htm-instance" {...sharedGameProps} />
        </Suspense>
      )}

      {activeGame === 'crownfall' && isGamePlayable('crownfall') && (
        <Suspense key="game-crownfall" fallback={loadingFallback}>
          <CrownfallGame key="cf-instance" {...sharedGameProps} />
        </Suspense>
      )}

      {activeGame === 'pull-the-pin' && isGamePlayable('pull-the-pin') && (
        <Suspense key="game-pull-the-pin" fallback={loadingFallback}>
          <PullThePinGame key="ptp-instance" {...sharedGameProps} />
        </Suspense>
      )}

      {activeGame === 'bridge-sniper' && isGamePlayable('bridge-sniper') && (
        <Suspense key="game-bridge-sniper" fallback={loadingFallback}>
          <BridgeSniperGame key="bs-instance" {...sharedGameProps} />
        </Suspense>
      )}

      {showAuth && !user && (
        <AuthModal
          isAr={isAr}
          hasGuestProgress={
            platformProfile.totalRunsPlayed > 0 ||
            (summaries['last-stand']?.currency ?? 100) !== 100 ||
            (summaries.crownfall?.currency ?? 100) !== 100 ||
            (summaries['hero-tower-math']?.currency ?? 120) !== 120 ||
            (summaries['crowd-clash']?.currency ?? 120) !== 120 ||
            (summaries['pull-the-pin']?.currency ?? 0) > 0 ||
            (summaries['bridge-sniper']?.currency ?? 0) > 0
          }
          onClose={() => setShowAuth(false)}
          onPopupBlocked={() => undefined}
        />
      )}

      {showDaily && (
        <DailyStreakModal
          streak={effectiveDailyStreak}
          canClaim={canClaimDaily}
          saving={savingPlatform}
          isAr={isAr}
          onClaim={handleClaimPlatformDaily}
          lastClaim={dailyClaim}
          onClose={() => {
            setShowDaily(false);
            setDailyClaim(null);
          }}
        />
      )}

      {bugCtx && (
        <BugReportModal
          gameId={bugCtx.gameId}
          isAr={isAr}
          stage={bugCtx.stage}
          heroId={bugCtx.heroId}
          weaponId={bugCtx.weaponId}
          onClose={() => setBugCtx(null)}
        />
      )}

      {showAdmin && isAdmin && (
        <AdminDashboard onClose={() => setShowAdmin(false)} isAr={isAr} />
      )}
    </>
  );
}
