import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Swords, Zap } from 'lucide-react';
import { modelStore } from '../../game/modelLoader';
import {
  auth,
  saveCrowdClashProfile,
  sendPresencePing,
  subscribeToCrowdClashProfile,
  syncCrowdClashLeaderboard,
  type CrowdClashProfileDoc,
} from '../../firebase';
import { LeaderboardModal } from '../../components/LeaderboardModal';
import { useGameProfileSync } from '../../shared/hooks/useGameProfileSync';
import { sound } from '../../game/sound';
import { addBreadcrumb } from '../../telemetry';
import type { GameShellProps } from '../../platform/types';
import { createGameRenderer, createGateSignTexture, disposeObjectTree } from '../../shared/three';
import { GameTopBar, PauseModal, RunResultModal, StageSelectGrid } from '../../shared/ui';
import {
  CC_CAMPAIGN,
  CC_SAVE_KEY,
  CC_UPGRADE_DEFS,
  getCrowdClashUpgradeCost,
  loadCrowdClashSave,
  type CrowdClashUpgradeKey,
} from './data';

type Phase = 'ready' | 'running' | 'won' | 'lost';
type Gate = { group: THREE.Group; z: number; lane: number; op: 'add' | 'multiply' | 'subtract'; value: number; used: boolean };

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const random = (a: number, b: number) => a + Math.random() * (b - a);

function mergeCcProfiles(local: CrowdClashProfileDoc, remote: CrowdClashProfileDoc): CrowdClashProfileDoc {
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
    upgrades: {
      startArmy: Math.max(local.upgrades?.startArmy || 0, remote.upgrades?.startArmy || 0),
      gateBonus: Math.max(local.upgrades?.gateBonus || 0, remote.upgrades?.gateBonus || 0),
      coinBoost: Math.max(local.upgrades?.coinBoost || 0, remote.upgrades?.coinBoost || 0),
    },
  };
}

function warrior(color: number, enemy = false) {
  const root = new THREE.Group();
  const fabric = new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
  const gold = new THREE.MeshStandardMaterial({ color: enemy ? 0xc5cbd4 : 0xf5c451, metalness: 0.35, roughness: 0.42 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a47d });
  const dark = new THREE.MeshStandardMaterial({ color: 0x303744 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 3, 7), fabric);
  torso.position.y = 0.68; root.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skin);
  head.position.y = 1.08; root.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56), gold);
  helmet.position.y = 1.15; root.add(helmet);
  const legs: THREE.Mesh[] = [];
  [-0.1, 0.1].forEach((x) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.23, 2, 5), dark);
    leg.position.set(x, 0.25, 0); root.add(leg); legs.push(leg);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 2, 5), skin);
    arm.position.set(x * 2.4, 0.72, 0); root.add(arm);
  });
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.08), gold);
  shield.position.set(-0.25, 0.7, 0.04); root.add(shield);
  root.userData.legs = legs;
  return root;
}

function gateModel(op: Gate['op'], value: number, color: number) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.4, emissive: color, emissiveIntensity: 0.1 });
  [-1.22, 1.22].forEach((x) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.35, 0.22), metal);
    p.position.set(x, 1.68, 0); g.add(p);
  });
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 0.25), metal);
  top.position.y = 3.36; g.add(top);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(2.25, 3.05, 0.08), metal);
  panel.position.y = 1.7; g.add(panel);
  const label = (op === 'multiply' ? '×' : op === 'add' ? '+' : '−') + value;
  const sub = op === 'multiply' ? 'MULTIPLY' : op === 'add' ? 'RECRUIT' : 'TRAP';
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 1.05),
    new THREE.MeshBasicMaterial({ map: createGateSignTexture(label, sub), transparent: true })
  );
  sign.position.set(0, 2.05, 0.1); g.add(sign);
  return g;
}

function castleModel() {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x8995a4, roughness: 0.86 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.8 });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 4, 1.3), stone);
  wall.position.set(0, 2, -1); g.add(wall);
  [-4.2, 4.2].forEach((x) => {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.15, 6, 8), stone);
    tower.position.set(x, 3, -1); g.add(tower);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.7, 8), roofMat);
    roof.position.set(x, 6.8, -1); g.add(roof);
  });
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 0.2), roofMat);
  door.position.set(0, 1.4, -0.2); g.add(door);
  return g;
}

export default function CrowdClashGame({ user, lang, setLang, onExitToHub, onOpenBugReport, onPlatformRunComplete }: GameShellProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<{
    phase: (p: Phase) => void;
    paused: (v: boolean) => void;
    reset: (s: number) => void;
  } | null>(null);

  const createInitialProfile = useCallback((): CrowdClashProfileDoc => {
    const local = loadCrowdClashSave();
    const now = new Date().toISOString();
    return {
      ownerId: user?.uid || '',
      displayName: (user?.displayName || 'Player').slice(0, 50),
      highestStage: local.highestStage,
      totalStars: local.totalStars,
      coins: local.coins,
      stageStars: local.stageStars,
      upgrades: local.upgrades,
      createdAt: now,
      updatedAt: now,
    };
  }, [user]);

  const { profile: save, persist: persistSave, profileRef: saveRef } = useGameProfileSync<CrowdClashProfileDoc>({
    user,
    guestStorageKey: CC_SAVE_KEY,
    createInitial: createInitialProfile,
    subscribe: subscribeToCrowdClashProfile,
    save: saveCrowdClashProfile,
    merge: mergeCcProfiles,
  });

  const [phase, setPhase] = useState<Phase>('ready');
  const [paused, setPaused] = useState(false);
  const [showUpgrades, setShowUpgrades] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [stage, setStage] = useState(() => loadCrowdClashSave().highestStage);
  const [army, setArmy] = useState(() => 10 + loadCrowdClashSave().upgrades.startArmy * 3);
  const [enemy, setEnemy] = useState(CC_CAMPAIGN[stage - 1].enemy);
  const [muted, setMuted] = useState(sound.muted);
  const [lastReward, setLastReward] = useState(0);
  const [lastStars, setLastStars] = useState(0);
  const [message, setMessage] = useState('');
  const isAr = lang === 'ar';

  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === 'hidden') return;
      sendPresencePing({ gameId: 'crowd-clash', mode: phase === 'running' ? 'run' : 'lobby', stage });
    };
    ping();
    const id = window.setInterval(ping, 30000);
    return () => window.clearInterval(id);
  }, [phase, stage]);

  const start = useCallback(() => {
    sound.unlock();
    addBreadcrumb(`cc:start:${stage}`);
    setPaused(false);
    setShowUpgrades(false);
    setLastReward(0);
    setLastStars(0);
    setPhase('running');
    engineRef.current?.paused(false);
    engineRef.current?.phase('running');
  }, [stage]);

  const reset = useCallback((next: number) => {
    const clamped = clamp(next, 1, CC_CAMPAIGN.length);
    setStage(clamped);
    setPaused(false);
    setArmy(10 + saveRef.current.upgrades.startArmy * 3);
    setEnemy(CC_CAMPAIGN[clamped - 1].enemy);
    setPhase('ready');
    engineRef.current?.paused(false);
    engineRef.current?.reset(clamped);
  }, [saveRef]);

  const buyUpgrade = (key: CrowdClashUpgradeKey) => {
    const cur = saveRef.current;
    const level = cur.upgrades[key];
    const cost = getCrowdClashUpgradeCost(level);
    if (level >= 10 || cur.coins < cost) return;
    sound.unlock();
    sound.playVictory();
    const next: CrowdClashProfileDoc = {
      ...cur,
      coins: cur.coins - cost,
      upgrades: { ...cur.upgrades, [key]: cur.upgrades[key] + 1 },
      updatedAt: new Date().toISOString(),
    };
    void persistSave(next);
    if (key === 'startArmy' && phase === 'ready') {
      setArmy(10 + next.upgrades.startArmy * 3);
    }
  };

  const toggleMute = () => {
    sound.setMuted(!muted);
    setMuted(!muted);
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, host.clientWidth / Math.max(1, host.clientHeight), 0.1, 160);
    camera.position.set(0, 9, 15); camera.lookAt(0, 1, -5);
    const rendererHandle = createGameRenderer(host, camera, { exposure: 1.08 });
    const renderer = rendererHandle.renderer;
    scene.add(new THREE.HemisphereLight(0xe2f4ff, 0x48533e, 2.1));
    const sun = new THREE.DirectionalLight(0xfff0d6, 3.1);
    sun.position.set(-7, 14, 8);
    sun.castShadow = rendererHandle.quality.shadowsEnabled;
    sun.shadow.mapSize.set(rendererHandle.quality.shadowMapSize, rendererHandle.quality.shadowMapSize);
    scene.add(sun);

    const world = new THREE.Group(); scene.add(world);
    const friends: THREE.Group[] = [];
    const foes: THREE.Group[] = [];
    const gates: Gate[] = [];
    const mixers: THREE.AnimationMixer[] = [];
    let soldierAssetReady = false;
    let castleRef: THREE.Group | null = null;
    let bossRef: THREE.Group | null = null;
    let gameStage = stage;
    let gamePhase: Phase = 'ready';
    let isPaused = false;
    let lane = 0;
    let targetLane = 0;
    let progress = 0;
    let count = 10 + saveRef.current.upgrades.startArmy * 3;
    let enemyCount = CC_CAMPAIGN[stage - 1].enemy;
    let battleTime = 0;
    let resolved = false;
    let raf = 0;
    let last = 0;
    let disposed = false;

    const attachSoldierModel = (root: THREE.Group, hostile = false) => {
      if (!soldierAssetReady || root.userData.glbAttached) return;
      const cloned = modelStore.cloneHero('marcus');
      if (!cloned) return;
      root.children.forEach((child) => { child.visible = false; });
      cloned.model.scale.setScalar(0.72);
      cloned.model.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.userData.sharedGeometry = true;
        const tint = new THREE.Color(hostile ? 0xd05a62 : 0x6fa6e8);
        const tintMaterial = (material: THREE.Material) => {
          const copy = material.clone();
          const colored = copy as THREE.MeshStandardMaterial;
          if (colored.color) colored.color.lerp(tint, hostile ? 0.28 : 0.18);
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(tintMaterial)
          : tintMaterial(mesh.material);
      });
      root.add(cloned.model);
      root.userData.glbAttached = true;
      const runClip = cloned.animations.find((clip) => /run|walk/i.test(clip.name)) || cloned.animations[0];
      if (runClip) {
        const mixer = new THREE.AnimationMixer(cloned.animTarget);
        mixer.clipAction(runClip).play();
        mixers.push(mixer);
      }
    };

    const addFighter = (x: number, z: number, hostile = false) => {
      const model = warrior(hostile ? 0x943e4d : 0x2563c7, hostile);
      model.position.set(x, 0, z); model.scale.setScalar(0.82); world.add(model);
      (hostile ? foes : friends).push(model);
      attachSoldierModel(model, hostile);
    };

    const clearWorld = () => {
      disposeObjectTree(world, { disposeChildrenOnly: true });
      while (world.children.length) world.remove(world.children[world.children.length - 1]);
      mixers.forEach((mixer) => mixer.stopAllAction()); mixers.length = 0;
      friends.length = 0; foes.length = 0; gates.length = 0;
    };

    const syncArmy = (value: number) => {
      count = clamp(Math.floor(value), 1, 350);
      while (friends.length < Math.min(count, 40)) addFighter(random(-1, 1), 5 + Math.floor(friends.length / 8) * 0.6);
      friends.forEach((u, i) => {
        const row = Math.floor(i / 8), col = i % 8;
        u.visible = i < Math.min(count, 40);
        u.position.x = (col - 3.5) * 0.32;
        u.position.z = 5 + row * 0.6;
      });
      setArmy(count);
    };

    const build = (nextStage: number) => {
      clearWorld(); castleRef = null; bossRef = null; gameStage = nextStage;
      progress = 0; lane = 0; targetLane = 0; resolved = false; battleTime = 0;
      const startUnits = 10 + saveRef.current.upgrades.startArmy * 3;
      const gateExtra = saveRef.current.upgrades.gateBonus * 2;
      const data = CC_CAMPAIGN[nextStage - 1];
      enemyCount = data.enemy;
      setEnemy(data.enemy);
      scene.background = new THREE.Color(data.sky);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({ color: data.grass, roughness: 1 }));
      ground.rotation.x = -Math.PI / 2; ground.position.z = -18; ground.receiveShadow = true; world.add(ground);
      const road = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 78), new THREE.MeshStandardMaterial({ color: 0xa18b6d, roughness: 0.9 }));
      road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, -18); world.add(road);
      [-3.25, 3.25].forEach((x) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 78), new THREE.MeshStandardMaterial({ color: 0xf2c45e }));
        rail.position.set(x, 0.1, -18); world.add(rail);
      });
      for (let i = 0; i < 15; i++) [-1, 1].forEach((side) => {
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 1, 6), new THREE.MeshStandardMaterial({ color: 0x69472f }));
        trunk.position.y = 0.5; tree.add(trunk);
        const crown = new THREE.Mesh(new THREE.ConeGeometry(random(0.55, 0.85), 1.7, 7), new THREE.MeshStandardMaterial({ color: 0x2e7049 }));
        crown.position.y = 1.65; tree.add(crown); tree.position.set(side * random(5, 9), 0, -i * 5 - 2); world.add(tree);
      });
      for (let i = 0; i < Math.min(startUnits, 20); i++) addFighter(random(-0.9, 0.9), 5 + Math.floor(i / 4) * 0.7);
      const specs: Array<[Gate['op'], number, number, number]> = [
        ['multiply', 2, -1, -13],
        ['add', data.add + gateExtra, 1, -24],
        ['multiply', 2, 1, -36],
        ['add', Math.round(data.add * 1.35) + gateExtra, -1, -47],
        ['subtract', 3, 1, -58],
        ['add', data.add * 2 + gateExtra, -1, -68],
      ];
      specs.forEach(([op, value, gateLane, z]) => {
        const group = gateModel(op, value, op === 'subtract' ? 0xe34c5a : 0x19b978);
        group.position.set(gateLane * 1.65, 0, z); world.add(group);
        gates.push({ group, z, lane: gateLane, op, value, used: false });
      });
      const castle = castleModel(); castle.position.z = -80; world.add(castle); castleRef = castle;
      const boss = warrior(0x5b2945, true); boss.scale.setScalar(2.15); boss.position.set(0, 0, -72); world.add(boss); bossRef = boss; attachSoldierModel(boss, true);
      for (let i = 0; i < Math.min(enemyCount, 20); i++) addFighter(random(-1.4, 1.4), -70 - random(0, 2), true);
      syncArmy(startUnits);
      camera.position.set(0, 9, 15); camera.lookAt(0, 1, -5);
    };

    const battle = () => {
      if (resolved) return;
      resolved = true;
      const victory = count > enemyCount;
      gamePhase = victory ? 'won' : 'lost';
      setPhase(gamePhase);
      if (victory) {
        const baseReward = 50 + gameStage * 15 + (count - enemyCount) * 2;
        const coinMult = 1 + saveRef.current.upgrades.coinBoost * 0.15;
        const reward = Math.round(baseReward * coinMult);
        const starsEarned = count >= enemyCount * 1.8 ? 3 : count >= enemyCount * 1.3 ? 2 : 1;
        const nextStage = Math.min(CC_CAMPAIGN.length, gameStage + 1);
        sound.playVictory();
        setLastReward(reward);
        setLastStars(starsEarned);
        const cur = saveRef.current;
        const stageKey = `s${gameStage}`;
        const prevStars = cur.stageStars[stageKey] || 0;
        const nextStarsMap = { ...cur.stageStars, [stageKey]: Math.max(prevStars, starsEarned) };
        const activeUser = auth.currentUser;
        const updated: CrowdClashProfileDoc = {
          ...cur,
          displayName: (activeUser?.displayName || cur.displayName || 'Player').slice(0, 50),
          highestStage: Math.max(cur.highestStage, nextStage),
          totalStars: Object.values(nextStarsMap).reduce((sum, v) => sum + v, 0),
          stageStars: nextStarsMap,
          coins: cur.coins + reward,
          updatedAt: new Date().toISOString(),
        };
        void persistSave(updated);
        if (activeUser) void syncCrowdClashLeaderboard(updated);
        onPlatformRunComplete('crowd-clash', 30 + gameStage * 8);
      } else {
        setLastReward(10);
        setLastStars(0);
        const cur = saveRef.current;
        void persistSave({ ...cur, coins: cur.coins + 10, updatedAt: new Date().toISOString() });
        onPlatformRunComplete('crowd-clash', 15);
      }
    };

    const pickLane = (e: PointerEvent) => {
      if (gamePhase !== 'running' || isPaused) return;
      const rect = renderer.domElement.getBoundingClientRect();
      targetLane = clamp(Math.round((((e.clientX - rect.left) / rect.width) * 2 - 1) * 1.25), -1, 1);
    };
    const handlePointerMove = (e: PointerEvent) => {
      if (e.buttons) pickLane(e);
    };
    renderer.domElement.addEventListener('pointerdown', pickLane);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    const tick = (time: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min((time - (last || time)) / 1000, 0.04); last = time;
      if (isPaused) return;
      const seconds = time / 1000;
      if (gamePhase === 'running') {
        progress += dt * 9; lane += (targetLane - lane) * Math.min(1, dt * 8);
        friends.forEach((u, i) => {
          const row = Math.floor(i / 8), col = i % 8;
          u.position.x = lane * 1.4 + (col - 3.5) * 0.31 + Math.sin(seconds * 5 + i) * 0.035;
          u.position.z = 5 + row * 0.6 + Math.sin(seconds * 7 + i) * 0.06 - progress * 0.03;
          (u.userData.legs as THREE.Mesh[]).forEach((leg, j) => { leg.rotation.x = Math.sin(seconds * 12 + i + j * Math.PI) * 0.5; });
        });
        gates.forEach((gate) => {
          const z = gate.z + progress;
          gate.group.position.z = z; gate.group.visible = !gate.used && z > -4 && z < 15;
          if (!gate.used && Math.abs(z - 8) < 0.48 && Math.abs(lane - gate.lane) < 0.55) {
            gate.used = true;
            syncArmy(gate.op === 'multiply' ? count * gate.value : gate.op === 'add' ? count + gate.value : count - gate.value);
            sound.playGateBuff(gate.op !== 'subtract');
            setMessage(gate.op === 'multiply' ? '×' + gate.value + ' ARMY!' : (gate.op === 'add' ? '+' + gate.value + ' RECRUITS' : '−' + gate.value + ' TRAP'));
            window.setTimeout(() => setMessage(''), 1000);
          }
        });
        camera.position.x += (lane * 0.35 - camera.position.x) * dt * 2;
        camera.lookAt(lane * 0.25, 1, -5);
        if (progress > 73) {
          gamePhase = 'won'; setMessage('FINAL CLASH!');
          friends.forEach((u, i) => { u.position.set((i % 9 - 4) * 0.38, 0, -5 + Math.floor(i / 9) * 0.48); });
          foes.forEach((u, i) => { u.position.set((i % 8 - 3.5) * 0.4, 0, -13 - Math.floor(i / 8) * 0.45); });
          if (castleRef) castleRef.position.z = -25;
          if (bossRef) bossRef.position.set(0, 0, -18);
          camera.position.set(0, 11, 10); camera.lookAt(0, 1, -10);
          battleTime = 0;
        }
      } else if (gamePhase === 'won' && !resolved && progress > 73) {
        battleTime += dt;
        friends.forEach((u, i) => {
          const target = foes[i % Math.max(1, foes.length)];
          if (target) { u.position.x += (target.position.x - u.position.x) * dt * 1.3; u.position.z += (target.position.z + 1 - u.position.z) * dt * 1.3; }
          (u.userData.legs as THREE.Mesh[]).forEach((leg, j) => { leg.rotation.x = Math.sin(battleTime * 13 + i + j * Math.PI) * 0.65; });
        });
        if (bossRef) bossRef.rotation.y = Math.sin(battleTime * 2) * 0.12;
        if (battleTime > 3.1) battle();
      }
      mixers.forEach((mixer) => mixer.update(dt));
      rendererHandle.scaler.sample(dt);
      renderer.render(scene, camera);
    };

    build(stage);
    void modelStore.ensureHeroLoaded('marcus').then(() => {
      soldierAssetReady = !!modelStore.heroes.marcus;
      if (soldierAssetReady) {
        [...friends].forEach((model) => attachSoldierModel(model, false));
        [...foes].forEach((model) => attachSoldierModel(model, true));
        if (bossRef) attachSoldierModel(bossRef, true);
      }
    });

    engineRef.current = {
      phase: (p) => { gamePhase = p; },
      paused: (v) => { isPaused = v; },
      reset: (s) => { gamePhase = 'ready'; isPaused = false; build(s); },
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', pickLane);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      clearWorld();
      rendererHandle.dispose();
    };
  }, []);

  const data = CC_CAMPAIGN[stage - 1];
  const bossName = isAr ? data.bossAr : data.bossEn;

  return (
    <div className="crowd-game-shell" dir={isAr ? 'rtl' : 'ltr'}>
      <GameTopBar
        title="CROWD CLASH"
        subtitle="3D ARMY RUSH"
        icon={<Swords size={18} color="#34d399" />}
        isAr={isAr}
        onBack={() => (phase === 'running' ? (() => { setPaused(true); engineRef.current?.paused(true); })() : onExitToHub())}
        resources={
          <div className="adg-resource-pill">
            <span>⭐ {save.totalStars}</span>
            <span>•</span>
            <span>🪙 {save.coins.toLocaleString()}</span>
          </div>
        }
        muted={muted}
        onToggleMute={toggleMute}
        onOpenLeaderboard={() => setShowLeaderboard(true)}
        onOpenBugReport={() => onOpenBugReport({ gameId: 'crowd-clash', stage })}
        onToggleLang={() => setLang(isAr ? 'en' : 'ar')}
      />
      <div className="crowd-stage-line">
        <span>{isAr ? 'المرحلة' : 'STAGE'} {stage}/{CC_CAMPAIGN.length}</span>
        <span>🏰 {bossName}</span>
        <span>{isAr ? `أعلى: ${save.highestStage}` : `BEST: ${save.highestStage}`}</span>
      </div>
      <main className="crowd-arena-wrap">
        <div ref={hostRef} className="crowd-three-host" />
        <div className="crowd-hud">
          <div><small>{isAr ? 'جيشك' : 'YOUR CROWD'}</small><strong>👥 {army}</strong></div>
          <div><small>{isAr ? 'جيش العدو' : 'ENEMY ARMY'}</small><strong>☠️ {enemy}</strong></div>
        </div>
        {message && <div className="crowd-toast">{message}</div>}

        {phase === 'ready' && (
          <div className="crowd-overlay">
            <section className="crowd-panel" style={{ maxHeight: '88%', overflowY: 'auto' }}>
              <div className="crowd-emblem">⚔️</div>
              <div className="crowd-eyebrow">{isAr ? 'كوّن أكبر جيش' : 'BUILD THE BIGGEST ARMY'}</div>
              <h1>{isAr ? 'صدام الجيوش 3D' : 'CROWD CLASH 3D'}</h1>

              <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                <button
                  type="button"
                  className={showUpgrades ? 'crowd-secondary' : 'crowd-primary'}
                  style={{ flex: 1, padding: '8px 10px', fontSize: 12 }}
                  onClick={() => setShowUpgrades(false)}
                >
                  🗺️ {isAr ? 'المراحل' : 'STAGES'}
                </button>
                <button
                  type="button"
                  className={showUpgrades ? 'crowd-primary' : 'crowd-secondary'}
                  style={{ flex: 1, padding: '8px 10px', fontSize: 12 }}
                  onClick={() => setShowUpgrades(true)}
                >
                  <Zap size={13} /> {isAr ? 'التطويرات' : 'UPGRADES'}
                </button>
              </div>

              {!showUpgrades ? (
                <div style={{ marginBottom: 12 }}>
                  <StageSelectGrid
                    totalStages={CC_CAMPAIGN.length}
                    highestUnlocked={save.highestStage}
                    selectedStage={stage}
                    stageStars={save.stageStars}
                    onSelect={(s) => reset(s)}
                  />
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 12, textAlign: 'start' }}>
                  {CC_UPGRADE_DEFS.map((u) => {
                    const lvl = save.upgrades[u.key];
                    const cost = getCrowdClashUpgradeCost(lvl);
                    const maxed = lvl >= 10;
                    return (
                      <div
                        key={u.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          background: 'rgba(15,23,42,0.7)',
                          border: '1px solid rgba(148,163,184,0.28)',
                          borderRadius: 12,
                          padding: '8px 10px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <span style={{ fontSize: 22 }}>{u.icon}</span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 900 }}>{isAr ? u.titleAr : u.titleEn} • Lv.{lvl}</div>
                            <div style={{ fontSize: 10.5, color: '#cbd5e1' }}>{isAr ? u.descAr : u.descEn}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="adg-btn-primary"
                          style={{ flex: 'none', padding: '6px 10px', fontSize: 11 }}
                          disabled={maxed || save.coins < cost}
                          onClick={() => buyUpgrade(u.key)}
                        >
                          {maxed ? 'MAX' : `🪙 ${cost}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <button className="crowd-primary" onClick={start}>
                {isAr ? `ابدأ المرحلة ${stage}` : `START STAGE ${stage}`} <span>➜</span>
              </button>
            </section>
          </div>
        )}

        {(phase === 'won' || phase === 'lost') && (
          <RunResultModal
            victory={phase === 'won'}
            isAr={isAr}
            title={phase === 'won' ? (isAr ? 'انتصرت وسحقت القلعة!' : 'CASTLE CRUSHED!') : (isAr ? 'جيشك خسر' : 'ARMY DEFEATED')}
            subtitle={`${isAr ? 'جيشك' : 'YOUR ARMY'}: ${army} • ${isAr ? 'العدو' : 'ENEMY'}: ${enemy}`}
            stars={phase === 'won' ? lastStars : 0}
            rewardText={`🪙 +${lastReward}`}
            primaryLabel={phase === 'won' && stage < CC_CAMPAIGN.length ? (isAr ? 'المرحلة التالية' : 'NEXT STAGE') : (isAr ? 'إعادة' : 'RETRY')}
            onPrimary={() => reset(phase === 'won' && stage < CC_CAMPAIGN.length ? stage + 1 : stage)}
            onRetry={() => reset(stage)}
            onExit={onExitToHub}
          />
        )}

        {paused && phase === 'running' && (
          <PauseModal
            isAr={isAr}
            onResume={() => { setPaused(false); engineRef.current?.paused(false); }}
            onRestart={() => reset(stage)}
            onExit={() => reset(stage)}
            exitLabel={isAr ? 'خروج للمراحل' : 'STAGES'}
          />
        )}

        {showLeaderboard && (
          <LeaderboardModal
            gameId="crowd-clash"
            currentUid={user?.uid}
            isAr={isAr}
            onClose={() => setShowLeaderboard(false)}
          />
        )}

        {phase === 'running' && <div className="crowd-controls-hint">{isAr ? 'اسحب للتحرك' : '↔ DRAG TO MOVE'}</div>}
      </main>
      <footer className="crowd-bottom">
        <span>🛡️ {isAr ? 'البوابات الخضراء تضيف مقاتلين' : 'GREEN GATES = RECRUITS'}</span>
        <span>⚡ {isAr ? '×2 يضاعف جيشك' : '×2 MULTIPLIES YOUR ARMY'}</span>
      </footer>
    </div>
  );
}
