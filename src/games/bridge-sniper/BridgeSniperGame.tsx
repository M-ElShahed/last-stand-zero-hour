import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Car, Crosshair } from 'lucide-react';
import {
  saveBridgeSniperProfile,
  sendPresencePing,
  subscribeToBridgeSniperProfile,
  syncBridgeSniperLeaderboard,
  type CasualGameProfileDoc,
} from '../../firebase';
import { LeaderboardModal } from '../../components/LeaderboardModal';
import { useGameProfileSync } from '../../shared/hooks/useGameProfileSync';
import { sound } from '../../game/sound';
import { addBreadcrumb } from '../../telemetry';
import type { GameShellProps } from '../../platform/types';
import { createGameRenderer, createTelegraphRing, disposeObjectTree, sharedAssets } from '../../shared/three';
import { GameTopBar, PauseModal, RunResultModal, StageSelectGrid } from '../../shared/ui';
import {
  BS_SAVE_KEY,
  BS_STAGES,
  loadBridgeSniperSave,
} from './data';

type Screen = 'map' | 'play' | 'won' | 'lost';

function mergeBsProfiles(local: CasualGameProfileDoc, remote: CasualGameProfileDoc): CasualGameProfileDoc {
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

export default function BridgeSniperGame({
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
    const local = loadBridgeSniperSave();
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
    guestStorageKey: BS_SAVE_KEY,
    createInitial: createInitialProfile,
    subscribe: subscribeToBridgeSniperProfile,
    save: saveBridgeSniperProfile,
    merge: mergeBsProfiles,
  });
  const [stageId, setStageId] = useState(() => loadBridgeSniperSave().highestStage);
  const [screen, setScreen] = useState<Screen>('map');
  const [paused, setPaused] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const [ammo, setAmmo] = useState(BS_STAGES[0].ammo);
  const [carsLeft, setCarsLeft] = useState(BS_STAGES[0].vehicles.length);
  const [hordeLeft, setHordeLeft] = useState(BS_STAGES[0].hordeCount);
  const [notice, setNotice] = useState('');
  const [lastStars, setLastStars] = useState(0);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const saveRef = useRef(save);
  saveRef.current = save;

  const stage = BS_STAGES[stageId - 1] || BS_STAGES[0];

  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === 'hidden') return;
      sendPresencePing({ gameId: 'bridge-sniper', mode: screen === 'play' ? 'run' : 'map', stage: stageId });
    };
    ping();
    const id = window.setInterval(ping, 30000);
    return () => window.clearInterval(id);
  }, [screen, stageId]);

  const startStage = useCallback((id: number) => {
    const target = BS_STAGES[Math.max(0, Math.min(BS_STAGES.length - 1, id - 1))];
    sound.unlock();
    addBreadcrumb(`bs:start:${target.id}`);
    setStageId(target.id);
    setAmmo(target.ammo);
    setCarsLeft(target.vehicles.length);
    setHordeLeft(target.hordeCount);
    setNotice(isAr ? 'اضغط على العربيات لفتح الطريق واقنص البراميل الحمراء!' : 'Tap cars to clear the jam & snipe red barrels!');
    setPaused(false);
    setLastStars(0);
    setScreen('play');
  }, [isAr]);

  const handleVictory = useCallback(() => {
    sound.playVictory();
    sound.haptic([20, 35, 45]);
    const stars = ammo > 0 ? 3 : 2;
    setLastStars(stars);
    const cur = saveRef.current;
    const key = `s${stage.id}`;
    const nextMap = { ...cur.stageStars, [key]: Math.max(cur.stageStars[key] || 0, stars) };
    const updated: CasualGameProfileDoc = {
      ...cur,
      displayName: (user?.displayName || cur.displayName || 'Player').slice(0, 50),
      highestStage: Math.max(cur.highestStage, Math.min(BS_STAGES.length, stage.id + 1)),
      totalStars: Object.values(nextMap).reduce((a, b) => a + b, 0),
      coins: cur.coins + stage.reward,
      stageStars: nextMap,
      updatedAt: new Date().toISOString(),
    };
    void persistSave(updated);
    if (user) void syncBridgeSniperLeaderboard(updated);
    onPlatformRunComplete('bridge-sniper', 40 + stars * 15);
    setScreen('won');
  }, [ammo, onPlatformRunComplete, persistSave, stage.id, stage.reward, user]);

  useEffect(() => {
    if (screen !== 'play' || !hostRef.current) return;
    const host = hostRef.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1e293b);
    scene.fog = new THREE.Fog(0x1e293b, 26, 72);
    const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 140);
    camera.position.set(0, 12.5, 16);
    camera.lookAt(0, 0.6, -12);

    const rendererHandle = createGameRenderer(host, camera, { exposure: 1.15 });
    const renderer = rendererHandle.renderer;
    scene.add(new THREE.HemisphereLight(0xfef3c7, 0x334155, 2.0));
    const sun = new THREE.DirectionalLight(0xfffbeb, 3.0);
    sun.position.set(-8, 18, 10);
    sun.castShadow = rendererHandle.quality.shadowsEnabled;
    scene.add(sun);

    // Bridge deck & rails
    const deck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.8, 56), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }));
    deck.position.set(0, -0.4, -14); deck.receiveShadow = true; scene.add(deck);
    [-5.1, 5.1].forEach((x) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, 56), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 }));
      rail.position.set(x, 0.55, -14); scene.add(rail);
    });
    // Lane stripes
    [-1.7, 1.7].forEach((x) => {
      for (let z = 6; z > -38; z -= 4) {
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1.8), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
        stripe.rotation.x = -Math.PI / 2; stripe.position.set(x, 0.02, z); scene.add(stripe);
      }
    });
    const finishLine = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 0.45), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    finishLine.rotation.x = -Math.PI / 2; finishLine.position.set(0, 0.03, 7.2); scene.add(finishLine);

    let disposed = false;
    let remainingAmmo = stage.ammo;
    let clearedCount = 0;
    let defeated = false;

    const vehicles = stage.vehicles.map((v) => {
      const group = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, v.kind === 'truck' ? 1.55 : 1.1, v.kind === 'truck' ? 3.8 : 2.9),
        new THREE.MeshStandardMaterial({ color: v.color, roughness: 0.5, metalness: 0.25 })
      );
      box.position.y = v.kind === 'truck' ? 0.78 : 0.58; box.castShadow = true;
      group.add(box);
      group.position.set(v.lane * 3.1, 0, 4.2 - v.row * 4.4);
      group.userData = { kind: 'car', id: v.id, lane: v.lane, row: v.row, cleared: false, exiting: false };
      scene.add(group);

      const glbUrl = v.kind === 'truck'
        ? (v.armored ? '/assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Truck_Armored.glb' : '/assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Truck.glb')
        : (v.armored ? '/assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Pickup_Armored.glb' : '/assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Pickup.glb');
      void sharedAssets.loadAndClone(glbUrl, { targetHeight: v.kind === 'truck' ? 2.1 : 1.55 }).then((inst) => {
        if (!inst || disposed) return;
        box.visible = false;
        group.add(inst.root);
      });
      return group;
    });

    const barrels = stage.barrels.map((b) => {
      const group = new THREE.Group();
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 1.35, 12),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.5, roughness: 0.45 })
      );
      cyl.position.y = 0.68; cyl.castShadow = true; group.add(cyl);
      const ring = createTelegraphRing(1.5, 0xf97316);
      group.add(ring);
      group.position.set(b.lane * 3.1, 0, b.z);
      group.userData = { kind: 'barrel', id: b.id, blown: false, radius: b.blastRadius };
      scene.add(group);

      void sharedAssets.loadAndClone('/assets/3d/last-stand/quaternius-zombie-apocalypse/environment/Barrel.glb', { targetHeight: 1.35 }).then((inst) => {
        if (!inst || disposed) return;
        cyl.visible = false;
        group.add(inst.root);
      });
      return group;
    });

    const horde: THREE.Group[] = [];
    for (let i = 0; i < stage.hordeCount; i++) {
      const zGroup = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.65, 3, 6), new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.8 }));
      body.position.y = 0.65; body.castShadow = true; zGroup.add(body);
      const lane = (i % 3) - 1;
      zGroup.position.set(lane * 3.0 + (Math.random() - 0.5) * 1.1, 0, -24 - Math.floor(i / 3) * 2.2);
      zGroup.userData = { kind: 'zombie', alive: true };
      scene.add(zGroup);
      horde.push(zGroup);
    }

    const flashes: Array<{ mesh: THREE.Mesh; life: number }> = [];
    const spawnBlast = (pos: THREE.Vector3) => {
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(2.4, 14, 12),
        new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85 })
      );
      sphere.position.set(pos.x, 1.1, pos.z);
      scene.add(sphere);
      flashes.push({ mesh: sphere, life: 0.35 });
    };

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const findRootTarget = (obj: THREE.Object3D | null): THREE.Group | null => {
      let cur = obj;
      while (cur) {
        if (cur.userData?.kind === 'car' || cur.userData?.kind === 'barrel' || cur.userData?.kind === 'zombie') return cur as THREE.Group;
        cur = cur.parent;
      }
      return null;
    };

    const checkWin = () => {
      const aliveHorde = horde.filter((h) => h.userData.alive).length;
      setHordeLeft(aliveHorde);
      setCarsLeft(stage.vehicles.length - clearedCount);
      if (!defeated && clearedCount >= stage.vehicles.length && aliveHorde === 0) {
        defeated = true;
        handleVictory();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (pausedRef.current || defeated) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects([...vehicles, ...barrels, ...horde.filter((z) => z.userData.alive)], true);
      if (!hits.length) return;
      const target = findRootTarget(hits[0].object);
      if (!target) return;

      if (target.userData.kind === 'car' && !target.userData.cleared && !target.userData.exiting) {
        const lane = target.userData.lane as number;
        const row = target.userData.row as number;
        const blocked = vehicles.some((v) => !v.userData.cleared && !v.userData.exiting && v.userData.lane === lane && v.userData.row < row);
        if (blocked) {
          sound.playGateBuff(false);
          setNotice(isAr ? 'العربية دي مسدودة! فضّي اللي قدامها الأول.' : 'Blocked! Clear the car in front first.');
          return;
        }
        sound.playGateBuff(true);
        target.userData.exiting = true;
        setNotice(isAr ? '🚗 تمام! الطريق بيفتح.' : '🚗 Car escaping!');
      } else if (target.userData.kind === 'barrel' && !target.userData.blown) {
        if (remainingAmmo <= 0) {
          setNotice(isAr ? 'الذخيرة خلصت — اقنص الزومبي مباشرة!' : 'Out of barrel ammo — tap zombies directly!');
          return;
        }
        remainingAmmo -= 1;
        setAmmo(remainingAmmo);
        target.userData.blown = true;
        target.visible = false;
        sound.playExplosion();
        sound.haptic([30, 40, 20]);
        spawnBlast(target.position);
        const radius = Number(target.userData.radius) || 9;
        horde.forEach((z) => {
          if (z.userData.alive && z.position.distanceTo(target.position) <= radius) {
            z.userData.alive = false;
            z.visible = false;
          }
        });
        checkWin();
      } else if (target.userData.kind === 'zombie' && target.userData.alive) {
        target.userData.alive = false;
        target.visible = false;
        sound.playShot('sniper');
        sound.haptic(12);
        checkWin();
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
      if (pausedRef.current || defeated) return;
      rendererHandle.scaler.sample(dt);

      for (const v of vehicles) {
        if (v.userData.exiting && !v.userData.cleared) {
          v.position.z += dt * 16;
          if (v.position.z > 14) {
            v.userData.cleared = true;
            v.visible = false;
            clearedCount += 1;
            checkWin();
          }
        }
      }

      for (const z of horde) {
        if (!z.userData.alive) continue;
        z.position.z += dt * stage.hordeSpeed;
        z.position.y = Math.abs(Math.sin(now / 180 + z.position.x)) * 0.14;
        if (z.position.z >= 7.1) {
          defeated = true;
          sound.playGateBuff(false);
          setScreen('lost');
          return;
        }
      }

      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        f.life -= dt;
        const s = 1 + (0.35 - f.life) * 3.5;
        f.mesh.scale.setScalar(s);
        (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, f.life * 2.4);
        if (f.life <= 0) {
          scene.remove(f.mesh);
          f.mesh.geometry.dispose();
          (f.mesh.material as THREE.Material).dispose();
          flashes.splice(i, 1);
        }
      }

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
  }, [handleVictory, isAr, screen, stage]);

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: 'radial-gradient(circle at 50% 0%, #831843 0%, #0f172a 55%, #020617 100%)',
        color: '#f8fafc',
      }}
    >
      <GameTopBar
        title="BRIDGE SNIPER"
        subtitle="& TRAFFIC JAM 3D"
        icon={<Crosshair size={18} color="#f472b6" />}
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
          addBreadcrumb(`bs:bug:${stageId}`);
          onOpenBugReport({ gameId: 'bridge-sniper', stage: stageId });
        }}
        onToggleLang={() => setLang(isAr ? 'en' : 'ar')}
      />

      {screen === 'map' && (
        <main style={{ width: 'min(720px, 100%)', margin: '0 auto', padding: '18px 14px 30px' }}>
          <div
            style={{
              borderRadius: 20,
              padding: 18,
              background: 'linear-gradient(135deg, #831843, #1e293b)',
              border: '1px solid rgba(244,114,182,0.45)',
              marginBottom: 14,
            }}
          >
            <div className="adg-kicker">{isAr ? 'تكتيك وقنص سيارات' : 'TACTICAL BRIDGE ESCAPE'}</div>
            <h1 style={{ margin: '6px 0', fontSize: 24, fontWeight: 900 }}>
              {isAr ? 'قناص الكوبري والزحمة 3D' : 'Bridge Sniper & Jam 3D'}
            </h1>
            <p style={{ margin: 0, fontSize: 12.5, color: '#fbcfe8' }}>
              {isAr
                ? 'اضغط على العربيات لفك الزحمة واقنص البراميل المتفجرة لوقف الحشد قبل عبور الخط!'
                : 'Tap clear cars to beat the jam and snipe explosive barrels before the horde crosses!'}
            </p>
          </div>

          <StageSelectGrid
            totalStages={BS_STAGES.length}
            highestUnlocked={save.highestStage}
            selectedStage={stageId}
            stageStars={save.stageStars}
            onSelect={(id) => setStageId(id)}
          />

          <div style={{ marginTop: 14 }}>
            <button type="button" className="adg-btn-primary" style={{ width: '100%' }} onClick={() => startStage(stageId)}>
              {isAr ? `العب القطاع ${stageId}` : `PLAY SECTOR ${stageId}`}
            </button>
          </div>
        </main>
      )}

      {screen === 'play' && (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-around', padding: '8px 10px', fontSize: 12, fontWeight: 900, background: 'rgba(15,23,42,0.88)', borderBottom: '1px solid rgba(148,163,184,0.22)' }}>
            <span><Car size={13} style={{ verticalAlign: 'middle' }} /> {isAr ? 'العربيات' : 'CARS'}: {carsLeft}</span>
            <span>🧟 {isAr ? 'الحشد' : 'HORDE'}: {hordeLeft}</span>
            <span>🎯 {isAr ? 'الطلقات' : 'AMMO'}: {ammo}</span>
          </div>
          {notice && (
            <div style={{ textAlign: 'center', fontSize: 11.5, fontWeight: 800, color: '#fde68a', background: 'rgba(15,23,42,0.75)', padding: '5px 10px' }}>
              {notice}
            </div>
          )}
          <div ref={hostRef} style={{ flex: 1, minHeight: 300, position: 'relative' }} />
        </main>
      )}

      {(screen === 'won' || screen === 'lost') && (
        <RunResultModal
          victory={screen === 'won'}
          isAr={isAr}
          title={screen === 'won' ? (isAr ? 'تم تأمين الكوبري!' : 'Bridge Secured!') : (isAr ? 'الحشد عبر الكوبري!' : 'Bridge Breached!')}
          subtitle={`${isAr ? 'القطاع' : 'Sector'} ${stage.id}`}
          stars={screen === 'won' ? lastStars : 0}
          rewardText={screen === 'won' ? `🪙 +${stage.reward}` : undefined}
          primaryLabel={screen === 'won' && stageId < BS_STAGES.length ? (isAr ? 'القطاع التالي' : 'NEXT SECTOR') : (isAr ? 'إعادة' : 'RETRY')}
          onPrimary={() => startStage(screen === 'won' && stageId < BS_STAGES.length ? stageId + 1 : stageId)}
          retryLabel={screen === 'lost' && stageId < Math.min(BS_STAGES.length, save.highestStage) ? (isAr ? 'القطاع التالي' : 'NEXT SECTOR') : undefined}
          onRetry={screen === 'won' ? () => startStage(stageId) : stageId < Math.min(BS_STAGES.length, save.highestStage) ? () => startStage(stageId + 1) : undefined}
          onExit={() => setScreen('map')}
          exitLabel={isAr ? 'خريطة القطاعات' : 'SECTOR MAP'}
        />
      )}

      {paused && screen === 'play' && (
        <PauseModal
          isAr={isAr}
          onResume={() => setPaused(false)}
          onRestart={() => startStage(stageId)}
          onExit={() => { setPaused(false); setScreen('map'); }}
          exitLabel={isAr ? 'خريطة القطاعات' : 'SECTOR MAP'}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal
          gameId="bridge-sniper"
          currentUid={user?.uid}
          isAr={isAr}
          onClose={() => setShowLeaderboard(false)}
        />
      )}
    </div>
  );
}
