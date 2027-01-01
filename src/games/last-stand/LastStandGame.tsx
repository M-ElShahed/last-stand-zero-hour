import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Award,
  Bomb,
  Bug,
  Cloud,
  Crosshair,
  Flame,
  Gift,
  Globe,
  Settings,
  Lock,
  LogOut,
  Pause,
  Play,
  Shield,
  Skull,
  Sparkles,
  Star,
  Swords,
  Target,
  Calendar,
  TrendingUp,
  Trophy,
  Zap } from 'lucide-react';
import { DailyStreakModal } from '../../components/DailyStreakModal';
import { DailyChallengeModal, ShareDailyButton } from '../../components/DailyChallengeModal';
import { dailyChallenge, loadDailyRecord, recordDailyRun, saveDailyRecord } from '../../game/dailyChallenge';
import { LeaderboardModal } from '../../components/LeaderboardModal';
import { HeroPage } from '../../components/HeroPage';
import { PROFILE_STEP, progressSteps, unfinishedFirstSave } from '../../platform/progressSteps';
import { PerkDrop } from './PerkDrop';
import { WorldMap } from '../../shared/map/WorldMap';
import { deriveCampaignMapProgress } from '../../shared/map/worldProgress';
import { startAntiCheatSession, verifyAntiCheatRun } from '../../shared/security/antiCheat';
import { clampRunStage } from './runStage';
import { heroPassive } from '../../game/heroPassive';
import {
  addBreadcrumb,
  flushGameplayTelemetry,
  trackCityClear,
  trackCityDeath,
  trackCityStart,
} from '../../telemetry';
import {
  adminResetPlayerProfile,
  auth,
  fetchLeaderboard,
  formatSyncError,
  isEmbeddedWebview,
  normalizeLocalhostUrl,
  onAuthStateChanged,
  recordRunHistory,
  reportCrash,
  savePlayerProfile,
  sendPresencePing,
  subscribeToPlayerProfile,
  subscribeToRunHistory,
  syncLeaderboardEntry,
  type PlayerProfileDoc,
  type RunHistoryDoc,
} from '../../firebase';
import type { GameShellProps } from '../../platform/types';
import { mutatorForWave } from '../../game/mutators';
import { MAX_STAGE_STARS, REQUIRED_UNLOCK_STARS } from '../../game/starRating';
import {
  BATTLE_PASS_TIERS,
  DAILY_MISSIONS,
  DAILY_STREAK_REWARDS,
  getTodayDateKey,
  getYesterdayDateKey,
  getEffectiveHeroDamageMult,
  getEffectiveHeroHp,
  getEffectiveWeaponDamage,
  getHeroById,
  getUpgradeCost,
  getWeaponById,
  HEROES,
  MISSIONS,
  STAGES,
  WEAPONS,
  type HeroId,
  type DailyMissionDef,
  type MissionDef,
  type PerkDef,
  type PerkId,
  type WeaponId,
} from '../../game/data';
import {
  ATTACHMENT_COSTS,
  getAmmoConfigWithAttachments,
  getWeaponDamageWithAttachments,
  normalizeAttachmentTier,
  type AttachmentSlot,
} from '../../game/attachments';
import { attachmentOffer } from '../../game/armoryAttachments';
import { requestAttachmentPurchase } from '../../game/armoryPurchaseFlow';
import { findCityForCampaignStage } from '../../game/cities';
import { bestiaryCards, bestiaryProgress, recordDiscovery } from '../../game/bestiary';
import { canLaunchStage } from '../../game/stageAccess';
import { HARDCORE_GOLD_MULTIPLIER, MAX_EQUIPMENT_LEVEL } from '../../shared/data/balanceConfig';
import { heroCardUrl, heroShortName } from '../../game/heroCards';
import { guestSaveMessage, saveGuestProfile } from '../../platform/guestStorage';
import { runProfileSave } from '../../platform/profileSave';
import { applyUnsettled, createUnsettledRuns } from '../../platform/unsettledRuns';
import { createSerialQueue } from '../../platform/saveQueue';
import { migrateEquipmentLevels, planGoldMigrationSteps } from '../../game/profileMigration';
import {
  GameEngine,
  type CombatHudSnapshot,
  type FloatingTextEvent,
  type RunResult,
} from '../../game/GameEngine';
import { sound } from '../../game/sound';
import { modelStore } from '../../game/modelLoader';
import { getGraphicsTier, setGraphicsTier, type GraphicsTier } from '../../platform/graphicsSettings';
import { getAudioPrefs, toggleAudioChannel, type AudioPrefs } from '../../game/audioPrefs';
import { SettingsModal } from './SettingsModal';
import { cachedProfileSource, loadCachedProfile, saveCachedAccountProfile } from '../../platform/profileCache';
import {
  AssetDownloadOverlay,
  SceneLoadingBadge,
  useAssetPreload,
} from '../../shared/ui';

type Tab = 'play' | 'heroes' | 'armory' | 'pass' | 'missions';

/** The longest a pressed start waits for the server, or for any one squadmate's model. */
const START_WAIT_MS = 5000;

function readStored(key: string): PlayerProfileDoc | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function createInitialProfile(uid = '', displayName = 'Commander'): PlayerProfileDoc {
  return {
    ownerId: uid,
    displayName,
    gold: 100,
    highestStage: 1,
    totalStars: 0,
    totalKills: 0,
    endlessBestWave: 0,
    selectedHeroId: 'marcus',
    selectedWeaponId: 'ar_m4',
    unlockedHeroes: ['marcus'],
    unlockedWeapons: ['ar_m4'],
    heroLevels: { marcus: 1, elena: 1, tarek: 1, sara: 1 },
    weaponLevels: { ar_m4: 1, smg_mp5: 1, sg_m870: 1, sr_m24: 1 },
    stageStars: {},
    battlePassXp: 0,
    battlePassClaimedTier: 0,
    claimedMissions: [],
    bestSquadReached: 1,
    updatedAt: new Date().toISOString(),
  };
}

export default function LastStandGame(props: GameShellProps) {
  const { user, lang, setLang, onExitToHub, onOpenAuth, onOpenAdmin, onOpenBugReport, onPlatformRunComplete, isAdmin } = props;
  const [tab, setTab] = useState<Tab>('play');
  const [missionsSubTab, setMissionsSubTab] = useState<'missions' | 'log'>('missions');
  // Chapters 2 and 3 are not in this build: the tab is a locked signpost, so the only state it
  // needs is which one the player tapped.
  const [lockedChapterNote, setLockedChapterNote] = useState<number | null>(null);
  const [hardcoreMode, setHardcoreMode] = useState<boolean>(false);
  const [showWorldMap, setShowWorldMap] = useState<boolean>(false);
  const [showFieldGuide, setShowFieldGuide] = useState<boolean>(false);
  const [mapPreviewCityId, setMapPreviewCityId] = useState<string | null>(null);
  const [audioPrefs, setAudioPrefsState] = useState<AudioPrefs>(() => getAudioPrefs());
  const [showSettings, setShowSettings] = useState(false);
  const [previewHeroId, setPreviewHeroId] = useState<HeroId | null>(null);
  /** The hero whose own page is open, if any. A page per hero, not a tooltip. */
  const [heroPageId, setHeroPageId] = useState<HeroId | null>(null);
  const [previewWeaponId, setPreviewWeaponId] = useState<WeaponId | null>(null);

  // Cloud profile state (user owned by App.tsx)
  const GUEST_KEY = 'last_stand_guest_profile_v1';
  const [profile, setProfile] = useState<PlayerProfileDoc>(() => {
    const loaded = loadCachedProfile('last-stand', user?.uid, GUEST_KEY, createInitialProfile);
    // Guest and cached saves get the same clamp-and-refund as the cloud profile, so a legacy
    // level 20 guest is not left playing above the cap with no refund.
    const migrated = migrateEquipmentLevels(loaded.heroLevels, loaded.weaponLevels);
    return migrated.changed
      ? {
          ...loaded,
          heroLevels: migrated.heroLevels,
          weaponLevels: migrated.weaponLevels,
          gold: Math.min(9999999, (loaded.gold || 0) + migrated.refundGold),
        }
      : loaded;
  });
  const [selectedStage, setSelectedStage] = useState(() => Math.min(15, profile.highestStage || 1));
  /**
   * The stage the lobby must stand on from its first paint. The engine is built in a mount effect and
   * its lobby city defaults to Cairo, which is a NIGHT city - so without this the first frame is Cairo
   * at night under a label that already says the player's real stage, and the street only catches up
   * 220 ms later when the debounced effect fires. Two captures of "the same lobby" could then show
   * different times of day, which is exactly what happened.
   */
  const initialStageRef = useRef(selectedStage);
  const [runs, setRuns] = useState<RunHistoryDoc[]>([]);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  // The Hall of Fame's first read pays for the Firestore channel: measured at 4.9s to first row on a
  // cold session, of which 4.0s was the channel opening. Warming it when the game opens means the
  // trophy tap reads a channel that is already up, and the board arrives instead of loading.
  useEffect(() => {
    void fetchLeaderboard().catch(() => {});
  }, []);

  // Auth resolves a moment after the page loads, so `user` is null for a signed-in player too until
  // it does. Until this flips, the profile above is the default one, not the player's.
  const [authReady, setAuthReady] = useState<boolean>(false);
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, () => setAuthReady(true));
    return unsub;
  }, []);

  // Where the profile above came from, sampled once at mount.
  const [profileSource] = useState(() => cachedProfileSource('last-stand', user?.uid, GUEST_KEY));
  const [remoteProfileSeen, setRemoteProfileSeen] = useState<boolean>(false);
  // Which hero is on the pedestal is only known once this identity's profile is in. A cold account
  // cache has nothing but the default marcus to show, and showing him is the swap: the default
  // character, then the real one a moment later. The pedestal stays empty until the profile is in.
  const profileReady = remoteProfileSeen || (authReady && !user) || (!!user && profileSource === 'account');

  // Combat UI state
  const [inCombat, setInCombat] = useState<boolean>(false);
  // The stage is not playable until every hero and zombie model is parsed. Without this the
  // lobby swapped in the first hero that arrived and the rest filled in behind it, one stutter
  // at a time, while the player was already swiping the roster.
  const [modelsReady, setModelsReady] = useState<boolean>(modelStore.ready);
  /** The start buttons show this, so a press is never taken and then dropped. */
  const canStart = modelsReady && profileReady;
  /** What the "getting ready" card names while a pressed start is on its way; null the rest of the time. */
  const [launching, setLaunching] = useState<string | null>(null);
  const launchingRef = useRef(false);
  const [graphicsTier, setGraphicsTierState] = useState<GraphicsTier>(() => getGraphicsTier());
  const [paused, setPaused] = useState<boolean>(false);
  const [hud, setHud] = useState<CombatHudSnapshot | null>(null);
  const [floats, setFloats] = useState<FloatingTextEvent[]>([]);
  const [lastResult, setLastResult] = useState<RunResult | null>(null);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  // R reloads. The gun reloads itself when the magazine runs dry, so this key is the early-reload
  // decision - refilling before a surge instead of after it - not the only way to reload.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') engineRef.current?.reloadWeapon();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // The drop itself lives in PerkDrop, which is rendered by a test. What stays here is the trail:
  // a perk the player took has to be visible in a bug report.
  const onPerkOpen = () => addBreadcrumb('perk:open');
  const onPerkChosen = (id: PerkId) => addBreadcrumb(`perk:${id}`);

  const profileRef = useRef<PlayerProfileDoc>(profile);
  profileRef.current = profile;
  /** False until the signed-in account has answered; what is on screen until then is this device's copy. */
  const accountReadRef = useRef(false);
  /** Runs finished before that, to be added to the account's own progress once it answers. */
  const unsettledRunsRef = useRef(createUnsettledRuns<PlayerProfileDoc>());

  const isAr = lang === 'ar';
  const [showDaily, setShowDaily] = useState<boolean>(false);
  const [showChallenge, setShowChallenge] = useState<boolean>(false);
  const challenge = dailyChallenge(getTodayDateKey());
  const [dailyRecord, setDailyRecord] = useState(() => loadDailyRecord(getTodayDateKey()));
  const [dailyPaidNow, setDailyPaidNow] = useState(0);
  const [showLeaderboard, setShowLeaderboard] = useState<boolean>(false);
  const [showAdminQa, setShowAdminQa] = useState<boolean>(false);
  const [adminQaBusy, setAdminQaBusy] = useState<boolean>(false);
  const [adminQaNotice, setAdminQaNotice] = useState<string | null>(null);
  const [showDodgeHint, setShowDodgeHint] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('ls_dodge_hint_seen_v1');
    } catch {
      return false;
    }
  });
  const dismissDodgeHint = useCallback(() => {
    setShowDodgeHint(false);
    try {
      localStorage.setItem('ls_dodge_hint_seen_v1', '1');
    } catch {
      /* ignore storage errors */
    }
  }, []);
  useEffect(() => {
    if (!inCombat || !showDodgeHint) return;
    const t = window.setTimeout(dismissDodgeHint, 6000);
    return () => window.clearTimeout(t);
  }, [inCombat, showDodgeHint, dismissDodgeHint]);
  const adminResettingRef = useRef<boolean>(false);
  const runMetaRef = useRef<{ mode: 'campaign' | 'endless'; stage: number; daily?: string }>({ mode: 'campaign', stage: 1 });
  const profileTouchedRef = useRef<boolean>(false);

  // Live presence heartbeat for the admin dashboard (anonymous, no PII)
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === 'hidden') return;
      if (inCombat) {
        sendPresencePing({ gameId: 'last-stand', mode: runMetaRef.current.mode, stage: runMetaRef.current.stage });
      } else {
        sendPresencePing({ gameId: 'last-stand', mode: 'lobby', stage: 0 });
      }
    };
    ping();
    const id = window.setInterval(ping, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') ping();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [inCombat, user]);

  // The gate boards are canvas textures, so they do not follow React: the engine has to be told, and
  // told again whenever the language changes, or a mid-run switch leaves English boards on an Arabic
  // screen until the next run.
  useEffect(() => {
    engineRef.current?.setLanguage(lang === 'ar' ? 'ar' : 'en');
  }, [lang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  }, [lang, isAr]);

  useEffect(() => {
    normalizeLocalhostUrl();
  }, []);

  // Scoped Firestore listeners keyed by App-owned user prop
  useEffect(() => {
    accountReadRef.current = false;
    unsettledRunsRef.current.clear();
    if (!user) {
      profileTouchedRef.current = false;
      setRuns([]);
      return;
    }

    let seeding = false;
    // A guest's progress becomes the account's in steps the rules accept. It is kept on the device until
    // the last one lands, so a connection lost half way is picked up where it stopped.
    const firstSaveKey = `${GUEST_KEY}:first-save:${user.uid}`;
    const saveFirst = (from: PlayerProfileDoc | null, progressToSave: PlayerProfileDoc) => {
      // The rules never let createdAt change, so every later save has to carry the one the first save wrote.
      const seed = { ...progressToSave, createdAt: from?.createdAt ?? progressToSave.createdAt ?? new Date().toISOString() };
      setProfile(seed);
      profileTouchedRef.current = true;
      seeding = true;
      const gold = planGoldMigrationSteps(from?.gold ?? 0, seed.gold);
      const progress = progressSteps(from, seed, PROFILE_STEP);
      void (async () => {
        localStorage.setItem(firstSaveKey, JSON.stringify(seed));
        for (let i = 0; i < Math.max(gold.length, progress.length); i++) {
          const { highestStage, totalStars, totalKills, endlessBestWave } = progress[Math.min(i, progress.length - 1)];
          await savePlayerProfile({
            ...seed, highestStage, totalStars, totalKills, endlessBestWave, gold: gold[Math.min(i, gold.length - 1)],
          });
        }
        localStorage.removeItem(firstSaveKey);
        localStorage.removeItem(GUEST_KEY);
        return syncLeaderboardEntry(seed);
      })().catch((err) => {
        setSyncNotice(err instanceof Error ? err.message : String(err));
      }).finally(() => {
        seeding = false;
      });
    };
    const unsubProfile = subscribeToPlayerProfile(
      user.uid,
      (remote) => {
        // The first save climbs in steps, and each one comes back here as a half-finished profile.
        if (seeding) return;
        setRemoteProfileSeen(true);
        const unsettled = unsettledRunsRef.current.take();
        if (!accountReadRef.current) setSyncNotice(null);
        accountReadRef.current = true;
        const unfinished = unfinishedFirstSave(remote, readStored(firstSaveKey));
        if (remote && unfinished) {
          saveFirst(remote, applyUnsettled(unsettled, unfinished));
        } else if (remote) {
          // Shortened upgrade curve: clamp legacy levels above the cap and refund
          // the gold they cost, once, on the load that changes them.
          const migrated = migrateEquipmentLevels(remote.heroLevels, remote.weaponLevels);
          const loaded: PlayerProfileDoc = migrated.changed
            ? {
                ...remote,
                heroLevels: migrated.heroLevels,
                weaponLevels: migrated.weaponLevels,
                gold: Math.min(9999999, (remote.gold || 0) + migrated.refundGold),
              }
            : remote;
          const nextProfile = applyUnsettled(unsettled, loaded);
          setProfile(nextProfile);
          saveCachedAccountProfile('last-stand', user.uid, GUEST_KEY, nextProfile);
          setSelectedStage(Math.min(15, nextProfile.highestStage || 1));
          try { localStorage.removeItem(GUEST_KEY); } catch { /* ignore */ }
          if (!profileTouchedRef.current || unsettled.length > 0) {
            profileTouchedRef.current = true;
            const steps = planGoldMigrationSteps(remote.gold || 0, nextProfile.gold);
            void (async () => {
              for (const goldStep of steps) {
                await savePlayerProfile({ ...nextProfile, gold: goldStep });
              }
              // Puts right a board row that an earlier version was refused.
              await syncLeaderboardEntry(nextProfile);
            })().catch(() => undefined);
          }
        } else {
          if (adminResettingRef.current) return;
          // Seamless Guest -> Account upgrade: transfer all local guest progress into the new account!
          const seed: PlayerProfileDoc = {
            ...profileRef.current,
            ownerId: user.uid,
            displayName: (user.displayName || 'Commander').slice(0, 40),
          };
          saveFirst(null, seed);
        }
      },
      (err) => {
        // A profile read that failed must not leave the lobby empty and the stage unplayable: fall
        // back to the cached or guest profile, which is the best answer available.
        setRemoteProfileSeen(true);
        setSyncNotice(formatSyncError(err, isArRef.current));
      }
    );

    const unsubRuns = subscribeToRunHistory(
      user.uid,
      (items) => setRuns(items),
      (err) => setSyncNotice(err.message)
    );

    return () => {
      unsubProfile();
      unsubRuns();
    };
  }, [user]);

  const savingRef = useRef<boolean>(false);
  const purchaseQueueRef = useRef(
    createSerialQueue((error) => {
      void reportCrash({
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : '',
        context: 'last-stand:purchaseQueue',
        stage: 0,
      });
    })
  );
  const attemptCountsRef = useRef<Record<string, number>>({});
  // The server's run session, when it gives us one. Null is a normal state: offline, a static dev
  // server, or an older build. Verification treats null as an offline fallback, so a guest is
  // never blocked by the anti-cheat being unreachable.
  const antiCheatSessionRef = useRef<Awaited<ReturnType<typeof startAntiCheatSession>>>(null);
  /** Infected kinds faced this run. Folded into the profile once, at run end, not per spawn. */
  const discoveriesRef = useRef<string[]>([]);
  const isArRef = useRef<boolean>(isAr);
  isArRef.current = isAr;

  // Persist helper: saves to cloud if signed in, or to localStorage for Guest play. The decision of
  // whether the profile actually landed lives in runProfileSave, so it can be tested against a real
  // failing writer instead of a stub that returns false.
  const persistProfile = useCallback(
    async (
      next: PlayerProfileDoc,
      runToRecord?: Omit<RunHistoryDoc, 'id' | 'ownerId' | 'createdAt'>,
      rollbackTo?: PlayerProfileDoc
    ): Promise<boolean> => {
      if (savingRef.current) return false;
      // A caller that already moved profileRef.current forward has to name the state to fall back
      // to, or the rollback would restore the very change it is meant to undo.
      const prev = rollbackTo ?? profileRef.current;
      setProfile(next);
      setSyncNotice(null);
      const activeUser = auth.currentUser;
      const uid = activeUser ? activeUser.uid : null;
      const owned: PlayerProfileDoc | null = uid
        ? {
            ...next,
            ownerId: uid,
            displayName: (activeUser?.displayName || next.displayName || 'Commander').slice(0, 40),
          }
        : null;
      if (uid) {
        savingRef.current = true;
        setSaving(true);
      }
      try {
        const outcome = await runProfileSave({
          ownerId: uid,
          writeGuest: () => saveGuestProfile(GUEST_KEY, next),
          writeCloud: owned ? () => savePlayerProfile(owned) : () => Promise.resolve(),
          cacheAccount: owned
            ? () => saveCachedAccountProfile('last-stand', uid as string, GUEST_KEY, owned)
            : undefined,
          recordRun: runToRecord ? () => recordRunHistory(runToRecord) : undefined,
        });
        if (outcome.runRecordFailed) {
          void reportCrash({
            message: 'run history was not recorded',
            stack: '',
            context: 'last-stand:persistProfile:runHistory',
            stage: next.highestStage,
          });
        }
        if (outcome.ok) return true;
        // Nothing reached the device or the account: put the player back where they were and say so.
        profileRef.current = prev;
        setProfile(prev);
        if (outcome.reason === 'cloud') {
          setSyncNotice(formatSyncError(outcome.error, isArRef.current));
          void reportCrash({
            message: outcome.error instanceof Error ? outcome.error.message : String(outcome.error),
            stack: outcome.error instanceof Error ? outcome.error.stack : '',
            context: 'last-stand:persistProfile',
            stage: prev.highestStage,
          });
        } else {
          setSyncNotice(guestSaveMessage(outcome.reason, isArRef.current));
        }
        return false;
      } finally {
        if (uid) {
          savingRef.current = false;
          setSaving(false);
        }
      }
    },
    []
  );

  /** Losses in a row on one stage, so a stage that keeps winning eases off a little. */
  const lossStreakRef = useRef({ stage: 0, losses: 0 });

  // Mount Three.js GameEngine once
  useEffect(() => {
    if (!canvasHostRef.current) return;
    const engine = new GameEngine(canvasHostRef.current, {
      onHudUpdate: (snap) => setHud(snap),
      onInfectedDiscovered: (kind) => {
        if (!discoveriesRef.current.includes(kind)) discoveriesRef.current.push(kind);
      },
      onFloatingText: (evt) => {
        setFloats((prev) => [...prev.slice(-14), evt]);
        setTimeout(() => {
          setFloats((prev) => prev.filter((item) => item.id !== evt.id));
        }, 720);
      },
      onRunEnd: (result) => {
        setLastResult(result);
        if (result.mode === 'campaign') {
          const passed = result.victory && result.starsEarned >= REQUIRED_UNLOCK_STARS;
          const same = lossStreakRef.current.stage === result.stageNumber ? lossStreakRef.current.losses : 0;
          lossStreakRef.current = { stage: result.stageNumber, losses: passed ? 0 : same + 1 };
        }
        const kinds = discoveriesRef.current;
        discoveriesRef.current = [];

        // A challenge belongs to the day it was started on, so a run over midnight still counts.
        let dailyGold = 0;
        if (runMetaRef.current.daily) {
          const day = runMetaRef.current.daily;
          const run = recordDailyRun(loadDailyRecord(day), day, result.waveReached, antiCheatSessionRef.current?.serverDay);
          dailyGold = run.gold;
          saveDailyRecord(run.record);
          setDailyRecord(run.record);
          setDailyPaidNow(run.gold);
        }

        // What this run adds to a profile, whichever one turns out to be the player's.
        const settle = (cur: PlayerProfileDoc): PlayerProfileDoc => {
          const stageKey = `s${result.stageNumber}`;
          const nextStarsMap = { ...cur.stageStars };
          if (result.mode === 'campaign' && result.victory) {
            nextStarsMap[stageKey] = Math.max(nextStarsMap[stageKey] || 0, result.starsEarned);
          }
          const totalStars = Object.values(nextStarsMap).reduce((a, b) => a + b, 0);
          const nextHighest =
            result.mode === 'campaign' && result.victory && result.starsEarned >= REQUIRED_UNLOCK_STARS
              ? Math.min(15, Math.max(cur.highestStage, result.stageNumber + 1))
              : cur.highestStage;

          // Intel: a kind pays its +25g once, the first time it is ever faced. Folding it in here
          // keeps a run to a single profile write instead of one per new silhouette.
          let discoveredZombies = cur.discoveredZombies ?? [];
          let intelGold = 0;
          for (const kind of kinds) {
            const found = recordDiscovery(discoveredZombies, kind);
            discoveredZombies = found.discovered;
            intelGold += found.gold;
          }

          const sameDay = cur.dailyDate === getTodayDateKey();
          return {
            ...cur,
            discoveredZombies,
            gold: cur.gold + result.goldEarned + intelGold + dailyGold,
            highestStage: nextHighest,
            totalStars,
            totalKills: cur.totalKills + result.kills,
            endlessBestWave:
              result.mode === 'endless'
                ? Math.max(cur.endlessBestWave, result.waveReached)
                : cur.endlessBestWave,
            stageStars: nextStarsMap,
            battlePassXp: cur.battlePassXp + result.bpXpEarned,
            bestSquadReached: Math.max(cur.bestSquadReached || 1, result.bestSquad || 1),
            dailyDate: getTodayDateKey(),
            dailyRuns: (sameDay ? cur.dailyRuns || 0 : 0) + 1,
            dailyKills: (sameDay ? cur.dailyKills || 0 : 0) + result.kills,
            dailyBossKills: (sameDay ? cur.dailyBossKills || 0 : 0) + (result.bossKilled ? 1 : 0),
            dailyClaimedIds: sameDay ? cur.dailyClaimedIds || [] : [],
            updatedAt: new Date().toISOString(),
          };
        };
        const cur = profileRef.current;
        const updated = settle(cur);
        setProfile(updated);
        const runStage = runMetaRef.current.stage ?? result.stageNumber;
        const resolvedCity = result.mode === 'campaign' ? findCityForCampaignStage(runStage) : null;
        const cityKey = resolvedCity ? resolvedCity.id : `${result.mode}_s${runStage}`;
        const attemptCount = attemptCountsRef.current[cityKey] || 1;
        if (result.victory) {
          trackCityClear({
            cityId: cityKey,
            attemptCount,
            durationSec: result.elapsedSec,
            remainingHpPct: result.remainingHpPct,
            coinsEarned: result.goldEarned,
          });
        } else {
          trackCityDeath({
            cityId: cityKey,
            progressPct: result.progressPct,
            causeOfDeath: result.causeOfDeath || 'breach',
            heroCount: Math.max(1, result.bestSquad || 1),
            durationSec: result.elapsedSec,
            coinsRetained: result.goldEarned,
          });
        }
        // The server's plausibility check, when a session exists. It never blocks the result
        // screen: an offline fallback or a rejection is recorded and the run still counts.
        void (async () => {
          const idToken = auth.currentUser
            ? await auth.currentUser.getIdToken().catch(() => null)
            : null;
          return verifyAntiCheatRun({
            session: antiCheatSessionRef.current,
            gameId: 'last-stand',
            mode: result.mode,
            // The session's own stage, not the result's. In endless the engine reports the wave as
            // stageNumber, so sending it made every endless run past wave 1 look like a session
            // mismatch. The wave travels in `stats`.
            stage: antiCheatSessionRef.current?.stage ?? runMetaRef.current.stage ?? result.stageNumber,
            stats: {
              kills: result.kills,
              starsEarned: result.starsEarned,
              rewardEarned: result.goldEarned,
              xpGain: result.bpXpEarned,
              wave: result.waveReached,
              victory: result.victory,
            },
            idToken,
          });
        })().then((verification) => {
          antiCheatSessionRef.current = null;
          if (verification.flags.length > 0) {
            addBreadcrumb(`anticheat:flags:${verification.flags.join(',')}`);
          }
        }).catch(() => {
          antiCheatSessionRef.current = null;
        });

        // One beacon per finished run: the server aggregates clears, deaths, death progress and
        // FPS by city, which is what the balance table reads.
        flushGameplayTelemetry({
          // Keyed by the stage the run was opened with, never by the wave: the server's allowlist
          // stops at 15 and a wave past it would be dropped.
          cityId: cityKey,
          stage: runStage,
          outcome: result.victory ? 'clear' : 'death',
          progressPct: result.victory ? 100 : result.progressPct,
          durationSec: result.elapsedSec,
          kills: result.kills,
          stars: result.starsEarned,
        });
        props.onPlatformRunComplete?.('last-stand', result.victory ? 75 : 40);
        if (!auth.currentUser) {
          try {
            localStorage.setItem(GUEST_KEY, JSON.stringify(updated));
          } catch {
            /* ignore */
          }
        }

        // Auto-save to cloud immediately if already signed in
        if (auth.currentUser && !accountReadRef.current) {
          unsettledRunsRef.current.push(settle);
        } else if (auth.currentUser) {
          const uid = auth.currentUser.uid;
          const runLog: Omit<RunHistoryDoc, 'id' | 'ownerId' | 'createdAt'> = {
            gameId: 'last-stand',
            stageNumber: result.stageNumber,
            mode: result.mode,
            heroId: cur.selectedHeroId,
            weaponId: cur.selectedWeaponId,
            kills: result.kills,
            starsEarned: result.starsEarned,
            goldEarned: result.goldEarned,
            victory: result.victory,
          };
          saveCachedAccountProfile('last-stand', uid, GUEST_KEY, { ...updated, ownerId: uid });
          savePlayerProfile({ ...updated, ownerId: uid })
            .then(() => Promise.all([recordRunHistory(runLog), syncLeaderboardEntry({ ...updated, ownerId: uid })]))
            .catch((e) => {
              setSyncNotice(formatSyncError(e, isArRef.current));
              void reportCrash({
                message: e instanceof Error ? e.message : String(e),
                stack: e instanceof Error ? e.stack : '',
                context: 'last-stand:onRunEnd',
                stage: result.stageNumber,
              });
            });
        }
      },
    });

    engineRef.current = engine;
    // Paint the lobby, but put nobody on the pedestal: which hero belongs there is not known yet.
    engine.enterLobby();
    // Then put it on the right street, synchronously and in the same tick as the first paint. The
    // debounced effect below is for changes; this is for the opening frame.
    engine.setLobbyStage(initialStageRef.current);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const currentHero = useMemo(() => getHeroById(profile.selectedHeroId), [profile.selectedHeroId]);
  const currentWeapon = useMemo(() => getWeaponById(profile.selectedWeaponId), [profile.selectedWeaponId]);
  const showcasedHero = useMemo(
    () => getHeroById(tab === 'heroes' && previewHeroId ? previewHeroId : profile.selectedHeroId),
    [tab, previewHeroId, profile.selectedHeroId]
  );
  // First-visit asset download. A repeat visit or Back navigation skips this completely.
  const { cacheReady, assetProgress } = useAssetPreload({ kind: 'eager' });

  // A hero's slot reads as loading until its own model is ready, then the model appears settled.
  const [heroReady, setHeroReady] = useState<boolean>(() => !!modelStore.heroes[showcasedHero.id]);
  useEffect(() => {
    if (modelStore.heroes[showcasedHero.id]) {
      setHeroReady(true);
      return;
    }
    setHeroReady(false);
    const timer = window.setInterval(() => {
      if (modelStore.heroes[showcasedHero.id]) {
        setHeroReady(true);
        window.clearInterval(timer);
      }
    }, 120);
    return () => window.clearInterval(timer);
  }, [showcasedHero.id]);

  const showcasedWeapon = useMemo(
    () => getWeaponById(tab === 'armory' && previewWeaponId ? previewWeaponId : profile.selectedWeaponId),
    [tab, previewWeaponId, profile.selectedWeaponId]
  );

  // Update 3D showcase whenever hero, weapon, or live preview changes in lobby
  useEffect(() => {
    engineRef.current?.setAttachments(profile.attachmentLevels || {});
    if (!inCombat && profileReady && engineRef.current) {
      engineRef.current.showLobbyHero(showcasedHero, showcasedWeapon);
    }
  }, [inCombat, profileReady, showcasedHero, showcasedWeapon, profile.attachmentLevels]);

  useEffect(() => {
    if (!profileReady) return;
    if (!cacheReady) return;
    if (modelsReady) return;
    let alive = true;
    // The hero he has selected loads first: nobody should wait on a hero they are not going to play.
    modelStore.setPrimaryHero(profile.selectedHeroId);
    modelStore
      .loadAll(() => engineRef.current?.refreshLobbyHero())
      .then(() => {
        if (alive) setModelsReady(true);
      });
    return () => {
      alive = false;
    };
  }, [profileReady, cacheReady, modelsReady, profile.selectedHeroId]);

  // The campaign rail is fifteen cities wide, so the selected one has to be scrolled into view
  // itself; without this the rail always opens on stage 1.
  const cityRailRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const rail = cityRailRef.current;
    if (!rail) return;
    rail.querySelector<HTMLElement>('.city-node.selected')?.scrollIntoView({
      inline: 'center',
      block: 'nearest',
    });
  }, [selectedStage, tab]);

  // The lobby stands on the picked stage's street. Waiting a beat keeps a fast swipe along the rail from
  // building every city it passes.
  useEffect(() => {
    const timer = window.setTimeout(() => engineRef.current?.setLobbyStage(selectedStage), 220);
    return () => window.clearTimeout(timer);
  }, [selectedStage]);

  const startMission = async (mode: 'campaign' | 'endless', stageOverride?: number, daily?: string) => {
    if (!canStart || launchingRef.current) return;
    sound.unlock();
    sound.playUiClick();
    const stageNum = stageOverride ?? selectedStage;
    // One choke point: every launch path (stage grid, results screen, world map) comes through
    // here, so a locked stage is refused in one place instead of in each caller.
    if (mode === 'campaign' && !canLaunchStage(stageNum, profile.highestStage)) {
      addBreadcrumb(`startRun:blocked:s${stageNum}:highest${profile.highestStage}`);
      return;
    }
    const stageDef = STAGES[Math.max(0, Math.min(STAGES.length - 1, stageNum - 1))];
    // Instant Retry hands back the wave in endless, so this number can arrive as 40. The session,
    // the run metadata and the telemetry key all use the stage the run actually opens on.
    const launchStage = clampRunStage(stageDef.stage, STAGES.length);
    const resolvedCity = mode === 'campaign' ? findCityForCampaignStage(launchStage) : null;
    const cityKey = resolvedCity ? resolvedCity.id : `${mode}_s${launchStage}`;
    const attemptNumber = (attemptCountsRef.current[cityKey] || 0) + 1;
    attemptCountsRef.current[cityKey] = attemptNumber;
    const wLvl = profile.weaponLevels[currentWeapon.id] || 1;
    trackCityStart({
      cityId: cityKey,
      attemptNumber,
      heroCount: 1,
      loadoutPower: Math.round(
        getEffectiveWeaponDamage(currentWeapon, wLvl) * currentWeapon.fireRate * currentWeapon.pellets
      ),
    });
    addBreadcrumb(`startRun:${mode}:s${launchStage}`);
    const squadHeroes = HEROES.filter(
      (hero) => hero.id !== currentHero.id && (profile.unlockedHeroes || []).includes(hero.id)
    );
    // The press is answered on screen at once: what follows can take seconds on a phone.
    launchingRef.current = true;
    setLaunching(
      resolvedCity ? (isAr ? resolvedCity.shortAr : resolvedCity.shortEn) : isAr ? 'موجات' : 'Endless'
    );
    setLastResult(null);
    setPaused(false);
    runMetaRef.current = { mode, stage: launchStage, daily };
    setDailyPaidNow(0);
    // Opened before the run starts, so the server has a start time to measure the run against.
    const openSession = async () =>
      startAntiCheatSession({
        gameId: 'last-stand',
        mode,
        stage: launchStage,
        idToken: auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null,
      });
    const wait = (ms: number) => new Promise<null>((resolve) => window.setTimeout(() => resolve(null), ms));
    // Nothing that never answers may hold the run. Each has its own limit, so a lost model does not
    // cost the session that did arrive: without a session the run starts as it does offline, and a
    // squadmate without a model wears the stand-in until it lands.
    const atMost = <T,>(work: Promise<T>) => Promise.race([work, wait(START_WAIT_MS)]);
    try {
      [antiCheatSessionRef.current] = await Promise.all([
        atMost(openSession()),
        // Long enough for the card to be painted before the street is built, which blocks the page.
        wait(50),
        ...squadHeroes.map((h) => atMost(modelStore.ensureHeroLoaded(h.id))),
      ]);
    } finally {
      launchingRef.current = false;
      setLaunching(null);
    }
    setInCombat(true);
    engineRef.current?.startRun({
      stage: stageDef,
      mode,
      hardcore: hardcoreMode,
      hero: currentHero,
      heroLevel: profile.heroLevels[currentHero.id] || 1,
      weapon: currentWeapon,
      weaponLevel: profile.weaponLevels[currentWeapon.id] || 1,
      attachmentLevels: profile.attachmentLevels,
      alreadyCleared: mode === 'campaign' && (profile.stageStars[`s${stageDef.stage}`] || 0) > 0,
      lossesInARow: lossStreakRef.current.stage === stageDef.stage ? lossStreakRef.current.losses : 0,
      squadHeroes,
      lang,
      place: daily ? dailyChallenge(daily).city.id : findCityForCampaignStage(selectedStage)?.id,
      twist: daily ? dailyChallenge(daily).twist.id : undefined,
    });
  };

  const exitToLobby = () => {
    setInCombat(false);
    setPaused(false);
    setLastResult(null);
    engineRef.current?.showLobbyHero(currentHero, currentWeapon);
  };

  // One panel for sound, language and graphics. The sound engine follows the audio switches on its
  // own through the prefs subscription, so nothing here has to remember to call it.
  const handleToggleAudio = (channel: keyof AudioPrefs) => {
    const next = toggleAudioChannel(channel);
    setAudioPrefsState(next);
    if (channel === 'master') sound.setMuted(!next.master);
  };

  const handleGraphicsTier = (tier: GraphicsTier) => {
    setGraphicsTier(tier);
    setGraphicsTierState(tier);
    engineRef.current?.applyGraphicsTier();
  };

  const handleSignInClick = () => {
    setSyncNotice(null);
    onOpenAuth();
  };

  const handleEquipHero = (id: HeroId) => {
    const next = { ...profile, selectedHeroId: id };
    if (auth.currentUser) {
      persistProfile(next);
    } else {
      setProfile(next);
    }
  };

  const handleUnlockOrUpgradeHero = (id: HeroId) => {
    const hero = getHeroById(id);
    const unlocked = profile.unlockedHeroes.includes(id);
    if (!unlocked) {
      if (profile.highestStage < hero.unlockStage || profile.gold < hero.unlockCost) return;
      const next: PlayerProfileDoc = {
        ...profile,
        gold: profile.gold - hero.unlockCost,
        unlockedHeroes: [...profile.unlockedHeroes, id],
        selectedHeroId: id,
      };
      persistProfile(next);
      return;
    }
    const lvl = profile.heroLevels[id] || 1;
    if (lvl >= MAX_EQUIPMENT_LEVEL) return;
    const cost = getUpgradeCost(220, lvl);
    if (profile.gold < cost) return;
    const next: PlayerProfileDoc = {
      ...profile,
      gold: profile.gold - cost,
      heroLevels: { ...profile.heroLevels, [id]: lvl + 1 },
    };
    persistProfile(next);
  };

  const handleEquipWeapon = (id: WeaponId) => {
    const next = { ...profile, selectedWeaponId: id };
    if (auth.currentUser) {
      persistProfile(next);
    } else {
      setProfile(next);
    }
  };

  // Strictly gated Admin QA Sandbox actions (verified admin account only)
  const handleAdminAddGold = async () => {
    if (!isAdmin || adminQaBusy) return;
    setAdminQaBusy(true);
    setAdminQaNotice(null);
    try {
      const next: PlayerProfileDoc = {
        ...profileRef.current,
        gold: Math.min(9999999, profileRef.current.gold + 50000),
      };
      const ok = await persistProfile(next);
      if (ok) {
        setAdminQaNotice(isAr ? '✓ تمت إضافة 50,000 ذهب للاختبار' : '✓ Added +50,000 QA Gold');
      } else {
        setAdminQaNotice(
          isAr
            ? '⚠️ رُفض الحفظ من Firestore (تأكد من نشر firestore.rules لقاعدة last-stand-db)'
            : '⚠️ Firestore rejected write (publish updated firestore.rules to last-stand-db)'
        );
      }
    } catch (err) {
      setAdminQaNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setAdminQaBusy(false);
    }
  };

  const handleAdminUnlockAll = async () => {
    if (!isAdmin || adminQaBusy) return;
    const activeUser = auth.currentUser;
    setAdminQaBusy(true);
    setAdminQaNotice(null);
    try {
      let cur = { ...profileRef.current };
      const allHeroes: HeroId[] = HEROES.map((h) => h.id);
      const allWeapons: WeaponId[] = WEAPONS.map((w) => w.id);
      // Step highestStage in <= 5 increments to satisfy deployed Firestore combat-update rules cleanly
      while (cur.highestStage < 15) {
        const nextStage = Math.min(15, cur.highestStage + 5);
        cur = {
          ...cur,
          highestStage: nextStage,
          unlockedHeroes: allHeroes,
          unlockedWeapons: allWeapons,
          gold: cur.highestStage === 15 ? cur.gold : Math.max(cur.gold, cur.gold + 25000),
        };
        if (activeUser) {
          saveCachedAccountProfile('last-stand', activeUser.uid, GUEST_KEY, cur);
          await savePlayerProfile({ ...cur, ownerId: activeUser.uid });
        }
      }
      cur = {
        ...cur,
        highestStage: 15,
        unlockedHeroes: allHeroes,
        unlockedWeapons: allWeapons,
        gold: Math.min(9999999, cur.gold + 50000),
      };
      setProfile(cur);
      if (activeUser) {
        saveCachedAccountProfile('last-stand', activeUser.uid, GUEST_KEY, cur);
        await savePlayerProfile({ ...cur, ownerId: activeUser.uid });
      }
      setAdminQaNotice(isAr ? '✓ فُتحت كل المراحل (1–15) والأبطال والأسلحة + 50,000 ذهب' : '✓ Unlocked Stages 1–15, all Heroes, Weapons & +50k Gold');
    } catch (err) {
      setAdminQaNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setAdminQaBusy(false);
    }
  };

  const handleAdminResetFresh = async () => {
    if (!isAdmin || adminQaBusy) return;
    const activeUser = auth.currentUser;
    const prev = profileRef.current;
    setAdminQaBusy(true);
    setAdminQaNotice(null);
    adminResettingRef.current = true;
    try {
      const fresh = createInitialProfile(
        activeUser?.uid || '',
        (activeUser?.displayName || prev.displayName || 'Commander').slice(0, 40)
      );
      profileRef.current = fresh;
      try { localStorage.removeItem(GUEST_KEY); } catch { /* ignore */ }
      if (activeUser) {
        saveCachedAccountProfile('last-stand', activeUser.uid, GUEST_KEY, fresh);
        await adminResetPlayerProfile(fresh, isAdmin);
      }
      setProfile(fresh);
      setSelectedStage(1);
      setPreviewHeroId(null);
      setPreviewWeaponId(null);
      setMapPreviewCityId(null);
      setAdminQaNotice(isAr ? '✓ تمت إعادة الحساب للبداية (مرحلة 1 من الصفر)' : '✓ Reset profile to Stage 1 fresh start');
    } catch (err) {
      profileRef.current = prev;
      if (activeUser) {
        saveCachedAccountProfile('last-stand', activeUser.uid, GUEST_KEY, prev);
      }
      setAdminQaNotice(err instanceof Error ? err.message : String(err));
    } finally {
      adminResettingRef.current = false;
      setAdminQaBusy(false);
    }
  };

  const handleUnlockOrUpgradeWeapon = (id: WeaponId) => {
    const w = getWeaponById(id);
    const unlocked = profile.unlockedWeapons.includes(id);
    if (!unlocked) {
      if (profile.gold < w.unlockCost) return;
      const next: PlayerProfileDoc = {
        ...profile,
        gold: profile.gold - w.unlockCost,
        unlockedWeapons: [...profile.unlockedWeapons, id],
        selectedWeaponId: id,
      };
      persistProfile(next);
      return;
    }
    const lvl = profile.weaponLevels[id] || 1;
    if (lvl >= MAX_EQUIPMENT_LEVEL) return;
    const cost = getUpgradeCost(180, lvl);
    if (profile.gold < cost) return;
    const next: PlayerProfileDoc = {
      ...profile,
      gold: profile.gold - cost,
      weaponLevels: { ...profile.weaponLevels, [id]: lvl + 1 },
    };
    persistProfile(next);
  };

  const waitForSaveIdle = async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 20; attempt++) {
      if (!savingRef.current) return true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return !savingRef.current;
  };

  const handleBuyAttachment = (slot: AttachmentSlot) => {
    // The order lives in requestAttachmentPurchase, so a test drives the same function the button
    // does. Nothing touches profileRef, the state or the sound until the save has settled.
    void requestAttachmentPurchase(slot, {
      queue: purchaseQueueRef.current,
      readProfile: () => profileRef.current,
      writeProfileRef: (next) => {
        profileRef.current = next;
      },
      applyProfile: (next) => setProfile(next),
      waitForSaveIdle,
      save: (next) => persistProfile(next, undefined, profileRef.current),
      onNotice: (notice) =>
        setSyncNotice(
          notice === 'busy'
            ? isArRef.current
              ? 'فيه حفظ شغال، جرّب تاني بعد لحظة.'
              : 'A save is in progress - try again in a moment.'
            : isArRef.current
              ? 'الحفظ فشل — الذهب والمستوى رجعوا زي ما كانوا.'
              : 'The save failed - your gold and tier are unchanged.'
        ),
      onPurchased: () => sound.playClaimReward(),
    });
  };

  const handleClaimBattlePass = (tierNum: number) => {
    const tier = BATTLE_PASS_TIERS.find((t) => t.tier === tierNum);
    if (!tier) return;
    if (profile.battlePassXp < tier.xpRequired || profile.battlePassClaimedTier >= tier.tier) return;

    const next: PlayerProfileDoc = {
      ...profile,
      battlePassClaimedTier: tier.tier,
      unlockedHeroes: [...profile.unlockedHeroes],
      unlockedWeapons: [...profile.unlockedWeapons],
    };

    if (tier.rewardType === 'gold') {
      next.gold += Number(tier.rewardValue);
    } else if (tier.rewardType === 'hero') {
      const hId = String(tier.rewardValue);
      if (!next.unlockedHeroes.includes(hId)) next.unlockedHeroes.push(hId);
      else next.gold += 700;
    } else if (tier.rewardType === 'weapon') {
      const wId = String(tier.rewardValue);
      if (!next.unlockedWeapons.includes(wId)) next.unlockedWeapons.push(wId);
      else next.gold += 450;
    }
    sound.unlock();
    sound.playClaimReward();
    persistProfile(next);
  };

  const handleClaimAllBattlePass = () => {
    const ready = BATTLE_PASS_TIERS.filter(
      (t) => profile.battlePassXp >= t.xpRequired && profile.battlePassClaimedTier < t.tier
    );
    if (ready.length === 0) return;
    const next: PlayerProfileDoc = {
      ...profile,
      battlePassClaimedTier: ready[ready.length - 1].tier,
      unlockedHeroes: [...profile.unlockedHeroes],
      unlockedWeapons: [...profile.unlockedWeapons],
    };
    for (const tier of ready) {
      if (tier.rewardType === 'gold') {
        next.gold += Number(tier.rewardValue);
      } else if (tier.rewardType === 'hero') {
        const hId = String(tier.rewardValue);
        if (!next.unlockedHeroes.includes(hId)) next.unlockedHeroes.push(hId);
        else next.gold += 700;
      } else if (tier.rewardType === 'weapon') {
        const wId = String(tier.rewardValue);
        if (!next.unlockedWeapons.includes(wId)) next.unlockedWeapons.push(wId);
        else next.gold += 450;
      }
    }
    sound.unlock();
    sound.playClaimReward();
    persistProfile(next);
  };

  // Live Missions progress & Red Notification Badges
  const missionRows = useMemo(() => {
    const claimedSet = new Set(profile.claimedMissions || []);
    const totalUpgrades =
      Object.values(profile.heroLevels).reduce((acc, lv) => acc + Math.max(0, lv - 1), 0) +
      Object.values(profile.weaponLevels).reduce((acc, lv) => acc + Math.max(0, lv - 1), 0);
    const totalUnlocks = profile.unlockedHeroes.length + profile.unlockedWeapons.length;

    return MISSIONS.map((m) => {
      let current = 0;
      if (m.kind === 'kills') current = profile.totalKills;
      else if (m.kind === 'stage') current = profile.highestStage;
      else if (m.kind === 'upgrades') current = totalUpgrades;
      else if (m.kind === 'squad') current = profile.bestSquadReached || 1;
      else if (m.kind === 'endless') current = profile.endlessBestWave;
      else if (m.kind === 'stars') current = profile.totalStars;
      else if (m.kind === 'unlocks') current = totalUnlocks;

      const claimed = claimedSet.has(m.id);
      const completed = current >= m.target;
      return {
        mission: m,
        current: Math.min(current, m.target),
        claimed,
        completed,
        canClaim: completed && !claimed,
      };
    });
  }, [profile]);

  const todayKey = getTodayDateKey();
  const dailyMissionRows = useMemo(() => {
    const isToday = profile.dailyDate === todayKey;
    const dRuns = isToday ? profile.dailyRuns || 0 : 0;
    const dKills = isToday ? profile.dailyKills || 0 : 0;
    const dBoss = isToday ? profile.dailyBossKills || 0 : 0;
    const dClaimed = new Set(isToday ? profile.dailyClaimedIds || [] : []);
    return DAILY_MISSIONS.map((m) => {
      const current = m.kind === 'runs' ? dRuns : m.kind === 'kills' ? dKills : dBoss;
      const claimed = dClaimed.has(m.id);
      const completed = current >= m.target;
      return { mission: m, current: Math.min(current, m.target), claimed, completed, canClaim: completed && !claimed };
    });
  }, [profile.dailyDate, profile.dailyRuns, profile.dailyKills, profile.dailyBossKills, profile.dailyClaimedIds, todayKey]);

  const canClaimDailyStreak = profile.lastDailyClaimDate !== todayKey;
  const effectiveDailyStreak = useMemo(() => {
    if (!profile.lastDailyClaimDate) return 0;
    if (profile.lastDailyClaimDate === todayKey || profile.lastDailyClaimDate === getYesterdayDateKey()) {
      return profile.dailyStreak || 0;
    }
    return 0;
  }, [profile.lastDailyClaimDate, profile.dailyStreak, todayKey]);

  const handleClaimDailyStreak = () => {
    if (!canClaimDailyStreak) return;
    const nextDay = (effectiveDailyStreak % 7) + 1;
    const reward = DAILY_STREAK_REWARDS[nextDay - 1] || DAILY_STREAK_REWARDS[0];
    sound.unlock();
    sound.playClaimReward();
    persistProfile({
      ...profile,
      gold: profile.gold + reward.gold,
      battlePassXp: profile.battlePassXp + reward.bpXp,
      dailyStreak: nextDay,
      lastDailyClaimDate: todayKey,
    });
  };

  const handleClaimDailyMission = (m: DailyMissionDef) => {
    const isToday = profile.dailyDate === todayKey;
    const claimed = isToday ? profile.dailyClaimedIds || [] : [];
    if (claimed.includes(m.id)) return;
    sound.unlock();
    sound.playClaimReward();
    persistProfile({
      ...profile,
      gold: profile.gold + m.rewardGold,
      battlePassXp: profile.battlePassXp + m.rewardBpXp,
      dailyDate: todayKey,
      dailyRuns: isToday ? profile.dailyRuns || 0 : 0,
      dailyKills: isToday ? profile.dailyKills || 0 : 0,
      dailyBossKills: isToday ? profile.dailyBossKills || 0 : 0,
      dailyClaimedIds: [...claimed, m.id],
    });
  };

  const claimableMissionsCount = useMemo(
    () =>
      missionRows.filter((r) => r.canClaim).length +
      dailyMissionRows.filter((r) => r.canClaim).length,
    [missionRows, dailyMissionRows]
  );

  const claimablePassCount = useMemo(
    () =>
      BATTLE_PASS_TIERS.filter(
        (t) => profile.battlePassXp >= t.xpRequired && profile.battlePassClaimedTier < t.tier
      ).length,
    [profile.battlePassXp, profile.battlePassClaimedTier]
  );

  const canActHeroes = useMemo(() => {
    const eqLvl = profile.heroLevels[profile.selectedHeroId] || 1;
    if (eqLvl < MAX_EQUIPMENT_LEVEL && profile.gold >= getUpgradeCost(220, eqLvl)) return true;
    return HEROES.some(
      (h) =>
        !profile.unlockedHeroes.includes(h.id) &&
        profile.highestStage >= h.unlockStage &&
        profile.gold >= h.unlockCost
    );
  }, [profile.gold, profile.heroLevels, profile.selectedHeroId, profile.unlockedHeroes]);

  const canActArmory = useMemo(() => {
    const eqLvl = profile.weaponLevels[profile.selectedWeaponId] || 1;
    if (eqLvl < MAX_EQUIPMENT_LEVEL && profile.gold >= getUpgradeCost(180, eqLvl)) return true;
    return WEAPONS.some(
      (w) => !profile.unlockedWeapons.includes(w.id) && profile.gold >= w.unlockCost
    );
  }, [profile.gold, profile.weaponLevels, profile.selectedWeaponId, profile.unlockedWeapons]);

  const handleClaimMission = (m: MissionDef) => {
    const claimed = profile.claimedMissions || [];
    if (claimed.includes(m.id)) return;
    sound.unlock();
    sound.playClaimReward();
    const next: PlayerProfileDoc = {
      ...profile,
      gold: profile.gold + m.rewardGold,
      battlePassXp: profile.battlePassXp + m.rewardBpXp,
      claimedMissions: [...claimed, m.id],
    };
    persistProfile(next);
  };

  const handleClaimAllMissions = () => {
    const readyPerm = missionRows.filter((r) => r.canClaim).map((r) => r.mission);
    const readyDaily = dailyMissionRows.filter((r) => r.canClaim).map((r) => r.mission);
    if (readyPerm.length === 0 && readyDaily.length === 0) return;
    const isToday = profile.dailyDate === todayKey;
    const claimed = profile.claimedMissions || [];
    const dailyClaimed = isToday ? profile.dailyClaimedIds || [] : [];
    const addGold =
      readyPerm.reduce((sum, m) => sum + m.rewardGold, 0) +
      readyDaily.reduce((sum, m) => sum + m.rewardGold, 0);
    const addXp =
      readyPerm.reduce((sum, m) => sum + m.rewardBpXp, 0) +
      readyDaily.reduce((sum, m) => sum + m.rewardBpXp, 0);
    sound.unlock();
    sound.playClaimReward();
    const next: PlayerProfileDoc = {
      ...profile,
      gold: profile.gold + addGold,
      battlePassXp: profile.battlePassXp + addXp,
      claimedMissions: [...claimed, ...readyPerm.map((m) => m.id)],
      dailyDate: todayKey,
      dailyRuns: isToday ? profile.dailyRuns || 0 : 0,
      dailyKills: isToday ? profile.dailyKills || 0 : 0,
      dailyBossKills: isToday ? profile.dailyBossKills || 0 : 0,
      dailyClaimedIds: [...dailyClaimed, ...readyDaily.map((m) => m.id)],
    };
    persistProfile(next);
  };

  const standaloneHref = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <div className="app-shell ls-shell">
      {/* 3D WebGL Canvas */}
      <div ref={canvasHostRef} className="canvas-layer" />

      {/* First-visit download. Shown only when models are actually missing from the device cache. */}
      <AssetDownloadOverlay progress={assetProgress} isAr={isAr} />

      {/* Hero slot: a loading state until the model is ready, so nothing pops into place */}
      <SceneLoadingBadge visible={!inCombat && !heroReady} isAr={isAr} />

      {launching && (
        <div className="ls-launching" role="status">
          <span className="ls-hero-loading-ring" />
          <strong>{launching}</strong>
          <span>{isAr ? 'بنجهّز الجولة…' : 'Getting your run ready…'}</span>
        </div>
      )}

      {/* Floating 3D-Projected Damage Numbers */}
      {inCombat && (
        <div className="float-layer">
          {floats.map((f) => (
            <div
              key={f.id}
              className={`float-dmg ${f.big ? 'big' : ''}`}
              style={{ left: `${f.xPct}%`, top: `${f.yPct}%`, color: f.color }}
            >
              {f.text}
            </div>
          ))}
        </div>
      )}

      {/* LOBBY OVERLAY */}
      {!inCombat && (
        <div className="overlay-layer">
          <div>
            <div className="top-bar interactive">
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                {props.onExitToHub && (
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={props.onExitToHub}
                    aria-label="Back to AdGames Hub"
                    title="AdGames Hub"
                  >
                    <ArrowLeft size={15} />
                  </button>
                )}
                <div className="pill pill-gold">
                  <Sparkles size={13} />
                  <span>{profile.gold.toLocaleString()}</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {user ? (
                  <button
                    className="auth-btn signed"
                    onClick={onExitToHub}
                    title={isAr ? 'حساب AdGames' : 'AdGames Account'}
                  >
                    <Cloud size={13} />
                    <span>{(user.displayName || user.email?.split('@')[0] || 'Saved').split(' ')[0]}</span>
                    <LogOut size={12} />
                  </button>
                ) : (
                  <button className="auth-btn" onClick={handleSignInClick}>
                    <Cloud size={13} />
                    <span>{isAr ? 'حفظ' : 'Save'}</span>
                  </button>
                )}

                <button
                  className="icon-btn"
                  onClick={() => setShowDaily(true)}
                  aria-label="Daily Rewards"
                  title={isAr ? 'مكافأة اليوم' : 'Daily Rewards'}
                  style={{ position: 'relative' }}
                >
                  <Calendar size={15} color="#fbbf24" />
                  {canClaimDailyStreak && <span className="notif-dot" style={{ top: -2, right: -2 }} />}
                </button>
                <button
                  className="icon-btn"
                  onClick={() => setShowLeaderboard(true)}
                  aria-label="Leaderboard"
                  title={isAr ? 'المتصدرين' : 'Leaderboard'}
                >
                  <Trophy size={15} color="#38bdf8" />
                </button>
                <button
                  className="icon-btn"
                  onClick={() =>
                    onOpenBugReport({
                      gameId: 'last-stand',
                      stage: selectedStage,
                      heroId: profile.selectedHeroId,
                      weaponId: profile.selectedWeaponId,
                    })
                  }
                  aria-label="Report Bug"
                  title={isAr ? 'إبلاغ عن مشكلة' : 'Report a Bug'}
                >
                  <Bug size={15} color="#fca5a5" />
                </button>
                {isAdmin && (
                  <>
                    <button
                      className="icon-btn admin-entry"
                      onClick={() => {
                        setAdminQaNotice(null);
                        setShowAdminQa(true);
                      }}
                      aria-label="Admin QA Sandbox"
                      title={isAr ? 'أدوات اختبار الأدمن (ذهب / فتح الكل / إعادة للبداية)' : 'Admin QA Sandbox'}
                    >
                      <Zap size={16} color="#fbbf24" />
                    </button>
                    <button
                      className="icon-btn admin-entry"
                      onClick={onOpenAdmin}
                      aria-label="Admin Dashboard"
                      title={isAr ? 'لوحة الإحصائيات' : 'Admin Dashboard'}
                    >
                      <Activity size={16} />
                    </button>
                  </>
                )}
                <button
                  className="icon-btn"
                  onClick={() => setShowSettings(true)}
                  aria-label={isAr ? 'الإعدادات' : 'Settings'}
                  title={isAr ? 'الإعدادات' : 'Settings'}
                >
                  <Settings size={16} />
                </button>
              </div>
            </div>

            {isEmbeddedWebview() && !user && (
              <div className="alert-banner interactive" role="alert">
                <span>
                  {isAr
                    ? 'لتسجيل الدخول وحفظ التقدم افتح الرابط في المتصفح:'
                    : 'To sign in and save progress:'}
                </span>
                <a href={standaloneHref} target="_blank" rel="noopener noreferrer">
                  {isAr ? 'فتح في المتصفح' : 'Open in Browser to Sign In'}
                </a>
              </div>
            )}

            {syncNotice && (
              <div className="alert-banner interactive" role="alert">
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{syncNotice}</span>
                <button className="mini-btn" onClick={() => setSyncNotice(null)}>
                  ×
                </button>
              </div>
            )}
          </div>

          <div className="lobby-body">
            {/* Compact Top Title tucked high so 3D Hero owns the center stage */}
            <div className="lobby-brand-strip">
              <h1 className="game-logo">LAST STAND: ZERO HOUR</h1>
              {tab === 'play' && claimableMissionsCount + claimablePassCount > 0 && (
                <button
                  type="button"
                  className="reward-toast-pill interactive"
                  onClick={() => setTab(claimableMissionsCount > 0 ? 'missions' : 'pass')}
                >
                  <Gift size={13} />
                  <span>
                    {isAr
                      ? `${claimableMissionsCount + claimablePassCount} مكافأة جاهزة للاستلام!`
                      : `${claimableMissionsCount + claimablePassCount} Reward${
                          claimableMissionsCount + claimablePassCount > 1 ? 's' : ''
                        } Ready to Claim!`}
                  </span>
                </button>
              )}
            </div>

            {/* Open Transparent 3D Showcase Window (boots-to-helmet completely clear!) */}
            <div className="hero-stage-spacer" />

            {/* Minimal Floating Nameplate directly under the hero's pedestal */}
            {(tab === 'play' || tab === 'heroes' || tab === 'armory') && (
              <div className="hero-nameplate">
                <div className="hero-nameplate-main">
                  <span
                    className="hero-dot"
                    style={{ background: showcasedHero.accentColor }}
                  />
                  <span className="hero-nameplate-name">
                    {isAr ? showcasedHero.nameAr : showcasedHero.nameEn}
                  </span>
                  <span className="hero-lvl-tag">
                    Lv.{profile.heroLevels[showcasedHero.id] || 1}
                  </span>
                </div>
                <div className="hero-nameplate-sub">
                  <span>
                    {tab === 'armory'
                      ? isAr
                        ? showcasedWeapon.nameAr
                        : showcasedWeapon.nameEn
                      : isAr
                        ? `${showcasedHero.roleAr} • ${showcasedWeapon.nameAr}`
                        : `${showcasedHero.roleEn} • ${showcasedWeapon.nameEn}`}
                  </span>
                  <span className="spin-hint">{isAr ? '⟲ اسحب للتدوير' : '⟲ Drag 360°'}</span>
                </div>
              </div>
            )}

            <div className={`lobby-dock interactive ${tab === 'pass' || tab === 'missions' ? 'tall' : ''}`}>
              {/* TAB: PLAY / CAMPAIGN (Ultra-compact so 55%+ of screen shows the 3D hero!) */}
              {tab === 'play' && (
                <>
                  <div className="dock-top-row">
                    <div className="chapter-tabs compact">
                      <span className="chip active chapter-chip">
                        <Globe size={12} />
                        <span>{isAr ? 'أفريقيا (1–15)' : 'Africa (1–15)'}</span>
                      </span>
                      {[2, 3].map((chId) => (
                        <button
                          key={chId}
                          type="button"
                          className={`chip chapter-chip locked ${lockedChapterNote === chId ? 'noted' : ''}`}
                          onClick={() => {
                            sound.playUiClick();
                            setLockedChapterNote((cur) => (cur === chId ? null : chId));
                          }}
                        >
                          <Lock size={10} />
                          <span>{isAr ? `شابتر ${chId}` : `Ch ${chId}`}</span>
                        </button>
                      ))}
                    </div>

                    {/* The four mode buttons are one grid row, not a wrapping flex line. At 360 the
                        last one wrapped onto its own line and read as a different group; four columns
                        that share the width keep them one row at every phone width. */}
                    <div className="mode-row">
                    <button
                      type="button"
                      className={`hc-toggle ${hardcoreMode ? 'on' : ''}`}
                      onClick={() => setHardcoreMode((v) => !v)}
                      title={isAr ? 'وضع غلطتك بموتة (صحة 50% ومكافأة 2×)' : 'Hardcore 50% HP / 2× Rewards'}
                    >
                      <Skull size={13} />
                      <span>{hardcoreMode ? '1.5× ON' : isAr ? 'صعب 1.5×' : 'HC 1.5×'}</span>
                    </button>

                    <button
                      type="button"
                      className={`hc-toggle ${showWorldMap ? 'on' : ''}`}
                      onClick={() => {
                        sound.playUiClick();
                        setMapPreviewCityId(null);
                        setShowWorldMap(true);
                      }}
                      title={isAr ? 'خريطة أفريقيا التفاعلية وزعماء الفصول' : 'Interactive Africa Liberation Map & Bosses'}
                    >
                      <Globe size={13} />
                      <span>{isAr ? 'الخريطة' : 'Map'}</span>
                    </button>

                    <button
                      type="button"
                      className={`hc-toggle ${showFieldGuide ? 'on' : ''}`}
                      onClick={() => {
                        sound.playUiClick();
                        setShowFieldGuide(true);
                      }}
                      title={isAr ? 'دليل الإصابات — كل زومبي قابلته' : 'Infected Field Guide — everything you have faced'}
                    >
                      <Bug size={13} />
                      <span>{isAr ? 'الدليل' : 'Guide'}</span>
                    </button>

                    <button
                      type="button"
                      className={`hc-toggle daily ${dailyRecord.date === challenge.date && dailyRecord.paid ? '' : 'waiting'}`}
                      onClick={() => {
                        sound.playUiClick();
                        setDailyRecord(loadDailyRecord(challenge.date));
                        setShowChallenge(true);
                      }}
                    >
                      <Target size={13} />
                      <span>{isAr ? 'تحدي' : 'Daily'}</span>
                    </button>
                    </div>
                  </div>

                  {lockedChapterNote !== null && (
                    <div className="chapter-lock-note">
                      <Lock size={12} />
                      <span>
                        {isAr
                          ? 'الحملة دلوقتي شابتر واحد: أفريقيا، 15 مدينة. الشباتر 2 و3 (الشرق الأوسط وأوروبا) لسه مش في البيلد.'
                          : 'The campaign is one chapter now: Africa, fifteen cities. Chapters 2 and 3 (Middle East, Europe) are not in this build.'}
                      </span>
                    </div>
                  )}

                  <div className="city-rail" ref={cityRailRef}>
                    {STAGES.map((st) => {
                      // One answer to "may this stage start": stageAccess owns the rule and every
                      // caller asks it, instead of each screen comparing highestStage itself.
                      const unlocked = canLaunchStage(st.stage, profile.highestStage);
                      const stars = profile.stageStars[`s${st.stage}`] || 0;
                      const city = findCityForCampaignStage(st.stage);
                      const isSel = selectedStage === st.stage;
                      return (
                        <button
                          key={st.stage}
                          type="button"
                          disabled={!unlocked}
                          className={`city-node ${isSel ? 'selected' : ''} ${unlocked ? '' : 'locked'} ${
                            st.hasBoss ? 'boss' : ''
                          }`}
                          onClick={() => setSelectedStage(st.stage)}
                          title={isAr ? st.titleAr : st.titleEn}
                          aria-label={`${isAr ? 'المرحلة' : 'Stage'} ${st.stage}`}
                        >
                          <span className="city-node-stage">{st.stage}</span>
                          <span className="city-node-name">
                            {city ? (isAr ? city.shortAr : city.shortEn) : st.stage}
                          </span>
                          <span className="city-node-stars">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                size={6}
                                fill={stars >= n ? '#fbbf24' : 'transparent'}
                                color={stars >= n ? '#fbbf24' : '#475569'}
                              />
                            ))}
                          </span>
                          {st.hasBoss && (
                            <span className="city-node-boss">
                              <Skull size={9} />
                            </span>
                          )}
                          {!unlocked && (
                            <span className="city-node-lock">
                              <Lock size={9} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="cta-row">
                    <button
                      className="btn-primary"
                      onClick={() => startMission('campaign')}
                      disabled={!canStart}
                    >
                      <Play size={18} fill="currentColor" />
                      <span>
                        {!canStart
                          ? isAr
                            ? 'جارٍ التحميل…'
                            : 'LOADING…'
                          : (() => {
                              const selCity = findCityForCampaignStage(selectedStage);
                              if (selCity) {
                                return isAr ? `انطلاق: ${selCity.shortAr}` : `DEPLOY: ${selCity.shortEn.toUpperCase()}`;
                              }
                              return isAr ? `ابدأ المرحلة ${selectedStage}` : `PLAY STAGE ${selectedStage}`;
                            })()}
                      </span>
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => startMission('endless', 1)}
                      disabled={!canStart}
                    >
                      <Flame size={16} />
                      <span>{isAr ? 'موجات' : 'Endless'}</span>
                    </button>
                  </div>
                </>
              )}

              {/* TAB: HEROES — Compact 4-hero horizontal strip + instant live 3D preview! */}
              {tab === 'heroes' && (() => {
                const h = showcasedHero;
                const unlocked = profile.unlockedHeroes.includes(h.id);
                const equipped = profile.selectedHeroId === h.id;
                const lvl = profile.heroLevels[h.id] || 1;
                const upgCost = getUpgradeCost(220, lvl);
                return (
                  <>
                    <div className="roster-strip heroes-5">
                      {HEROES.map((item) => {
                        const isSel = item.id === h.id;
                        const isEq = profile.selectedHeroId === item.id;
                        const isUnl = profile.unlockedHeroes.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`roster-tile ${isSel ? 'selected' : ''} ${!isUnl ? 'locked' : ''}`}
                            onClick={() => {
                              // A second tap on the hero already shown opens his page; the first
                              // tap only selects him, so browsing the strip stays one tap.
                              if (isSel) setHeroPageId(item.id);
                              else setPreviewHeroId(item.id);
                            }}
                          >
                            <img className="roster-card" src={heroCardUrl(item.id)} alt="" width={420} height={560} />
                            <span className="roster-name">
                              {heroShortName(item.id, isAr)}
                            </span>
                            <span className="roster-state">
                              {isEq ? '★' : isUnl ? `Lv.${profile.heroLevels[item.id] || 1}` : '🔒'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="detail-bar">
                      <div className="detail-info">
                        <div className="detail-ult">
                          {isAr ? `${h.ultimateAr}: ${h.ultimateDescAr}` : `${h.ultimateEn}: ${h.ultimateDescEn}`}
                        </div>
                        {/* The squad perk this hero brings. Mahmoud: "we did not know the passive of
                            each hero" - it was real in the engine and written nowhere a player reads. */}
                        {(() => {
                          const passive = heroPassive(h.id);
                          if (!passive) return null;
                          return (
                            <div
                              className="detail-passive"
                              style={{ fontSize: 11.5, color: '#a5f3fc', marginTop: 2, lineHeight: 1.35 }}
                            >
                              {isAr ? passive.ar : passive.en}
                            </div>
                          );
                        })()}
                        <div className="stat-row">
                          <span className="stat-badge">HP {getEffectiveHeroHp(h, lvl)}</span>
                          <span className="stat-badge">DMG ×{getEffectiveHeroDamageMult(h, lvl)}</span>
                          <span className="stat-badge">CRIT +{Math.round(h.critBonus * 100)}%</span>
                          <button
                            type="button"
                            className="stat-badge stat-badge-page"
                            onClick={() => setHeroPageId(h.id)}
                          >
                            {isAr ? 'صفحة البطل ›' : 'Hero page ›'}
                          </button>
                        </div>
                      </div>

                      <div className="detail-actions">
                        {unlocked ? (
                          <>
                            <button
                              className={`mini-btn ${equipped ? 'green' : ''}`}
                              onClick={() => handleEquipHero(h.id)}
                              disabled={equipped}
                            >
                              {equipped ? (isAr ? 'مُختار' : 'Active') : isAr ? 'اختيار' : 'Equip'}
                            </button>
                            <button
                              className="mini-btn gold"
                              disabled={profile.gold < upgCost || lvl >= MAX_EQUIPMENT_LEVEL || saving}
                              onClick={() => handleUnlockOrUpgradeHero(h.id)}
                            >
                              {lvl >= MAX_EQUIPMENT_LEVEL ? 'MAX' : `${isAr ? 'ترقية' : 'Upg'} ${upgCost}`}
                            </button>
                          </>
                        ) : profile.highestStage < h.unlockStage ? (
                          <button className="mini-btn" disabled>
                            {isAr ? `🔒 مرحلة ${h.unlockStage}` : `🔒 Stage ${h.unlockStage}`}
                          </button>
                        ) : (
                          <button
                            className="mini-btn gold"
                            disabled={profile.gold < h.unlockCost || saving}
                            onClick={() => handleUnlockOrUpgradeHero(h.id)}
                          >
                            {isAr ? `فتح ${h.unlockCost}` : `Unlock ${h.unlockCost}`}
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                );
              })()}

              {/* TAB: ARMORY — Compact 4-weapon horizontal strip + live 3D weapon preview! */}
              {tab === 'armory' && (() => {
                const w = showcasedWeapon;
                const unlocked = profile.unlockedWeapons.includes(w.id);
                const equipped = profile.selectedWeaponId === w.id;
                const lvl = profile.weaponLevels[w.id] || 1;
                const upgCost = getUpgradeCost(180, lvl);
                return (
                  <>
                    <div className="roster-strip heroes-5">
                      {WEAPONS.map((item) => {
                        const isSel = item.id === w.id;
                        const isEq = profile.selectedWeaponId === item.id;
                        const isUnl = profile.unlockedWeapons.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`roster-tile ${isSel ? 'selected' : ''} ${!isUnl ? 'locked' : ''}`}
                            onClick={() => setPreviewWeaponId(item.id)}
                          >
                            <span
                              className="roster-swatch"
                              style={{ background: item.accentHex }}
                            />
                            <span className="roster-name">
                              {item.id === 'ar_m4'
                                ? 'M4'
                                : item.id === 'smg_mp5'
                                  ? 'Vector'
                                  : item.id === 'sg_m870'
                                    ? 'M870'
                                    : 'M24'}
                            </span>
                            <span className="roster-state">
                              {isEq ? '★' : isUnl ? `Lv.${profile.weaponLevels[item.id] || 1}` : '🔒'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="detail-bar">
                      <div className="detail-info">
                        <div className="detail-ult">
                          {isAr ? `${w.nameAr} • ${w.classAr}` : `${w.nameEn} • ${w.classEn}`}
                        </div>
                        <div className="stat-row">
                          <span className="stat-badge">
                            DMG {getWeaponDamageWithAttachments(w, lvl, profile.attachmentLevels)}
                            {w.pellets > 1 ? `×${w.pellets}` : ''}
                          </span>
                          <span className="stat-badge">
                            MAG {getAmmoConfigWithAttachments(w.id, profile.attachmentLevels).magazineSize}
                          </span>
                          <span className="stat-badge">ROF {w.fireRate}/s</span>
                          {w.pierce > 1 && <span className="stat-badge">PIERCE {w.pierce}</span>}
                        </div>
                      </div>

                      <div className="detail-actions">
                        {unlocked ? (
                          <>
                            <button
                              className={`mini-btn ${equipped ? 'green' : ''}`}
                              onClick={() => handleEquipWeapon(w.id)}
                              disabled={equipped}
                            >
                              {equipped ? (isAr ? 'مجهّز' : 'Equipped') : isAr ? 'تجهيز' : 'Equip'}
                            </button>
                            <button
                              className="mini-btn gold"
                              disabled={profile.gold < upgCost || lvl >= MAX_EQUIPMENT_LEVEL || saving}
                              onClick={() => handleUnlockOrUpgradeWeapon(w.id)}
                            >
                              {lvl >= MAX_EQUIPMENT_LEVEL ? 'MAX' : `${isAr ? 'ترقية' : 'Upg'} ${upgCost}`}
                            </button>
                          </>
                        ) : (
                          <button
                            className="mini-btn gold"
                            disabled={profile.gold < w.unlockCost || saving}
                            onClick={() => handleUnlockOrUpgradeWeapon(w.id)}
                          >
                            {isAr ? `شراء ${w.unlockCost}` : `Buy ${w.unlockCost}`}
                          </button>
                        )}
                      </div>
                    </div>


                    <div className="attachment-row">
                      {(['magazine', 'tactical'] as AttachmentSlot[]).map((slot) => {
                        const offer = attachmentOffer(slot, profile.attachmentLevels, profile.gold);
                        const label =
                          slot === 'magazine'
                            ? isAr
                              ? 'مخزن'
                              : 'MAG'
                            : isAr
                              ? 'تكتيكال'
                              : 'TAC';
                        return (
                          <button
                            key={slot}
                            type="button"
                            className="mini-btn gold attachment-buy"
                            disabled={offer.maxed || !offer.affordable || saving}
                            onClick={() => handleBuyAttachment(slot)}
                            aria-label={
                              offer.maxed
                                ? `${label} ${isAr ? 'أقصى مستوى' : 'at max tier'} ${offer.tier}`
                                : `${label} ${isAr ? 'الترقية للمستوى' : 'upgrade to tier'} ${offer.tier + 1}`
                            }
                          >
                            <span className="attachment-label">{label}</span>
                            <span className="attachment-tier">
                              {offer.maxed ? `T${offer.tier}` : `${offer.tier}→${offer.tier + 1}`}
                            </span>
                            <span className="attachment-cost">
                              {offer.maxed ? (isAr ? 'أقصى' : 'MAX') : offer.nextCost}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                );
              })()}

              {/* TAB: BATTLE PASS */}
              {tab === 'pass' && (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                      fontSize: 13,
                      fontWeight: 800,
                    }}
                  >
                    <span>{isAr ? 'تذكرة الناجي (الموسم 1)' : 'Survivor Pass — Season 1'}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ color: '#fbbf24' }}>{profile.battlePassXp} XP</span>
                      {claimablePassCount > 0 && (
                        <button
                          type="button"
                          className="mini-btn claim"
                          disabled={saving}
                          onClick={handleClaimAllBattlePass}
                          style={{ padding: '4px 10px', fontSize: 11 }}
                        >
                          {isAr
                            ? `استلام الكل (${claimablePassCount})`
                            : `CLAIM ALL (${claimablePassCount})`}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="item-grid">
                    {BATTLE_PASS_TIERS.map((t) => {
                      const reached = profile.battlePassXp >= t.xpRequired;
                      const claimed = profile.battlePassClaimedTier >= t.tier;
                      const canClaim = reached && !claimed && profile.battlePassClaimedTier === t.tier - 1;
                      return (
                        <div key={t.tier} className={`tactical-card ${canClaim ? 'active' : ''}`}>
                          <div className="card-meta">
                            <div className="card-title">
                              <span className="stat-badge">T{t.tier}</span>
                              <span>{isAr ? t.labelAr : t.labelEn}</span>
                            </div>
                            <div className="card-sub">
                              {isAr ? `المطلوب: ${t.xpRequired} XP` : `Requires ${t.xpRequired} XP`}
                            </div>
                          </div>
                          <button
                            className={`mini-btn ${claimed ? 'green' : canClaim ? 'gold' : ''}`}
                            disabled={!canClaim || saving}
                            onClick={() => handleClaimBattlePass(t.tier)}
                          >
                            {claimed
                              ? isAr
                                ? 'تم الاستلام'
                                : 'Claimed'
                              : canClaim
                                ? isAr
                                  ? 'استلام'
                                  : 'Claim'
                                : `${Math.min(100, Math.round((profile.battlePassXp / t.xpRequired) * 100))}%`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB: MISSIONS & COMBAT LOG */}
              {tab === 'missions' && (
                <div>
                  <div className="chapter-tabs" style={{ marginBottom: 8 }}>
                    <button
                      type="button"
                      className={`chip ${missionsSubTab === 'missions' ? 'active' : ''}`}
                      onClick={() => setMissionsSubTab('missions')}
                    >
                      {isAr
                        ? `المهام (${claimableMissionsCount})`
                        : `Missions${claimableMissionsCount > 0 ? ` (${claimableMissionsCount})` : ''}`}
                    </button>
                    <button
                      type="button"
                      className={`chip ${missionsSubTab === 'log' ? 'active' : ''}`}
                      onClick={() => setMissionsSubTab('log')}
                    >
                      {isAr ? 'الإحصائيات والسجل' : 'Stats & Log'}
                    </button>
                    {missionsSubTab === 'missions' && claimableMissionsCount > 0 && (
                      <button
                        type="button"
                        className="mini-btn claim"
                        disabled={saving}
                        onClick={handleClaimAllMissions}
                        style={{ marginInlineStart: 'auto', padding: '5px 11px', fontSize: 11.5 }}
                      >
                        {isAr
                          ? `استلام الكل (${claimableMissionsCount})`
                          : `CLAIM ALL (${claimableMissionsCount})`}
                      </button>
                    )}
                  </div>

                  {missionsSubTab === 'missions' ? (
                    <div className="item-grid">
                      {dailyMissionRows.map(({ mission: m, current, claimed, canClaim }) => {
                        const pct = Math.min(100, Math.round((current / m.target) * 100));
                        return (
                          <div
                            key={m.id}
                            className={`tactical-card ${canClaim ? 'active' : ''}`}
                            style={{ opacity: claimed ? 0.6 : 1, borderColor: 'rgba(251,191,36,0.45)' }}
                          >
                            <div className="card-meta">
                              <div className="card-title">
                                <span className="stat-badge" style={{ color: '#fde047', fontSize: 9.5 }}>24H</span>
                                <span>{isAr ? m.titleAr : m.titleEn}</span>
                              </div>
                              <div className="mission-progress-wrap">
                                <div className="mission-progress-track">
                                  <div
                                    className="mission-progress-fill"
                                    style={{
                                      width: `${pct}%`,
                                      background: canClaim
                                        ? 'linear-gradient(90deg, #10b981, #34d399)'
                                        : 'linear-gradient(90deg, #fbbf24, #f59e0b)',
                                    }}
                                  />
                                </div>
                                <span className="mission-progress-label">
                                  {current}/{m.target}
                                </span>
                              </div>
                              <div className="stat-row">
                                <span className="stat-badge" style={{ color: '#fde047' }}>
                                  +{m.rewardGold} {isAr ? 'ذهب' : 'Gold'}
                                </span>
                                <span className="stat-badge" style={{ color: '#7dd3fc' }}>
                                  +{m.rewardBpXp} XP
                                </span>
                              </div>
                            </div>
                            <button
                              className={`mini-btn ${claimed ? 'green' : canClaim ? 'claim' : ''}`}
                              disabled={!canClaim || saving}
                              onClick={() => handleClaimDailyMission(m)}
                            >
                              {claimed
                                ? isAr ? 'تم' : 'Done'
                                : canClaim
                                  ? isAr ? 'استلام!' : 'CLAIM!'
                                  : `${pct}%`}
                            </button>
                          </div>
                        );
                      })}
                      {[...missionRows]
                        .sort((a, b) => Number(b.canClaim) - Number(a.canClaim) || Number(a.claimed) - Number(b.claimed))
                        .map(({ mission: m, current, claimed, canClaim }) => {
                          const pct = Math.min(100, Math.round((current / m.target) * 100));
                          return (
                            <div
                              key={m.id}
                              className={`tactical-card ${canClaim ? 'active' : ''}`}
                              style={{ opacity: claimed ? 0.62 : 1 }}
                            >
                              <div className="card-meta">
                                <div className="card-title">
                                  <span>{isAr ? m.titleAr : m.titleEn}</span>
                                </div>
                                <div className="mission-progress-wrap">
                                  <div className="mission-progress-track">
                                    <div
                                      className="mission-progress-fill"
                                      style={{
                                        width: `${pct}%`,
                                        background: canClaim
                                          ? 'linear-gradient(90deg, #10b981, #34d399)'
                                          : 'linear-gradient(90deg, #38bdf8, #0ea5e9)',
                                      }}
                                    />
                                  </div>
                                  <span className="mission-progress-label">
                                    {current}/{m.target}
                                  </span>
                                </div>
                                <div className="stat-row">
                                  <span className="stat-badge" style={{ color: '#fde047' }}>
                                    +{m.rewardGold} {isAr ? 'ذهب' : 'Gold'}
                                  </span>
                                  <span className="stat-badge" style={{ color: '#7dd3fc' }}>
                                    +{m.rewardBpXp} XP
                                  </span>
                                </div>
                              </div>

                              <button
                                className={`mini-btn ${claimed ? 'green' : canClaim ? 'claim' : ''}`}
                                disabled={!canClaim || saving}
                                onClick={() => handleClaimMission(m)}
                              >
                                {claimed
                                  ? isAr
                                    ? 'تم'
                                    : 'Done'
                                  : canClaim
                                    ? isAr
                                      ? 'استلام!'
                                      : 'CLAIM!'
                                    : `${pct}%`}
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  ) : (
                    <div className="item-grid">
                      <div className="tactical-card">
                        <div className="card-meta">
                          <div className="card-title">
                            {isAr ? 'إحصائيات القائد' : 'Commander Stats'}
                          </div>
                          <div className="stat-row">
                            <span className="stat-badge">
                              💀 {profile.totalKills} {isAr ? 'قتيل' : 'Kills'}
                            </span>
                            <span className="stat-badge">⭐ {profile.totalStars}/{15 * MAX_STAGE_STARS}</span>
                            <span className="stat-badge">
                              🔥 {isAr ? `أعلى موجة ${profile.endlessBestWave}` : `Best Wave ${profile.endlessBestWave}`}
                            </span>
                          </div>
                        </div>
                        {!user && (
                          <button className="mini-btn gold" onClick={handleSignInClick}>
                            {isAr ? 'حفظ سحابي' : 'Cloud Save'}
                          </button>
                        )}
                      </div>

                      {runs.length === 0 ? (
                        <div style={{ fontSize: 12, color: '#cbd5e1', textAlign: 'center', padding: 14 }}>
                          {user
                            ? isAr
                              ? 'العب أول مرحلة عشان يظهر سجل معاركك هنا.'
                              : 'Complete a mission to see your combat log here.'
                            : isAr
                              ? 'سجّل الدخول بحساب Google لمزامنة سجل المعارك وتقدمك.'
                              : 'Sign in with Google to sync your mission log across devices.'}
                        </div>
                      ) : (
                        runs.map((r) => (
                          <div key={r.id} className="tactical-card">
                            <div className="card-meta">
                              <div className="card-title">
                                <span>
                                  {r.mode === 'endless'
                                    ? isAr
                                      ? `موجات (موجة ${r.stageNumber})`
                                      : `Endless Wave ${r.stageNumber}`
                                    : isAr
                                      ? `المرحلة ${r.stageNumber}`
                                      : `Stage ${r.stageNumber}`}
                                </span>
                                {r.mode === 'endless' && r.stageNumber >= 3 && (() => {
                                  const mut = mutatorForWave(r.stageNumber);
                                  return mut.id !== 'none' ? (
                                    <span
                                      className="stat-badge"
                                      style={{
                                        color: mut.colorHex,
                                        borderColor: `${mut.colorHex}55`,
                                        fontSize: 9.5,
                                      }}
                                    >
                                      {isAr ? mut.labelAr.split(' · ')[0] : mut.labelEn.split(' · ')[0]}
                                    </span>
                                  ) : null;
                                })()}
                                <span
                                  className="stat-badge"
                                  style={{ color: r.victory ? '#34d399' : '#fca5a5' }}
                                >
                                  {r.victory ? (isAr ? 'نصر' : 'WIN') : isAr ? 'هزيمة' : 'FAIL'}
                                </span>
                              </div>
                              <div className="card-sub">
                                💀 {r.kills} • +{r.goldEarned} {isAr ? 'ذهب' : 'Gold'}
                              </div>
                            </div>
                            <div className="stage-stars" style={{ gap: 1.5 }}>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star
                                  key={n}
                                  size={10}
                                  fill={r.starsEarned >= n ? '#fbbf24' : 'transparent'}
                                  color={r.starsEarned >= n ? '#fbbf24' : '#64748b'}
                                />
                              ))}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bottom 5-Tab Bar with Live Red Notification Dots */}
          <nav className="bottom-nav interactive">
            <button className={`nav-item ${tab === 'play' ? 'active' : ''}`} onClick={() => setTab('play')}>
              <Swords size={18} />
              <span>{isAr ? 'المراحل' : 'Play'}</span>
            </button>
            <button className={`nav-item ${tab === 'heroes' ? 'active' : ''}`} onClick={() => setTab('heroes')}>
              {canActHeroes && <span className="notif-dot" />}
              <Shield size={18} />
              <span>{isAr ? 'الأبطال' : 'Heroes'}</span>
            </button>
            <button className={`nav-item ${tab === 'armory' ? 'active' : ''}`} onClick={() => setTab('armory')}>
              {canActArmory && <span className="notif-dot" />}
              <Crosshair size={18} />
              <span>{isAr ? 'الأسلحة' : 'Armory'}</span>
            </button>
            <button className={`nav-item ${tab === 'pass' ? 'active' : ''}`} onClick={() => setTab('pass')}>
              {claimablePassCount > 0 && <span className="notif-count">{claimablePassCount}</span>}
              <Award size={18} />
              <span>{isAr ? 'التذكرة' : 'Pass'}</span>
            </button>
            <button className={`nav-item ${tab === 'missions' ? 'active' : ''}`} onClick={() => setTab('missions')}>
              {claimableMissionsCount > 0 && <span className="notif-count">{claimableMissionsCount}</span>}
              <Target size={18} />
              <span>{isAr ? 'المهام' : 'Missions'}</span>
            </button>
          </nav>
        </div>
      )}

      {/* COMBAT HUD OVERLAY */}
      {inCombat && hud && (
        <div className="overlay-layer">
          <div className="combat-top">
            {/* The stage's progress is a hairline on the screen's own edge: always there, never in the way. */}
            <div className="stage-line" aria-hidden="true">
              <div style={{ transform: `scaleX(${hud.progress})` }} />
            </div>

            {/* One row, no boxes. Anything that is not health, squad or kills has to earn a moment in the
                single message line below, so the road stays in view. */}
            <div className="hud-row">
              <div className="hud-vitals">
                <div className="bar-wrap hud-hp">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%`,
                      background: hud.hp / hud.maxHp > 0.35 ? '#2fb27c' : '#dc2626',
                    }}
                  />
                  <div className="bar-label">{hud.hp}</div>
                </div>
                <div
                  className="hud-squad"
                  role="img"
                  aria-label={isAr ? `الفريق ${hud.squadCount} من 5` : `Squad ${hud.squadCount} of 5`}
                >
                  {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= hud.squadCount ? 'on' : ''} />)}
                </div>
              </div>

              {hud.runMode === 'endless' && hud.runClock && (
                <div className="hud-clock" title={isAr ? 'ساعة الجولة والبوس الجاي' : 'Run clock and next boss'}>
                  <b>{hud.runClock}</b>
                  <span>
                    {hud.nextBossKind === 'main'
                      ? `${isAr ? 'بوس' : 'BOSS'} ${hud.nextBossMark} ${hud.nextBossInSec}s`
                      : `${isAr ? 'ميني' : 'MINI'} ${hud.nextBossInSec}s`}
                  </span>
                </div>
              )}

              <div className="hud-tally">
                {hud.combo >= 3 && <span className="hud-combo">×{hud.combo}</span>}
                <span title={isAr ? 'قتل' : 'Kills'}>
                  <Skull size={13} aria-hidden="true" /> {hud.kills}
                </span>
                {hud.objectiveEnabled && (
                  <span className={hud.objectiveComplete ? 'is-done' : ''} title={isAr ? hud.objectiveTitleAr : hud.objectiveTitleEn}>
                    <Target size={13} aria-hidden="true" />{' '}
                    {hud.objectiveComplete ? '✓' : `${Math.floor(hud.objectiveProgress)}/${hud.objectiveTarget}`}
                  </span>
                )}
              </div>

              <button
                className="hud-pause interactive"
                aria-label={isAr ? 'إيقاف مؤقت' : 'Pause'}
                onClick={() => {
                  const next = !paused;
                  setPaused(next);
                  engineRef.current?.setPaused(next);
                }}
              >
                <Pause size={16} />
              </button>
            </div>

            {/* The message line: a road event first, then a new enemy's tip, then the stage's goal while the run opens. */}
            {hud.event ? (
              <div className={`hud-msg event-strip is-${hud.event.state}`} role="status">
                <div className="event-row">
                  <span className="event-title">{isAr ? hud.event.titleAr : hud.event.titleEn}</span>
                  <span className="event-count">
                    {hud.event.state === 'active'
                      ? `${hud.event.value}/${hud.event.target}`
                      : hud.event.state === 'won'
                        ? isAr
                          ? `✓ ${hud.event.rewardAr} · +${hud.event.gold} ذهب`
                          : `✓ ${hud.event.rewardEn} · +${hud.event.gold}g`
                        : isAr ? 'فاتتك' : 'Missed'}
                  </span>
                </div>
                {hud.event.state === 'active' && (
                  <div className="event-time"><div style={{ transform: `scaleX(${hud.event.timeLeft})` }} /></div>
                )}
              </div>
            ) : hud.spotlightHintEn || hud.spotlightHintAr ? (
              <div className="hud-msg">{isAr ? hud.spotlightHintAr : hud.spotlightHintEn}</div>
            ) : hud.objectiveEnabled && !hud.objectiveComplete && hud.progress < 0.1 ? (
              <div className="hud-msg">
                {isAr ? hud.objectiveTitleAr : hud.objectiveTitleEn} · {isAr ? '+40 ذهب' : '+40g'}
              </div>
            ) : null}

            {/* Boss HP Bar + Phase Status */}
            {hud.bossName && hud.bossMaxHp > 0 && (
              <div className="boss-bar">
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 900,
                    color: hud.bossPhaseShielded ? '#fde68a' : '#fca5a5',
                    marginBottom: 4,
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  {/* One line whatever the boss is called: on a narrow phone the name gives way, the HP does not. */}
                  <span
                    style={{
                      flex: '1 1 0',
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      ...(hud.bossArrivalSec > 0
                        ? { color: '#fde68a', textShadow: '0 0 10px rgba(253, 224, 71, 0.95)' }
                        : null),
                    }}
                  >
                    {hud.bossName}
                  </span>
                  <span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{hud.bossHp}</span>
                  {/*
                    The phase warning lives on this line, not in a panel above it. As a panel it was
                    a block with padding and a bottom margin, so it grew the boss bar upward into the
                    road and covered the boss it was warning about: measured at the phase-change
                    frame, 73% of the boss on a 390-wide screen and 72% on a 360. A warning that hides
                    the thing it tells you to watch is worse than no warning. Here it takes the slot
                    the phase counter already occupies, so the row's height does not change.
                  */}
                  <span
                    style={{
                      color: hud.bossBanner
                        ? '#fde68a'
                        : hud.bossPhaseShielded
                          ? '#fbbf24'
                          : hud.bossEnraged
                            ? '#f87171'
                            : '#e2e8f0',
                      textShadow: hud.bossBanner ? '0 0 8px rgba(253, 224, 71, 0.95)' : undefined,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {hud.bossBanner ??
                      (hud.bossPhaseShielded
                        ? isAr
                          ? `🛡 درع الطور ${hud.bossPhase}/${hud.bossPhaseMax}`
                          : `🛡 PHASE ${hud.bossPhase}/${hud.bossPhaseMax} SHIELD`
                        : hud.bossAgeEnrage
                          ? hud.bossEnraged
                            ? isAr
                              ? '🔥 غاضب!'
                              : '🔥 ENRAGED!'
                            : `P${hud.bossPhase}/${hud.bossPhaseMax} · ⏱ ${hud.bossEnrageLeft}s`
                          : `PHASE ${hud.bossPhase}/${hud.bossPhaseMax}`)}
                  </span>
                </div>
                <div className="bar-wrap" style={{ height: 7, borderWidth: 1 }}>
                  <div
                    className="bar-fill"
                    style={{
                      width: `${(hud.bossHp / hud.bossMaxHp) * 100}%`,
                      background: hud.bossPhaseShielded
                        ? 'linear-gradient(90deg, #d97706, #fbbf24)'
                        : hud.bossEnraged
                          ? 'linear-gradient(90deg, #dc2626, #f97316)'
                          : 'linear-gradient(90deg, #991b1b, #ef4444)',
                    }}
                  />
                </div>
              </div>
            )}

            {/* Weapon Jammed + Hardcore + Active Buffs: lettering on the sky, no boxes */}
            {(hud.activeBuffs.length > 0 ||
              hud.overdriveSec > 0 ||
              hud.weaponJammedSec > 0 ||
              hud.mutatorId !== 'none' ||
              hud.hardcore) && (
              <div className="hud-effects">
                {hud.weaponJammedSec > 0 && (
                  <span className="is-bad">⚠ {isAr ? `عطل سلاح ${hud.weaponJammedSec}s` : `JAMMED ${hud.weaponJammedSec}s`}</span>
                )}
                {hud.overdriveSec > 0 && (
                  <span className="is-hot">{isAr ? 'أوفردرايف' : 'OVERDRIVE'} {hud.overdriveSec}s</span>
                )}
                {hud.hardcore && <span className="is-bad">{isAr ? 'هاردكور' : 'HARDCORE'} {HARDCORE_GOLD_MULTIPLIER}×</span>}
                {hud.mutatorId !== 'none' && (
                  <span style={{ color: hud.mutatorColorHex }}>{isAr ? hud.mutatorLabelAr : hud.mutatorLabelEn}</span>
                )}
                {hud.activeBuffs.map((b) => <span key={b} className={b.includes('-') ? 'is-bad' : 'is-good'}>{b}</span>)}
              </div>
            )}
          </div>

          {/* A teammate joining lands as their card, over the verge and not the road. */}
          {hud.recruitId && (
            <div key={hud.recruitId} className="recruit-card" role="status">
              <img src={heroCardUrl(hud.recruitId)} alt="" width={420} height={560} />
              <b>{getHeroById(hud.recruitId as HeroId)[isAr ? 'nameAr' : 'nameEn']}</b>
              <span>{isAr ? 'انضم للفرقة' : 'Joined'}</span>
            </div>
          )}

          {/*
            The bottom of the screen is one stack: the drop chip on its own row, then the controls.
            The chip used to be the third item inside `.combat-bottom`, which is `space-between` - so
            at 360 it, the left column and the skill stack were fighting over 332px while needing
            about 437, and the chip lost by sitting on top of the grenade button. Its own row cannot
            collide with anything. With no drop owed the chip renders nothing and the row is an
            empty box of zero height, so the controls do not move.
          */}
          <div className="combat-bottom-stack">
            <div className="perk-drop-row">
              {/* The chip opens the picker, so a firefight is never interrupted by a choice the
                  player did not ask for; it hides itself when the run ends. */}
              <PerkDrop
                ready={hud.perkReady}
                isAr={isAr}
                runEnded={Boolean(lastResult)}
                engine={engineRef.current}
                onOpen={onPerkOpen}
                onChoose={onPerkChosen}
              />
            </div>

            <div className="combat-bottom">
              {/* Bottom-left: Dodge readiness + Reload button + Ammo indicator */}
              <div className="interactive" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                <div
                  className="stat-badge"
                  style={{
                    background: hud.dodgeReadiness >= 1 ? 'rgba(6, 182, 212, 0.28)' : 'rgba(15, 23, 42, 0.72)',
                    border: hud.dodgeReadiness >= 1 ? '1px solid rgba(103, 232, 249, 0.6)' : '1px solid rgba(148, 163, 184, 0.22)',
                    color: hud.dodgeReadiness >= 1 ? '#a5f3fc' : '#94a3b8',
                    fontSize: 10.5,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <span>⚡ {hud.dodgeReadiness >= 1 ? (isAr ? 'مراوغة جاهزة' : 'DODGE READY') : (isAr ? 'مراوغة' : 'DODGE')}</span>
                  <span style={{ width: 28, height: 4, borderRadius: 2, background: 'rgba(15,23,42,0.8)', overflow: 'hidden', display: 'inline-block' }}>
                    <span
                      style={{
                        display: 'block',
                        height: '100%',
                        width: `${Math.round(hud.dodgeReadiness * 100)}%`,
                        background: hud.dodgeReadiness >= 1 ? '#22d3ee' : '#64748b',
                      }}
                    />
                  </span>
                </div>
                <button
                  className="skill-btn"
                  disabled={hud.ammoReloading || hud.ammoInMagazine >= hud.ammoMagazineSize}
                  onClick={() => engineRef.current?.reloadWeapon()}
                  style={{
                    width: 56,
                    height: 56,
                    opacity: hud.ammoReloading || hud.ammoInMagazine >= hud.ammoMagazineSize ? 0.45 : 1,
                  }}
                >
                  <span style={{ fontSize: 18, lineHeight: 1 }}>⟳</span>
                  <span>{isAr ? 'تلقيم' : 'RELOAD'}</span>
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    className="stat-badge"
                    style={{
                      background: hud.ammoReloading
                        ? 'rgba(220,38,38,0.75)'
                        : hud.ammoInMagazine / Math.max(1, hud.ammoMagazineSize) <= 0.25
                          ? 'rgba(217,119,6,0.75)'
                          : 'rgba(15,23,42,0.72)',
                      color: '#f8fafc',
                      fontWeight: 700,
                    }}
                  >
                    {hud.ammoReloading
                      ? isAr
                        ? `تلقيم ${hud.ammoReloadSecLeft}s`
                        : `RELOADING ${hud.ammoReloadSecLeft}s`
                      : isAr
                        ? `ذخيرة ${hud.ammoInMagazine}/${hud.ammoMagazineSize}`
                        : `${hud.ammoInMagazine}/${hud.ammoMagazineSize}`}
                  </span>
                  <div
                    style={{
                      width: 48,
                      height: 6,
                      borderRadius: 3,
                      background: 'rgba(15,23,42,0.7)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.round((hud.ammoInMagazine / Math.max(1, hud.ammoMagazineSize)) * 100)}%`,
                        height: '100%',
                        background: hud.ammoReloading ? '#ef4444' : '#a3e635',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* One-time dismissible hint for bottom-edge double-tap dodge */}
              {showDodgeHint && (
                <button
                  type="button"
                  className="drag-hint interactive"
                  onClick={dismissDodgeHint}
                  style={{ cursor: 'pointer', fontSize: 11 }}
                >
                  {isAr ? '⚡ دبل-تاب أسفل يمين أو شمال للمراوغة' : '⚡ Double-tap bottom left/right edge to Dodge'}
                </button>
              )}

              {/* Bottom-right: Grenade & Ultimate arranged horizontally for the right thumb */}
              <div className="skill-stack interactive" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                <button
                  className="skill-btn"
                  disabled={hud.grenades <= 0}
                  onClick={() => engineRef.current?.throwGrenade()}
                  style={{ width: 58, height: 58, opacity: hud.grenades > 0 ? 1 : 0.4 }}
                >
                  <Bomb size={20} color="#fb923c" />
                  <span>×{hud.grenades}</span>
                </button>

                <button
                  className={`skill-btn ${hud.ultimateCharge >= 100 ? 'ready' : ''}`}
                  disabled={hud.ultimateCharge < 100}
                  title={isAr ? currentHero.ultimateAr : currentHero.ultimateEn}
                  onClick={() => engineRef.current?.triggerUltimate()}
                >
                  <Zap size={22} color={hud.ultimateCharge >= 100 ? '#fff' : '#fbbf24'} />
                  <span style={{ fontSize: 10, lineHeight: 1.05, textAlign: 'center' }}>
                    {hud.ultimateCharge >= 100
                      ? isAr
                        ? currentHero.ultimateAr
                        : currentHero.ultimateEn
                      : `${hud.ultimateCharge}%`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {inCombat && paused && !lastResult && !showSettings && (
        <div className="modal-backdrop">
          <div className="modal-box">
            <h2 style={{ margin: '0 0 14px' }}>{isAr ? 'إيقاف مؤقت' : 'PAUSED'}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* One entry point to the same panel the lobby's gear opens: sound, language and
                  graphics in one place, instead of the graphics row living alone here. */}
              <button className="btn-secondary" onClick={() => setShowSettings(true)}>
                {isAr ? 'الإعدادات' : 'Settings'}
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  setPaused(false);
                  engineRef.current?.setPaused(false);
                }}
              >
                {isAr ? 'استكمال المعركة' : 'Resume'}
              </button>
              <button className="btn-secondary" onClick={exitToLobby}>
                {isAr ? 'العودة للقائمة الرئيسية' : 'Return to Base'}
              </button>
            </div>
          </div>
        </div>
      )}

      <SettingsModal
        open={showSettings}
        lang={lang}
        audio={audioPrefs}
        graphicsTier={graphicsTier}
        onClose={() => setShowSettings(false)}
        onToggleAudio={handleToggleAudio}
        onLanguage={(next) => setLang(next)}
        onGraphicsTier={handleGraphicsTier}
      />

      {showChallenge && !inCombat && (
        <DailyChallengeModal
          challenge={challenge}
          record={dailyRecord}
          isAr={isAr}
          onStart={() => {
            setShowChallenge(false);
            void startMission('endless', 1, challenge.date);
          }}
          onClose={() => setShowChallenge(false)}
        />
      )}

      {/* VICTORY / DEFEAT MODAL WITH SMART UPGRADE COACH */}
      {lastResult && (() => {
        const wLvl = profile.weaponLevels[currentWeapon.id] || 1;
        const wCost = getUpgradeCost(180, wLvl);
        const canUpgWeapon = wLvl < MAX_EQUIPMENT_LEVEL && profile.gold >= wCost;

        const hLvl = profile.heroLevels[currentHero.id] || 1;
        const hCost = getUpgradeCost(220, hLvl);
        const canUpgHero = hLvl < MAX_EQUIPMENT_LEVEL && profile.gold >= hCost;

        const nextClaimableMission = missionRows.find((r) => r.canClaim);
        const missingGoldForWeapon = Math.max(0, wCost - profile.gold);

        return (
          <div className="modal-backdrop">
            <div className="modal-box">
              <h2
                style={{
                  margin: '0 0 8px',
                  fontSize: 26,
                  color: lastResult.victory ? '#fde047' : '#fb7185',
                }}
              >
                {lastResult.victory
                  ? isAr
                    ? 'انتصار ساحق!'
                    : 'MISSION CLEARED!'
                  : isAr
                    ? 'سقطت الفرقة!'
                    : 'SQUAD OVERRUN'}
              </h2>

              {lastResult.mode === 'campaign' && lastResult.victory && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 8 }}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        size={24}
                        fill={lastResult.starsEarned >= n ? '#fbbf24' : 'transparent'}
                        color={lastResult.starsEarned >= n ? '#fbbf24' : '#64748b'}
                      />
                    ))}
                  </div>
                  {lastResult.starsCapped && (
                    <div className="stat-badge" style={{ marginBottom: 10 }}>
                      {isAr
                        ? 'لعبتها بمساعدة كاملة، فالنجوم وقفت عند 3. العبها تاني عشان تاخد الباقي'
                        : 'Cleared with full help, so stars stop at 3. Play it again for the rest'}
                    </div>
                  )}
                  {lastResult.starsEarned < REQUIRED_UNLOCK_STARS &&
                    lastResult.stageNumber < 15 &&
                    lastResult.stageNumber >= profile.highestStage && (
                      <div
                        className="stat-badge"
                        style={{
                          color: '#fde68a',
                          background: 'rgba(217, 119, 6, 0.24)',
                          border: '1px solid rgba(251, 191, 36, 0.5)',
                          marginBottom: 10,
                          fontSize: 11.5,
                        }}
                      >
                        {isAr
                          ? `🔒 تحتاج ${REQUIRED_UNLOCK_STARS}/${MAX_STAGE_STARS} نجوم على الأقل لفتح المرحلة التالية (حققت ${lastResult.starsEarned}/${MAX_STAGE_STARS})`
                          : `🔒 Earn ${REQUIRED_UNLOCK_STARS}/${MAX_STAGE_STARS} stars (68%+ kills & 30%+ HP) to unlock Stage ${lastResult.stageNumber + 1}`}
                      </div>
                    )}
                </>
              )}

              {lastResult.objectiveCompleted && (
                <div
                  className="stat-badge"
                  style={{
                    color: lastResult.victory ? '#6ee7b7' : '#fbbf24',
                    border: '1px solid rgba(52, 211, 153, 0.45)',
                    marginBottom: 10,
                  }}
                >
                  {isAr
                    ? (lastResult.victory ? '🎯 أنجزت الهدف الجانبي · +40 ذهب' : '🎯 أنجزت الهدف · أكمل المرحلة لتحصل على المكافأة')
                    : (lastResult.victory ? '🎯 SIDE OBJECTIVE COMPLETE · +40 GOLD' : '🎯 OBJECTIVE COMPLETE · CLEAR THE STAGE FOR BONUS')}
                </div>
              )}

              <div className="stat-row" style={{ justifyContent: 'center', marginBottom: 14 }}>
                <span className="stat-badge">
                  💀 {lastResult.kills}/{Math.max(lastResult.kills, lastResult.enemiesSpawned)} ({lastResult.killRatePct}%)
                </span>
                <span className="stat-badge" style={{ color: '#86efac' }}>
                  ❤ {lastResult.remainingHpPct}%
                </span>
                {!lastResult.victory && (
                  <span className="stat-badge" style={{ color: '#fda4af' }}>
                    📍 {lastResult.progressPct}%
                  </span>
                )}
                {lastResult.maxCombo >= 3 && (
                  <span className="stat-badge" style={{ color: '#fb923c' }}>
                    🔥 {lastResult.maxCombo}× Max
                  </span>
                )}
                <span className="stat-badge" style={{ color: '#fde047' }}>
                  +{lastResult.goldEarned}{' '}
                  {isAr
                    ? lastResult.victory ? 'ذهب' : 'ذهب (60% محفوظ)'
                    : lastResult.victory ? 'Gold' : 'Gold (60% Kept)'}
                </span>
                <span className="stat-badge" style={{ color: '#7dd3fc' }}>
                  +{lastResult.bpXpEarned} XP
                </span>
              </div>

              {runMetaRef.current.daily && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 15, fontWeight: 900, marginBottom: 8 }}>
                    {isAr
                      ? `تحدي النهارده: الموجة ${lastResult.waveReached}`
                      : `Today's challenge: wave ${lastResult.waveReached}`}
                    {dailyPaidNow > 0 && (
                      <span style={{ color: '#fde047' }}>{isAr ? ` · +${dailyPaidNow} ذهب` : ` · +${dailyPaidNow} gold`}</span>
                    )}
                  </div>
                  <ShareDailyButton
                    challenge={dailyChallenge(runMetaRef.current.daily)}
                    wave={lastResult.waveReached}
                    isAr={isAr}
                  />
                </div>
              )}

              {/* SMART DEFEAT COACH: Recommends instant upgrade or mission claim! */}
              {!lastResult.victory && (
                <div className="coach-card">
                  <div className="coach-head">
                    <TrendingUp size={15} color="#fde047" />
                    <span>{isAr ? 'نصيحة للفوز في المحاولة الجاية' : 'POWER UP TO WIN NEXT RUN'}</span>
                  </div>

                  {nextClaimableMission ? (
                    <>
                      <div className="coach-body">
                        {isAr
                          ? `مهمة "${nextClaimableMission.mission.titleAr}" خلصت! استلم +${nextClaimableMission.mission.rewardGold} ذهب عشان ترقّي أسلحتك.`
                          : `Mission "${nextClaimableMission.mission.titleEn}" complete! Claim +${nextClaimableMission.mission.rewardGold} Gold to upgrade.`}
                      </div>
                      <button
                        className="mini-btn claim"
                        style={{ width: '100%', padding: '9px 12px', fontSize: 13 }}
                        onClick={() => {
                          exitToLobby();
                          setTab('missions');
                          setMissionsSubTab('missions');
                        }}
                      >
                        🎁 {isAr ? 'استلم مكافأة المهمة' : 'Claim Mission Reward'}
                      </button>
                    </>
                  ) : canUpgWeapon ? (
                    <>
                      <div className="coach-body">
                        {isAr
                          ? `معاك ${profile.gold} ذهب — رقّي ${currentWeapon.nameAr} لـ Lv.${wLvl + 1} (+18% ضرر) فوراً!`
                          : `You have ${profile.gold} Gold — upgrade ${currentWeapon.nameEn} to Lv.${wLvl + 1} (+18% DMG) right now!`}
                      </div>
                      <button
                        className="mini-btn claim"
                        style={{ width: '100%', padding: '9px 12px', fontSize: 13 }}
                        disabled={saving}
                        onClick={() => handleUnlockOrUpgradeWeapon(currentWeapon.id)}
                      >
                        ⚡ {isAr ? `ترقية السلاح الآن (${wCost} ذهب)` : `Upgrade ${currentWeapon.nameEn} (${wCost} Gold)`}
                      </button>
                    </>
                  ) : canUpgHero ? (
                    <>
                      <div className="coach-body">
                        {isAr
                          ? `رقّي ${currentHero.nameAr} لـ Lv.${hLvl + 1} (+12% صحة و+8% ضرر) عشان تصمد أكتر!`
                          : `Upgrade ${currentHero.nameEn} to Lv.${hLvl + 1} (+12% HP & +8% DMG) to survive longer!`}
                      </div>
                      <button
                        className="mini-btn claim"
                        style={{ width: '100%', padding: '9px 12px', fontSize: 13 }}
                        disabled={saving}
                        onClick={() => handleUnlockOrUpgradeHero(currentHero.id)}
                      >
                        🛡️ {isAr ? `ترقية البطل الآن (${hCost} ذهب)` : `Upgrade ${currentHero.nameEn} (${hCost} Gold)`}
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="coach-body">
                        {isAr
                          ? `ناقصك ${missingGoldForWeapon} ذهب بس لترقية سلاحك — العب جولة موجات (Endless) أو عيد المرحلة لتجميع ذهب سريع!`
                          : `Only ${missingGoldForWeapon} Gold away from upgrading your weapon — play Endless or check Missions for fast Gold!`}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="mini-btn gold"
                          style={{ flex: 1, padding: '8px 10px' }}
                          onClick={() => {
                            exitToLobby();
                            setTab('missions');
                          }}
                        >
                          🎯 {isAr ? 'شوف المهام' : 'View Missions'}
                        </button>
                        <button
                          className="mini-btn"
                          style={{ flex: 1, padding: '8px 10px' }}
                          onClick={() => startMission('endless', 1)}
                        >
                          🔥 {isAr ? 'جمع ذهب (موجات)' : 'Farm Endless'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {!user && (
                <button
                  className="btn-secondary"
                  style={{ width: '100%', marginBottom: 10 }}
                  onClick={() =>
                    persistProfile(profile, {
                      stageNumber: lastResult.stageNumber,
                      mode: lastResult.mode,
                      heroId: profile.selectedHeroId,
                      weaponId: profile.selectedWeaponId,
                      kills: lastResult.kills,
                      starsEarned: lastResult.starsEarned,
                      goldEarned: lastResult.goldEarned,
                      victory: lastResult.victory,
                    })
                  }
                >
                  <Cloud size={15} />
                  <span>{isAr ? 'احفظ تقدمك بحساب Google' : 'Save Progress with Google'}</span>
                </button>
              )}

              {lastResult.victory ? (
                <>
                  <div className="cta-row">
                    {lastResult.mode === 'campaign' && lastResult.stageNumber < Math.min(15, profile.highestStage) ? (
                      <>
                        <button
                          className="btn-primary"
                          onClick={() => {
                            sound.playUiClick();
                            const nextStage = lastResult.stageNumber + 1;
                            setSelectedStage(nextStage);
                            startMission('campaign', nextStage);
                          }}
                        >
                          {isAr ? `المرحلة ${lastResult.stageNumber + 1}` : `Next Stage ${lastResult.stageNumber + 1}`}
                        </button>
                        <button
                          className="btn-secondary"
                          onClick={() => {
                            sound.playUiClick();
                            startMission('campaign', lastResult.stageNumber);
                          }}
                        >
                          {isAr ? 'إعادة' : 'Retry'}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="btn-primary"
                          onClick={() => {
                            sound.playUiClick();
                            startMission(lastResult.mode, lastResult.stageNumber, runMetaRef.current.daily);
                          }}
                        >
                          {isAr ? 'إعادة المحاولة' : 'Play Again'}
                        </button>
                        <button
                          className="btn-secondary"
                          onClick={() => {
                            sound.playUiClick();
                            exitToLobby();
                          }}
                        >
                          {isAr ? 'القاعدة' : 'Base'}
                        </button>
                      </>
                    )}
                  </div>
                  {lastResult.mode === 'campaign' && lastResult.stageNumber < Math.min(15, profile.highestStage) && (
                    <button
                      className="btn-secondary"
                      style={{ width: '100%', marginTop: 8, opacity: 0.85 }}
                      onClick={() => {
                        sound.playUiClick();
                        exitToLobby();
                      }}
                    >
                      {isAr ? 'القاعدة' : 'Base'}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div className="cta-row">
                    <button
                      className="btn-primary"
                      onClick={() => startMission(lastResult.mode, lastResult.stageNumber, runMetaRef.current.daily)}
                    >
                      {isAr ? '⚡ إعادة فورية' : '⚡ Instant Retry'}
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => {
                        sound.playUiClick();
                        exitToLobby();
                        setTab(canUpgWeapon ? 'armory' : 'heroes');
                      }}
                    >
                      {isAr ? '🛡️ ترقية الفريق' : '🛡️ Upgrade Squad'}
                    </button>
                  </div>
                  {lastResult.mode === 'campaign' && lastResult.stageNumber < Math.min(15, profile.highestStage) ? (
                    <div className="cta-row" style={{ marginTop: 8 }}>
                      <button
                        className="btn-secondary"
                        onClick={() => {
                          sound.playUiClick();
                          const nextStage = lastResult.stageNumber + 1;
                          setSelectedStage(nextStage);
                          startMission('campaign', nextStage);
                        }}
                      >
                        {isAr ? `المرحلة ${lastResult.stageNumber + 1}` : `Next Stage ${lastResult.stageNumber + 1}`}
                      </button>
                      <button
                        className="btn-secondary"
                        style={{ opacity: 0.85 }}
                        onClick={() => {
                          sound.playUiClick();
                          exitToLobby();
                        }}
                      >
                        {isAr ? 'العودة للقاعدة' : 'Back to Base'}
                      </button>
                    </div>
                  ) : (
                    <button
                      className="btn-secondary"
                      style={{ width: '100%', marginTop: 8, opacity: 0.85 }}
                      onClick={() => {
                        sound.playUiClick();
                        exitToLobby();
                      }}
                    >
                      {isAr ? 'العودة للقاعدة' : 'Back to Base'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })()}

      {heroPageId && (() => {
        const hp = getHeroById(heroPageId);
        const hpLevel = profile.heroLevels[hp.id] || 1;
        const hpUnlocked = profile.unlockedHeroes.includes(hp.id);
        return (
          <HeroPage
            hero={hp}
            level={hpLevel}
            unlocked={hpUnlocked}
            equipped={profile.selectedHeroId === hp.id}
            isAr={isAr}
            passive={heroPassive(hp.id)}
            weaponName={isAr ? currentWeapon.nameAr : currentWeapon.nameEn}
            cardUrl={heroCardUrl(hp.id)}
            upgradeCost={hpUnlocked ? getUpgradeCost(220, hpLevel) : hp.unlockCost}
            gold={profile.gold}
            saving={saving}
            maxLevel={hpLevel >= MAX_EQUIPMENT_LEVEL}
            onEquip={() => {
              handleEquipHero(hp.id);
              setHeroPageId(null);
            }}
            onUpgrade={() => handleUnlockOrUpgradeHero(hp.id)}
            onClose={() => setHeroPageId(null)}
          />
        );
      })()}

      {showDaily && (
        <DailyStreakModal
          streak={effectiveDailyStreak}
          canClaim={canClaimDailyStreak}
          saving={saving}
          isAr={isAr}
          onClaim={handleClaimDailyStreak}
          onClose={() => setShowDaily(false)}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal
          currentUid={user?.uid}
          me={profile}
          onOpenAuth={onOpenAuth}
          isAr={isAr}
          onClose={() => setShowLeaderboard(false)}
        />
      )}

      {showWorldMap && !inCombat && (() => {
        const campaignProgress = deriveCampaignMapProgress(
          profile.highestStage,
          profile.stageStars,
          selectedStage
        );
        return (
          <div className="modal-backdrop interactive" onClick={() => setShowWorldMap(false)}>
            <div className="modal-box map-screen" onClick={(e) => e.stopPropagation()}>
              <div className="map-screen-head">
                <div>
                  <div className="map-screen-title">
                    <Globe size={14} />
                    <span>{isAr ? 'خريطة أفريقيا — المراحل 1–15' : 'Africa Liberation Map — Stages 1–15'}</span>
                  </div>
                  <div className="map-screen-sub">
                    {isAr
                      ? `مدن محررة: ${campaignProgress.liberatedCount}/${campaignProgress.totalCities}`
                      : `Cities Liberated: ${campaignProgress.liberatedCount}/${campaignProgress.totalCities}`}
                  </div>
                </div>
                <button
                  type="button"
                  className="map-screen-close"
                  onClick={() => setShowWorldMap(false)}
                  aria-label={isAr ? 'إغلاق الخريطة' : 'Close map'}
                >
                  ✕
                </button>
              </div>

              <WorldMap
                cityStatuses={campaignProgress.cityStatuses}
                cityStars={campaignProgress.cityStars}
                highestStage={profile.highestStage}
                selectedCityId={mapPreviewCityId ?? campaignProgress.selectedCityId}
                isAr={isAr}
                onSelectCity={(city) => {
                  sound.playUiClick();
                  setMapPreviewCityId(city.id);
                  if (canLaunchStage(city.stageNumber, profile.highestStage)) {
                    setSelectedStage(city.stageNumber);
                  }
                }}
                onLaunchCity={(city) => {
                  sound.playUiClick();
                  setSelectedStage(city.stageNumber);
                  setShowWorldMap(false);
                  startMission('campaign', city.stageNumber);
                }}
              />

            </div>
          </div>
        );
      })()}

      {showFieldGuide && !inCombat && (() => {
        const cards = bestiaryCards(profile.discoveredZombies);
        const progress = bestiaryProgress(profile.discoveredZombies);
        const bar = (value: number, tint: string) => (
          <span className="guide-bar">
            {[1, 2, 3, 4, 5].map((step) => (
              <span
                key={step}
                className={`guide-bar-seg ${step <= value ? 'on' : ''}`}
                style={step <= value ? { background: tint } : undefined}
              />
            ))}
          </span>
        );
        return (
          <div className="modal-backdrop interactive" onClick={() => setShowFieldGuide(false)}>
            <div
              className="modal-box"
              style={{ maxWidth: 440, textAlign: 'start', maxHeight: '90vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 900, color: '#f8fafc' }}>
                    {isAr ? '🧬 دليل الإصابات' : '🧬 Infected Field Guide'}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, marginTop: 2 }}>
                    {isAr
                      ? `اتقابلوا: ${progress.found}/${progress.total} · ${progress.percent}%`
                      : `Faced: ${progress.found}/${progress.total} · ${progress.percent}%`}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#fde68a',
                    background: 'rgba(251, 191, 36, 0.14)',
                    border: '1px solid rgba(251, 191, 36, 0.35)',
                    borderRadius: 999,
                    padding: '4px 9px',
                  }}
                >
                  +25g {isAr ? 'لكل جديد' : 'per new'}
                </span>
              </div>

              <div className="guide-grid">
                {cards.map(({ entry, discovered, hint }) => (
                  <div key={entry.id} className={`guide-card ${discovered ? '' : 'locked'}`}>
                    <div className="guide-card-head">
                      <span className="guide-card-name">
                        {discovered ? (isAr ? entry.nameAr : entry.nameEn) : isAr ? '؟؟؟' : '???'}
                      </span>
                      {!discovered && <span className="guide-card-lock">🔒</span>}
                    </div>

                    {discovered ? (
                      <>
                        <div className="guide-card-ratings">
                          <span className="guide-rating">
                            {isAr ? 'درع' : 'Armor'}
                            {bar(entry.armor, '#38bdf8')}
                          </span>
                          <span className="guide-rating">
                            {isAr ? 'سرعة' : 'Speed'}
                            {bar(entry.speed, '#f472b6')}
                          </span>
                        </div>
                        <ul className="guide-card-skills">
                          {(isAr ? entry.skillsAr : entry.skillsEn).map((skill) => (
                            <li key={skill}>{skill}</li>
                          ))}
                        </ul>
                        <div className="guide-card-counter">
                          {isAr ? entry.counterAr : entry.counterEn}
                        </div>
                      </>
                    ) : (
                      <div className="guide-card-hint">{isAr ? hint.ar : hint.en}</div>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="button"
                className="btn-secondary"
                style={{ width: '100%', marginTop: 10 }}
                onClick={() => setShowFieldGuide(false)}
              >
                {isAr ? 'إغلاق الدليل' : 'Close Guide'}
              </button>
            </div>
          </div>
        );
      })()}

      {showAdminQa && isAdmin && !inCombat && (
        <div className="modal-backdrop interactive" onClick={() => setShowAdminQa(false)}>
          <div className="modal-box" style={{ maxWidth: 400, textAlign: 'start' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 900, color: '#fde047' }}>
                  {isAr ? '⚡ صندوق اختبار الأدمن (QA Sandbox)' : '⚡ Admin QA Sandbox'}
                </div>
                <div style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, marginTop: 2 }}>
                  {isAr
                    ? 'متاح حصرياً لحساب المالك فقط لتجربة أي مرحلة أو بطل أو إعادة الحساب من الصفر.'
                    : 'Exclusive to verified owner account for instant progression testing & reset.'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
              <button
                type="button"
                className="btn-primary"
                disabled={adminQaBusy}
                onClick={handleAdminAddGold}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {isAr ? '💰 إضافة +50,000 ذهب للاختبار' : '💰 Grant +50,000 QA Gold'}
              </button>

              <button
                type="button"
                className="btn-secondary"
                disabled={adminQaBusy}
                onClick={handleAdminUnlockAll}
                style={{ width: '100%', justifyContent: 'center', borderColor: '#38bdf8', color: '#e0f2fe' }}
              >
                {isAr ? '🔓 فتح كل المراحل (1–15) والأبطال والأسلحة' : '🔓 Unlock Stages 1–15, All Heroes & Weapons'}
              </button>

              <button
                type="button"
                className="btn-secondary"
                disabled={adminQaBusy}
                onClick={handleAdminResetFresh}
                style={{ width: '100%', justifyContent: 'center', borderColor: '#f87171', color: '#fecaca' }}
              >
                {isAr ? '🔄 إعادة الحساب للبداية (مرحلة 1 من الصفر)' : '🔄 Reset Account to Stage 1 Fresh Start'}
              </button>
            </div>

            {adminQaNotice && (
              <div
                style={{
                  marginTop: 10,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid rgba(250, 204, 21, 0.35)',
                  color: '#fef08a',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {adminQaNotice}
              </div>
            )}

            <button
              type="button"
              className="btn-secondary"
              style={{ width: '100%', marginTop: 12 }}
              onClick={() => setShowAdminQa(false)}
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
