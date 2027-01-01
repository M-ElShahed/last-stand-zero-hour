import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PerkDrop } from '../last-stand/PerkDrop';
import {
  Activity,
  ArrowLeft,
  Award,
  Bug,
  Castle,
  Cloud,
  Crosshair,
  Crown,
  Flame,
  Globe,
  Pause,
  Play,
  Shield,
  Skull,
  Sparkles,
  Star,
  Swords,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { LeaderboardModal } from '../../components/LeaderboardModal';
import {
  auth,
  formatSyncError,
  recordRunHistory,
  reportCrash,
  saveCrownfallProfile,
  sendPresencePing,
  subscribeToCrownfallProfile,
  syncCrownfallLeaderboard,
  type CfHeroId,
  type CfWeaponId,
  type CrownfallProfileDoc,
} from '../../firebase';
import {
  getTodayDateKey,
  type DailyMissionDef,
} from '../../shared/data/platformData';
import { sound } from '../../game/sound';
import { addBreadcrumb } from '../../telemetry';
import type { GameShellProps } from '../../platform/types';
import { AssetDownloadOverlay, SceneLoadingBadge, useAssetPreload } from '../../shared/ui';
import { crownfallModels } from './crownfallModels';
import { loadCachedProfile, saveCachedAccountProfile } from '../../platform/profileCache';
import {
  CF_DAILY_MISSIONS,
  CF_HEROES,
  CF_KINGDOMS,
  CF_MISSIONS,
  CF_PASS_TIERS,
  CF_STAGES,
  CF_WEAPONS,
  getCfEffectiveHeroDmgMult,
  getCfEffectiveHeroHp,
  getCfEffectiveWeaponDmg,
  getCfHeroById,
  getCfUpgradeCost,
  getCfWeaponById,
  type CfMissionDef,
} from './data';
import { towerHitsAir, type CfRangedTowerKind } from './CrownfallTactics';
import {
  CrownfallEngine,
  type CrownfallFloatEvent,
  type CrownfallHudSnapshot,
  type CrownfallJoystickState,
  type CrownfallRunResult,
  type CfBuildKind,
} from './CrownfallEngine';
import './crownfall.css';

type Tab = 'play' | 'heroes' | 'armory' | 'pass' | 'missions';
const CF_GUEST_KEY = 'adgames_crownfall_guest_v1';

const CF_TOWER_INFO: Record<CfBuildKind, { icon: string; en: string; ar: string }> = {
  tower: { icon: '🏹', en: 'Archer', ar: 'رامي' },
  ballista: { icon: '🎯', en: 'Ballista', ar: 'منجنيق' },
  mage: { icon: '🔮', en: 'Mage', ar: 'ساحر' },
  cannon: { icon: '💣', en: 'Cannon', ar: 'مدفع' },
  frost: { icon: '❄️', en: 'Frost', ar: 'جليد' },
  watch: { icon: '⚡', en: 'Watch', ar: 'برق' },
};

export function createInitialCrownfallProfile(uid = '', displayName = 'King'): CrownfallProfileDoc {
  return {
    ownerId: uid,
    displayName,
    gold: 100,
    highestStage: 1,
    totalStars: 0,
    totalKills: 0,
    endlessBestWave: 0,
    selectedHeroId: 'arthur',
    selectedWeaponId: 'bow_royal',
    unlockedHeroes: ['arthur'],
    unlockedWeapons: ['bow_royal'],
    heroLevels: { arthur: 1, lyra: 1, magnus: 1, selene: 1 },
    weaponLevels: { bow_royal: 1, xbow_rapid: 1, warbow_tri: 1, ballista_dragon: 1 },
    stageStars: {},
    battlePassXp: 0,
    battlePassClaimedTier: 0,
    claimedMissions: [],
    bestTowersBuilt: 0,
    updatedAt: new Date().toISOString(),
  };
}

export default function CrownfallGame({
  user,
  lang,
  setLang,
  onExitToHub,
  onOpenAuth,
  onOpenAdmin,
  onOpenBugReport,
  onPlatformRunComplete,
  isAdmin,
}: GameShellProps) {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState<Tab>('play');
  const [selectedChapter, setSelectedChapter] = useState(1);
  const [selectedStage, setSelectedStage] = useState(1);
  const [hardcoreMode, setHardcoreMode] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const [previewHeroId, setPreviewHeroId] = useState<CfHeroId | null>(null);
  const [previewWeaponId, setPreviewWeaponId] = useState<CfWeaponId | null>(null);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [profile, setProfile] = useState<CrownfallProfileDoc>(() =>
    loadCachedProfile('crownfall', user?.uid, CF_GUEST_KEY, createInitialCrownfallProfile)
  );

  const [inCombat, setInCombat] = useState(false);
  const [modelsReady, setModelsReady] = useState<boolean>(() => crownfallModels.ready);
  const { cacheReady, assetProgress } = useAssetPreload({ kind: 'lazy', prefix: '/models/crownfall/' });
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<CrownfallHudSnapshot | null>(null);
  const [floats, setFloats] = useState<CrownfallFloatEvent[]>([]);
  const [lastResult, setLastResult] = useState<CrownfallRunResult | null>(null);
  const [joystick, setJoystick] = useState<CrownfallJoystickState | null>(null);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CrownfallEngine | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const runMetaRef = useRef<{ mode: 'campaign' | 'endless'; stage: number }>({ mode: 'campaign', stage: 1 });
  // The stage being played decides the tower roster shown in the HUD strip.
  const combatStage = CF_STAGES[Math.max(0, Math.min(CF_STAGES.length - 1, runMetaRef.current.stage - 1))];

  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === 'hidden') return;
      sendPresencePing(inCombat ? { gameId: 'crownfall', ...runMetaRef.current } : { gameId: 'crownfall', mode: 'lobby', stage: 0 });
    };
    ping();
    const id = window.setInterval(ping, 30000);
    return () => window.clearInterval(id);
  }, [inCombat, user]);

  // Cloud profile sync for Crownfall (separate from Last Stand!)
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToCrownfallProfile(
      user.uid,
      (remote) => {
        if (remote) {
          setProfile(remote);
          saveCachedAccountProfile('crownfall', user.uid, CF_GUEST_KEY, remote);
          setSelectedStage(Math.min(15, remote.highestStage || 1));
          try { localStorage.removeItem(CF_GUEST_KEY); } catch { /* ignore */ }
        } else {
          const seed: CrownfallProfileDoc = {
            ...profileRef.current,
            ownerId: user.uid,
            displayName: (user.displayName || 'King').slice(0, 40),
          };
          setProfile(seed);
          saveCrownfallProfile(seed)
            .then(() => {
              try { localStorage.removeItem(CF_GUEST_KEY); } catch { /* ignore */ }
              return syncCrownfallLeaderboard(seed);
            })
            .catch((e) => setSyncNotice(e instanceof Error ? e.message : String(e)));
        }
      },
      (err) => setSyncNotice(err.message)
    );
    return () => unsub();
  }, [user]);

  const savingRef = useRef<boolean>(false);
  const isArRef = useRef<boolean>(isAr);
  isArRef.current = isAr;

  const persistProfile = useCallback(async (next: CrownfallProfileDoc) => {
    if (savingRef.current) return;
    const prev = profileRef.current;
    setProfile(next);
    setSyncNotice(null);
    const activeUser = auth.currentUser;
    if (!activeUser) {
      try { localStorage.setItem(CF_GUEST_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const owned: CrownfallProfileDoc = {
        ...next,
        ownerId: activeUser.uid,
        displayName: (activeUser.displayName || next.displayName || 'King').slice(0, 40),
      };
      saveCachedAccountProfile('crownfall', activeUser.uid, CF_GUEST_KEY, owned);
      await saveCrownfallProfile(owned);
    } catch (err) {
      setProfile(prev);
      setSyncNotice(formatSyncError(err, isArRef.current));
      void reportCrash({
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : '',
        context: 'crownfall:persistProfile',
        stage: prev.highestStage,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, []);

  // Mount Three.js Crownfall Engine once
  useEffect(() => {
    if (!canvasHostRef.current) return;
    const engine = new CrownfallEngine(canvasHostRef.current, {
      onHudUpdate: (snap) => setHud(snap),
      onJoystickUpdate: (joy) => setJoystick(joy),
      onFloatingText: (evt) => {
        setFloats((prev) => [...prev.slice(-14), evt]);
        setTimeout(() => setFloats((prev) => prev.filter((item) => item.id !== evt.id)), 720);
      },
      onRunEnd: (result) => {
        setLastResult(result);
        const cur = profileRef.current;
        const todayKey = getTodayDateKey();
        const nextStars = { ...cur.stageStars };
        if (result.mode === 'campaign' && result.victory) {
          const sk = `s${result.stageNumber}`;
          nextStars[sk] = Math.max(nextStars[sk] || 0, result.starsEarned);
        }
        const totalStars = Object.values(nextStars).reduce((a, b) => a + b, 0);
        const nextHighest =
          result.mode === 'campaign' && result.victory
            ? Math.min(15, Math.max(cur.highestStage, result.stageNumber + 1))
            : cur.highestStage;

        const updated: CrownfallProfileDoc = {
          ...cur,
          gold: cur.gold + result.goldEarned,
          highestStage: nextHighest,
          totalStars,
          totalKills: cur.totalKills + result.kills,
          endlessBestWave: result.mode === 'endless' ? Math.max(cur.endlessBestWave, result.waveReached) : cur.endlessBestWave,
          stageStars: nextStars,
          battlePassXp: cur.battlePassXp + result.bpXpEarned,
          bestTowersBuilt: Math.max(cur.bestTowersBuilt || 0, result.towersBuilt),
          dailyDate: todayKey,
          dailyRuns: (cur.dailyDate === todayKey ? cur.dailyRuns || 0 : 0) + 1,
          dailyKills: (cur.dailyDate === todayKey ? cur.dailyKills || 0 : 0) + result.kills,
          dailyBossKills: (cur.dailyDate === todayKey ? cur.dailyBossKills || 0 : 0) + (result.bossKilled ? 1 : 0),
          dailyClaimedIds: cur.dailyDate === todayKey ? cur.dailyClaimedIds || [] : [],
          updatedAt: new Date().toISOString(),
        };
        setProfile(updated);
        onPlatformRunComplete('crownfall', result.victory ? 75 : 40);

        if (auth.currentUser) {
          const uid = auth.currentUser.uid;
          saveCachedAccountProfile('crownfall', uid, CF_GUEST_KEY, { ...updated, ownerId: uid });
          saveCrownfallProfile({ ...updated, ownerId: uid })
            .then(() =>
              Promise.all([
                recordRunHistory({
                  gameId: 'crownfall',
                  stageNumber: result.stageNumber,
                  mode: result.mode,
                  heroId: cur.selectedHeroId,
                  weaponId: cur.selectedWeaponId,
                  kills: result.kills,
                  starsEarned: result.starsEarned,
                  goldEarned: result.goldEarned,
                  victory: result.victory,
                }),
                syncCrownfallLeaderboard({ ...updated, ownerId: uid }),
              ])
            )
            .catch((e) => {
              setSyncNotice(formatSyncError(e, isArRef.current));
              void reportCrash({
                message: e instanceof Error ? e.message : String(e),
                stack: e instanceof Error ? e.stack : '',
                context: 'crownfall:onRunEnd',
                stage: result.stageNumber,
              });
            });
        } else {
          try { localStorage.setItem(CF_GUEST_KEY, JSON.stringify(updated)); } catch { /* ignore */ }
        }
      },
    });
    engineRef.current = engine;
    engine.showLobbyHero(
      getCfHeroById(profileRef.current.selectedHeroId),
      getCfWeaponById(profileRef.current.selectedWeaponId)
    );
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [onPlatformRunComplete]);

  const currentHero = useMemo(() => getCfHeroById(profile.selectedHeroId), [profile.selectedHeroId]);
  const currentWeapon = useMemo(() => getCfWeaponById(profile.selectedWeaponId), [profile.selectedWeaponId]);
  const showcasedHero = useMemo(
    () => getCfHeroById(tab === 'heroes' && previewHeroId ? previewHeroId : profile.selectedHeroId),
    [tab, previewHeroId, profile.selectedHeroId]
  );
  const showcasedWeapon = useMemo(
    () => getCfWeaponById(tab === 'armory' && previewWeaponId ? previewWeaponId : profile.selectedWeaponId),
    [tab, previewWeaponId, profile.selectedWeaponId]
  );

  const [heroReady, setHeroReady] = useState<boolean>(() =>
    crownfallModels.isHeroVisualReady(showcasedHero.id, showcasedWeapon.id)
  );
  useEffect(() => {
    const sync = () => {
      setHeroReady(crownfallModels.isHeroVisualReady(showcasedHero.id, showcasedWeapon.id));
    };
    sync();
    return crownfallModels.subscribe(sync);
  }, [showcasedHero.id, showcasedWeapon.id]);

  useEffect(() => {
    if (!cacheReady) return;
    if (modelsReady && crownfallModels.isHeroVisualReady(profile.selectedHeroId, profile.selectedWeaponId)) return;
    let alive = true;
    crownfallModels
      .loadPriority(profile.selectedHeroId, profile.selectedWeaponId, () => engineRef.current?.refreshLobbyHero())
      .then(() => {
        if (alive) setModelsReady(true);
      });
    return () => {
      alive = false;
    };
  }, [cacheReady, modelsReady, profile.selectedHeroId, profile.selectedWeaponId]);

  useEffect(() => {
    if (!inCombat && engineRef.current) {
      engineRef.current.showLobbyHero(showcasedHero, showcasedWeapon);
    }
  }, [inCombat, showcasedHero, showcasedWeapon]);

  const startBattle = (mode: 'campaign' | 'endless', stageOverride?: number) => {
    if (!modelsReady) return;
    sound.unlock();
    const stageNum = stageOverride ?? selectedStage;
    const stageDef = CF_STAGES[Math.max(0, Math.min(CF_STAGES.length - 1, stageNum - 1))];
    addBreadcrumb(`crownfall:start:${mode}:s${stageNum}`);
    setLastResult(null);
    setPaused(false);
    runMetaRef.current = { mode, stage: stageNum };
    setInCombat(true);
    engineRef.current?.startRun({
      stage: stageDef,
      mode,
      hardcore: hardcoreMode,
      hero: currentHero,
      heroLevel: profile.heroLevels[currentHero.id] || 1,
      weapon: currentWeapon,
      weaponLevel: profile.weaponLevels[currentWeapon.id] || 1,
      alreadyCleared: mode === 'campaign' && (profile.stageStars[`s${stageDef.stage}`] || 0) > 0,
    });
  };

  const exitToLobby = () => {
    setInCombat(false);
    setPaused(false);
    setLastResult(null);
    engineRef.current?.showLobbyHero(currentHero, currentWeapon);
  };

  const handleUnlockOrUpgradeHero = (id: CfHeroId) => {
    const h = getCfHeroById(id);
    if (!profile.unlockedHeroes.includes(id)) {
      if (profile.highestStage < h.unlockStage || profile.gold < h.unlockCost) return;
      persistProfile({
        ...profile,
        gold: profile.gold - h.unlockCost,
        unlockedHeroes: [...profile.unlockedHeroes, id],
        selectedHeroId: id,
      });
      return;
    }
    const lvl = profile.heroLevels[id] || 1;
    const cost = getCfUpgradeCost(220, lvl);
    if (lvl >= 20 || profile.gold < cost) return;
    persistProfile({
      ...profile,
      gold: profile.gold - cost,
      heroLevels: { ...profile.heroLevels, [id]: lvl + 1 },
    });
  };

  const handleUnlockOrUpgradeWeapon = (id: CfWeaponId) => {
    const w = getCfWeaponById(id);
    if (!profile.unlockedWeapons.includes(id)) {
      if (profile.gold < w.unlockCost) return;
      persistProfile({
        ...profile,
        gold: profile.gold - w.unlockCost,
        unlockedWeapons: [...profile.unlockedWeapons, id],
        selectedWeaponId: id,
      });
      return;
    }
    const lvl = profile.weaponLevels[id] || 1;
    const cost = getCfUpgradeCost(180, lvl);
    if (lvl >= 20 || profile.gold < cost) return;
    persistProfile({
      ...profile,
      gold: profile.gold - cost,
      weaponLevels: { ...profile.weaponLevels, [id]: lvl + 1 },
    });
  };

  const defeatRecommendations = useMemo(() => {
    if (!lastResult || lastResult.victory) return [];
    const recs: Array<{
      id: string;
      icon: string;
      title: string;
      desc: string;
      cost?: number;
      affordable?: boolean;
      actionLabel?: string;
      onAction?: () => void;
    }> = [];

    const wDef = getCfWeaponById(profile.selectedWeaponId);
    const wLvl = profile.weaponLevels[wDef.id] || 1;
    if (wLvl < 20) {
      const wCost = getCfUpgradeCost(180, wLvl);
      const canAfford = profile.gold >= wCost;
      recs.push({
        id: 'upg_weapon',
        icon: '🏹',
        title: isAr ? `رقّي ${wDef.nameAr} ← Lv.${wLvl + 1}` : `Upgrade ${wDef.nameEn} → Lv.${wLvl + 1}`,
        desc: isAr
          ? `+18% ضرر للبطل${canAfford ? '' : ` (ينقصك ${wCost - profile.gold} ذهب)`}`
          : `+18% hero damage${canAfford ? '' : ` (need ${wCost - profile.gold}G more)`}`,
        cost: wCost,
        affordable: canAfford,
        actionLabel: canAfford ? (isAr ? `ترقية (${wCost}G)` : `Upgrade (${wCost}G)`) : isAr ? 'الترسانة' : 'Armory',
        onAction: canAfford
          ? () => handleUnlockOrUpgradeWeapon(wDef.id)
          : () => {
              exitToLobby();
              setTab('armory');
            },
      });
    }

    const hDef = getCfHeroById(profile.selectedHeroId);
    const hLvl = profile.heroLevels[hDef.id] || 1;
    if (hLvl < 20) {
      const hCost = getCfUpgradeCost(220, hLvl);
      const canAfford = profile.gold >= hCost;
      recs.push({
        id: 'upg_hero',
        icon: '👑',
        title: isAr ? `رقّي ${hDef.nameAr} ← Lv.${hLvl + 1}` : `Upgrade ${hDef.nameEn} → Lv.${hLvl + 1}`,
        desc: isAr
          ? `+12% صحة القلعة و+8% ضرر${canAfford ? '' : ` (ينقصك ${hCost - profile.gold} ذهب)`}`
          : `+12% Keep HP & +8% dmg${canAfford ? '' : ` (need ${hCost - profile.gold}G more)`}`,
        cost: hCost,
        affordable: canAfford,
        actionLabel: canAfford ? (isAr ? `ترقية (${hCost}G)` : `Upgrade (${hCost}G)`) : isAr ? 'الأبطال' : 'Heroes',
        onAction: canAfford
          ? () => handleUnlockOrUpgradeHero(hDef.id)
          : () => {
              exitToLobby();
              setTab('heroes');
            },
      });
    }

    const nextWeapon = CF_WEAPONS.find((w) => !profile.unlockedWeapons.includes(w.id));
    if (nextWeapon) {
      const canAfford = profile.gold >= nextWeapon.unlockCost;
      recs.push({
        id: 'unlock_weapon',
        icon: '⚡',
        title: isAr ? `افتح ${nextWeapon.nameAr}` : `Unlock ${nextWeapon.nameEn}`,
        desc: isAr
          ? `${nextWeapon.classAr} • تكلفة ${nextWeapon.unlockCost}G${canAfford ? '' : ` (باقي ${nextWeapon.unlockCost - profile.gold}G)`}`
          : `${nextWeapon.classEn} • ${nextWeapon.unlockCost}G${canAfford ? '' : ` (need ${nextWeapon.unlockCost - profile.gold}G)`}`,
        cost: nextWeapon.unlockCost,
        affordable: canAfford,
        actionLabel: canAfford ? (isAr ? `فتح (${nextWeapon.unlockCost}G)` : `Unlock (${nextWeapon.unlockCost}G)`) : isAr ? 'عرض' : 'View',
        onAction: canAfford
          ? () => handleUnlockOrUpgradeWeapon(nextWeapon.id)
          : () => {
              exitToLobby();
              setTab('armory');
            },
      });
    }

    if (lastResult.towersBuilt < 3) {
      recs.push({
        id: 'tip_towers',
        icon: '🏰',
        title: isAr ? 'نصيحة: ابنِ أبراج أكثر مبكراً' : 'Tip: Build more towers early',
        desc: isAr
          ? `بنيت ${lastResult.towersBuilt} مباني فقط — جرّب بناء برج رامي وجليد ومصنع ذهب في الموجة 1.`
          : `You built only ${lastResult.towersBuilt} structures — start with Archer, Frost & Gold Mill on Wave 1.`,
      });
    } else if (lastResult.stageNumber >= 2) {
      recs.push({
        id: 'tip_counters',
        icon: '❄️',
        title: isAr ? 'نصيحة للمرحلة 2+' : 'Tip for Stage 2+',
        desc: isAr
          ? 'استخدم المنجنيق/المدفع ضد المدرّعين والدكاكات، وبرج الجليد لإبطاء المتسللين.'
          : 'Use Ballista/Cannon for Tanks & Rams, and Frost Tower to slow Assassins.',
      });
    }

    return recs.slice(0, 3);
  }, [lastResult, profile, isAr]);

  // Missions & Daily Missions
  const todayKey = getTodayDateKey();
  const dailyRows = useMemo(() => {
    const isToday = profile.dailyDate === todayKey;
    const dClaimed = new Set(isToday ? profile.dailyClaimedIds || [] : []);
    return CF_DAILY_MISSIONS.map((m) => {
      const current = m.kind === 'runs' ? (isToday ? profile.dailyRuns || 0 : 0) : m.kind === 'kills' ? (isToday ? profile.dailyKills || 0 : 0) : (isToday ? profile.dailyBossKills || 0 : 0);
      const claimed = dClaimed.has(m.id);
      return { mission: m, current: Math.min(current, m.target), claimed, canClaim: current >= m.target && !claimed };
    });
  }, [profile, todayKey]);

  const missionRows = useMemo(() => {
    const claimedSet = new Set(profile.claimedMissions || []);
    const totalUpgrades =
      Object.values(profile.heroLevels).reduce((a, l) => a + Math.max(0, l - 1), 0) +
      Object.values(profile.weaponLevels).reduce((a, l) => a + Math.max(0, l - 1), 0);
    const totalUnlocks = profile.unlockedHeroes.length + profile.unlockedWeapons.length;
    return CF_MISSIONS.map((m) => {
      let current = 0;
      if (m.kind === 'kills') current = profile.totalKills;
      else if (m.kind === 'stage') current = profile.highestStage;
      else if (m.kind === 'upgrades') current = totalUpgrades;
      else if (m.kind === 'towers') current = profile.bestTowersBuilt || 0;
      else if (m.kind === 'endless') current = profile.endlessBestWave;
      else if (m.kind === 'stars') current = profile.totalStars;
      else if (m.kind === 'unlocks') current = totalUnlocks;
      const claimed = claimedSet.has(m.id);
      return { mission: m, current: Math.min(current, m.target), claimed, canClaim: current >= m.target && !claimed };
    });
  }, [profile]);

  const claimableMissionsCount = missionRows.filter((r) => r.canClaim).length + dailyRows.filter((r) => r.canClaim).length;
  const claimablePassCount = CF_PASS_TIERS.filter((t) => profile.battlePassXp >= t.xpRequired && profile.battlePassClaimedTier < t.tier).length;

  const handleClaimMission = (m: CfMissionDef) => {
    const claimed = profile.claimedMissions || [];
    if (claimed.includes(m.id)) return;
    sound.unlock();
    sound.playVictory();
    persistProfile({
      ...profile,
      gold: profile.gold + m.rewardGold,
      battlePassXp: profile.battlePassXp + m.rewardBpXp,
      claimedMissions: [...claimed, m.id],
    });
  };

  const handleClaimDaily = (m: DailyMissionDef) => {
    const isToday = profile.dailyDate === todayKey;
    const claimed = isToday ? profile.dailyClaimedIds || [] : [];
    if (claimed.includes(m.id)) return;
    sound.unlock();
    sound.playVictory();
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

  const handleClaimAllMissions = () => {
    const rPerm = missionRows.filter((r) => r.canClaim).map((r) => r.mission);
    const rDay = dailyRows.filter((r) => r.canClaim).map((r) => r.mission);
    if (rPerm.length === 0 && rDay.length === 0) return;
    const isToday = profile.dailyDate === todayKey;
    sound.unlock();
    sound.playVictory();
    persistProfile({
      ...profile,
      gold: profile.gold + rPerm.reduce((s, m) => s + m.rewardGold, 0) + rDay.reduce((s, m) => s + m.rewardGold, 0),
      battlePassXp: profile.battlePassXp + rPerm.reduce((s, m) => s + m.rewardBpXp, 0) + rDay.reduce((s, m) => s + m.rewardBpXp, 0),
      claimedMissions: [...(profile.claimedMissions || []), ...rPerm.map((m) => m.id)],
      dailyDate: todayKey,
      dailyRuns: isToday ? profile.dailyRuns || 0 : 0,
      dailyKills: isToday ? profile.dailyKills || 0 : 0,
      dailyBossKills: isToday ? profile.dailyBossKills || 0 : 0,
      dailyClaimedIds: [...(isToday ? profile.dailyClaimedIds || [] : []), ...rDay.map((m) => m.id)],
    });
  };

  const handleClaimPassAll = () => {
    const ready = CF_PASS_TIERS.filter((t) => profile.battlePassXp >= t.xpRequired && profile.battlePassClaimedTier < t.tier);
    if (ready.length === 0) return;
    const next: CrownfallProfileDoc = {
      ...profile,
      battlePassClaimedTier: ready[ready.length - 1].tier,
      unlockedHeroes: [...profile.unlockedHeroes],
      unlockedWeapons: [...profile.unlockedWeapons],
    };
    for (const tier of ready) {
      if (tier.rewardType === 'gold') next.gold += Number(tier.rewardValue);
      else if (tier.rewardType === 'hero') {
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
    sound.playVictory();
    persistProfile(next);
  };

  const chapterStages = CF_STAGES.filter((s) => s.chapterId === selectedChapter);

  return (
    <div className="app-shell cf-shell">
      <div ref={canvasHostRef} className="canvas-layer" />
      <AssetDownloadOverlay progress={assetProgress} isAr={isAr} />
      <SceneLoadingBadge visible={!inCombat && !heroReady} isAr={isAr} />

      {inCombat && joystick && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 6,
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: joystick.originX - 48,
              top: joystick.originY - 48,
              width: 96,
              height: 96,
              borderRadius: '50%',
              border: '2px solid rgba(251, 191, 36, 0.72)',
              background: 'rgba(11, 31, 60, 0.35)',
              boxShadow: '0 0 18px rgba(251, 191, 36, 0.3)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: joystick.knobX - 22,
              top: joystick.knobY - 22,
              width: 44,
              height: 44,
              borderRadius: '50%',
              background: 'radial-gradient(circle, #fef08a 0%, #f59e0b 100%)',
              border: '2px solid #ffffff',
              boxShadow: '0 4px 14px rgba(245, 158, 11, 0.65)',
            }}
          />
        </div>
      )}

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
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onExitToHub}
                  aria-label="Back to AdGames Hub"
                  title="AdGames Hub"
                >
                  <ArrowLeft size={15} />
                </button>
                <div className="pill pill-gold">
                  <Sparkles size={13} />
                  <span>{profile.gold.toLocaleString()}</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {!user && (
                  <button type="button" className="auth-btn" onClick={onOpenAuth}>
                    <Cloud size={12} />
                    <span>{isAr ? 'حفظ' : 'Save'}</span>
                  </button>
                )}
                <button type="button" className="icon-btn" onClick={() => setShowLeaderboard(true)} aria-label="Leaderboard">
                  <Trophy size={14} color="#fbbf24" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onOpenBugReport({ gameId: 'crownfall', stage: selectedStage, heroId: profile.selectedHeroId, weaponId: profile.selectedWeaponId })}
                  aria-label="Report Bug"
                >
                  <Bug size={14} color="#fca5a5" />
                </button>
                {isAdmin && (
                  <button type="button" className="icon-btn admin-entry" onClick={onOpenAdmin} aria-label="Admin">
                    <Activity size={14} />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    sound.setMuted(!muted);
                    setMuted(!muted);
                  }}
                  aria-label="Mute"
                >
                  {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                </button>
                <button type="button" className="icon-btn" onClick={() => setLang(isAr ? 'en' : 'ar')} aria-label="Language">
                  <Globe size={14} />
                </button>
              </div>
            </div>

            {syncNotice && (
              <div className="alert-banner interactive" role="alert">
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{syncNotice}</span>
                <button className="mini-btn" onClick={() => setSyncNotice(null)}>OK</button>
              </div>
            )}

            <div className="lobby-brand-strip">
              <span className="cf-lobby-badge">
                <Castle size={11} />
                {isAr ? 'دفاع عن المقر الملكي 3D' : '3D ROYAL TOWER DEFENSE'}
              </span>
              <h1 className="game-logo">{isAr ? 'سقوط التاج: صمود الملك' : "CROWNFALL: KING'S STAND"}</h1>
            </div>
          </div>

          <div className="lobby-body">
            <div className="hero-stage-spacer" />
            <div className="hero-nameplate">
              <div className="hero-nameplate-main">
                <Crown size={13} color={showcasedHero.accentColor} />
                <span className="hero-nameplate-name">{isAr ? showcasedHero.nameAr : showcasedHero.nameEn}</span>
                <span className="hub-lvl-pill">Lv.{profile.heroLevels[showcasedHero.id] || 1}</span>
              </div>
              <div className="hero-nameplate-sub" style={{ fontSize: 11, color: '#e0f2fe', textShadow: '0 1px 4px rgba(0,0,0,0.75)' }}>
                {isAr
                  ? `${showcasedWeapon.nameAr} • اسحب للدوران 360°`
                  : `${showcasedWeapon.nameEn} • Drag to spin 360°`}
              </div>
            </div>

            <div className={`lobby-dock interactive ${tab === 'pass' || tab === 'missions' ? 'tall' : ''}`}>
              {/* TAB: PLAY */}
              {tab === 'play' && (
                <>
                  <div className="chapter-tabs">
                    {CF_KINGDOMS.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        className={`chip ${selectedChapter === ch.id ? 'active' : ''}`}
                        onClick={() => setSelectedChapter(ch.id)}
                      >
                        {isAr ? `مملكة ${ch.id}` : `Realm ${ch.id}`}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`chip hc-chip ${hardcoreMode ? 'active' : ''}`}
                      onClick={() => setHardcoreMode((v) => !v)}
                    >
                      <Skull size={12} />
                      <span>{hardcoreMode ? '1.5× ON' : isAr ? 'صعب 1.5×' : 'HC 1.5×'}</span>
                    </button>
                  </div>

                  <div className="stage-grid">
                    {chapterStages.map((st) => {
                      const unlocked = st.stage <= profile.highestStage;
                      const stars = profile.stageStars[`s${st.stage}`] || 0;
                      const active = selectedStage === st.stage;
                      return (
                        <button
                          key={st.stage}
                          type="button"
                          disabled={!unlocked}
                          className={`stage-btn ${active ? 'active' : ''} ${!unlocked ? 'locked' : ''}`}
                          onClick={() => setSelectedStage(st.stage)}
                        >
                          <div className="stage-num">
                            {st.hasBoss ? '👑' : ''} {st.stage}
                          </div>
                          <div className="stage-stars">
                            {[1, 2, 3].map((n) => (
                              <Star
                                key={n}
                                size={9}
                                fill={n <= stars ? '#fbbf24' : 'none'}
                                color={n <= stars ? '#fbbf24' : '#64748b'}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="cta-row">
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ flex: 1.5 }}
                      disabled={!modelsReady}
                      onClick={() => startBattle('campaign')}
                    >
                      <Play size={16} fill="currentColor" style={{ verticalAlign: 'middle', marginInlineEnd: 6 }} />
                      {!modelsReady
                        ? isAr
                          ? 'جارٍ التحميل…'
                          : 'LOADING…'
                        : isAr
                          ? `دافع عن المرحلة ${selectedStage}`
                          : `DEFEND STAGE ${selectedStage}`}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ flex: 1 }}
                      disabled={!modelsReady}
                      onClick={() => startBattle('endless')}
                    >
                      <Flame size={15} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
                      {isAr ? 'حصار لانهائي' : 'Endless'}
                    </button>
                  </div>
                </>
              )}

              {/* TAB: HEROES */}
              {tab === 'heroes' && (() => {
                const h = showcasedHero;
                const unlocked = profile.unlockedHeroes.includes(h.id);
                const equipped = profile.selectedHeroId === h.id;
                const lvl = profile.heroLevels[h.id] || 1;
                const upgCost = getCfUpgradeCost(220, lvl);
                return (
                  <>
                    <div className="roster-strip">
                      {CF_HEROES.map((item) => {
                        const isSel = item.id === h.id;
                        const isEq = profile.selectedHeroId === item.id;
                        const isUnl = profile.unlockedHeroes.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`roster-tile ${isSel ? 'selected' : ''} ${!isUnl ? 'locked' : ''}`}
                            onClick={() => setPreviewHeroId(item.id)}
                          >
                            <span className="roster-swatch" style={{ background: item.accentColor }} />
                            <span className="roster-name">{isAr ? item.nameAr.split(' ').pop() : item.nameEn.split(' ').pop()}</span>
                            <span className="roster-state">{isEq ? '★' : isUnl ? `Lv.${profile.heroLevels[item.id] || 1}` : '🔒'}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="detail-bar">
                      <div className="detail-info">
                        <div className="detail-ult">{isAr ? `${h.ultimateAr}: ${h.ultimateDescAr}` : `${h.ultimateEn}: ${h.ultimateDescEn}`}</div>
                        <div className="stat-row">
                          <span className="stat-badge">HP {getCfEffectiveHeroHp(h, lvl)}</span>
                          <span className="stat-badge">DMG ×{getCfEffectiveHeroDmgMult(h, lvl)}</span>
                        </div>
                      </div>
                      <div className="detail-actions">
                        {unlocked ? (
                          <>
                            <button
                              className={`mini-btn ${equipped ? 'green' : ''}`}
                              disabled={equipped}
                              onClick={() => persistProfile({ ...profile, selectedHeroId: h.id })}
                            >
                              {equipped ? (isAr ? 'مُختار' : 'Active') : isAr ? 'اختيار' : 'Equip'}
                            </button>
                            <button
                              className="mini-btn gold"
                              disabled={profile.gold < upgCost || lvl >= 20 || saving}
                              onClick={() => handleUnlockOrUpgradeHero(h.id)}
                            >
                              {lvl >= 20 ? 'MAX' : `${isAr ? 'ترقية' : 'Upg'} ${upgCost}`}
                            </button>
                          </>
                        ) : profile.highestStage < h.unlockStage ? (
                          <button className="mini-btn" disabled>{isAr ? `🔒 مرحلة ${h.unlockStage}` : `🔒 Stage ${h.unlockStage}`}</button>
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

              {/* TAB: ARMORY */}
              {tab === 'armory' && (() => {
                const w = showcasedWeapon;
                const unlocked = profile.unlockedWeapons.includes(w.id);
                const equipped = profile.selectedWeaponId === w.id;
                const lvl = profile.weaponLevels[w.id] || 1;
                const upgCost = getCfUpgradeCost(180, lvl);
                return (
                  <>
                    <div className="roster-strip">
                      {CF_WEAPONS.map((item) => {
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
                            <span className="roster-swatch" style={{ background: item.accentHex }} />
                            <span className="roster-name">{item.nameEn.split(' ')[0]}</span>
                            <span className="roster-state">{isEq ? '★' : isUnl ? `Lv.${profile.weaponLevels[item.id] || 1}` : '🔒'}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="detail-bar">
                      <div className="detail-info">
                        <div className="detail-ult">{isAr ? `${w.nameAr} • ${w.classAr}` : `${w.nameEn} • ${w.classEn}`}</div>
                        <div className="stat-row">
                          <span className="stat-badge">DMG {getCfEffectiveWeaponDmg(w, lvl)}{w.arrows > 1 ? `×${w.arrows}` : ''}</span>
                          <span className="stat-badge">ROF {w.fireRate}/s</span>
                        </div>
                      </div>
                      <div className="detail-actions">
                        {unlocked ? (
                          <>
                            <button
                              className={`mini-btn ${equipped ? 'green' : ''}`}
                              disabled={equipped}
                              onClick={() => persistProfile({ ...profile, selectedWeaponId: w.id })}
                            >
                              {equipped ? (isAr ? 'مجهّز' : 'Equipped') : isAr ? 'تجهيز' : 'Equip'}
                            </button>
                            <button
                              className="mini-btn gold"
                              disabled={profile.gold < upgCost || lvl >= 20 || saving}
                              onClick={() => handleUnlockOrUpgradeWeapon(w.id)}
                            >
                              {lvl >= 20 ? 'MAX' : `${isAr ? 'ترقية' : 'Upg'} ${upgCost}`}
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
                  </>
                );
              })()}

              {/* TAB: ROYAL PASS */}
              {tab === 'pass' && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: 13, fontWeight: 800 }}>
                    <span>{isAr ? 'التذكرة الملكية — الموسم 1' : 'Royal Pass — Season 1'}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ color: '#fbbf24' }}>{profile.battlePassXp} XP</span>
                      {claimablePassCount > 0 && (
                        <button type="button" className="mini-btn claim" disabled={saving} onClick={handleClaimPassAll} style={{ padding: '4px 10px', fontSize: 11 }}>
                          {isAr ? `استلام الكل (${claimablePassCount})` : `CLAIM ALL (${claimablePassCount})`}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="item-grid">
                    {CF_PASS_TIERS.map((t) => {
                      const reached = profile.battlePassXp >= t.xpRequired;
                      const claimed = profile.battlePassClaimedTier >= t.tier;
                      const canClaim = reached && !claimed;
                      return (
                        <div key={t.tier} className={`tactical-card ${canClaim ? 'active' : ''}`}>
                          <div className="card-meta">
                            <div className="card-title">
                              <span className="stat-badge">T{t.tier}</span>
                              <span>{isAr ? t.labelAr : t.labelEn}</span>
                            </div>
                            <div className="card-sub">{t.xpRequired} XP</div>
                          </div>
                          <button
                            className={`mini-btn ${claimed ? 'green' : canClaim ? 'gold' : ''}`}
                            disabled={!canClaim || saving}
                            onClick={handleClaimPassAll}
                          >
                            {claimed ? (isAr ? 'تم' : 'Claimed') : canClaim ? (isAr ? 'استلام' : 'Claim') : `${Math.min(100, Math.round((profile.battlePassXp / t.xpRequired) * 100))}%`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB: MISSIONS */}
              {tab === 'missions' && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontWeight: 900, fontSize: 13 }}>{isAr ? 'مهام المملكة واليومية' : 'Kingdom & Daily Missions'}</span>
                    {claimableMissionsCount > 0 && (
                      <button type="button" className="mini-btn claim" disabled={saving} onClick={handleClaimAllMissions} style={{ padding: '5px 10px', fontSize: 11 }}>
                        {isAr ? `استلام الكل (${claimableMissionsCount})` : `CLAIM ALL (${claimableMissionsCount})`}
                      </button>
                    )}
                  </div>
                  <div className="item-grid">
                    {dailyRows.map(({ mission: m, current, claimed, canClaim }) => (
                      <div key={m.id} className={`tactical-card ${canClaim ? 'active' : ''}`} style={{ opacity: claimed ? 0.6 : 1, borderColor: 'rgba(251,191,36,0.45)' }}>
                        <div className="card-meta">
                          <div className="card-title">
                            <span className="stat-badge" style={{ color: '#fde047', fontSize: 9.5 }}>24H</span>
                            <span>{isAr ? m.titleAr : m.titleEn}</span>
                          </div>
                          <div className="card-sub">{current}/{m.target} • +{m.rewardGold}G • +{m.rewardBpXp}XP</div>
                        </div>
                        <button className={`mini-btn ${claimed ? 'green' : canClaim ? 'claim' : ''}`} disabled={!canClaim || saving} onClick={() => handleClaimDaily(m)}>
                          {claimed ? '✓' : canClaim ? 'CLAIM!' : `${Math.round((current / m.target) * 100)}%`}
                        </button>
                      </div>
                    ))}
                    {missionRows.map(({ mission: m, current, claimed, canClaim }) => (
                      <div key={m.id} className={`tactical-card ${canClaim ? 'active' : ''}`} style={{ opacity: claimed ? 0.6 : 1 }}>
                        <div className="card-meta">
                          <div className="card-title">{isAr ? m.titleAr : m.titleEn}</div>
                          <div className="card-sub">{current}/{m.target} • +{m.rewardGold}G • +{m.rewardBpXp}XP</div>
                        </div>
                        <button className={`mini-btn ${claimed ? 'green' : canClaim ? 'claim' : ''}`} disabled={!canClaim || saving} onClick={() => handleClaimMission(m)}>
                          {claimed ? '✓' : canClaim ? 'CLAIM!' : `${Math.round((current / m.target) * 100)}%`}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <nav className="bottom-nav interactive">
              <button className={`nav-item ${tab === 'play' ? 'active' : ''}`} onClick={() => setTab('play')}>
                <Swords size={18} />
                <span>{isAr ? 'العب' : 'Play'}</span>
              </button>
              <button className={`nav-item ${tab === 'heroes' ? 'active' : ''}`} onClick={() => setTab('heroes')}>
                <Shield size={18} />
                <span>{isAr ? 'الأبطال' : 'Heroes'}</span>
              </button>
              <button className={`nav-item ${tab === 'armory' ? 'active' : ''}`} onClick={() => setTab('armory')}>
                <Crosshair size={18} />
                <span>{isAr ? 'الأقواس' : 'Bows'}</span>
              </button>
              <button className={`nav-item ${tab === 'pass' ? 'active' : ''}`} onClick={() => setTab('pass')} style={{ position: 'relative' }}>
                <Award size={18} />
                <span>{isAr ? 'الباس' : 'Pass'}</span>
                {claimablePassCount > 0 && <span className="notif-dot" />}
              </button>
              <button className={`nav-item ${tab === 'missions' ? 'active' : ''}`} onClick={() => setTab('missions')} style={{ position: 'relative' }}>
                <Target size={18} />
                <span>{isAr ? 'المهام' : 'Missions'}</span>
                {claimableMissionsCount > 0 && <span className="notif-dot" />}
              </button>
            </nav>
          </div>
        </div>
      )}

      {/* COMBAT HUD */}
      {inCombat && hud && (
        <div className="overlay-layer">
          <div className="combat-top">
            <div className="hud-row">
              <div className={`bar-wrap ${hud.hqUnderAttack ? 'cf-hq-bar-alert' : ''}`}>
                <div
                  className="bar-fill"
                  style={{
                    width: `${Math.max(0, (hud.keepHp / Math.max(1, hud.keepMaxHp)) * 100)}%`,
                    background:
                      hud.keepHp / Math.max(1, hud.keepMaxHp) > 0.6
                        ? 'linear-gradient(90deg, #10b981, #34d399)'
                        : hud.keepHp / Math.max(1, hud.keepMaxHp) > 0.3
                          ? 'linear-gradient(90deg, #d97706, #fbbf24)'
                          : 'linear-gradient(90deg, #dc2626, #f87171)',
                  }}
                />
                <div className="bar-label">
                  <Castle size={11} style={{ marginInlineEnd: 4 }} />
                  {isAr ? 'المقر' : 'HQ'} {hud.keepHp}/{hud.keepMaxHp}
                </div>
              </div>
              <div className="pill pill-gold" style={{ padding: '4px 9px', fontSize: 12 }}>
                🪙 {hud.battleCoins}
              </div>
              <div className="pill" style={{ padding: '4px 8px', fontSize: 11.5 }}>
                W{hud.wave}/{hud.totalWaves >= 99 ? '∞' : hud.totalWaves}
              </div>
              <button
                type="button"
                className="icon-btn interactive"
                style={{ width: 32, height: 32 }}
                onClick={() => {
                  const next = !paused;
                  setPaused(next);
                  engineRef.current?.setPaused(next);
                }}
              >
                <Pause size={14} />
              </button>
            </div>

            {hud.bossName && (
              <div className="boss-bar">
                <div style={{ fontSize: 11, fontWeight: 900, color: '#fecaca', marginBottom: 4 }}>
                  👑 {hud.bossName} ({hud.bossHp})
                </div>
                <div className="bar-wrap" style={{ height: 10 }}>
                  <div
                    className="bar-fill"
                    style={{
                      width: `${Math.max(0, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100)}%`,
                      background: 'linear-gradient(90deg, #dc2626, #f97316)',
                    }}
                  />
                </div>
              </div>
            )}

            {/* This level's towers. The stage decides the roster; the player only chooses where and when to build. */}
            <div className="cf-tower-strip cf-arsenal interactive" onPointerDown={(e) => e.stopPropagation()}>
              {combatStage.towerRoster.map((kind) => {
                const item = CF_TOWER_INFO[kind];
                const isAirCounter = towerHitsAir(kind as CfRangedTowerKind);
                const isArmorCounter = kind === 'cannon' || kind === 'ballista';
                return (
                  <div key={kind} className="cf-tower-pill locked">
                    <span>{item.icon}</span>
                    <span>{isAr ? item.ar : item.en}</span>
                    <span className="cf-role-badges">
                      {isAirCounter && <span className="cf-role-badge air">🦇 {isAr ? 'جوي' : 'AIR'}</span>}
                      {isArmorCounter && <span className="cf-role-badge armor">🛡️ {isAr ? 'دروع' : 'ARMOR'}</span>}
                    </span>
                  </div>
                );
              })}
              {(() => {
                const hasAirThreat = Boolean(combatStage.airWaves);
                const hasArmorThreat =
                  combatStage.towerRoster.includes('cannon') || combatStage.towerRoster.includes('ballista');
                if (!hasAirThreat && !hasArmorThreat) return null;
                return (
                  <div className="cf-threat-strip" aria-label={isAr ? 'تهديدات الموجة' : 'Wave threats'}>
                    <span className="cf-threat-label">{isAr ? 'التهديد القادم' : 'NEXT WAVE'}</span>
                    {hasAirThreat && <span className="cf-threat-badge air">🦇 {isAr ? 'جوي' : 'AIR'}</span>}
                    {hasArmorThreat && <span className="cf-threat-badge armor">🛡️ {isAr ? 'مدرّع' : 'ARMOR'}</span>}
                  </div>
                );
              })()}
            </div>

            {/* Live Stand-on-Pad Auto-Build Progress Bar */}
            {hud.standingPadLabel && hud.standingPadProgress > 0.02 && (
              <div className="cf-stand-progress">
                <div style={{ fontSize: 11, fontWeight: 900, color: '#fef08a' }}>
                  🔨 {hud.standingPadLabel} · {Math.round(hud.standingPadProgress * 100)}%
                </div>
                <div className="cf-stand-track">
                  <div className="cf-stand-fill" style={{ width: `${Math.round(hud.standingPadProgress * 100)}%` }} />
                </div>
              </div>
            )}
          </div>

          {/* The boon chip sits on its own row above the controls, as in Last Stand, and opens the
              picker only when the player taps it, so a fight is never paused by surprise. */}
          <div className="perk-drop-row">
            <PerkDrop
              ready={hud.perkReady}
              isAr={isAr}
              runEnded={Boolean(lastResult)}
              engine={engineRef.current}
              onOpen={() => addBreadcrumb('crownfall:perk:open')}
              onChoose={(id) => addBreadcrumb(`crownfall:perk:${id}`)}
              label={{ en: 'ROYAL BOON — PICK ONE', ar: 'هدية ملكية — اختر قدرة' }}
              pickerCopy={{ badgeEn: 'ROYAL BOON', badgeAr: 'هدية ملكية', titleEn: 'Choose a Royal Boon', titleAr: 'اختر قدرة للمعركة' }}
            />
          </div>

          <div className="combat-bottom" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div className="drag-hint" style={{ fontSize: 10, flex: 1 }}>
              {isAr
                ? '🕹️ تحرك وقف فوق مربع العملات للبناء تلقائياً • احمِ المقر 🏰'
                : '🕹️ Move & stand on coin pads to build • Defend HQ 🏰'}
            </div>
            <button
              type="button"
              className="interactive"
              disabled={hud.rallyCooldown > 0}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.triggerRally()}
              style={{
                minWidth: 56,
                padding: '8px 7px',
                borderRadius: 10,
                border: '1px solid rgba(251,191,36,0.65)',
                background: hud.rallyCooldown > 0 ? 'rgba(30,41,59,0.82)' : 'rgba(146,64,14,0.92)',
                color: '#fff',
                fontSize: 9.5,
                fontWeight: 900,
                opacity: hud.rallyCooldown > 0 ? 0.65 : 1,
                cursor: hud.rallyCooldown > 0 ? 'not-allowed' : 'pointer',
              }}
            >
              ⚔️ {hud.rallyCooldown > 0 ? `${Math.ceil(hud.rallyCooldown)}s` : isAr ? 'نداء' : 'RALLY'}
            </button>
            <button
              type="button"
              className="interactive"
              disabled={hud.repairCooldown > 0}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.triggerRepair()}
              style={{
                minWidth: 56,
                padding: '8px 7px',
                borderRadius: 10,
                border: '1px solid rgba(52,211,153,0.65)',
                background: hud.repairCooldown > 0 ? 'rgba(30,41,59,0.82)' : 'rgba(6,95,70,0.92)',
                color: '#fff',
                fontSize: 9.5,
                fontWeight: 900,
                opacity: hud.repairCooldown > 0 ? 0.65 : 1,
                cursor: hud.repairCooldown > 0 ? 'not-allowed' : 'pointer',
              }}
            >
              🛠️ {hud.repairCooldown > 0 ? `${Math.ceil(hud.repairCooldown)}s` : isAr ? 'إصلاح' : 'REPAIR'}
            </button>
            <button
              type="button"
              className={`skill-btn interactive ${hud.ultimateCharge >= 100 ? 'ready' : ''}`}
              disabled={hud.ultimateCharge < 100}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.triggerUltimate()}
            >
              <Zap size={20} />
              <span>{hud.ultimateCharge}%</span>
            </button>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {inCombat && paused && !lastResult && (
        <div className="modal-backdrop interactive">
          <div className="modal-box">
            <h3 style={{ margin: '0 0 12px' }}>{isAr ? 'اللعبة متوقفة' : 'Battle Paused'}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="btn-primary" onClick={() => { setPaused(false); engineRef.current?.setPaused(false); }}>
                {isAr ? 'استكمال' : 'Resume'}
              </button>
              <button className="btn-secondary" onClick={exitToLobby}>
                {isAr ? 'العودة للقلعة' : 'Return to Keep'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RUN RESULT MODAL */}
      {lastResult && (
        <div className="modal-backdrop interactive" style={{ zIndex: 36 }}>
          <div className="modal-box">
            <div style={{ fontSize: 36, marginBottom: 4 }}>{lastResult.victory ? '👑' : '🛡️'}</div>
            <h2 style={{ margin: '0 0 6px', color: lastResult.victory ? '#fde047' : '#fca5a5' }}>
              {lastResult.victory ? (isAr ? 'انتصار ملكي!' : 'KINGDOM DEFENDED!') : isAr ? 'سقطت القلعة!' : 'KEEP BREACHED'}
            </h2>
            {lastResult.victory && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginBottom: 10 }}>
                {[1, 2, 3].map((n) => (
                  <Star key={n} size={22} fill={n <= lastResult.starsEarned ? '#fbbf24' : 'none'} color={n <= lastResult.starsEarned ? '#fbbf24' : '#64748b'} />
                ))}
              </div>
            )}
            <div className="stat-row" style={{ justifyContent: 'center', marginBottom: 14 }}>
              <span className="stat-badge">💀 {lastResult.kills}</span>
              <span className="stat-badge">🏰 {lastResult.towersBuilt} {isAr ? 'مباني' : 'Built'}</span>
              <span className="stat-badge" style={{ color: '#fde047' }}>+{lastResult.goldEarned}G</span>
              <span className="stat-badge" style={{ color: '#7dd3fc' }}>+{lastResult.bpXpEarned} XP</span>
            </div>
            {!lastResult.victory && defeatRecommendations.length > 0 && (
              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid rgba(251, 191, 36, 0.35)',
                  borderRadius: 12,
                  padding: '10px 12px',
                  marginBottom: 14,
                  textAlign: isAr ? 'right' : 'left',
                  direction: isAr ? 'rtl' : 'ltr',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#fde047' }}>
                    {isAr ? '💡 تطويرات مقترحة لتفوز:' : '💡 Recommended Upgrades:'}
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#fcd34d' }}>
                    🪙 {profile.gold}G
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {defeatRecommendations.map((rec) => (
                    <div
                      key={rec.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        background: 'rgba(30, 41, 59, 0.85)',
                        borderRadius: 8,
                        padding: '7px 9px',
                        border: rec.affordable ? '1px solid rgba(52, 211, 153, 0.45)' : '1px solid rgba(148, 163, 184, 0.18)',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc' }}>
                          {rec.icon} {rec.title}
                        </div>
                        <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 1 }}>{rec.desc}</div>
                      </div>
                      {rec.actionLabel && rec.onAction && (
                        <button
                          type="button"
                          onClick={rec.onAction}
                          style={{
                            border: 'none',
                            borderRadius: 7,
                            padding: '5px 9px',
                            fontSize: 11,
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            background: rec.affordable ? '#10b981' : '#334155',
                            color: rec.affordable ? '#052e16' : '#e2e8f0',
                          }}
                        >
                          {rec.actionLabel}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="cta-row">
              {lastResult.victory && lastResult.mode === 'campaign' && lastResult.stageNumber < 15 ? (
                <>
                  <button className="btn-primary" style={{ flex: 1 }} onClick={() => startBattle('campaign', lastResult.stageNumber + 1)}>
                    {isAr ? `المرحلة ${lastResult.stageNumber + 1}` : `Next Stage ${lastResult.stageNumber + 1}`}
                  </button>
                  <button className="btn-secondary" style={{ flex: 1 }} onClick={() => startBattle(lastResult.mode, lastResult.stageNumber)}>
                    {isAr ? 'إعادة' : 'Retry'}
                  </button>
                </>
              ) : (
                <>
                  <button className="btn-primary" style={{ flex: 1 }} onClick={() => startBattle(lastResult.mode, lastResult.stageNumber)}>
                    {isAr ? 'إعادة المحاولة' : 'Retry'}
                  </button>
                  {lastResult.mode === 'campaign' && lastResult.stageNumber < Math.min(15, profile.highestStage) && (
                    <button className="btn-secondary" style={{ flex: 1 }} onClick={() => startBattle('campaign', lastResult.stageNumber + 1)}>
                      {isAr ? `المرحلة ${lastResult.stageNumber + 1}` : `Next Stage ${lastResult.stageNumber + 1}`}
                    </button>
                  )}
                </>
              )}
              <button className="btn-secondary" style={{ flex: 1 }} onClick={exitToLobby}>
                {isAr ? 'القلعة' : 'Keep'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showLeaderboard && (
        <LeaderboardModal
          gameId="crownfall"
          currentUid={user?.uid}
          isAr={isAr}
          onClose={() => setShowLeaderboard(false)}
        />
      )}
    </div>
  );
}
