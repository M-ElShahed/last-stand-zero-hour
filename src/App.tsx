import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { BugReportModal } from './components/BugReportModal';
import { DailyStreakModal } from './components/DailyStreakModal';
import {
  ADMIN_EMAIL,
  auth,
  normalizeLocalhostUrl,
  onAuthStateChanged,
  savePlatformProfile,
  sendPresencePing,
  subscribeToCrownfallProfile,
  subscribeToPlatformProfile,
  subscribeToPlayerProfile,
  type CrownfallProfileDoc,
  type HeroTowerProfileDoc,
  type PlatformProfileDoc,
  type PlayerProfileDoc,
  type User,
} from './firebase';
import {
  DAILY_STREAK_REWARDS,
  getTodayDateKey,
  getYesterdayDateKey,
  type Lang,
} from './game/data';
import { sound } from './game/sound';
import { addBreadcrumb } from './telemetry';
import { AdGamesHub } from './platform/AdGamesHub';
import { computePlatformLevel, type PlayableGameId } from './platform/types';

const LastStandGame = lazy(() => import('./games/last-stand/LastStandGame'));
const CrownfallGame = lazy(() => import('./games/crownfall/CrownfallGame'));
const CrowdClashGame = lazy(() => import('./games/crowd-clash/CrowdClashGame'));
const HeroTowerMathGame = lazy(() => import('./games/hero-tower-math/HeroTowerMathGame'));

const PLATFORM_GUEST_KEY = 'adgames_platform_guest_v1';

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
  const [lang, setLang] = useState<Lang>('en');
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

  const [lastStandSummary, setLastStandSummary] = useState<Pick<PlayerProfileDoc, 'highestStage' | 'totalStars' | 'gold'> | null>(() => {
    try {
      const raw = localStorage.getItem('last_stand_guest_profile_v1');
      if (raw) {
        const p = JSON.parse(raw);
        return { highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, gold: p.gold ?? 100 };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [heroTowerSummary, setHeroTowerSummary] = useState<Pick<HeroTowerProfileDoc, 'highestStage' | 'totalStars' | 'coins'> | null>(() => {
    try { const raw = localStorage.getItem('adgames_hero_tower_math_v1'); if (raw) { const p = JSON.parse(raw); return { highestStage: p.highestStage || 1, totalStars: p.stars || 0, coins: p.coins ?? 120 }; } } catch { /* ignore */ }
    return null;
  });

  const [crowdClashSummary, setCrowdClashSummary] = useState<{ highestStage: number; totalStars: number; coins: number } | null>(() => {
    try {
      const raw = localStorage.getItem('crowd_clash_save_v2');
      if (raw) {
        const p = JSON.parse(raw);
        return { highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, coins: p.coins ?? 120 };
      }
      const legacy = Number(localStorage.getItem('crowd_clash_stage_v1') || 0);
      if (legacy > 0) return { highestStage: legacy, totalStars: 0, coins: 120 };
    } catch { /* ignore */ }
    return null;
  });

  const [crownfallSummary, setCrownfallSummary] = useState<Pick<CrownfallProfileDoc, 'highestStage' | 'totalStars' | 'gold'> | null>(() => {
    try {
      const raw = localStorage.getItem('adgames_crownfall_guest_v1');
      if (raw) {
        const p = JSON.parse(raw);
        return { highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, gold: p.gold ?? 100 };
      }
    } catch { /* ignore */ }
    return null;
  });

  const [showAuth, setShowAuth] = useState(false);
  const [showDaily, setShowDaily] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [bugCtx, setBugCtx] = useState<{
    gameId: 'platform' | PlayableGameId;
    stage: number;
    heroId: string;
    weaponId: string;
  } | null>(null);
  const [savingPlatform, setSavingPlatform] = useState(false);

  const platformRef = useRef(platformProfile);
  platformRef.current = platformProfile;
  const isAr = lang === 'ar';
  const isAdmin = !!user && user.email === ADMIN_EMAIL && user.emailVerified;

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
    sendPresencePing({ mode: 'lobby', stage: 0 });
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') sendPresencePing({ mode: 'lobby', stage: 0 });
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

      if (!currentUser) return;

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
              displayName: (currentUser.displayName || currentUser.email?.split('@')[0] || 'Player').slice(0, 40),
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
          if (p) setLastStandSummary({ highestStage: p.highestStage, totalStars: p.totalStars, gold: p.gold });
        },
        () => undefined
      );

      unsubCf = subscribeToCrownfallProfile(
        currentUser.uid,
        (p) => {
          if (p) setCrownfallSummary({ highestStage: p.highestStage, totalStars: p.totalStars, gold: p.gold });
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

  const handleClaimPlatformDaily = () => {
    if (!canClaimDaily) return;
    const nextDay = (effectiveDailyStreak % 7) + 1;
    const reward = DAILY_STREAK_REWARDS[nextDay - 1] || DAILY_STREAK_REWARDS[0];
    const nextXp = (platformProfile.platformXp || 0) + reward.bpXp + Math.round(reward.gold / 2);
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
  };

  const refreshGuestSummaries = () => {
    try {
      const rawHero = localStorage.getItem('adgames_hero_tower_math_v1');
      if (rawHero) { const p = JSON.parse(rawHero); setHeroTowerSummary({ highestStage: p.highestStage || 1, totalStars: p.stars || 0, coins: p.coins ?? 120 }); }
      const rawCrowd = localStorage.getItem('crowd_clash_save_v2');
      if (rawCrowd) { const p = JSON.parse(rawCrowd); setCrowdClashSummary({ highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, coins: p.coins ?? 120 }); }
      if (auth.currentUser) return;
      const rawLs = localStorage.getItem('last_stand_guest_profile_v1');
      if (rawLs) {
        const p = JSON.parse(rawLs);
        setLastStandSummary({ highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, gold: p.gold ?? 100 });
      }
      const rawCf = localStorage.getItem('adgames_crownfall_guest_v1');
      if (rawCf) {
        const p = JSON.parse(rawCf);
        setCrownfallSummary({ highestStage: p.highestStage || 1, totalStars: p.totalStars || 0, gold: p.gold ?? 100 });
      }
    } catch {
      /* ignore */
    }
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
    addBreadcrumb(`nav:game:${id}`);
    sound.unlock();
    setShowAuth(false);
    setShowDaily(false);
    setShowAdmin(false);
    setBugCtx(null);
    setActiveGame(id);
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
          lastStandSummary={lastStandSummary}
          crownfallSummary={crownfallSummary}
          heroTowerSummary={heroTowerSummary}
          crowdClashSummary={crowdClashSummary}
          canClaimDaily={canClaimDaily}
          isAdmin={isAdmin}
          onSelectGame={handleSelectGame}
          onOpenAuth={() => setShowAuth(true)}
          onOpenDaily={() => setShowDaily(true)}
          onOpenAdmin={() => setShowAdmin(true)}
          onOpenBugReport={() =>
            setBugCtx({ gameId: 'platform', stage: 0, heroId: 'marcus', weaponId: 'ar_m4' })
          }
        />
      )}

      {activeGame === 'last-stand' && (
        <Suspense key="game-last-stand" fallback={loadingFallback}>
          <LastStandGame
            key="ls-instance"
            initialLang={lang}
            onLangChange={setLang}
            onExitToHub={handleExitToHub}
            onPlatformRunComplete={handlePlatformRunComplete}
          />
        </Suspense>
      )}

      {activeGame === 'crowd-clash' && (
        <Suspense key="game-crowd-clash" fallback={loadingFallback}>
          <CrowdClashGame
            key="cc-instance"
            initialLang={lang}
            onLangChange={setLang}
            onExitToHub={handleExitToHub}
            onPlatformRunComplete={handlePlatformRunComplete}
          />
        </Suspense>
      )}

      {activeGame === 'hero-tower-math' && (
        <Suspense key="game-hero-tower-math" fallback={loadingFallback}>
          <HeroTowerMathGame
            key="htm-instance"
            user={user}
            initialLang={lang}
            onLangChange={setLang}
            onExitToHub={handleExitToHub}
            onPlatformRunComplete={handlePlatformRunComplete}
            onOpenBugReport={(stage) => setBugCtx({ gameId: 'hero-tower-math', stage, heroId: 'arthur', weaponId: 'bow_royal' })}
          />
        </Suspense>
      )}

      {activeGame === 'crownfall' && (
        <Suspense key="game-crownfall" fallback={loadingFallback}>
          <CrownfallGame
            key="cf-instance"
            user={user}
            lang={lang}
            setLang={setLang}
            onExitToHub={handleExitToHub}
            onOpenAuth={() => setShowAuth(true)}
            onOpenAdmin={() => setShowAdmin(true)}
            onOpenBugReport={(ctx) => setBugCtx({ ...ctx, gameId: ctx.gameId === 'crowd-clash' ? 'platform' : ctx.gameId })}
            onPlatformRunComplete={handlePlatformRunComplete}
            isAdmin={isAdmin}
          />
        </Suspense>
      )}

      {showAuth && !user && (
        <AuthModal
          isAr={isAr}
          hasGuestProgress={
            platformProfile.totalRunsPlayed > 0 ||
            (lastStandSummary?.gold ?? 100) !== 100 ||
            (crownfallSummary?.gold ?? 100) !== 100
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
          onClose={() => setShowDaily(false)}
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
