import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Pin, RotateCcw } from 'lucide-react';
import {
  savePullThePinProfile,
  sendPresencePing,
  subscribeToPullThePinProfile,
  syncPullThePinLeaderboard,
  type CasualGameProfileDoc,
} from '../../firebase';
import { LeaderboardModal } from '../../components/LeaderboardModal';
import { useGameProfileSync } from '../../shared/hooks/useGameProfileSync';
import { sound } from '../../game/sound';
import { addBreadcrumb } from '../../telemetry';
import type { GameShellProps } from '../../platform/types';
import { createGameRenderer, disposeObjectTree, sharedAssets } from '../../shared/three';
import { GameTopBar, PauseModal, RunResultModal, StageSelectGrid } from '../../shared/ui';
import {
  createInitialPinSim,
  loadPullThePinSave,
  PTP_SAVE_KEY,
  PTP_STAGES,
  pullPinStep,
  type PinSimState,
} from './data';

const PAYLOAD_COLORS = {
  gold: 0xfbbf24,
  lava: 0xf97316,
  water: 0x38bdf8,
  monster: 0xa855f7,
  empty: 0x64748b,
};

function mergePtpProfiles(local: CasualGameProfileDoc, remote: CasualGameProfileDoc): CasualGameProfileDoc {
  const stageStars = { ...remote.stageStars };
  for (const [k, v] of Object.entries(local.stageStars || {})) {
    stageStars[k] = Math.max(stageStars[k] || 0, v);
  }
  return {
    ...remote,
    highestStage: Math.max(local.highestStage, remote.highestStage),
    totalStars: Object.values(stageStars).reduce((a, b) => a + b, 0),
    coins: Math.max(local.coins, remote.coins),
    stageStars,
  };
}

export default function PullThePinGame({
  user,
  lang,
  setLang,
  onExitToHub,
  onOpenBugReport,
  onPlatformRunComplete,
}: GameShellProps) {
  const isAr = lang === 'ar';
  const hostRef = useRef<HTMLDivElement>(null);
  const createInitialProfile = useCallback((): CasualGameProfileDoc => {
    const local = loadPullThePinSave();
    const now = new Date().toISOString();
    return {
      ownerId: user?.uid || '',
      displayName: (user?.displayName || 'Player').slice(0, 50),
      highestStage: local.highestStage,
      totalStars: local.totalStars,
      coins: local.coins,
      stageStars: local.stageStars,
      createdAt: now,
      updatedAt: now,
    };
  }, [user]);
  const { profile: save, persist: persistSave } = useGameProfileSync<CasualGameProfileDoc>({
    user,
    guestStorageKey: PTP_SAVE_KEY,
    createInitial: createInitialProfile,
    subscribe: subscribeToPullThePinProfile,
    save: savePullThePinProfile,
    merge: mergePtpProfiles,
  });
  const [stageId, setStageId] = useState(() => loadPullThePinSave().highestStage);
  const [screen, setScreen] = useState<'map' | 'play'>('map');
  const [paused, setPaused] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const [sim, setSim] = useState<PinSimState>(() => createInitialPinSim(PTP_STAGES[0]));
  const [lastStars, setLastStars] = useState(0);
  const stage = PTP_STAGES[stageId - 1] || PTP_STAGES[0];
  const simRef = useRef(sim);
  simRef.current = sim;
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === 'hidden') return;
      sendPresencePing({ gameId: 'pull-the-pin', mode: screen === 'play' ? 'puzzle' : 'map', stage: stageId });
    };
    ping();
    const id = window.setInterval(ping, 30000);
    return () => window.clearInterval(id);
  }, [screen, stageId]);

  const startStage = useCallback((id: number) => {
    const target = PTP_STAGES[Math.max(0, Math.min(PTP_STAGES.length - 1, id - 1))];
    sound.unlock();
    addBreadcrumb(`ptp:start:${target.id}`);
    setStageId(target.id);
    setSim(createInitialPinSim(target));
    setPaused(false);
    setLastStars(0);
    setScreen('play');
  }, []);

  const handlePull = useCallback((pinId: string) => {
    if (paused) return;
    setSim((prev) => {
      const next = pullPinStep(stage, prev, pinId);
      if (next === prev) return prev;
      sound.unlock();
      if (next.outcome === 'won') {
        sound.playVictory();
        sound.haptic([18, 30, 40]);
        const minPulls = stage.chambers.length;
        const stars = next.pulled.length <= minPulls ? 3 : 2;
        setLastStars(stars);
        const cur = saveRef.current;
        const key = `s${stage.id}`;
        const nextStarsMap = { ...cur.stageStars, [key]: Math.max(cur.stageStars[key] || 0, stars) };
        const updated: CasualGameProfileDoc = {
          ...cur,
          displayName: (user?.displayName || cur.displayName || 'Player').slice(0, 50),
          highestStage: Math.max(cur.highestStage, Math.min(PTP_STAGES.length, stage.id + 1)),
          totalStars: Object.values(nextStarsMap).reduce((a, b) => a + b, 0),
          coins: cur.coins + stage.reward,
          stageStars: nextStarsMap,
          updatedAt: new Date().toISOString(),
        };
        void persistSave(updated);
        if (user) void syncPullThePinLeaderboard(updated);
        onPlatformRunComplete('pull-the-pin', 35 + stars * 12);
      } else if (next.outcome === 'lost') {
        sound.playGateBuff(false);
        sound.haptic([25, 35, 25]);
      } else {
        sound.playGateBuff(true);
        sound.haptic(10);
      }
      return next;
    });
  }, [onPlatformRunComplete, paused, persistSave, stage, user]);

  // 3D tower preview & animated chambers
  useEffect(() => {
    if (screen !== 'play' || !hostRef.current) return;
    const host = hostRef.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d1526);
    scene.fog = new THREE.Fog(0x0d1526, 16, 42);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
    camera.position.set(0, 4.4, 12.2);
    camera.lookAt(0, 3.0, 0);

    const rendererHandle = createGameRenderer(host, camera, { exposure: 1.15 });
    const renderer = rendererHandle.renderer;
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3b2a1a, 2.0));
    const sun = new THREE.DirectionalLight(0xffedd5, 2.8);
    sun.position.set(-4, 11, 8);
    sun.castShadow = rendererHandle.quality.shadowsEnabled;
    scene.add(sun);

    // Stone tower frame
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const frame = new THREE.Group();
    const back = new THREE.Mesh(new THREE.BoxGeometry(7.2, 7.6, 0.4), stoneMat);
    back.position.set(0, 3.3, -1.1);
    frame.add(back);
    [-3.5, 3.5].forEach((x) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 7.8, 1.8), stoneMat);
      pillar.position.set(x, 3.3, -0.3);
      frame.add(pillar);
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.6, 4.0), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }));
    floor.position.set(0, -0.3, 0);
    floor.receiveShadow = true;
    frame.add(floor);
    scene.add(frame);

    // Hero vault placeholder (replaced by shared GLB if loaded)
    const heroGroup = new THREE.Group();
    const heroBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.6, 4, 8), new THREE.MeshStandardMaterial({ color: 0x2563eb }));
    heroBody.position.y = 0.68; heroGroup.add(heroBody);
    const heroHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffd7a8 }));
    heroHead.position.y = 1.28; heroGroup.add(heroHead);
    heroGroup.position.set(0, 0, 0.4);
    scene.add(heroGroup);

    const chestGroup = new THREE.Group();
    const chestBox = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.55), new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.5, roughness: 0.35 }));
    chestBox.position.y = 0.25; chestGroup.add(chestBox);
    chestGroup.position.set(-1.9, 0, 0.3);
    scene.add(chestGroup);

    let disposed = false;
    void sharedAssets.loadAndClone('/assets/3d/crownfall/kenney/mini-dungeon/character-human.glb', { targetHeight: 1.4 }).then((inst) => {
      if (!inst || disposed) return;
      heroBody.visible = false; heroHead.visible = false;
      heroGroup.add(inst.root);
    });
    void sharedAssets.loadAndClone('/assets/3d/crownfall/kenney/mini-dungeon/chest.glb', { targetHeight: 0.72 }).then((inst) => {
      if (!inst || disposed) return;
      chestBox.visible = false;
      chestGroup.add(inst.root);
    });

    // Chambers + movable pin rods + payload orbs
    const pinVisuals = new Map<string, { rod: THREE.Mesh; orbs: THREE.Mesh[]; startY: number }>();
    const mixPool = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 0.22, 16),
      new THREE.MeshStandardMaterial({ color: 0x334155, emissive: 0x0f172a, roughness: 0.6 })
    );
    mixPool.position.set(0, 2.05, 0.0);
    scene.add(mixPool);

    stage.chambers.forEach((c) => {
      const cx = c.col * 2.1;
      const cy = c.row * 1.95 + 1.15;
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 2.15, 10),
        new THREE.MeshStandardMaterial({ color: c.pinColor, metalness: 0.6, roughness: 0.25, emissive: c.pinColor, emissiveIntensity: 0.25 })
      );
      rod.rotation.z = Math.PI / 2;
      rod.position.set(cx, cy - 0.55, 0.25);
      rod.userData.pinId = c.id;
      scene.add(rod);

      const orbs: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 12, 10),
          new THREE.MeshStandardMaterial({
            color: PAYLOAD_COLORS[c.payload],
            emissive: c.payload === 'lava' ? 0xea580c : c.payload === 'water' ? 0x0284c7 : c.payload === 'gold' ? 0xca8a04 : 0x581c87,
            emissiveIntensity: c.payload === 'lava' ? 0.9 : 0.35,
            roughness: c.payload === 'gold' ? 0.25 : 0.5,
            metalness: c.payload === 'gold' ? 0.75 : 0.1,
          })
        );
        orb.position.set(cx + ((i % 3) - 1) * 0.42, cy + Math.floor(i / 3) * 0.42, 0.05);
        scene.add(orb);
        orbs.push(orb);
      }
      pinVisuals.set(c.id, { rod, orbs, startY: cy });
    });

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const onPointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const rods = Array.from(pinVisuals.values()).map((v) => v.rod);
      const hits = raycaster.intersectObjects(rods, false);
      if (hits.length > 0) {
        const pinId = hits[0].object.userData.pinId as string | undefined;
        if (pinId) handlePull(pinId);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min((now - (last || now)) / 1000, 0.04);
      last = now;
      rendererHandle.scaler.sample(dt);
      const cur = simRef.current;

      pinVisuals.forEach((vis, pinId) => {
        const isPulled = cur.pulled.includes(pinId);
        const targetRodX = isPulled ? vis.rod.position.x + 1.8 * dt * 6 : vis.rod.position.x;
        if (isPulled) vis.rod.position.x = Math.min(8, targetRodX);
        vis.orbs.forEach((orb, idx) => {
          const targetY = isPulled ? (cur.outcome === 'won' && pinId === 'gold_pin' ? 0.45 : 2.15) : vis.startY + Math.floor(idx / 3) * 0.42;
          orb.position.y = THREE.MathUtils.damp(orb.position.y, targetY, 5, dt);
          if (isPulled) orb.position.x = THREE.MathUtils.damp(orb.position.x, ((idx % 3) - 1) * 0.35, 3, dt);
        });
      });

      const mixMat = mixPool.material as THREE.MeshStandardMaterial;
      if (cur.stoneCreated) {
        mixMat.color.setHex(0x64748b);
        mixMat.emissive.setHex(0x1e293b);
      } else if (cur.waterInMix) {
        mixMat.color.setHex(0x38bdf8);
        mixMat.emissive.setHex(0x0284c7);
      } else if (cur.lavaInMix) {
        mixMat.color.setHex(0xf97316);
        mixMat.emissive.setHex(0xea580c);
      } else {
        mixMat.color.setHex(0x334155);
        mixMat.emissive.setHex(0x0f172a);
      }

      heroGroup.position.y = cur.outcome === 'won' ? Math.abs(Math.sin(now / 150)) * 0.45 : Math.sin(now / 420) * 0.04;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      disposeObjectTree(scene);
      rendererHandle.dispose();
    };
  }, [handlePull, screen, stage]);

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: 'radial-gradient(circle at 50% 0%, #431407 0%, #0f172a 55%, #020617 100%)',
        color: '#f8fafc',
      }}
    >
      <GameTopBar
        title="PULL THE PIN"
        subtitle="3D PUZZLE VAULT"
        icon={<Pin size={18} color="#fb923c" />}
        isAr={isAr}
        onBack={() => (screen === 'play' ? setPaused(true) : onExitToHub())}
        resources={
          <div className="adg-resource-pill">
            <span>⭐ {save.totalStars}</span>
            <span>•</span>
            <span>🪙 {save.coins.toLocaleString()}</span>
          </div>
        }
        muted={muted}
        onToggleMute={() => { sound.setMuted(!muted); setMuted(!muted); }}
        onOpenLeaderboard={() => setShowLeaderboard(true)}
        onOpenBugReport={() => {
          addBreadcrumb(`ptp:bug:${stageId}`);
          onOpenBugReport({ gameId: 'pull-the-pin', stage: stageId });
        }}
        onToggleLang={() => setLang(isAr ? 'en' : 'ar')}
      />

      {screen === 'map' && (
        <main style={{ width: 'min(720px, 100%)', margin: '0 auto', padding: '18px 14px 30px' }}>
          <div
            style={{
              borderRadius: 20,
              padding: 18,
              background: 'linear-gradient(135deg, #9a3412, #1e293b)',
              border: '1px solid rgba(251,146,60,0.45)',
              marginBottom: 14,
            }}
          >
            <div className="adg-kicker">{isAr ? 'ألغاز الفيزياء والحمم' : 'LAVA & TREASURE PUZZLES'}</div>
            <h1 style={{ margin: '6px 0', fontSize: 24, fontWeight: 900 }}>
              {isAr ? 'اسحب الدبوس 3D' : 'Pull The Pin 3D'}
            </h1>
            <p style={{ margin: 0, fontSize: 12.5, color: '#fed7aa' }}>
              {isAr
                ? 'اسحب الدبابيس بالترتيب الصح لتحويل الحمم لصخر آمن وتوصيل الكنز للبطل!'
                : 'Pull pins in the right order to cool lava into stone and deliver the treasure safely!'}
            </p>
          </div>

          <StageSelectGrid
            totalStages={PTP_STAGES.length}
            highestUnlocked={save.highestStage}
            selectedStage={stageId}
            stageStars={save.stageStars}
            onSelect={(id) => setStageId(id)}
          />

          <div style={{ marginTop: 14 }}>
            <button type="button" className="adg-btn-primary" style={{ width: '100%' }} onClick={() => startStage(stageId)}>
              {isAr ? `العب المرحلة ${stageId}` : `PLAY STAGE ${stageId}`}
            </button>
          </div>
        </main>
      )}

      {screen === 'play' && (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ padding: '8px 12px', textAlign: 'center', fontSize: 12, fontWeight: 800, color: '#fde68a', background: 'rgba(15,23,42,0.8)', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
            {isAr ? `المرحلة ${stage.id}: ${stage.titleAr}` : `Stage ${stage.id}: ${stage.titleEn}`} • {isAr ? sim.messageAr : sim.messageEn}
          </div>

          <div ref={hostRef} style={{ flex: 1, minHeight: 280, position: 'relative' }} />

          <div style={{ padding: '12px', background: 'rgba(7,20,38,0.95)', borderTop: '1px solid rgba(148,163,184,0.25)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {stage.chambers.map((c) => {
                const pulled = sim.pulled.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={pulled || sim.outcome !== 'playing'}
                    onClick={() => handlePull(c.id)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 12,
                      border: `2px solid #${c.pinColor.toString(16).padStart(6, '0')}`,
                      background: pulled ? 'rgba(51,65,85,0.4)' : 'rgba(15,23,42,0.9)',
                      color: '#f8fafc',
                      fontWeight: 900,
                      fontSize: 12,
                      cursor: pulled ? 'default' : 'pointer',
                      opacity: pulled ? 0.4 : 1,
                    }}
                  >
                    {pulled ? '✓ ' : '📌 '}
                    {isAr ? c.labelAr : c.labelEn}
                  </button>
                );
              })}
              <button type="button" className="adg-icon-btn" onClick={() => startStage(stageId)} aria-label="Reset">
                <RotateCcw size={15} />
              </button>
            </div>
          </div>
        </main>
      )}

      {screen === 'play' && sim.outcome !== 'playing' && (
        <RunResultModal
          victory={sim.outcome === 'won'}
          isAr={isAr}
          title={sim.outcome === 'won' ? (isAr ? 'الكنز بأمان!' : 'Vault Cleared!') : (isAr ? 'اللغز فشل!' : 'Try Another Order!')}
          subtitle={isAr ? sim.messageAr : sim.messageEn}
          stars={sim.outcome === 'won' ? lastStars : 0}
          rewardText={sim.outcome === 'won' ? `🪙 +${stage.reward}` : undefined}
          primaryLabel={sim.outcome === 'won' && stageId < PTP_STAGES.length ? (isAr ? 'المرحلة التالية' : 'NEXT STAGE') : (isAr ? 'إعادة' : 'RETRY')}
          onPrimary={() => startStage(sim.outcome === 'won' && stageId < PTP_STAGES.length ? stageId + 1 : stageId)}
          retryLabel={sim.outcome === 'lost' && stageId < Math.min(PTP_STAGES.length, save.highestStage) ? (isAr ? 'المرحلة التالية' : 'NEXT STAGE') : undefined}
          onRetry={sim.outcome === 'won' ? () => startStage(stageId) : stageId < Math.min(PTP_STAGES.length, save.highestStage) ? () => startStage(stageId + 1) : undefined}
          onExit={() => setScreen('map')}
          exitLabel={isAr ? 'خريطة المراحل' : 'STAGE MAP'}
        />
      )}

      {paused && screen === 'play' && (
        <PauseModal
          isAr={isAr}
          onResume={() => setPaused(false)}
          onRestart={() => startStage(stageId)}
          onExit={() => { setPaused(false); setScreen('map'); }}
          exitLabel={isAr ? 'خريطة المراحل' : 'STAGE MAP'}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal
          gameId="pull-the-pin"
          currentUid={user?.uid}
          isAr={isAr}
          onClose={() => setShowLeaderboard(false)}
        />
      )}
    </div>
  );
}
