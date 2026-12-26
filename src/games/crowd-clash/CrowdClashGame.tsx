import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Globe,
  Map,
  Pause,
  Play,
  RotateCcw,
  Star,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { Lang } from '../../game/data';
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

interface Props {
  initialLang: Lang;
  onLangChange: (lang: Lang) => void;
  onExitToHub: () => void;
  onPlatformRunComplete: (gameId: 'crowd-clash', xpGain: number) => void;
}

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
  initialLang,
  onLangChange,
  onExitToHub,
  onPlatformRunComplete,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<CrowdClashEngine | null>(null);
  const toastSeq = useRef(0);

  const [lang, setLang] = useState<Lang>(initialLang);
  const isAr = lang === 'ar';

  const [save, setSave] = useState<CrowdSave>(() => loadCrowdSave());
  const saveRef = useRef(save);
  saveRef.current = save;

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
  const [toast, setToast] = useState<ToastState | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);

  useEffect(() => {
    setLang(initialLang);
  }, [initialLang]);

  useEffect(() => {
    persistCrowdSave(save);
  }, [save]);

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

      setSave({
        ...cur,
        highestStage: nextHighest,
        totalStars,
        coins: cur.coins + res.runCoins,
        stageStars: nextStageStars,
      });

      if (res.victory) {
        onPlatformRunComplete('crowd-clash', 35 + selectedStageId * 9 + res.stars * 12);
      }
    },
    [onPlatformRunComplete, selectedStageId]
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
    onLangChange(next);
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
                <button
                  type="button"
                  className="cc-play-btn"
                  onClick={() => reloadStage(Math.min(CROWD_STAGES.length, stage.id + 1))}
                >
                  <span>
                    {stage.id < CROWD_STAGES.length
                      ? isAr
                        ? 'المرحلة التالية'
                        : 'NEXT STAGE'
                      : isAr
                        ? 'إعادة المرحلة'
                        : 'PLAY AGAIN'}
                  </span>
                  <ChevronRight size={18} />
                </button>
              ) : (
                <button type="button" className="cc-play-btn" onClick={() => reloadStage(stage.id)}>
                  <RotateCcw size={16} />
                  <span>{isAr ? 'حاول مجدداً' : 'TRY AGAIN'}</span>
                </button>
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
    </div>
  );
}
