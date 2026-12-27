import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bug,
  ChevronRight,
  Globe,
  Map,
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
import {
  auth,
  saveCrowdClashProfile,
  sendPresencePing,
  subscribeToCrowdClashProfile,
  syncCrowdClashLeaderboard,
  type CrowdClashProfileDoc,
} from '../../firebase';
import type { GameShellProps } from '../../platform/types';
import type { Lang } from '../../shared/data/platformData';
import { sound } from '../../game/sound';
import {
  CROWD_STAGES,
  getCrowdStage,
  getUpgradeCost,
  loadCrowdSave,
  persistCrowdSave,
  type CrowdSave,
  type CrowdUpgrades,
} from './data';
import { CrowdClashEngine, type CrowdHudSnapshot, type CrowdPhase } from './CrowdClashEngine';
import './crowd-clash.css';

interface ToastState {
  id: number;
  text: string;
  kind: 'good' | 'bad' | 'gold';
}

interface ResultState {
  victory: boolean;
  survivingArmy: number;
  runCoins: number;
  stars: number;
}

export default function CrowdClashGame({
  user,
  lang,
  setLang,
  onExitToHub,
  onOpenBugReport,
  onPlatformRunComplete,
}: GameShellProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<CrowdClashEngine | null>(null);
  const toastSeq = useRef(0);
  const createdAtRef = useRef<string>(new Date().toISOString());

  const isAr = lang === 'ar';

  const [save, setSave] = useState<CrowdSave>(() => loadCrowdSave());
  const saveRef = useRef(save);
  saveRef.current = save;
  const [cloudReady, setCloudReady] = useState(!user);

  const [selectedStageId, setSelectedStageId] = useState(() => loadCrowdSave().highestStage);
  const stage = getCrowdStage(selectedStageId);

  const [hud, setHud] = useState<CrowdHudSnapshot>({
    phase: 'ready',
    army: 10 + save.upgrades.startSquad * 2,
    enemy: stage.enemyCount,
    enemyMax: stage.enemyCount,
    progress: 0,
    runCoins: 0,
    bossHpRatio: 1,
  });

  const [muted, setMuted] = useState(sound.muted);
  const [paused, setPaused] = useState(false);
  const [drawer, setDrawer] = useState<'none' | 'upgrades' | 'stages'>('none');
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);

  const toCloudProfile = useCallback(
    (value: CrowdSave, uid: string, displayName: string): CrowdClashProfileDoc => {
      const stageStars: Record<string, number> = {};
      for (let i = 1; i <= CROWD_STAGES.length; i += 1) {
        const key = `s${i}`;
        const v = Number(value.stageStars[key]) || 0;
        if (v > 0) stageStars[key] = Math.min(3, Math.max(0, Math.round(v)));
      }
      const totalStars = Object.values(stageStars).reduce((s, v) => s + v, 0);
      return {
        ownerId: uid,
        displayName: (displayName || 'Player').slice(0, 50),
        highestStage: Math.max(1, Math.min(CROWD_STAGES.length, Math.round(value.highestStage || 1))),
        totalStars,
        coins: Math.max(0, Math.min(9999999, Math.round(value.coins || 0))),
        stageStars,
        upgrades: {
          startArmy: Math.max(0, Math.min(10, Math.round(value.upgrades.startSquad || 0))),
          gateBonus: Math.max(0, Math.min(10, Math.round(value.upgrades.power || 0))),
          coinBoost: Math.max(0, Math.min(10, Math.round(value.upgrades.coinBonus || 0))),
        },
        createdAt: createdAtRef.current,
        updatedAt: new Date().toISOString(),
      };
    },
    []
  );

  // Cloud profile subscription & initial merge
  useEffect(() => {
    if (!user) {
      setCloudReady(true);
      return;
    }
    setCloudReady(false);
    let firstSnapshot = true;
    const unsub = subscribeToCrowdClashProfile(
      user.uid,
      (remote) => {
        if (remote) {
          createdAtRef.current = remote.createdAt || createdAtRef.current;
          const remoteSave: CrowdSave = {
            highestStage: Math.max(1, Math.min(CROWD_STAGES.length, remote.highestStage || 1)),
            totalStars: remote.totalStars || 0,
            coins: remote.coins ?? 120,
            stageStars: remote.stageStars || {},
            upgrades: {
              startSquad: Math.max(0, Math.min(8, remote.upgrades?.startArmy || 0)),
              power: Math.max(0, Math.min(8, remote.upgrades?.gateBonus || 0)),
              coinBonus: Math.max(0, Math.min(8, remote.upgrades?.coinBoost || 0)),
            },
          };
          if (firstSnapshot) {
            const local = saveRef.current;
            const mergedStars: Record<string, number> = { ...remoteSave.stageStars };
            for (const [k, v] of Object.entries(local.stageStars)) {
              mergedStars[k] = Math.max(mergedStars[k] || 0, Number(v) || 0);
            }
            const merged: CrowdSave = {
              highestStage: Math.max(local.highestStage, remoteSave.highestStage),
              totalStars: Object.values(mergedStars).reduce((s, v) => s + v, 0),
              coins: Math.max(local.coins, remoteSave.coins),
              stageStars: mergedStars,
              upgrades: {
                startSquad: Math.max(local.upgrades.startSquad, remoteSave.upgrades.startSquad),
                power: Math.max(local.upgrades.power, remoteSave.upgrades.power),
                coinBonus: Math.max(local.upgrades.coinBonus, remoteSave.upgrades.coinBonus),
              },
            };
            setSave(merged);
            setSelectedStageId(merged.highestStage);
            if (engineRef.current && hud.phase === 'ready') {
              engineRef.current.loadStage(getCrowdStage(merged.highestStage), merged.upgrades);
            }
          } else {
            setSave((cur) => (JSON.stringify(cur) === JSON.stringify(remoteSave) ? cur : remoteSave));
          }
        }
        firstSnapshot = false;
        setCloudReady(true);
      },
      () => setCloudReady(true)
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    persistCrowdSave(save);
    if (!user || !cloudReady) return;
    const doc = toCloudProfile(save, user.uid, user.displayName || 'Player');
    void saveCrowdClashProfile(doc).catch((err) =>
      console.warn('Crowd Clash cloud save skipped:', err)
    );
  }, [cloudReady, save, toCloudProfile, user]);

  useEffect(() => {
    sendPresencePing({
      gameId: 'crowd-clash',
      mode: hud.phase === 'ready' ? 'lobby' : 'run',
      stage: selectedStageId,
    });
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        sendPresencePing({
          gameId: 'crowd-clash',
          mode: hud.phase === 'ready' ? 'lobby' : 'run',
          stage: selectedStageId,
        });
      }
    }, 30000);
    return () => window.clearInterval(id);
  }, [hud.phase, selectedStageId]);

  useEffect(() => {
    return () => sound.setMusicMode('none');
  }, []);

  const showToast = useCallback((text: string, kind: 'good' | 'bad' | 'gold') => {
    const id = ++toastSeq.current;
    setToast({ id, text, kind });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 920);
  }, []);

  const handleFinish = useCallback(
    (res: ResultState) => {
      setResult(res);
      setPaused(false);

      const cur = saveRef.current;
      const key = `s${selectedStageId}`;
      const prevStars = cur.stageStars[key] || 0;
      const nextStageStars = res.victory
        ? { ...cur.stageStars, [key]: Math.max(prevStars, res.stars) }
        : cur.stageStars;
      const totalStars = Object.values(nextStageStars).reduce((s, v) => s + v, 0);
      const nextHighest = res.victory
        ? Math.min(CROWD_STAGES.length, Math.max(cur.highestStage, selectedStageId + 1))
        : cur.highestStage;

      const nextSave: CrowdSave = {
        ...cur,
        highestStage: nextHighest,
        totalStars,
        coins: cur.coins + res.runCoins,
        stageStars: nextStageStars,
      };
      setSave(nextSave);

      if (res.victory) {
        onPlatformRunComplete('crowd-clash', 35 + selectedStageId * 9 + res.stars * 12);
        const liveUser = auth.currentUser;
        if (liveUser) {
          void syncCrowdClashLeaderboard(
            toCloudProfile(nextSave, liveUser.uid, liveUser.displayName || 'Player')
          );
        }
      }
    },
    [onPlatformRunComplete, selectedStageId, toCloudProfile]
  );

  const finishRef = useRef(handleFinish);
  finishRef.current = handleFinish;

  // Boot 3D Engine once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const engine = new CrowdClashEngine(host, {
      onHud: (snap) => setHud(snap),
      onToast: showToast,
      onFinish: (res) => finishRef.current(res),
    });
    engineRef.current = engine;
    engine.loadStage(getCrowdStage(selectedStageId), saveRef.current.upgrades);
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reloadStage = useCallback((id: number, customUpgrades?: CrowdUpgrades) => {
    const st = getCrowdStage(id);
    setSelectedStageId(id);
    setResult(null);
    setPaused(false);
    setDrawer('none');
    engineRef.current?.loadStage(st, customUpgrades || saveRef.current.upgrades);
  }, []);

  const handleStart = () => {
    sound.unlock();
    setResult(null);
    setDrawer('none');
    setPaused(false);
    engineRef.current?.startRun();
  };

  const handleTogglePause = () => {
    if (hud.phase !== 'running' && hud.phase !== 'clash') return;
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  };

  const handleToggleMute = () => {
    const next = !muted;
    sound.setMuted(next);
    setMuted(next);
  };

  const handleLangToggle = () => {
    const next: Lang = isAr ? 'en' : 'ar';
    setLang(next);
  };

  const handleBuyUpgrade = (key: keyof CrowdUpgrades) => {
    const lvl = save.upgrades[key];
    const cost = getUpgradeCost(lvl);
    if (lvl >= 8 || save.coins < cost) return;
    sound.unlock();
    sound.playGateBuff(true);
    const nextUpgrades: CrowdUpgrades = { ...save.upgrades, [key]: lvl + 1 };
    const nextSave: CrowdSave = {
      ...save,
      coins: save.coins - cost,
      upgrades: nextUpgrades,
    };
    setSave(nextSave);
    if (hud.phase === 'ready') {
      engineRef.current?.loadStage(stage, nextUpgrades);
    }
  };

  const phase: CrowdPhase = hud.phase;
  const allyRatioPct = Math.round((hud.army / Math.max(1, hud.army + hud.enemy)) * 100);

  return (
    <div className="cc-shell" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Live 3D World */}
      <div ref={hostRef} className="cc-canvas-host" />

      {/* Floating Top Bar */}
      <header className="cc-topbar">
        <button
          type="button"
          className="cc-icon-btn"
          onClick={phase === 'running' || phase === 'clash' ? handleTogglePause : onExitToHub}
          aria-label="Back"
        >
          <ArrowLeft size={16} />
        </button>

        <div className="cc-top-center">
          <div className="cc-stage-pill">
            <span>
              {isAr ? `المرحلة ${stage.id}` : `STAGE ${stage.id}`}/{CROWD_STAGES.length}
            </span>
            <span>•</span>
            <span>{isAr ? stage.nameAr : stage.nameEn}</span>
          </div>
          {(phase === 'running' || phase === 'clash') && (
            <div className="cc-progress-track">
              <div className="cc-progress-fill" style={{ width: `${Math.round(hud.progress * 100)}%` }} />
            </div>
          )}
        </div>

        <div className="cc-coin-pill">
          <span>🪙</span>
          <span>{(save.coins + (phase === 'running' || phase === 'clash' ? hud.runCoins : 0)).toLocaleString()}</span>
        </div>

        <button
          type="button"
          className="cc-icon-btn"
          onClick={() => onOpenBugReport({ gameId: 'crowd-clash', stage: selectedStageId })}
          aria-label="Report a bug"
        >
          <Bug size={15} />
        </button>
        <button
          type="button"
          className="cc-icon-btn"
          onClick={() => setShowLeaderboard(true)}
          aria-label="Leaderboard"
        >
          <Trophy size={15} />
        </button>
        <button type="button" className="cc-icon-btn" onClick={handleToggleMute} aria-label="Audio">
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
      </header>

      {/* Live Squad vs Enemy Counter during Run */}
      {phase === 'running' && (
        <div className="cc-live-badges">
          <div className="cc-squad-badge ally">
            <span>🛡️</span>
            <span>{hud.army}</span>
          </div>
          <div className="cc-squad-badge foe">
            <span>☠️</span>
            <span>{hud.enemy}</span>
          </div>
        </div>
      )}

      {/* Epic Tug-of-War Clash Bar during Final Castle Battle */}
      {phase === 'clash' && (
        <div className="cc-clash-bar">
          <div className="cc-clash-labels">
            <span style={{ color: '#93c5fd' }}>
              🛡️ {hud.army}
            </span>
            <span style={{ color: '#fde047' }}>
              👑 {isAr ? stage.bossAr : stage.bossEn}
            </span>
            <span style={{ color: '#fca5a5' }}>
              {hud.enemy} ☠️
            </span>
          </div>
          <div className="cc-clash-meter">
            <div className="cc-clash-ally" style={{ width: `${allyRatioPct}%` }} />
            <div className="cc-clash-foe" style={{ width: `${100 - allyRatioPct}%` }} />
          </div>
        </div>
      )}

      {/* Floating Feedback Toast */}
      {toast && (
        <div key={toast.id} className={`cc-toast ${toast.kind}`}>
          {toast.text}
        </div>
      )}

      {/* Drag Hint while Running */}
      {phase === 'running' && (
        <div className="cc-drag-hint">
          <span>↔</span>
          <span>{isAr ? 'اسحب لقيادة الجيش' : 'DRAG TO STEER ARMY'}</span>
        </div>
      )}

      {/* Lobby Dock floating over Live 3D Battlefield */}
      {phase === 'ready' && drawer === 'none' && (
        <div className="cc-lobby-dock">
          <div className="cc-title-banner">
            <h1>{isAr ? 'صدام الجيوش 3D' : 'CROWD CLASH 3D'}</h1>
            <p>
              {isAr
                ? `زعيم المرحلة: ${stage.bossAr}`
                : `CASTLE BOSS: ${stage.bossEn}`}
            </p>
          </div>

          <div className="cc-quick-stats">
            <div className="cc-stat-tile">
              <small>{isAr ? 'جيش البداية' : 'START SQUAD'}</small>
              <b>👥 {10 + save.upgrades.startSquad * 2}</b>
            </div>
            <div className="cc-stat-tile">
              <small>{isAr ? 'العدو' : 'DEFENDERS'}</small>
              <b style={{ color: '#fca5a5' }}>☠️ {stage.enemyCount}</b>
            </div>
            <div className="cc-stat-tile">
              <small>{isAr ? 'النجوم' : 'STARS'}</small>
              <b style={{ color: '#fde047' }}>⭐ {save.totalStars}/{CROWD_STAGES.length * 3}</b>
            </div>
          </div>

          <div className="cc-lobby-actions">
            <button type="button" className="cc-sec-btn" onClick={() => setDrawer('upgrades')}>
              <Zap size={16} />
              <span>{isAr ? 'تطوير' : 'UPGRADE'}</span>
            </button>

            <button type="button" className="cc-play-btn" onClick={handleStart}>
              <Play size={18} fill="currentColor" />
              <span>{isAr ? `ابدأ المرحلة ${stage.id}` : `PLAY STAGE ${stage.id}`}</span>
            </button>

            <button type="button" className="cc-sec-btn" onClick={() => setDrawer('stages')} aria-label="Stages">
              <Map size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10.5, color: '#bae6fd', padding: '0 4px' }}>
            <span>{isAr ? '💡 البوابات الخضراء تضاعف جيشك' : '💡 Green gates multiply your army'}</span>
            <button
              type="button"
              onClick={handleLangToggle}
              style={{
                background: 'rgba(15, 35, 61, 0.7)',
                border: '1px solid rgba(186, 230, 253, 0.35)',
                color: '#fff',
                borderRadius: 8,
                padding: '3px 8px',
                fontSize: 10.5,
                fontWeight: 900,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
              }}
            >
              <Globe size={11} />
              {isAr ? 'EN' : 'عربي'}
            </button>
          </div>
        </div>
      )}

      {/* Upgrades Drawer */}
      {drawer === 'upgrades' && (
        <div className="cc-modal-layer">
          <div className="cc-modal">
            <button type="button" className="cc-modal-close" onClick={() => setDrawer('none')}>
              <X size={16} />
            </button>
            <h2>{isAr ? 'تطوير الجيش' : 'ARMY UPGRADES'}</h2>
            <div className="cc-modal-sub">🪙 {save.coins.toLocaleString()}</div>

            <div className="cc-upgrade-list">
              {(
                [
                  {
                    key: 'startSquad',
                    ico: '👥',
                    title: isAr ? 'جيش البداية' : 'Starting Squad',
                    desc: isAr ? '+2 جنود في بداية كل مرحلة' : '+2 knights at the start of every run',
                  },
                  {
                    key: 'power',
                    ico: '⚔️',
                    title: isAr ? 'قوة السيوف' : 'Knight Strength',
                    desc: isAr ? '+12% قوة في الاشتباكات والقلعة' : '+12% clash strength vs enemies',
                  },
                  {
                    key: 'coinBonus',
                    ico: '🪙',
                    title: isAr ? 'مكافآت الذهب' : 'Gold Bonus',
                    desc: isAr ? '+20% ذهب من المراحل والعملات' : '+20% coins earned per run',
                  },
                ] as const
              ).map((item) => {
                const lvl = save.upgrades[item.key];
                const cost = getUpgradeCost(lvl);
                const maxed = lvl >= 8;
                return (
                  <div className="cc-upgrade-item" key={item.key}>
                    <div className="cc-upgrade-ico">{item.ico}</div>
                    <div className="cc-upgrade-info">
                      <b>
                        {item.title} • Lv.{lvl}
                      </b>
                      <small>{item.desc}</small>
                    </div>
                    <button
                      type="button"
                      className="cc-buy-btn"
                      disabled={maxed || save.coins < cost}
                      onClick={() => handleBuyUpgrade(item.key)}
                    >
                      {maxed ? 'MAX' : `🪙 ${cost}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Stage Selector Drawer */}
      {drawer === 'stages' && (
        <div className="cc-modal-layer">
          <div className="cc-modal">
            <button type="button" className="cc-modal-close" onClick={() => setDrawer('none')}>
              <X size={16} />
            </button>
            <h2>{isAr ? 'اختر المرحلة' : 'SELECT STAGE'}</h2>
            <div className="cc-modal-sub">
              {save.highestStage}/{CROWD_STAGES.length} {isAr ? 'مفتوحة' : 'UNLOCKED'}
            </div>

            <div className="cc-stages-grid">
              {CROWD_STAGES.map((st) => {
                const locked = st.id > save.highestStage;
                const stars = save.stageStars[`s${st.id}`] || 0;
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={locked}
                    className={`cc-stage-card ${st.id === selectedStageId ? 'active' : ''}`}
                    onClick={() => reloadStage(st.id)}
                  >
                    <b>
                      {st.id}. {isAr ? st.nameAr : st.nameEn} {locked ? '🔒' : ''}
                    </b>
                    <small>
                      ☠️ {st.enemyCount} • {stars > 0 ? '★'.repeat(stars) : '☆☆☆'}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && (
        <div className="cc-modal-layer">
          <div className="cc-modal">
            <button type="button" className="cc-modal-close" onClick={handleTogglePause}>
              <X size={16} />
            </button>
            <h2>{isAr ? 'إيقاف مؤقت' : 'PAUSED'}</h2>
            <div className="cc-modal-sub">
              {isAr ? stage.nameAr : stage.nameEn}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <button type="button" className="cc-play-btn" onClick={handleTogglePause}>
                <Play size={16} fill="currentColor" />
                <span>{isAr ? 'استكمال' : 'RESUME'}</span>
              </button>
              <button type="button" className="cc-sec-btn" onClick={() => reloadStage(stage.id)}>
                <RotateCcw size={15} />
                <span>{isAr ? 'إعادة المرحلة' : 'RESTART'}</span>
              </button>
              <button type="button" className="cc-sec-btn" onClick={onExitToHub}>
                <ArrowLeft size={15} />
                <span>{isAr ? 'العودة للألعاب' : 'EXIT TO HUB'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Defeat Modal */}
      {result && (phase === 'won' || phase === 'lost') && (
        <div className="cc-modal-layer">
          <div className="cc-modal">
            <div style={{ fontSize: 52 }}>{result.victory ? '🏆' : '💥'}</div>
            <h2>
              {result.victory
                ? isAr
                  ? 'انتصار ساحق!'
                  : 'CASTLE CRUSHED!'
                : isAr
                  ? 'انهزم الجيش'
                  : 'ARMY DEFEATED'}
            </h2>
            <div className="cc-modal-sub">
              {result.victory
                ? isAr
                  ? 'جيشك اقتحم الحصن بنجاح!'
                  : 'Your knights stormed the fortress!'
                : isAr
                  ? 'اختر بوابات مضاعفة أفضل وطوّر جيشك'
                  : 'Pick stronger gates and upgrade your squad'}
            </div>

            {result.victory && (
              <div className="cc-stars-row">
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    size={34}
                    fill={n <= result.stars ? '#fbbf24' : 'transparent'}
                    color={n <= result.stars ? '#fbbf24' : '#475569'}
                  />
                ))}
              </div>
            )}

            <div className="cc-result-grid">
              <div className="cc-result-box">
                <small>{isAr ? 'الناجون' : 'SURVIVORS'}</small>
                <b style={{ color: '#93c5fd' }}>👥 {result.survivingArmy}</b>
              </div>
              <div className="cc-result-box">
                <small>{isAr ? 'الذهب' : 'GOLD'}</small>
                <b>🪙 +{result.runCoins}</b>
              </div>
              <div className="cc-result-box">
                <small>{isAr ? 'المرحلة' : 'STAGE'}</small>
                <b style={{ color: '#86efac' }}>#{stage.id}</b>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {result.victory ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  {stage.id < CROWD_STAGES.length ? (
                    <>
                      <button
                        type="button"
                        className="cc-play-btn"
                        style={{ flex: 1 }}
                        onClick={() => reloadStage(stage.id + 1)}
                      >
                        <span>{isAr ? 'المرحلة التالية' : 'NEXT STAGE'}</span>
                        <ChevronRight size={18} />
                      </button>
                      <button
                        type="button"
                        className="cc-sec-btn"
                        style={{ paddingInline: 14 }}
                        onClick={() => reloadStage(stage.id)}
                      >
                        <RotateCcw size={15} />
                        <span>{isAr ? 'إعادة' : 'RETRY'}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="cc-play-btn"
                      style={{ flex: 1 }}
                      onClick={() => reloadStage(stage.id)}
                    >
                      <RotateCcw size={16} />
                      <span>{isAr ? 'إعادة المرحلة' : 'PLAY AGAIN'}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="cc-play-btn" style={{ flex: 1 }} onClick={() => reloadStage(stage.id)}>
                    <RotateCcw size={16} />
                    <span>{isAr ? 'حاول مجدداً' : 'TRY AGAIN'}</span>
                  </button>
                  {stage.id < Math.min(CROWD_STAGES.length, save.highestStage) && (
                    <button
                      type="button"
                      className="cc-sec-btn"
                      style={{ paddingInline: 14 }}
                      onClick={() => reloadStage(stage.id + 1)}
                    >
                      <span>{isAr ? 'التالية' : 'NEXT'}</span>
                      <ChevronRight size={16} />
                    </button>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="cc-sec-btn"
                  style={{ flex: 1 }}
                  onClick={() => {
                    reloadStage(stage.id);
                    setDrawer('upgrades');
                  }}
                >
                  <Zap size={15} />
                  <span>{isAr ? 'تطوير' : 'UPGRADES'}</span>
                </button>
                <button type="button" className="cc-sec-btn" style={{ flex: 1 }} onClick={onExitToHub}>
                  <ArrowLeft size={15} />
                  <span>{isAr ? 'الألعاب' : 'HUB'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showLeaderboard && (
        <LeaderboardModal
          gameId="crowd-clash"
          currentUid={user?.uid}
          isAr={isAr}
          onClose={() => setShowLeaderboard(false)}
        />
      )}
    </div>
  );
}
