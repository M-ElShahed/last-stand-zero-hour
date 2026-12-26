import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Lang } from '../../game/data';
import { modelStore } from '../../game/modelLoader';

type Phase = 'ready' | 'running' | 'won' | 'lost';
type Gate = { group: THREE.Group; z: number; lane: number; op: 'add' | 'multiply' | 'subtract'; value: number; used: boolean };
const CAMPAIGN = [
  { enemy: 18, add: 12, boss: 'Stone Guard', sky: 0x8bc5e6, grass: 0x36734a },
  { enemy: 26, add: 18, boss: 'Iron Captain', sky: 0x9ac5d8, grass: 0x526f7d },
  { enemy: 36, add: 28, boss: 'Desert Warlord', sky: 0xe5b77d, grass: 0x8b7046 },
  { enemy: 48, add: 36, boss: 'Castle Crusher', sky: 0x9bc5df, grass: 0x39744d },
  { enemy: 62, add: 48, boss: 'Royal Champion', sky: 0xb4b4db, grass: 0x496b72 },
  { enemy: 80, add: 62, boss: 'War Machine', sky: 0xe4b27a, grass: 0x8a7047 },
  { enemy: 102, add: 80, boss: 'The Warden', sky: 0x9ac5d8, grass: 0x3d714a },
  { enemy: 128, add: 100, boss: 'Dark General', sky: 0x9b9fc6, grass: 0x47566c },
  { enemy: 158, add: 125, boss: 'The Colossus', sky: 0xe4b27a, grass: 0x8a7047 },
  { enemy: 195, add: 155, boss: 'The Overlord', sky: 0x9bc5df, grass: 0x39744d },
];
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const random = (a: number, b: number) => a + Math.random() * (b - a);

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
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 104px Arial';
  c.shadowColor = '#000'; c.shadowBlur = 18;
  c.fillText((op === 'multiply' ? '×' : op === 'add' ? '+' : '−') + value, 256, 108);
  c.font = 'bold 30px Arial'; c.fillText(op === 'multiply' ? 'MULTIPLY' : op === 'add' ? 'RECRUIT' : 'TRAP', 256, 205);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.05), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }));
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

interface Props {
  initialLang: Lang;
  onLangChange: (lang: Lang) => void;
  onExitToHub: () => void;
  onPlatformRunComplete: (gameId: 'crowd-clash', xpGain: number) => void;
}

export default function CrowdClashGame({ initialLang, onLangChange, onExitToHub, onPlatformRunComplete }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<{ phase: (p: Phase) => void; reset: (s: number) => void } | null>(null);
  const [lang, setLang] = useState<Lang>(initialLang);
  const [phase, setPhase] = useState<Phase>('ready');
  const [stage, setStage] = useState(() => {
    try { return clamp(Number(localStorage.getItem('crowd_clash_stage_v1')) || 1, 1, CAMPAIGN.length); } catch { return 1; }
  });
  const [army, setArmy] = useState(10);
  const [enemy, setEnemy] = useState(CAMPAIGN[stage - 1].enemy);
  const [coins, setCoins] = useState(0);
  const [message, setMessage] = useState('');
  const isAr = lang === 'ar';

  useEffect(() => setLang(initialLang), [initialLang]);
  const start = useCallback(() => { setPhase('running'); engineRef.current?.phase('running'); }, []);
  const reset = useCallback((next: number) => {
    setArmy(10); setEnemy(CAMPAIGN[next - 1].enemy); setPhase('ready'); engineRef.current?.reset(next);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, host.clientWidth / host.clientHeight, 0.1, 160);
    camera.position.set(0, 9, 15); camera.lookAt(0, 1, -5);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xe2f4ff, 0x48533e, 2.1));
    const sun = new THREE.DirectionalLight(0xfff0d6, 3.1);
    sun.position.set(-7, 14, 8); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); scene.add(sun);
    const world = new THREE.Group(); scene.add(world);
    const friends: THREE.Group[] = [];
    const foes: THREE.Group[] = [];
    const gates: Gate[] = [];
    const mixers: THREE.AnimationMixer[] = [];
    let soldierAssetReady = false;
    let castleRef: THREE.Group | null = null;
    let bossRef: THREE.Group | null = null;
    let gameStage = stage, gamePhase: Phase = 'ready', lane = 0, targetLane = 0, progress = 0, count = 10;
    let enemyCount = CAMPAIGN[stage - 1].enemy, battleTime = 0, resolved = false, raf = 0, last = 0, disposed = false;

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
      while (world.children.length) {
        const obj = world.children.pop()!;
        obj.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (mesh.isMesh) {
            if (!mesh.userData.sharedGeometry) mesh.geometry.dispose();
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((mat) => { if (!mesh.userData.sharedGeometry && (mat as THREE.MeshStandardMaterial).map) (mat as THREE.MeshStandardMaterial).map?.dispose(); mat.dispose(); });
          }
        });
      }
      mixers.forEach((mixer) => mixer.stopAllAction()); mixers.length = 0;
      friends.length = 0; foes.length = 0; gates.length = 0;
    };
    const syncArmy = (value: number) => {
      count = clamp(Math.floor(value), 1, 300);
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
      clearWorld(); castleRef = null; bossRef = null; gameStage = nextStage; progress = 0; lane = 0; targetLane = 0; resolved = false; battleTime = 0;
      const data = CAMPAIGN[nextStage - 1];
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
      for (let i = 0; i < 10; i++) addFighter(random(-0.9, 0.9), 5 + Math.floor(i / 4) * 0.7);
      const specs: Array<[Gate['op'], number, number, number]> = [
        ['multiply', 2, -1, -13], ['add', data.add, 1, -24], ['multiply', 2, 1, -36],
        ['add', Math.round(data.add * 1.35), -1, -47], ['subtract', 3, 1, -58], ['add', data.add * 2, -1, -68],
      ];
      specs.forEach(([op, value, gateLane, z]) => {
        const group = gateModel(op, value, op === 'subtract' ? 0xe34c5a : 0x19b978);
        group.position.set(gateLane * 1.65, 0, z); world.add(group);
        gates.push({ group, z, lane: gateLane, op, value, used: false });
      });
      const castle = castleModel(); castle.position.z = -80; world.add(castle); castleRef = castle;
      const boss = warrior(0x5b2945, true); boss.scale.setScalar(2.15); boss.position.set(0, 0, -72); world.add(boss); bossRef = boss; attachSoldierModel(boss, true);
      for (let i = 0; i < Math.min(enemyCount, 20); i++) addFighter(random(-1.4, 1.4), -70 - random(0, 2), true);
      syncArmy(10); camera.position.set(0, 9, 15); camera.lookAt(0, 1, -5);
    };
    const battle = () => {
      if (resolved) return;
      gamePhase = 'won'; setPhase('won');
      const victory = count > enemyCount;
      gamePhase = victory ? 'won' : 'lost'; setPhase(gamePhase);
      if (victory && !resolved) {
        resolved = true; const reward = 50 + gameStage * 15 + (count - enemyCount) * 2;
        setCoins((v) => v + reward);
        const next = Math.min(CAMPAIGN.length, gameStage + 1);
        try { localStorage.setItem('crowd_clash_stage_v1', String(next)); } catch { /* no-op */ }
        setStage(next); onPlatformRunComplete('crowd-clash', 30 + gameStage * 8);
      }
    };
    const pickLane = (e: PointerEvent) => {
      if (gamePhase !== 'running') return;
      const rect = renderer.domElement.getBoundingClientRect();
      targetLane = clamp(Math.round((((e.clientX - rect.left) / rect.width) * 2 - 1) * 1.25), -1, 1);
    };
    renderer.domElement.addEventListener('pointerdown', pickLane);
    renderer.domElement.addEventListener('pointermove', (e) => { if (e.buttons) pickLane(e); });
    const tick = (time: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min((time - (last || time)) / 1000, 0.04); last = time;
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
            setMessage(gate.op === 'multiply' ? '×' + gate.value + ' ARMY!' : (gate.op === 'add' ? '+' + gate.value + ' RECRUITS' : '−' + gate.value + ' TRAP'));
            window.setTimeout(() => setMessage(''), 1000);
          }
        });
        camera.position.x += (lane * 0.35 - camera.position.x) * dt * 2;
        camera.lookAt(lane * 0.25, 1, -5);
        if (progress > 73) {
          gamePhase = 'won'; setPhase('running'); setMessage('FINAL CLASH!');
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
        if (battleTime > 3.3) battle();
      }
      mixers.forEach((mixer) => mixer.update(dt));
      renderer.render(scene, camera);
    };
    const resize = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(host.clientWidth, host.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    };
    const observer = new ResizeObserver(resize); observer.observe(host);
    build(stage);
    void modelStore.ensureHeroLoaded('marcus').then(() => {
      soldierAssetReady = !!modelStore.heroes.marcus;
      if (soldierAssetReady) {
        [...friends].forEach((model) => attachSoldierModel(model, false));
        [...foes].forEach((model) => attachSoldierModel(model, true));
        if (bossRef) attachSoldierModel(bossRef, true);
      }
    });
    engineRef.current = { phase: (p) => { gamePhase = p; }, reset: (s) => { gamePhase = 'ready'; build(s); setArmy(10); setEnemy(CAMPAIGN[s - 1].enemy); } };
    raf = requestAnimationFrame(tick);
    return () => {
      disposed = true; cancelAnimationFrame(raf); observer.disconnect();
      renderer.domElement.removeEventListener('pointerdown', pickLane);
      renderer.dispose();
      clearWorld();
      if (host.contains(renderer.domElement)) host.removeChild(renderer.domElement);
    };
  }, []);

  const data = CAMPAIGN[stage - 1];
  return (
    <div className="crowd-game-shell" dir={isAr ? 'rtl' : 'ltr'}>
      <header className="crowd-topbar">
        <button className="crowd-back" onClick={onExitToHub}>‹ <span>{isAr ? 'الألعاب' : 'HUB'}</span></button>
        <div className="crowd-brand"><span>⚔️</span><div><b>CROWD CLASH</b><small>3D ARENA RUSH</small></div></div>
        <button className="crowd-lang" onClick={() => { const next = isAr ? 'en' : 'ar'; setLang(next); onLangChange(next); }}>{isAr ? 'EN' : 'عربي'}</button>
      </header>
      <div className="crowd-stage-line"><span>{isAr ? 'المرحلة' : 'STAGE'} {stage}/{CAMPAIGN.length}</span><span>🪙 {coins}</span><span>🏰 {data.boss}</span></div>
      <main className="crowd-arena-wrap">
        <div ref={hostRef} className="crowd-three-host" />
        <div className="crowd-hud"><div><small>{isAr ? 'جيشك' : 'YOUR CROWD'}</small><strong>👥 {army}</strong></div><div><small>{isAr ? 'جيش العدو' : 'ENEMY ARMY'}</small><strong>☠️ {enemy}</strong></div></div>
        {message && <div className="crowd-toast">{message}</div>}
        {phase !== 'running' && (
          <div className="crowd-overlay">
            <section className="crowd-panel">
              <div className="crowd-emblem">{phase === 'won' ? '🏆' : phase === 'lost' ? '💥' : '⚔️'}</div>
              <div className="crowd-eyebrow">{phase === 'ready' ? (isAr ? 'كوّن أكبر جيش' : 'BUILD THE BIGGEST ARMY') : phase === 'won' ? 'VICTORY' : 'DEFEAT'}</div>
              <h1>{phase === 'ready' ? (isAr ? 'صدام الجيوش' : 'CROWD CLASH 3D') : phase === 'won' ? (isAr ? 'انتصرت!' : 'CASTLE CRUSHED!') : (isAr ? 'جيشك خسر' : 'ARMY DEFEATED')}</h1>
              <p>{phase === 'ready' ? (isAr ? 'اسحب يمين وشمال، اختار البوابات الخضراء واجمع جيش أكبر من العدو.' : 'Swipe to dodge, choose the green gates, recruit your crowd and crush the enemy castle.') : phase === 'won' ? (isAr ? 'جيشك كان الأقوى. المرحلة التالية جاهزة!' : 'Your army overwhelmed the defenders. The next stage is ready.') : (isAr ? 'اختار بوابات أفضل واجمع مقاتلين أكتر.' : 'Pick stronger gates and build a bigger crowd next time.')}</p>
              <div className="crowd-mission">{phase === 'ready' ? (isAr ? 'الزعيم: ' : 'BOSS: ') + data.boss : (isAr ? 'جيشك: ' : 'YOUR ARMY: ') + army} <span>•</span> {phase === 'ready' ? enemy + (isAr ? ' عدو' : ' ENEMIES') : (isAr ? 'العدو: ' : 'ENEMY: ') + enemy}</div>
              <button className="crowd-primary" onClick={phase === 'ready' ? start : () => reset(phase === 'won' ? stage : stage)}>{phase === 'ready' ? (isAr ? 'ابدأ المعركة' : 'START RUN') : phase === 'won' ? (isAr ? 'المرحلة التالية' : 'NEXT STAGE') : (isAr ? 'حاول مجدداً' : 'TRY AGAIN')} <span>➜</span></button>
              {phase !== 'ready' && <button className="crowd-secondary" onClick={onExitToHub}>{isAr ? 'العودة للألعاب' : 'BACK TO HUB'}</button>}
              {phase === 'ready' && <small>{isAr ? 'اسحب إصبعك للتحرك بين المسارات' : 'DRAG LEFT / RIGHT TO SWITCH LANES'}</small>}
            </section>
          </div>
        )}
        {phase === 'running' && <div className="crowd-controls-hint">{isAr ? 'اسحب للتحرك' : '↔ DRAG TO MOVE'}</div>}
      </main>
      <footer className="crowd-bottom"><span>🛡️ {isAr ? 'البوابات الخضراء تضيف مقاتلين' : 'GREEN GATES = RECRUITS'}</span><span>⚡ {isAr ? '×2 يضاعف جيشك' : '×2 MULTIPLIES YOUR ARMY'}</span></footer>
    </div>
  );
}
