import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bug,
  Crown,
  Pause,
  Play,
  RotateCcw,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { LeaderboardModal } from '../../components/LeaderboardModal';
import { sound } from '../../game/sound';
import {
  saveHeroTowerProfile,
  sendPresencePing,
  subscribeToHeroTowerProfile,
  syncHeroTowerLeaderboard,
  type HeroTowerProfileDoc,
} from '../../firebase';
import type { Lang } from '../../shared/data/platformData';
import type { GameShellProps } from '../../platform/types';
import { HeroTowerScene } from './HeroTowerScene';
import { applyGate, formatGate, makeGatePair, resolveCombat, type MathGate } from './math';
import { getStage, TOWER_STAGES } from './stages';
import './hero-tower-math.css';

interface Save {
  highestStage: number;
  stars: number;
  coins: number;
  stageStars: Record<string, number>;
  upgrades: { power: number; shield: number; bonus: number };
  dailyDate: string;
  dailyFloorsCleared: number;
  dailyPositiveGates: number;
  dailyBosses: number;
  dailyClaimed: string[];
  createdAt: string;
}

const SAVE_KEY = 'adgames_hero_tower_math_v1';
const PAIR_COUNT = 7;
const TOWER_EMBLEMS = ['🌿', '🔥', '❄️', '⚡', '🐉'];
const getTodayKey = () => new Date().toISOString().slice(0, 10);

const freshSave: Save = {
  highestStage: 1,
  stars: 0,
  coins: 120,
  stageStars: {},
  upgrades: { power: 0, shield: 0, bonus: 0 },
  dailyDate: getTodayKey(),
  dailyFloorsCleared: 0,
  dailyPositiveGates: 0,
  dailyBosses: 0,
  dailyClaimed: [],
  createdAt: new Date().toISOString(),
};

export default function HeroTowerMathGame({
  user,
  lang,
  onExitToHub,
  onPlatformRunComplete,
  onOpenBugReport,
}: GameShellProps) {
  const ar = lang === 'ar';

  const [save, setSave] = useState<Save>(() => {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return freshSave;
      const parsed = JSON.parse(raw);
      return {
        ...freshSave,
        ...parsed,
        stageStars: parsed.stageStars || {},
        upgrades: { ...freshSave.upgrades, ...(parsed.upgrades || {}) },
      };
    } catch {
      return freshSave;
    }
  });

  const [cloudReady, setCloudReady] = useState(!user);
  const todayKey = getTodayKey();
  const saveRef = useRef(save);
  saveRef.current = save;

  const [stageId, setStageId] = useState(() => Math.max(1, save.highestStage));
  const [screen, setScreen] = useState<'map' | 'run' | 'result' | 'upgrade'>('map');
  const [power, setPower] = useState(20);
  const [shield, setShield] = useState(0);
  const [gates, setGates] = useState<[MathGate, MathGate]>(() => makeGatePair(20, 1, 0));
  const [choiceIndex, setChoiceIndex] = useState<0 | 1>(0);
  const [choiceCount, setChoiceCount] = useState(0);
  const [runProgress, setRunProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [result, setResult] = useState<{
    victory: boolean;
    stars: number;
    reward: number;
    finalPower: number;
    message: string;
  } | null>(null);
  const [notice, setNotice] = useState('');

  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HeroTowerScene | null>(null);
  const powerRef = useRef(power);
  const shieldRef = useRef(shield);
  const gatesRef = useRef(gates);
  const choiceCountRef = useRef(choiceCount);
  const resolvedRef = useRef(false);
  const positiveGatesRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);

  powerRef.current = power;
  shieldRef.current = shield;
  gatesRef.current = gates;
  choiceCountRef.current = choiceCount;

  const stage = getStage(stageId);
  const isBoss = stage.floor === 6;
  const encounter = isBoss ? stage.boss : stage.enemy;

  const flashNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(''), 1200);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      /* ignore */
    }
  }, [save]);

  const toCloudProfile = useCallback(
    (value: Save): HeroTowerProfileDoc => ({
      ownerId: user?.uid || '',
      displayName: (user?.displayName || 'Player').slice(0, 50),
      highestStage: value.highestStage,
      totalStars: value.stars,
      coins: value.coins,
      stageStars: Object.fromEntries(
        Object.entries(value.stageStars).map(([id, stars]) => [`s${id}`, stars])
      ),
      upgrades: value.upgrades,
      dailyDate: value.dailyDate,
      dailyFloorsCleared: value.dailyFloorsCleared,
      dailyPositiveGates: value.dailyPositiveGates,
      dailyBosses: value.dailyBosses,
      dailyClaimed: value.dailyClaimed,
      createdAt: value.createdAt,
      updatedAt: new Date().toISOString(),
    }),
    [user]
  );

  useEffect(() => {
    if (!user) {
      setCloudReady(true);
      return;
    }
    setCloudReady(false);
    let firstSnapshot = true;
    const unsubscribe = subscribeToHeroTowerProfile(
      user.uid,
      (remote) => {
        if (remote) {
          const cloudSave: Save = {
            highestStage: remote.highestStage,
            stars: remote.totalStars,
            coins: remote.coins,
            stageStars: Object.fromEntries(
              Object.entries(remote.stageStars || {}).map(([key, value]) => [key.replace(/^s/, ''), value])
            ),
            upgrades: { ...freshSave.upgrades, ...remote.upgrades },
            dailyDate: remote.dailyDate || todayKey,
            dailyFloorsCleared: remote.dailyFloorsCleared || 0,
            dailyPositiveGates: remote.dailyPositiveGates || 0,
            dailyBosses: remote.dailyBosses || 0,
            dailyClaimed: remote.dailyClaimed || [],
            createdAt: remote.createdAt,
          };
          if (firstSnapshot) {
            const local = saveRef.current;
            const mergedStages = { ...cloudSave.stageStars };
            for (const [id, stars] of Object.entries(local.stageStars)) {
              mergedStages[id] = Math.max(mergedStages[id] || 0, stars);
            }
            setSave({
              highestStage: Math.max(local.highestStage, cloudSave.highestStage),
              stars: Object.values(mergedStages).reduce((sum, value) => sum + value, 0),
              coins: Math.max(local.coins, cloudSave.coins),
              stageStars: mergedStages,
              upgrades: {
                power: Math.max(local.upgrades.power, cloudSave.upgrades.power),
                shield: Math.max(local.upgrades.shield, cloudSave.upgrades.shield),
                bonus: Math.max(local.upgrades.bonus, cloudSave.upgrades.bonus),
              },
              dailyDate:
                local.dailyDate === todayKey && cloudSave.dailyDate === todayKey
                  ? todayKey
                  : cloudSave.dailyDate,
              dailyFloorsCleared:
                local.dailyDate === todayKey && cloudSave.dailyDate === todayKey
                  ? Math.max(local.dailyFloorsCleared, cloudSave.dailyFloorsCleared)
                  : cloudSave.dailyFloorsCleared,
              dailyPositiveGates:
                local.dailyDate === todayKey && cloudSave.dailyDate === todayKey
                  ? Math.max(local.dailyPositiveGates, cloudSave.dailyPositiveGates)
                  : cloudSave.dailyPositiveGates,
              dailyBosses:
                local.dailyDate === todayKey && cloudSave.dailyDate === todayKey
                  ? Math.max(local.dailyBosses, cloudSave.dailyBosses)
                  : cloudSave.dailyBosses,
              dailyClaimed:
                local.dailyDate === todayKey && cloudSave.dailyDate === todayKey
                  ? Array.from(new Set([...local.dailyClaimed, ...cloudSave.dailyClaimed]))
                  : cloudSave.dailyClaimed,
              createdAt: cloudSave.createdAt || local.createdAt,
            });
          } else {
            setSave((current) =>
              JSON.stringify(current) === JSON.stringify(cloudSave) ? current : cloudSave
            );
          }
        }
        firstSnapshot = false;
        setCloudReady(true);
      },
      () => setCloudReady(true)
    );
    return unsubscribe;
  }, [user, todayKey]);

  useEffect(() => {
    if (save.dailyDate !== todayKey) {
      setSave((current) => ({
        ...current,
        dailyDate: todayKey,
        dailyFloorsCleared: 0,
        dailyPositiveGates: 0,
        dailyBosses: 0,
        dailyClaimed: [],
      }));
    }
  }, [save.dailyDate, todayKey]);

  useEffect(() => {
    if (!user || !cloudReady) return;
    void saveHeroTowerProfile(toCloudProfile(save)).catch((error) =>
      console.warn('Hero Tower cloud save skipped:', error)
    );
  }, [cloudReady, save, toCloudProfile, user]);

  useEffect(() => {
    if (!user || !cloudReady) return;
    void syncHeroTowerLeaderboard(toCloudProfile(save));
  }, [cloudReady, save.highestStage, save.stars, toCloudProfile, user]);

  useEffect(() => {
    sendPresencePing({
      gameId: 'hero-tower-math',
      mode: screen === 'run' ? 'run' : 'lobby',
      stage: stageId,
    });
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        sendPresencePing({
          gameId: 'hero-tower-math',
          mode: screen === 'run' ? 'run' : 'lobby',
          stage: stageId,
        });
      }
    }, 30000);
    return () => window.clearInterval(id);
  }, [screen, stageId]);

  useEffect(() => {
    sound.setMusicMode(screen === 'run' && !paused ? 'combat' : 'lobby');
    return () => sound.setMusicMode('none');
  }, [screen, paused]);

  const finishRun = useCallback(
    (won: boolean, finalPower = powerRef.current) => {
      if (resolvedRef.current) return;
      resolvedRef.current = true;

      const challengeComplete =
        stage.challenge === 'Claim the royal chest' ||
        (stage.challenge === 'Finish with 60% power' && finalPower >= stage.startPower * 0.6) ||
        (stage.challenge === 'Choose 6 positive gates' && positiveGatesRef.current >= 6) ||
        (stage.challenge === 'Beat the elite guard' && finalPower >= stage.bonusEnemy.power);

      const stars = won
        ? challengeComplete || finalPower >= stage.targetPower
          ? 3
          : finalPower >= stage.recommendedPower
            ? 2
            : 1
        : 0;
      const bonusMult = 1 + saveRef.current.upgrades.bonus * 0.12;
      const reward = Math.round((won ? 60 + stageId * 10 + stars * 25 : 15) * bonusMult);

      setResult({
        victory: won,
        stars,
        reward,
        finalPower,
        message: won
          ? ar
            ? 'تم فتح الطابق!'
            : 'FLOOR CONQUERED!'
          : ar
            ? 'قوة جيشك لم تكن كافية'
            : 'POWER TOO LOW',
      });
      if (won) {
        sound.playVictory();
        sound.haptic([20, 35, 45]);
      } else {
        sound.playExplosion();
        sound.haptic([30, 30, 40]);
      }
      setScreen('result');
      setPaused(false);

      if (won) {
        setSave((current) => {
          const previous = current.stageStars[String(stageId)] || 0;
          const earned = Math.max(0, stars - previous);
          const sameDay = current.dailyDate === todayKey;
          return {
            ...current,
            highestStage: Math.max(current.highestStage, Math.min(30, stageId + 1)),
            stars: current.stars + earned,
            stageStars: { ...current.stageStars, [String(stageId)]: Math.max(previous, stars) },
            coins: current.coins + reward,
            dailyDate: todayKey,
            dailyFloorsCleared: sameDay ? current.dailyFloorsCleared + 1 : 1,
            dailyBosses: sameDay ? current.dailyBosses + (isBoss ? 1 : 0) : isBoss ? 1 : 0,
            dailyPositiveGates: sameDay ? current.dailyPositiveGates : 0,
            dailyClaimed: sameDay ? current.dailyClaimed : [],
          };
        });
        onPlatformRunComplete('hero-tower-math', 35 + stars * 15);
      } else {
        setSave((current) => ({ ...current, coins: current.coins + reward }));
      }
    },
    [ar, isBoss, onPlatformRunComplete, stage, stageId, todayKey]
  );

  const resolveGate = useCallback(
    (_pairIdx: number, side: 0 | 1) => {
      if (resolvedRef.current) return;
      const gate = gatesRef.current[side];
      const prev = powerRef.current;
      const next = applyGate(prev, gate);
      const positive = next >= prev;

      if (next > prev) {
        positiveGatesRef.current += 1;
        setSave((current) => {
          const sameDay = current.dailyDate === todayKey;
          return {
            ...current,
            dailyDate: todayKey,
            dailyFloorsCleared: sameDay ? current.dailyFloorsCleared : 0,
            dailyPositiveGates: sameDay ? current.dailyPositiveGates + 1 : 1,
            dailyBosses: sameDay ? current.dailyBosses : 0,
            dailyClaimed: sameDay ? current.dailyClaimed : [],
          };
        });
      }

      if (gate.operation === 'shield') {
        const nextShield = shieldRef.current + 1;
        shieldRef.current = nextShield;
        setShield(nextShield);
        sceneRef.current?.setShield(nextShield);
      }

      powerRef.current = next;
      setPower(next);
      setChoiceIndex(side);
      const nextCount = choiceCountRef.current + 1;
      choiceCountRef.current = nextCount;
      setChoiceCount(nextCount);

      sceneRef.current?.setPower(next);
      sceneRef.current?.burstGateEffect(side, positive);
      flashNotice(`${formatGate(gate)} → ${next.toLocaleString()}`);
      sound.unlock();
      sound.playGateBuff(positive);
      sound.haptic(positive ? 12 : [20, 25]);

      const nextPair = makeGatePair(next, stageId, nextCount);
      gatesRef.current = nextPair;
      setGates(nextPair);
      sceneRef.current?.updateUpcomingGatePair(nextPair);
    },
    [flashNotice, stageId, todayKey]
  );

  const resolveMinion = useCallback(
    (minionPower: number) => {
      if (resolvedRef.current) return;
      const cur = powerRef.current;
      if (cur >= minionPower) {
        const absorb = Math.max(4, Math.round(minionPower * 0.35));
        const next = cur + absorb;
        powerRef.current = next;
        setPower(next);
        sceneRef.current?.setPower(next);
        flashNotice(ar ? `سحقت الحارس! +${absorb}` : `CRUSHED! +${absorb} POWER`);
        sound.playHit(true);
        sound.haptic(16);
      } else if (shieldRef.current > 0) {
        const nextShield = shieldRef.current - 1;
        shieldRef.current = nextShield;
        setShield(nextShield);
        sceneRef.current?.setShield(nextShield);
        flashNotice(ar ? 'الدرع حماك من الوحش!' : 'SHIELD BLOCKED MONSTER!');
        sound.playGateBuff(true);
      } else {
        const loss = Math.max(3, Math.ceil(cur * 0.16));
        const next = Math.max(1, cur - loss);
        powerRef.current = next;
        setPower(next);
        sceneRef.current?.setPower(next);
        flashNotice(ar ? `وحش أقوى! -${loss}` : `OUTPOWERED! -${loss}`);
        sound.playHit(false);
        sound.haptic([24, 24]);
      }
    },
    [ar, flashNotice]
  );

  const resolveHazard = useCallback(() => {
    if (resolvedRef.current) return;
    if (shieldRef.current > 0) {
      const nextShield = shieldRef.current - 1;
      shieldRef.current = nextShield;
      setShield(nextShield);
      sceneRef.current?.setShield(nextShield);
      flashNotice(ar ? 'الدرع صدّ الفخ!' : 'SHIELD BLOCKED TRAP!');
      sound.playGateBuff(true);
    } else {
      const damage = Math.max(2, Math.ceil(powerRef.current * 0.12));
      const next = Math.max(1, powerRef.current - damage);
      powerRef.current = next;
      setPower(next);
      sceneRef.current?.setPower(next);
      flashNotice(ar ? `فخ! -${damage} قوة` : `TRAP HIT! -${damage}`);
      sound.playGateBuff(false);
    }
    sound.haptic([18, 28, 18]);
  }, [ar, flashNotice]);

  const resolveGateRef = useRef(resolveGate);
  const resolveMinionRef = useRef(resolveMinion);
  const resolveHazardRef = useRef(resolveHazard);
  const finishRunRef = useRef(finishRun);
  resolveGateRef.current = resolveGate;
  resolveMinionRef.current = resolveMinion;
  resolveHazardRef.current = resolveHazard;
  finishRunRef.current = finishRun;

  const startRun = useCallback((overrideStageId?: number | unknown) => {
    sound.unlock();
    const targetStageId = typeof overrideStageId === 'number' ? overrideStageId : stageId;
    if (targetStageId !== stageId) setStageId(targetStageId);
    const targetStage = getStage(targetStageId);
    const start = targetStage.startPower + saveRef.current.upgrades.power * 5;
    const initShield = saveRef.current.upgrades.shield;
    const initPair = makeGatePair(start, targetStageId, 0);

    powerRef.current = start;
    shieldRef.current = initShield;
    gatesRef.current = initPair;
    choiceCountRef.current = 0;
    positiveGatesRef.current = 0;
    resolvedRef.current = false;

    setPower(start);
    setShield(initShield);
    setGates(initPair);
    setChoiceIndex(0);
    setChoiceCount(0);
    setRunProgress(0);
    setNotice('');
    setResult(null);
    setPaused(false);
    setScreen('run');
  }, [stageId]);

  // Mount 3D scene during run
  useEffect(() => {
    if (screen !== 'run' || !hostRef.current) return;
    const scene = new HeroTowerScene(
      hostRef.current,
      {
        themeColor: stage.themeColor,
        enemyKind: isBoss ? 'guardian' : stage.enemy.kind,
        isBoss,
        startPower: powerRef.current,
        encounterPower: encounter.power,
        initialPair: gatesRef.current,
        pairCount: PAIR_COUNT,
      },
      {
        onGate: (pairIdx, side) => resolveGateRef.current(pairIdx, side),
        onMinionHit: (minionPower) => resolveMinionRef.current(minionPower),
        onHazard: () => resolveHazardRef.current(),
        onBossApproach: () => {
          flashNotice(ar ? 'مبارزة الزعيم!' : 'BOSS DUEL!');
          sound.playUltimate();
          sound.haptic([25, 35, 25]);
        },
        onFinish: () => {
          const target = isBoss ? stage.boss : stage.enemy;
          let combat = resolveCombat(powerRef.current, target);
          if (!combat.victory && shieldRef.current > 0) {
            combat = resolveCombat(powerRef.current + Math.ceil(target.power * 0.2), target);
            const nextShield = shieldRef.current - 1;
            shieldRef.current = nextShield;
            setShield(nextShield);
          }
          const finalPower = Math.max(1, combat.remainingPower + saveRef.current.upgrades.bonus * 3);
          finishRunRef.current(combat.victory, finalPower);
        },
      }
    );
    scene.setShield(shieldRef.current);
    sceneRef.current = scene;

    const progressTimer = window.setInterval(() => {
      if (sceneRef.current) setRunProgress(sceneRef.current.getProgress());
    }, 100);

    return () => {
      window.clearInterval(progressTimer);
      scene.destroy();
      sceneRef.current = null;
    };
  }, [ar, encounter.power, flashNotice, isBoss, screen, stage.boss, stage.enemy, stage.themeColor]);

  useEffect(() => {
    sceneRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    const syncVisibility = () =>
      sceneRef.current?.setPaused(paused || document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, [paused]);

  const claimDaily = (id: string, reward: number) => {
    if (save.dailyClaimed.includes(id)) return;
    const prog =
      id === 'floor_1'
        ? save.dailyFloorsCleared
        : id === 'gates_5'
          ? save.dailyPositiveGates
          : save.dailyBosses;
    const target = id === 'gates_5' ? 5 : 1;
    if (prog < target) return;
    setSave((current) => ({
      ...current,
      coins: current.coins + reward,
      dailyClaimed: [...current.dailyClaimed, id],
    }));
    sound.playVictory();
  };

  const buyUpgrade = (key: keyof Save['upgrades']) => {
    const level = save.upgrades[key];
    const cost = 90 + level * 110;
    if (save.coins < cost || level >= 5) return;
    sound.unlock();
    sound.playGateBuff(true);
    setSave((current) => ({
      ...current,
      coins: current.coins - cost,
      upgrades: { ...current.upgrades, [key]: current.upgrades[key] + 1 },
    }));
  };

  const toggleMute = () => {
    sound.setMuted(!muted);
    setMuted(!muted);
  };

  const setStage = (id: number) => {
    if (id <= save.highestStage) setStageId(id);
  };

  const towerGroups = useMemo(
    () => Array.from({ length: 5 }, (_, i) => TOWER_STAGES.filter((s) => s.tower === i + 1)),
    []
  );

  const canBeatEncounter = power >= encounter.power;

  return (
    <div className="htm-shell" dir={ar ? 'rtl' : 'ltr'}>
      <header className="htm-topbar">
        <button
          type="button"
          className="htm-icon-btn"
          onClick={screen === 'run' ? () => setPaused(true) : onExitToHub}
          aria-label="Back"
        >
          <ArrowLeft size={16} />
        </button>

        <div className="htm-brand">
          <Crown color="#fbbf24" size={20} />
          <div>
            <b>HERO TOWER</b>
            <small>MATH 3D</small>
          </div>
        </div>

        <div className="htm-resources">
          <span className="htm-res-pill">⭐ {save.stars}</span>
          <span className="htm-res-pill">🪙 {save.coins.toLocaleString()}</span>
        </div>

        <button
          type="button"
          className="htm-icon-btn"
          onClick={() => onOpenBugReport({ gameId: 'hero-tower-math', stage: stageId })}
          aria-label="Report a bug"
        >
          <Bug size={15} />
        </button>
        <button
          type="button"
          className="htm-icon-btn"
          onClick={() => setShowLeaderboard(true)}
          aria-label="Leaderboard"
        >
          <Trophy size={15} />
        </button>
        <button type="button" className="htm-icon-btn" onClick={toggleMute} aria-label="Audio">
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
      </header>

      {/* Campaign Map */}
      {screen === 'map' && (
        <main className="htm-map">
          <section className="htm-hero-banner">
            <img
              src="/icons/hero-tower-math-cover.png"
              alt="Hero Tower Math 3D"
              className="htm-banner-art"
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <span className="htm-kicker">{ar ? 'مغامرة الأبراج' : 'THE ROYAL ASCENT'}</span>
              <h1>{ar ? 'برج الأبطال الحسابي' : 'Hero Tower Math 3D'}</h1>
              <p>
                {ar
                  ? `الطابق المختار: ${stage.name} • قوة الخصم ${encounter.power}`
                  : `Selected: ${stage.name} • Boss ${encounter.power}`}
              </p>
            </div>
          </section>

          <div className="htm-map-actions">
            <button type="button" className="htm-primary" onClick={startRun}>
              <Play size={17} fill="currentColor" />
              <span>
                {ar ? `ابدأ الطابق ${stageId}` : `PLAY FLOOR ${stageId}`}
              </span>
            </button>
            <button type="button" className="htm-secondary" onClick={() => setScreen('upgrade')}>
              <Zap size={16} color="#fbbf24" />
              <span>{ar ? 'التطوير' : 'ARMORY'}</span>
            </button>
          </div>

          <section className="htm-daily-card">
            <div className="htm-section-heading" style={{ marginTop: 0 }}>
              <h2>{ar ? '🎯 مهام اليوم' : '🎯 DAILY MISSIONS'}</h2>
              <span>
                {save.dailyClaimed.length}/3 {ar ? 'مكتملة' : 'CLAIMED'}
              </span>
            </div>
            {[
              {
                id: 'floor_1',
                title: ar ? 'أكمل طابقاً واحداً' : 'Clear one floor',
                progress: save.dailyFloorsCleared,
                target: 1,
                reward: 50,
              },
              {
                id: 'gates_5',
                title: ar ? 'اختر 5 بوابات مفيدة' : 'Choose 5 positive gates',
                progress: save.dailyPositiveGates,
                target: 5,
                reward: 70,
              },
              {
                id: 'boss_1',
                title: ar ? 'اهزم حارس برج' : 'Defeat a tower guardian',
                progress: save.dailyBosses,
                target: 1,
                reward: 120,
              },
            ].map((mission) => (
              <div className="htm-daily-row" key={mission.id}>
                <div>
                  <b>{mission.title}</b>
                  <small>
                    {Math.min(mission.progress, mission.target)}/{mission.target} • 🪙{' '}
                    {mission.reward}
                  </small>
                  <div className="htm-daily-track">
                    <i style={{ width: `${Math.min(100, (mission.progress / mission.target) * 100)}%` }} />
                  </div>
                </div>
                <button
                  type="button"
                  className="htm-claim-btn"
                  disabled={
                    save.dailyClaimed.includes(mission.id) || mission.progress < mission.target
                  }
                  onClick={() => claimDaily(mission.id, mission.reward)}
                >
                  {save.dailyClaimed.includes(mission.id) ? '✓' : ar ? 'استلام' : 'CLAIM'}
                </button>
              </div>
            ))}
          </section>

          <div className="htm-section-heading">
            <h2>{ar ? 'اختر برجك' : 'CAMPAIGN TOWERS'}</h2>
            <span>
              {save.highestStage}/30 {ar ? 'مفتوح' : 'UNLOCKED'}
            </span>
          </div>

          <div className="htm-tower-grid">
            {towerGroups.map((group, index) => {
              const hex = `#${group[0].themeColor.toString(16).padStart(6, '0')}`;
              return (
                <section className="htm-tower-card" key={index} style={{ borderColor: `${hex}88` }}>
                  <div
                    className="htm-tower-art"
                    style={{ background: `linear-gradient(135deg, ${hex}55, #0f1f38)` }}
                  >
                    <span className="htm-tower-emblem">{TOWER_EMBLEMS[index]}</span>
                    <span className="htm-tower-badge">TOWER {index + 1}</span>
                  </div>
                  <b>{group[0].name.split(' • ')[0]}</b>
                  <small>{group[0].theme}</small>
                  <div className="htm-floor-list">
                    {group.map((floor) => {
                      const stars = save.stageStars[String(floor.id)] || 0;
                      const locked = floor.id > save.highestStage;
                      return (
                        <button
                          key={floor.id}
                          type="button"
                          disabled={locked}
                          className={stageId === floor.id ? 'selected' : ''}
                          onClick={() => setStage(floor.id)}
                        >
                          {locked ? '🔒' : `${floor.floor}${stars ? ` ${'★'.repeat(stars)}` : ''}`}
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          <div className="htm-footer-note">30 FLOORS • 5 KINGDOMS • 5 GUARDIANS</div>
        </main>
      )}

      {/* Upgrades Armory */}
      {screen === 'upgrade' && (
        <main className="htm-upgrades">
          <button
            type="button"
            className="htm-secondary"
            style={{ marginBottom: 14, height: 40 }}
            onClick={() => setScreen('map')}
          >
            <ArrowLeft size={16} />
            <span>{ar ? 'رجوع' : 'BACK'}</span>
          </button>
          <h1 style={{ margin: '0 0 12px', fontSize: 22 }}>{ar ? 'قاعة التطوير' : 'ROYAL ARMORY'}</h1>
          {(
            [
              {
                key: 'power',
                icon: '⚔️',
                title: ar ? 'قوة البداية' : 'Starting Power',
                desc: ar ? '+5 قوة في بداية كل طابق' : '+5 starting power per floor',
              },
              {
                key: 'shield',
                icon: '🛡️',
                title: ar ? 'درع الحارس' : 'Guardian Shield',
                desc: ar ? 'يمتص الفخاخ والهجمات' : 'Blocks traps & monster strikes',
              },
              {
                key: 'bonus',
                icon: '💎',
                title: ar ? 'قوة المكافآت' : 'Treasure Mastery',
                desc: ar ? '+12% ذهب وقوة إضافية' : '+12% gold & bonus finishing power',
              },
            ] as const
          ).map((item) => {
            const lvl = save.upgrades[item.key];
            const cost = 90 + lvl * 110;
            return (
              <div className="htm-upgrade-row" key={item.key}>
                <span>{item.icon}</span>
                <div>
                  <b>
                    {item.title} • Lv.{lvl}/5
                  </b>
                  <small>{item.desc}</small>
                </div>
                <button
                  type="button"
                  className="htm-claim-btn"
                  disabled={lvl >= 5 || save.coins < cost}
                  onClick={() => buyUpgrade(item.key)}
                >
                  {lvl >= 5 ? 'MAX' : `🪙 ${cost}`}
                </button>
              </div>
            );
          })}
        </main>
      )}

      {/* Full-Viewport 3D Run */}
      {screen === 'run' && (
        <main className="htm-run">
          <div className="htm-canvas-wrap">
            <div className="htm-canvas" ref={hostRef} />
          </div>

          <div className="htm-run-hud">
            <div className="htm-hud-card">
              <small>{stage.name}</small>
              <b>
                ⚡ {power.toLocaleString()} {shield > 0 ? `• 🛡 ${shield}` : ''}
              </b>
              <span
                className="htm-enemy-readout"
                style={{ color: canBeatEncounter ? '#86efac' : '#fca5a5' }}
              >
                {isBoss ? '👑' : '⚔️'} {encounter.name}: {encounter.power.toLocaleString()}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="htm-hud-card" style={{ padding: '6px 9px', fontSize: 12, fontWeight: 900 }}>
                {choiceCount}/{PAIR_COUNT}
              </span>
              <button
                type="button"
                className="htm-icon-btn"
                onClick={() => setPaused(true)}
                aria-label="Pause"
              >
                <Pause size={15} />
              </button>
            </div>
          </div>

          <div className="htm-progress-bar">
            <i style={{ width: `${Math.round(runProgress * 100)}%` }} />
          </div>

          {notice && <div className="htm-notice">{notice}</div>}

          <div className="htm-choice-dock">
            <div className="htm-gate-buttons">
              {gates.map((gate, index) => {
                const side = index === 1 ? 1 : 0;
                const cls =
                  gate.operation === 'multiply' || gate.operation === 'percent'
                    ? 'multiply'
                    : gate.operation === 'subtract' || gate.operation === 'divide'
                      ? 'bad'
                      : '';
                return (
                  <button
                    key={gate.id}
                    type="button"
                    className={`${cls} ${choiceIndex === side ? 'chosen' : ''}`}
                    onClick={() => {
                      setChoiceIndex(side);
                      sceneRef.current?.setLane(side);
                    }}
                  >
                    <small>
                      {ar ? (side === 0 ? 'يسار' : 'يمين') : side === 0 ? 'LEFT LANE' : 'RIGHT LANE'}
                    </small>
                    <b>{formatGate(gate)}</b>
                    <strong>→ {gate.result.toLocaleString()}</strong>
                  </button>
                );
              })}
            </div>
          </div>
        </main>
      )}

      {/* Result Modal */}
      {screen === 'result' && result && (
        <div className="htm-modal-layer">
          <section className="htm-result-card">
            <div className="htm-result-icon">{result.victory ? '🏆' : '🛡️'}</div>
            <span className="htm-kicker">{result.victory ? 'VICTORY' : 'DEFEAT'}</span>
            <h1>{result.message}</h1>
            {result.victory && (
              <div className="htm-result-stars">
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    fill={n <= result.stars ? '#fbbf24' : 'transparent'}
                    color={n <= result.stars ? '#fbbf24' : '#475569'}
                    size={34}
                  />
                ))}
              </div>
            )}
            <p style={{ color: '#cbd5e1', margin: '6px 0' }}>
              {ar ? 'القوة النهائية' : 'FINAL POWER'}:{' '}
              <b style={{ color: '#fde047' }}>{result.finalPower.toLocaleString()}</b>
            </p>
            <p style={{ color: '#fef08a', fontWeight: 900, fontSize: 18, margin: '4px 0 16px' }}>
              🪙 +{result.reward}
            </p>
            <div className="htm-map-actions" style={{ marginBottom: 8 }}>
              {result.victory && stageId < 30 ? (
                <>
                  <button type="button" className="htm-primary" onClick={() => startRun(stageId + 1)}>
                    <span>{ar ? `الطابق ${stageId + 1}` : `NEXT FLOOR ${stageId + 1}`}</span>
                  </button>
                  <button type="button" className="htm-secondary" onClick={() => startRun(stageId)}>
                    <RotateCcw size={15} />
                    <span>{ar ? 'إعادة' : 'RETRY'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="htm-primary" onClick={() => startRun(stageId)}>
                    <RotateCcw size={15} />
                    <span>{ar ? 'إعادة' : 'RETRY'}</span>
                  </button>
                  {stageId < Math.min(30, save.highestStage) && (
                    <button type="button" className="htm-secondary" onClick={() => startRun(stageId + 1)}>
                      <span>{ar ? `الطابق ${stageId + 1}` : `NEXT ${stageId + 1}`}</span>
                    </button>
                  )}
                </>
              )}
            </div>
            <div className="htm-map-actions" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className="htm-secondary"
                style={{ width: '100%' }}
                onClick={() => {
                  setStageId(Math.min(30, stageId + (result.victory ? 1 : 0)));
                  setScreen('map');
                }}
              >
                <span>{ar ? 'الخريطة' : 'STAGE MAP'}</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {showLeaderboard && (
        <LeaderboardModal
          gameId="hero-tower-math"
          currentUid={user?.uid}
          isAr={ar}
          onClose={() => setShowLeaderboard(false)}
        />
      )}

      {paused && screen === 'run' && (
        <div className="htm-modal-layer">
          <section className="htm-pause-card">
            <button type="button" className="htm-close" onClick={() => setPaused(false)}>
              <X size={16} />
            </button>
            <h1>{ar ? 'اللعبة متوقفة' : 'PAUSED'}</h1>
            <button type="button" className="htm-primary" onClick={() => setPaused(false)}>
              <Play size={16} fill="currentColor" />
              <span>{ar ? 'استكمال' : 'RESUME'}</span>
            </button>
            <button
              type="button"
              className="htm-secondary"
              onClick={() => {
                setPaused(false);
                setScreen('map');
              }}
            >
              <ArrowLeft size={16} />
              <span>{ar ? 'الخروج للخريطة' : 'EXIT TO MAP'}</span>
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
