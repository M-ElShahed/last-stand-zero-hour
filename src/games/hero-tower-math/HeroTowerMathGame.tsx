import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bug, Crown, Pause, Play, Star, Trophy, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { LeaderboardModal } from '../../components/LeaderboardModal';
import { sound } from '../../game/sound';
import { saveHeroTowerProfile, subscribeToHeroTowerProfile, syncHeroTowerLeaderboard, type HeroTowerProfileDoc, type User } from '../../firebase';
import type { Lang } from '../../game/data';
import { HeroTowerScene } from './HeroTowerScene';
import { applyGate, formatGate, makeGatePair, resolveCombat, type MathGate } from './math';
import { getStage, TOWER_STAGES } from './stages';
import './hero-tower-math.css';

interface Props { user: User | null; initialLang: Lang; onLangChange: (lang: Lang) => void; onExitToHub: () => void; onPlatformRunComplete: (gameId: 'hero-tower-math', xpGain: number) => void; onOpenBugReport: (stage: number) => void; }
interface Save { highestStage: number; stars: number; coins: number; stageStars: Record<string, number>; upgrades: { power: number; shield: number; bonus: number }; dailyDate: string; dailyFloorsCleared: number; dailyPositiveGates: number; dailyBosses: number; dailyClaimed: string[]; createdAt: string; }
const SAVE_KEY = 'adgames_hero_tower_math_v1';
const getTodayKey = () => new Date().toISOString().slice(0, 10);
const freshSave: Save = { highestStage: 1, stars: 0, coins: 120, stageStars: {}, upgrades: { power: 0, shield: 0, bonus: 0 }, dailyDate: getTodayKey(), dailyFloorsCleared: 0, dailyPositiveGates: 0, dailyBosses: 0, dailyClaimed: [], createdAt: new Date().toISOString() };
const cssButton: React.CSSProperties = { border: '1px solid #64748b', borderRadius: 12, padding: '10px 14px', color: '#f8fafc', background: 'linear-gradient(180deg,#263d5c,#14243b)', fontWeight: 900, cursor: 'pointer' };

export default function HeroTowerMathGame({ user, initialLang, onLangChange, onExitToHub, onPlatformRunComplete, onOpenBugReport }: Props) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const ar = lang === 'ar';
  const [save, setSave] = useState<Save>(() => { try { const raw = localStorage.getItem(SAVE_KEY); return raw ? { ...freshSave, ...JSON.parse(raw), stageStars: JSON.parse(raw).stageStars || {}, upgrades: { ...freshSave.upgrades, ...(JSON.parse(raw).upgrades || {}) } } : freshSave; } catch { return freshSave; } });
  const [cloudReady, setCloudReady] = useState(!user);
  const todayKey = getTodayKey();
  const saveRef = useRef(save); saveRef.current = save;
  const [stageId, setStageId] = useState(1);
  const [screen, setScreen] = useState<'map' | 'run' | 'result' | 'upgrade'>('map');
  const [power, setPower] = useState(20);
  const [shield, setShield] = useState(0);
  const [gates, setGates] = useState<[MathGate, MathGate]>(() => makeGatePair(20, 1, 0));
  const [choiceIndex, setChoiceIndex] = useState(0);
  const [choiceCount, setChoiceCount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [result, setResult] = useState<{ victory: boolean; stars: number; reward: number; message: string } | null>(null);
  const [notice, setNotice] = useState('');
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HeroTowerScene | null>(null);
  const powerRef = useRef(power);
  const gatesRef = useRef(gates);
  const resolvedRef = useRef(false);
  const lastResolvedChoiceRef = useRef(-1);
  const positiveGatesRef = useRef(0);
  powerRef.current = power; gatesRef.current = gates;
  const stage = getStage(stageId);
  const isBoss = stage.floor === 6;
  const encounter = isBoss ? stage.boss : stage.enemy;
  useEffect(() => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* storage may be unavailable */ } }, [save]);
  const toCloudProfile = useCallback((value: Save): HeroTowerProfileDoc => ({
    ownerId: user?.uid || '',
    displayName: (user?.displayName || user?.email?.split('@')[0] || 'Player').slice(0, 50),
    highestStage: value.highestStage,
    totalStars: value.stars,
    coins: value.coins,
    stageStars: Object.fromEntries(Object.entries(value.stageStars).map(([id, stars]) => [`s${id}`, stars])),
    upgrades: value.upgrades,
    dailyDate: value.dailyDate,
    dailyFloorsCleared: value.dailyFloorsCleared,
    dailyPositiveGates: value.dailyPositiveGates,
    dailyBosses: value.dailyBosses,
    dailyClaimed: value.dailyClaimed,
    createdAt: value.createdAt,
    updatedAt: new Date().toISOString(),
  }), [user]);
  useEffect(() => {
    if (!user) { setCloudReady(true); return; }
    setCloudReady(false);
    let firstSnapshot = true;
    const unsubscribe = subscribeToHeroTowerProfile(user.uid, remote => {
      if (remote) {
        const cloudSave: Save = {
          highestStage: remote.highestStage,
          stars: remote.totalStars,
          coins: remote.coins,
          stageStars: Object.fromEntries(Object.entries(remote.stageStars || {}).map(([key, value]) => [key.replace(/^s/, ''), value])),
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
          for (const [id, stars] of Object.entries(local.stageStars)) mergedStages[id] = Math.max(mergedStages[id] || 0, stars);
          const merged: Save = {
            highestStage: Math.max(local.highestStage, cloudSave.highestStage),
            stars: Object.values(mergedStages).reduce((sum, value) => sum + value, 0),
            coins: Math.max(local.coins, cloudSave.coins),
            stageStars: mergedStages,
            upgrades: { power: Math.max(local.upgrades.power, cloudSave.upgrades.power), shield: Math.max(local.upgrades.shield, cloudSave.upgrades.shield), bonus: Math.max(local.upgrades.bonus, cloudSave.upgrades.bonus) },
            dailyDate: local.dailyDate === todayKey && cloudSave.dailyDate === todayKey ? todayKey : cloudSave.dailyDate,
            dailyFloorsCleared: local.dailyDate === todayKey && cloudSave.dailyDate === todayKey ? Math.max(local.dailyFloorsCleared, cloudSave.dailyFloorsCleared) : cloudSave.dailyFloorsCleared,
            dailyPositiveGates: local.dailyDate === todayKey && cloudSave.dailyDate === todayKey ? Math.max(local.dailyPositiveGates, cloudSave.dailyPositiveGates) : cloudSave.dailyPositiveGates,
            dailyBosses: local.dailyDate === todayKey && cloudSave.dailyDate === todayKey ? Math.max(local.dailyBosses, cloudSave.dailyBosses) : cloudSave.dailyBosses,
            dailyClaimed: local.dailyDate === todayKey && cloudSave.dailyDate === todayKey ? Array.from(new Set([...local.dailyClaimed, ...cloudSave.dailyClaimed])) : cloudSave.dailyClaimed,
            createdAt: cloudSave.createdAt || local.createdAt,
          };
          setSave(merged);
        } else {
          setSave(current => JSON.stringify(current) === JSON.stringify(cloudSave) ? current : cloudSave);
        }
      }
      firstSnapshot = false;
      setCloudReady(true);
    }, () => setCloudReady(true));
    return unsubscribe;
  }, [user]);
  useEffect(() => {
    if (save.dailyDate !== todayKey) setSave(current => ({ ...current, dailyDate: todayKey, dailyFloorsCleared: 0, dailyPositiveGates: 0, dailyBosses: 0, dailyClaimed: [] }));
  }, [save.dailyDate, todayKey]);
  useEffect(() => {
    if (!user || !cloudReady) return;
    void saveHeroTowerProfile(toCloudProfile(save)).catch(error => console.warn('Hero Tower cloud save skipped:', error));
  }, [cloudReady, save, toCloudProfile, user]);
  useEffect(() => {
    if (!user || !cloudReady) return;
    void syncHeroTowerLeaderboard(toCloudProfile(save));
  }, [cloudReady, save.highestStage, save.stars, toCloudProfile, user]);
  useEffect(() => { onLangChange(lang); }, [lang, onLangChange]);
  useEffect(() => {
    sound.setMusicMode(screen === 'run' && !paused ? 'combat' : 'lobby');
    return () => sound.setMusicMode('none');
  }, [screen, paused]);

  const finishRun = useCallback((won: boolean, finalPower = powerRef.current) => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    const challengeComplete = stage.challenge === 'Claim the royal chest' || (stage.challenge === 'Finish with 60% power' && finalPower >= stage.startPower * 0.6) || (stage.challenge === 'Choose 6 positive gates' && positiveGatesRef.current >= 6) || (stage.challenge === 'Beat the elite guard' && finalPower >= stage.bonusEnemy.power);
    const stars = won ? (challengeComplete || finalPower >= stage.targetPower ? 3 : finalPower >= stage.recommendedPower ? 2 : 1) : 0;
    const reward = won ? 55 + stageId * 8 + stars * 20 : 12;
    setResult({ victory: won, stars, reward, message: won ? (ar ? 'تم فتح الطابق!' : 'Floor conquered!') : (ar ? 'قوة جيشك لم تكن كافية' : 'Your squad needs more power') });
    if (won) { sound.playVictory(); sound.haptic([20, 35, 45]); }
    setScreen('result'); setPaused(false);
    if (won) {
      setSave(current => { const previous = current.stageStars[String(stageId)] || 0; const earned = Math.max(0, stars - previous); const sameDay = current.dailyDate === todayKey; return { ...current, highestStage: Math.max(current.highestStage, Math.min(30, stageId + 1)), stars: current.stars + earned, stageStars: { ...current.stageStars, [String(stageId)]: Math.max(previous, stars) }, coins: current.coins + reward, dailyDate: todayKey, dailyFloorsCleared: sameDay ? current.dailyFloorsCleared + 1 : 1, dailyBosses: sameDay ? current.dailyBosses + (isBoss ? 1 : 0) : (isBoss ? 1 : 0), dailyPositiveGates: sameDay ? current.dailyPositiveGates : 0, dailyClaimed: sameDay ? current.dailyClaimed : [] }; });
      onPlatformRunComplete('hero-tower-math', 35 + stars * 15);
    } else setSave(current => ({ ...current, coins: current.coins + reward }));
  }, [ar, isBoss, onPlatformRunComplete, stageId, stage.recommendedPower, stage.startPower, stage.targetPower, stage.challenge, stage.bonusEnemy.power, todayKey]);

  const resolveGate = useCallback((side: number) => {
    if (screen !== 'run' || resolvedRef.current || lastResolvedChoiceRef.current === choiceCount) return;
    lastResolvedChoiceRef.current = choiceCount;
    setChoiceIndex(side === 1 ? 1 : 0);
    const gate = gatesRef.current[side === 1 ? 1 : 0];
    const previousPower = powerRef.current;
    const next = applyGate(previousPower, gate);
    if (next > previousPower) { positiveGatesRef.current += 1; setSave(current => { const sameDay = current.dailyDate === todayKey; return { ...current, dailyDate: todayKey, dailyFloorsCleared: sameDay ? current.dailyFloorsCleared : 0, dailyPositiveGates: sameDay ? current.dailyPositiveGates + 1 : 1, dailyBosses: sameDay ? current.dailyBosses : 0, dailyClaimed: sameDay ? current.dailyClaimed : [] }; }); }
    setPower(next); powerRef.current = next;
    if (gate.operation === 'shield') setShield(value => value + 1);
    setChoiceCount(value => value + 1);
    setNotice(`${formatGate(gate)}  →  ${next.toLocaleString()}`);
    sound.unlock(); sound.playGateBuff(next >= previousPower); sound.haptic(10);
    const nextPair = makeGatePair(next, stageId, choiceCount + 1);
    setGates(nextPair); gatesRef.current = nextPair;
  }, [choiceCount, screen, stageId, todayKey]);

  const resolveHazard = useCallback(() => {
    if (screen !== 'run' || resolvedRef.current) return;
    if (shield > 0) {
      setShield(value => Math.max(0, value - 1));
      setNotice(ar ? 'الدرع صدّ الفخ!' : 'SHIELD BLOCKED THE TRAP!');
    } else {
      const damage = Math.max(2, Math.ceil(powerRef.current * 0.12));
      const next = Math.max(1, powerRef.current - damage);
      setPower(next); powerRef.current = next;
      setNotice(ar ? `فخ! -${damage} قوة` : `TRAP HIT! -${damage} POWER`);
    }
    sound.playGateBuff(false); sound.haptic([18, 30, 18]);
  }, [ar, screen, shield]);
  const resolveHazardRef = useRef(resolveHazard); resolveHazardRef.current = resolveHazard;
  const resolveGateRef = useRef(resolveGate); resolveGateRef.current = resolveGate;
  const finishRunRef = useRef(finishRun); finishRunRef.current = finishRun;
  const startRun = useCallback(() => {
    const start = stage.startPower + save.upgrades.power * 5;
    setPower(start); powerRef.current = start; setShield(save.upgrades.shield);
    setChoiceCount(0); setChoiceIndex(0); lastResolvedChoiceRef.current = -1; positiveGatesRef.current = 0; setNotice('');
    setResult(null); resolvedRef.current = false; setPaused(false);
    setGates(makeGatePair(start, stageId, 0));
    setScreen('run');
  }, [save.upgrades.power, save.upgrades.shield, stage.startPower, stageId]);

  useEffect(() => {
    if (screen !== 'run' || !hostRef.current) return;
    const scene = new HeroTowerScene(hostRef.current, stage.themeColor, {
      onGate: side => resolveGateRef.current(side),
      onEnemy: () => { setNotice(ar ? 'هجوم الحارس قادم!' : 'GUARDIAN ATTACK INCOMING!'); sound.haptic([25, 35, 25]); },
      onHazard: () => resolveHazardRef.current(),
      onFinish: () => {
        const enemy = isBoss ? stage.boss : stage.enemy;
        let combat = resolveCombat(powerRef.current, enemy);
        if (!combat.victory && shield > 0) {
          combat = resolveCombat(powerRef.current + Math.ceil(enemy.power * 0.18), enemy);
          setShield(value => Math.max(0, value - 1));
        }
        const totalPower = Math.max(1, combat.remainingPower + save.upgrades.bonus * 3);
        finishRunRef.current(combat.victory, totalPower);
      },
    }, isBoss ? 'guardian' : stage.enemy.kind, isBoss);
    sceneRef.current = scene;
    return () => { scene.destroy(); sceneRef.current = null; };
  }, [screen, stage.themeColor]);
  useEffect(() => { sceneRef.current?.updateGateLabels([formatGate(gates[0]), formatGate(gates[1])]); }, [gates]);
  useEffect(() => { sceneRef.current?.setPower(power); }, [power]);
  useEffect(() => { sceneRef.current?.setPaused(paused); }, [paused]);
  useEffect(() => {
    const syncVisibility = () => sceneRef.current?.setPaused(paused || document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, [paused]);

  const claimDaily = (id: string, reward: number) => {
    if (save.dailyClaimed.includes(id)) return;
    const progress = id === 'floor_1' ? save.dailyFloorsCleared : id === 'gates_5' ? save.dailyPositiveGates : save.dailyBosses;
    const target = id === 'gates_5' ? 5 : 1;
    if (progress < target) return;
    setSave(current => ({ ...current, coins: current.coins + reward, dailyClaimed: [...current.dailyClaimed, id] }));
    sound.playVictory();
  };
  const buyUpgrade = (key: keyof Save['upgrades']) => {
    const level = save.upgrades[key], cost = 90 + level * 110;
    if (save.coins < cost || level >= 5) return;
    setSave(current => ({ ...current, coins: current.coins - cost, upgrades: { ...current.upgrades, [key]: current.upgrades[key] + 1 } }));
  };
  const toggleMute = () => { sound.setMuted(!muted); setMuted(!muted); };
  const setStage = (id: number) => { if (id <= save.highestStage) setStageId(id); };
  const towerGroups = useMemo(() => Array.from({ length: 5 }, (_, i) => TOWER_STAGES.filter(s => s.tower === i + 1)), []);
  const panelStyle: React.CSSProperties = { background: 'linear-gradient(155deg,rgba(15,35,61,.98),rgba(6,16,31,.98))', border: '1px solid rgba(148,163,184,.28)', borderRadius: 18, padding: 16, boxShadow: '0 18px 55px #02061788' };

  return <div className="htm-shell" dir={ar ? 'rtl' : 'ltr'}>
    <header className="htm-topbar">
      <button style={cssButton} onClick={screen === 'run' ? () => setPaused(true) : onExitToHub} aria-label="Back"><ArrowLeft size={17}/></button>
      <div className="htm-brand"><Crown color="#fbbf24" size={22}/><div><b>HERO TOWER</b><small>MATH 3D</small></div></div>
      <div className="htm-resources"><span>⭐ {save.stars}</span><span>🪙 {save.coins.toLocaleString()}</span></div>
      <button style={cssButton} onClick={() => onOpenBugReport(stageId)} aria-label="Report a bug"><Bug size={17}/></button>
      <button style={cssButton} onClick={() => setShowLeaderboard(true)} aria-label="Leaderboard"><Trophy size={17}/></button>
      <button style={cssButton} onClick={toggleMute}>{muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button>
    </header>

    {screen === 'map' && <main className="htm-map">
      <section className="htm-hero-banner" style={{ background: 'radial-gradient(circle at 80% 20%,#a78bfa66,transparent 35%),linear-gradient(130deg,#312e81,#111827 65%,#7c2d12)' }}>
        <div><span className="htm-kicker">{ar ? 'مغامرة الأبراج' : 'THE ROYAL ASCENT'}</span><h1>{ar ? 'برج الأبطال الحسابي' : 'Hero Tower Math 3D'}</h1><p>{ar ? 'اختر البوابات الصحيحة، اجمع القوة، واهزم حراس القلعة.' : 'Choose smart gates, build your power, and defeat the castle guardians.'}</p></div>
        <div className="htm-hero-stat"><Crown size={48}/><b>LV. {save.upgrades.power + 1}</b><small>{ar ? 'قوة البداية' : 'STARTING POWER'}</small></div>
      </section>
      <div className="htm-map-actions"><button className="htm-primary" onClick={startRun}><Play size={17} fill="currentColor"/> {ar ? 'ابدأ الطابق' : 'PLAY FLOOR'} {stageId}</button><button style={cssButton} onClick={() => setScreen('upgrade')}><Zap size={16}/> {ar ? 'التطوير' : 'UPGRADES'}</button></div>

      <section className="htm-daily-card">
        <div className="htm-section-heading"><h2>{ar ? '🎯 مهام اليوم' : '🎯 DAILY MISSIONS'}</h2><span>{save.dailyClaimed.length}/3 {ar ? 'مكتملة' : 'CLAIMED'}</span></div>
        {[
          { id: 'floor_1', title: ar ? 'أكمل طابقاً واحداً' : 'Clear one floor', progress: save.dailyFloorsCleared, target: 1, reward: 50 },
          { id: 'gates_5', title: ar ? 'اختر 5 بوابات مفيدة' : 'Choose 5 positive gates', progress: save.dailyPositiveGates, target: 5, reward: 70 },
          { id: 'boss_1', title: ar ? 'اهزم حارس برج' : 'Defeat a tower guardian', progress: save.dailyBosses, target: 1, reward: 120 },
        ].map(mission => (
          <div className="htm-daily-row" key={mission.id}>
            <div>
              <b>{mission.title}</b>
              <small>{Math.min(mission.progress, mission.target)}/{mission.target} • 🪙 {mission.reward}</small>
              <div className="htm-daily-track"><i style={{ width: (Math.min(100, mission.progress / mission.target * 100)) + '%' }} /></div>
            </div>
            <button style={cssButton} disabled={save.dailyClaimed.includes(mission.id) || mission.progress < mission.target} onClick={() => claimDaily(mission.id, mission.reward)}>
              {save.dailyClaimed.includes(mission.id) ? '✓' : ar ? 'استلام' : 'CLAIM'}
            </button>
          </div>
        ))}
      </section>

      <div className="htm-section-heading"><h2>{ar ? 'اختر برجك' : 'CAMPAIGN TOWERS'}</h2><span>{save.highestStage}/30 {ar ? 'مفتوح' : 'UNLOCKED'}</span></div>
      <div className="htm-tower-grid">{towerGroups.map((group, index) => <section className="htm-tower-card" key={index} style={{ borderColor: `#${group[0].themeColor.toString(16).padStart(6,'0')}88` }}>
        <div className="htm-tower-art" style={{ background: `linear-gradient(160deg,#${group[0].themeColor.toString(16).padStart(6,'0')}55,#101d32)` }}><div className="htm-tower-silhouette">♜</div><span>TOWER {index + 1}</span></div>
        <b>{group[0].name.split(' • ')[0]}</b><small>{group[0].theme}</small>
        <div className="htm-floor-list">{group.map(floor => <button key={floor.id} disabled={floor.id > save.highestStage} className={stageId === floor.id ? 'selected' : ''} onClick={() => setStage(floor.id)}>{floor.floor}{save.stageStars[String(floor.id)] ? ' ★'.repeat(save.stageStars[String(floor.id)]) : ''}{floor.id > save.highestStage ? ' 🔒' : ''}</button>)}</div>
      </section>)}</div>
      <div className="htm-footer-note">30 FLOORS • 5 KINGDOMS • 5 GUARDIANS</div>
    </main>}

    {screen === 'upgrade' && <main className="htm-upgrades" style={panelStyle}>
      <button style={cssButton} onClick={() => setScreen('map')}><ArrowLeft size={16}/> {ar ? 'رجوع' : 'BACK'}</button><h1>{ar ? 'قاعة التطوير' : 'ROYAL ARMORY'}</h1>
      {([{ key: 'power', icon: '⚔️', title: ar ? 'قوة البداية' : 'Starting Power', desc: ar ? '+5 قوة في بداية كل مرحلة' : '+5 starting power per floor' },{ key: 'shield', icon: '🛡️', title: ar ? 'درع الحارس' : 'Guardian Shield', desc: ar ? 'درع إضافي يحميك من الخسارة' : 'Extra protection against defeat' },{ key: 'bonus', icon: '💎', title: ar ? 'قوة المكافآت' : 'Treasure Mastery', desc: ar ? 'مكافآت أفضل بعد الفوز' : 'Improve your post-run rewards' }] as const).map(item => <div className="htm-upgrade-row" key={item.key}><span>{item.icon}</span><div><b>{item.title} • Lv.{save.upgrades[item.key]}</b><small>{item.desc}</small></div><button style={cssButton} disabled={save.upgrades[item.key] >= 5 || save.coins < 90 + save.upgrades[item.key] * 110} onClick={() => buyUpgrade(item.key)}>{save.upgrades[item.key] >= 5 ? 'MAX' : `🪙 ${90 + save.upgrades[item.key] * 110}`}</button></div>)}
    </main>}

    {screen === 'run' && <main className="htm-run">
      <div className="htm-run-hud"><div><small>{stage.name} • {stage.challenge}</small><b>{ar ? 'قوة الجيش' : 'SQUAD POWER'}: {power.toLocaleString()}</b><span className="htm-enemy-readout">{encounter.name} • {ar ? 'قوة الخصم' : 'ENEMY POWER'}: {encounter.power.toLocaleString()} {isBoss ? '👑' : '⚔️'}</span></div><div><span>🛡 {shield}</span><span>⚔ {choiceCount}/10</span><button style={cssButton} onClick={() => setPaused(true)}><Pause size={16}/></button></div></div>
      <div className="htm-canvas-wrap"><div className="htm-canvas" ref={hostRef}/><div className="htm-canvas-vignette"/><div className="htm-gate-hint">{ar ? 'اسحب يميناً أو يساراً لاختيار البوابة' : 'DRAG LEFT OR RIGHT TO CHOOSE A GATE'}</div></div>
      <div className="htm-choice-panel"><div className="htm-choice-title">{ar ? 'اختر بوابتك القادمة' : 'CHOOSE YOUR NEXT GATE'}</div><div className="htm-gate-buttons">{gates.map((gate, index) => <button key={gate.id} className={choiceIndex === index ? 'chosen' : ''} onClick={() => { setChoiceIndex(index); sceneRef.current?.setLane(index); }}><small>{ar ? (index === 0 ? 'المسار الأيسر' : 'المسار الأيمن') : (index === 0 ? 'LEFT LANE' : 'RIGHT LANE')}</small><b>{formatGate(gate)}</b><strong>{gate.result.toLocaleString()}</strong></button>)}</div>{notice && <div className="htm-notice">{notice}</div>}</div>
    </main>}

    {screen === 'result' && result && <div className="htm-modal-layer"><section className="htm-result-card" style={panelStyle}><div className="htm-result-icon">{result.victory ? '🏆' : '🛡️'}</div><span className="htm-kicker">{result.victory ? 'VICTORY' : 'TRY AGAIN'}</span><h1>{result.message}</h1><div className="htm-result-stars">{[1,2,3].map(n => <Star key={n} fill={n <= result.stars ? '#fbbf24' : 'transparent'} color={n <= result.stars ? '#fbbf24' : '#64748b'} size={32}/>)}</div><p>{ar ? 'قوة الجيش النهائية' : 'FINAL SQUAD POWER'}: <b>{power.toLocaleString()}</b></p><p>🪙 +{result.reward}</p><div className="htm-map-actions"><button className="htm-primary" onClick={() => { setStageId(Math.min(30, stageId + (result.victory ? 1 : 0))); setScreen('map'); }}>{ar ? 'متابعة' : 'CONTINUE'}</button><button style={cssButton} onClick={startRun}>{ar ? 'إعادة' : 'RETRY'}</button></div></section></div>}

    {showLeaderboard && <LeaderboardModal gameId="hero-tower-math" currentUid={user?.uid} isAr={ar} onClose={() => setShowLeaderboard(false)} />}
    {paused && screen === 'run' && <div className="htm-modal-layer"><section className="htm-pause-card" style={panelStyle}><button className="htm-close" onClick={() => setPaused(false)}><X/></button><h1>{ar ? 'اللعبة متوقفة' : 'PAUSED'}</h1><button className="htm-primary" onClick={() => setPaused(false)}><Play size={16}/> {ar ? 'استكمال' : 'RESUME'}</button><button style={cssButton} onClick={() => { setPaused(false); setScreen('map'); }}><ArrowLeft size={16}/> {ar ? 'الخروج للخريطة' : 'EXIT TO MAP'}</button></section></div>}
  </div>;
}
