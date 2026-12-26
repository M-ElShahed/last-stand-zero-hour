import * as THREE from 'three';
import { crownfallModels } from '../crownfall/crownfallModels';
import { sound } from '../../game/sound';
import { formatGate, type Combatant, type MathGate } from './math';

export interface TowerSceneCallbacks {
  onGate: (pairIndex: number, side: 0 | 1) => void;
  onMinionHit: (minionPower: number, lane: 0 | 1) => void;
  onHazard: () => void;
  onBossApproach: () => void;
  onFinish: () => void;
}

export interface TowerSceneConfig {
  themeColor: number;
  enemyKind: Combatant['kind'];
  isBoss: boolean;
  startPower: number;
  encounterPower: number;
  initialPair: [MathGate, MathGate];
  pairCount?: number;
}

interface BiomeVisuals {
  skyTop: number;
  skyBottom: number;
  fogColor: number;
  stoneColor: number;
  pathColor: number;
  pathTrim: number;
  accent: number;
  ambientBottom: number;
  weather: 'none' | 'embers' | 'snow' | 'sparks';
}

interface UnitRig {
  root: THREE.Group;
  fallback: THREE.Group;
  mixer?: THREE.AnimationMixer;
  actions?: {
    idle?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    attack?: THREE.AnimationAction;
  };
  active?: 'idle' | 'run' | 'attack';
  glbLoaded: boolean;
  phase: number;
}

interface GatePairVisual {
  index: number;
  z: number;
  resolved: boolean;
  left: {
    group: THREE.Group;
    signMat: THREE.MeshBasicMaterial;
    curtainMat: THREE.MeshBasicMaterial;
    frameMat: THREE.MeshStandardMaterial;
  };
  right: {
    group: THREE.Group;
    signMat: THREE.MeshBasicMaterial;
    curtainMat: THREE.MeshBasicMaterial;
    frameMat: THREE.MeshStandardMaterial;
  };
}

interface MidMinionEntity {
  group: THREE.Group;
  rig: UnitRig;
  badge: THREE.Sprite;
  z: number;
  lane: 0 | 1;
  power: number;
  resolved: boolean;
}

interface HazardEntity {
  group: THREE.Group;
  spinner: THREE.Object3D;
  z: number;
  lane: 0 | 1;
  triggered: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const LANE_X = [-1.55, 1.55] as const;
const BRIDGE_HALF_W = 3.25;
const RUN_SPEED = 10.2;
const FIRST_GATE_Z = 15;
const GATE_SPACING = 12;

function getBiomeVisuals(themeColor: number): BiomeVisuals {
  if (themeColor === 0xfb923c) {
    // Ember Spire
    return {
      skyTop: 0x7c2d12,
      skyBottom: 0xfdba74,
      fogColor: 0xc2592c,
      stoneColor: 0x4b3530,
      pathColor: 0x7a5140,
      pathTrim: 0xfb923c,
      accent: 0xf97316,
      ambientBottom: 0x451a03,
      weather: 'embers',
    };
  }
  if (themeColor === 0x67e8f9) {
    // Frosthold
    return {
      skyTop: 0x0284c7,
      skyBottom: 0xe0f2fe,
      fogColor: 0xc6ebff,
      stoneColor: 0x7ea2b8,
      pathColor: 0xd9eef8,
      pathTrim: 0x38bdf8,
      accent: 0x67e8f9,
      ambientBottom: 0x1e3a5f,
      weather: 'snow',
    };
  }
  if (themeColor === 0xa78bfa) {
    // Storm Citadel
    return {
      skyTop: 0x312e81,
      skyBottom: 0xa78bfa,
      fogColor: 0x5f56a3,
      stoneColor: 0x47466a,
      pathColor: 0x74769c,
      pathTrim: 0xc4b5fd,
      accent: 0xa78bfa,
      ambientBottom: 0x1e1b4b,
      weather: 'sparks',
    };
  }
  if (themeColor === 0xf87171) {
    // Dragon Crown
    return {
      skyTop: 0x450a0a,
      skyBottom: 0xfbbf24,
      fogColor: 0xa1422e,
      stoneColor: 0x523438,
      pathColor: 0x996552,
      pathTrim: 0xfbbf24,
      accent: 0xf87171,
      ambientBottom: 0x3b0f12,
      weather: 'embers',
    };
  }
  // Greenkeep (default)
  return {
    skyTop: 0x2563eb,
    skyBottom: 0xdbeafe,
    fogColor: 0xbfdbfe,
    stoneColor: 0x64748b,
    pathColor: 0xd4be96,
    pathTrim: 0x22c55e,
    accent: 0x4ade80,
    ambientBottom: 0x264b2e,
    weather: 'none',
  };
}

function createSkyTexture(topHex: number, bottomHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, `#${topHex.toString(16).padStart(6, '0')}`);
  grad.addColorStop(0.7, `#${bottomHex.toString(16).padStart(6, '0')}`);
  grad.addColorStop(1, `#${bottomHex.toString(16).padStart(6, '0')}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBridgeTexture(pathHex: number, trimHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = `#${pathHex.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, 256, 256);

  // Flagstone brick pattern
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const offset = row % 2 === 0 ? 0 : 28;
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + offset;
      ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
      ctx.fillRect(x + 2, y + 2, 60, 28);
    }
  }

  // Crisp center divider line between left/right lanes
  ctx.fillStyle = `#${trimHex.toString(16).padStart(6, '0')}`;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(124, 14, 8, 60);
  ctx.fillRect(124, 142, 8, 60);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePowerBadge(text: string, bg: string, border: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 104;
  const ctx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.7, 0.7, 1);
  sprite.renderOrder = 22;
  sprite.userData = { c, ctx, tex, lastKey: '' };
  updatePowerBadge(sprite, text, bg, border);
  return sprite;
}

function updatePowerBadge(sprite: THREE.Sprite, text: string, bg: string, border: string): void {
  const d = sprite.userData as {
    c: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    tex: THREE.CanvasTexture;
    lastKey: string;
  };
  const key = `${text}|${bg}|${border}`;
  if (d.lastKey === key) return;
  d.lastKey = key;

  const { ctx, c } = d;
  ctx.clearRect(0, 0, c.width, c.height);

  const x = 16;
  const y = 10;
  const w = c.width - 32;
  const h = c.height - 20;
  const r = h / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = border;
  ctx.stroke();

  ctx.font = '900 50px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 7;
  ctx.fillText(text, c.width / 2, c.height / 2 + 2);
  ctx.shadowBlur = 0;

  d.tex.needsUpdate = true;
}

function gateVisualColors(gate: MathGate): { frame: number; curtain: number; badgeBg: string; stroke: string } {
  switch (gate.operation) {
    case 'multiply':
      return { frame: 0x9333ea, curtain: 0xc084fc, badgeBg: 'rgba(88, 28, 135, 0.72)', stroke: '#f0abfc' };
    case 'percent':
      return { frame: 0xd97706, curtain: 0xfbbf24, badgeBg: 'rgba(120, 53, 15, 0.72)', stroke: '#fde68a' };
    case 'shield':
      return { frame: 0x0284c7, curtain: 0x38bdf8, badgeBg: 'rgba(12, 74, 110, 0.75)', stroke: '#bae6fd' };
    case 'subtract':
    case 'divide':
      return { frame: 0xdc2626, curtain: 0xf87171, badgeBg: 'rgba(127, 29, 29, 0.75)', stroke: '#fecaca' };
    default:
      return { frame: 0x10b981, curtain: 0x34d399, badgeBg: 'rgba(6, 78, 59, 0.72)', stroke: '#a7f3d0' };
  }
}

function drawGateSign(gate: MathGate): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 300;
  const ctx = c.getContext('2d')!;
  const col = gateVisualColors(gate);

  ctx.clearRect(0, 0, 512, 300);
  ctx.beginPath();
  ctx.roundRect(18, 18, 476, 264, 38);
  ctx.fillStyle = col.badgeBg;
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = col.stroke;
  ctx.stroke();

  const label = formatGate(gate);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = gate.operation === 'shield' ? '900 84px Arial, sans-serif' : '900 132px Arial, sans-serif';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(label, 256, 126);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 256, 126);

  // Predicted result pill underneath
  ctx.font = '900 42px Arial, sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.fillText(`→ ${gate.result.toLocaleString()}`, 256, 224);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function findClip(clips: THREE.AnimationClip[], candidates: string[]): THREE.AnimationClip | undefined {
  for (const name of candidates) {
    const exact = clips.find((c) => c.name === name);
    if (exact) return exact;
  }
  for (const name of candidates) {
    const low = name.toLowerCase();
    const fuzzy = clips.find((c) => c.name.toLowerCase().includes(low));
    if (fuzzy) return fuzzy;
  }
  return undefined;
}

function makeHeroFallback(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 0.58, 5, 10),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 })
  );
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xffd7a8 })
  );
  head.position.y = 1.32;
  g.add(head);
  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.36, 5),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.5, roughness: 0.25 })
  );
  crown.position.y = 1.66;
  g.add(crown);
  const sword = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.9, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x06b6d4, emissiveIntensity: 0.65 })
  );
  sword.position.set(0.42, 1.05, 0.15);
  sword.rotation.x = 0.35;
  g.add(sword);
  return g;
}

function makeEnemyFallback(colorHex: number, isBoss: boolean): THREE.Group {
  const g = new THREE.Group();
  const s = isBoss ? 1.45 : 0.92;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.36 * s, 0.65 * s, 5, 10),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6 })
  );
  body.position.y = 0.72 * s;
  body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.28 * s, 12, 10),
    new THREE.MeshStandardMaterial({ color: isBoss ? 0x312e81 : colorHex })
  );
  head.position.y = 1.35 * s;
  g.add(head);
  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.1 * s, 0.52 * s, 6),
      new THREE.MeshStandardMaterial({ color: 0xfde68a })
    );
    horn.position.set(side * 0.24 * s, 1.68 * s, 0);
    horn.rotation.z = side * -0.45;
    g.add(horn);
  }
  return g;
}

export class HeroTowerScene {
  private host: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(48, 1, 0.1, 220);
  private world = new THREE.Group();
  private sun: THREE.DirectionalLight;
  private resizeObserver: ResizeObserver;
  private callbacks: TowerSceneCallbacks;
  private cfg: TowerSceneConfig;
  private biome: BiomeVisuals;
  private pairCount: number;
  private bossZ: number;

  private heroRig: UnitRig;
  private heroBadge: THREE.Sprite;
  private shieldBubble: THREE.Mesh;
  private squad: UnitRig[] = [];

  private bossRig: UnitRig;
  private bossBadge: THREE.Sprite;
  private bossRing: THREE.Mesh;
  private castleGroup = new THREE.Group();
  private chestGroup = new THREE.Group();

  private gatePairs: GatePairVisual[] = [];
  private minions: MidMinionEntity[] = [];
  private hazards: HazardEntity[] = [];
  private particles: Particle[] = [];
  private weatherPoints: THREE.Points | null = null;

  private raf = 0;
  private lastTime = 0;
  private elapsed = 0;
  private distance = 0;
  private heroX = -1.55;
  private targetX = -1.55;
  private heroPower: number;
  private shieldCount = 0;
  private bossApproaching = false;
  private duelTimer = 0;
  private paused = false;
  private done = false;
  private shakeTime = 0;
  private shakeAmp = 0;
  private hitstop = 0;
  private pointerDown = false;
  private lastPointerX = 0;
  private keys = new Set<string>();
  private unsubModels: (() => void) | null = null;
  private particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

  constructor(host: HTMLElement, cfg: TowerSceneConfig, callbacks: TowerSceneCallbacks) {
    this.host = host;
    this.cfg = cfg;
    this.callbacks = callbacks;
    this.heroPower = cfg.startPower;
    this.biome = getBiomeVisuals(cfg.themeColor);
    this.pairCount = cfg.pairCount ?? 7;
    this.bossZ = FIRST_GATE_Z + this.pairCount * GATE_SPACING + 6;

    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(0, 7.6, 10.6);
    this.camera.lookAt(0, 1.3, -6);

    const mobile = window.innerWidth < 760;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !mobile,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.7));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    host.appendChild(this.renderer.domElement);

    this.scene.background = createSkyTexture(this.biome.skyTop, this.biome.skyBottom);
    this.scene.fog = new THREE.Fog(this.biome.fogColor, 34, 118);

    this.scene.add(new THREE.HemisphereLight(0xf0f9ff, this.biome.ambientBottom, 2.05));
    this.sun = new THREE.DirectionalLight(0xfff1d6, 3.0);
    this.sun.position.set(-10, 22, 14);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
    this.sun.shadow.camera.left = -16;
    this.sun.shadow.camera.right = 16;
    this.sun.shadow.camera.top = 24;
    this.sun.shadow.camera.bottom = -16;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.scene.add(this.world);

    // Preload KayKit animated characters & castle
    crownfallModels.preloadCore('arthur');
    void crownfallModels.ensureAllyKnight();
    void crownfallModels.ensureEnemy('warrior');
    void crownfallModels.ensureEnemy('rogue');
    void crownfallModels.ensureEnemy('mage');
    void crownfallModels.ensureBuilding('castle');
    void crownfallModels.ensureBuilding('tower_a');

    this.buildBridgeAndScenery();
    this.heroRig = this.buildHero();
    this.heroBadge = makePowerBadge(String(this.heroPower), '#1d4ed8', '#93c5fd');
    this.heroBadge.position.set(0, 2.75, 0);
    this.heroRig.root.add(this.heroBadge);

    this.shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 18, 14),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.28,
        wireframe: false,
        depthWrite: false,
      })
    );
    this.shieldBubble.position.y = 1.05;
    this.shieldBubble.visible = false;
    this.heroRig.root.add(this.shieldBubble);

    this.buildGatePairs(cfg.initialPair);
    this.buildMinions();
    this.buildHazards();

    const bossBundle = this.buildBossAndCastle();
    this.bossRig = bossBundle.rig;
    this.bossBadge = bossBundle.badge;
    this.bossRing = bossBundle.ring;

    this.buildWeatherParticles();
    this.refreshSquadVisibility();
    this.upgradeLoadedAssets();

    this.unsubModels = crownfallModels.subscribe(() => this.upgradeLoadedAssets());

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private buildBridgeAndScenery(): void {
    const bridgeLen = this.bossZ + 38;
    const bridgeTex = createBridgeTexture(this.biome.pathColor, this.biome.pathTrim);

    // Main bridge road
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(BRIDGE_HALF_W * 2, 0.6, bridgeLen),
      new THREE.MeshStandardMaterial({ map: bridgeTex, roughness: 0.85 })
    );
    road.position.set(0, -0.3, -bridgeLen * 0.5 + 10);
    road.receiveShadow = true;
    this.world.add(road);

    // Lower bridge cliff/void ground for rich depth
    const underGround = new THREE.Mesh(
      new THREE.PlaneGeometry(180, bridgeLen + 80),
      new THREE.MeshStandardMaterial({
        color: this.biome.ambientBottom,
        roughness: 1,
      })
    );
    underGround.rotation.x = -Math.PI / 2;
    underGround.position.set(0, -4.5, -bridgeLen * 0.5);
    this.world.add(underGround);

    // Side stone parapets, pillars, glowing torches & theme dressing
    const stoneMat = new THREE.MeshStandardMaterial({ color: this.biome.stoneColor, roughness: 0.84 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: this.biome.accent,
      emissive: this.biome.accent,
      emissiveIntensity: 0.35,
      metalness: 0.3,
      roughness: 0.35,
    });

    for (const side of [-1, 1]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.3, bridgeLen), stoneMat);
      parapet.position.set(side * (BRIDGE_HALF_W + 0.3), 0.35, -bridgeLen * 0.5 + 10);
      parapet.castShadow = true;
      parapet.receiveShadow = true;
      this.world.add(parapet);

      for (let z = 6; z >= -this.bossZ - 14; z -= 8) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.5, 1.05), stoneMat);
        pillar.position.set(side * (BRIDGE_HALF_W + 0.35), 1.05, z);
        pillar.castShadow = true;
        this.world.add(pillar);

        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.9, 4), accentMat);
        cap.position.set(side * (BRIDGE_HALF_W + 0.35), 2.75, z);
        cap.rotation.y = Math.PI / 4;
        this.world.add(cap);

        // Biome signature prop outside bridge
        const prop = new THREE.Group();
        prop.position.set(side * (BRIDGE_HALF_W + 3.2), -0.6, z - 3);
        if (this.cfg.themeColor === 0x67e8f9) {
          // Frost crystals
          const crystal = new THREE.Mesh(
            new THREE.OctahedronGeometry(1.25, 0),
            new THREE.MeshStandardMaterial({ color: 0xa5f3fc, emissive: 0x0284c7, emissiveIntensity: 0.28, roughness: 0.18 })
          );
          crystal.scale.set(0.75, 2.4, 0.75);
          crystal.position.y = 1.6;
          prop.add(crystal);
        } else if (this.cfg.themeColor === 0xfb923c || this.cfg.themeColor === 0xf87171) {
          // Glowing lava brazier spires
          const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 2.0, 6), stoneMat);
          base.position.y = 1.0;
          prop.add(base);
          const flame = new THREE.Mesh(
            new THREE.ConeGeometry(0.55, 1.8, 6),
            new THREE.MeshBasicMaterial({ color: 0xff8c24 })
          );
          flame.position.y = 2.7;
          prop.add(flame);
        } else if (this.cfg.themeColor === 0xa78bfa) {
          // Storm pylons
          const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.55, 3.6, 6), stoneMat);
          pylon.position.y = 1.8;
          prop.add(pylon);
          const halo = new THREE.Mesh(
            new THREE.TorusGeometry(0.85, 0.1, 6, 18),
            new THREE.MeshBasicMaterial({ color: 0xc4b5fd })
          );
          halo.position.y = 3.2;
          halo.rotation.x = Math.PI / 2;
          prop.add(halo);
        } else {
          // Lush meadow pines
          const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.34, 1.8, 6),
            new THREE.MeshStandardMaterial({ color: 0x6b4423 })
          );
          trunk.position.y = 0.9;
          prop.add(trunk);
          const crown = new THREE.Mesh(
            new THREE.ConeGeometry(1.5, 3.2, 7),
            new THREE.MeshStandardMaterial({ color: 0x228b53, roughness: 0.85 })
          );
          crown.position.y = 2.9;
          prop.add(crown);
        }
        this.world.add(prop);
      }
    }

    // Distant boss arena platform
    const arena = new THREE.Mesh(
      new THREE.CylinderGeometry(6.8, 7.5, 0.65, 28),
      new THREE.MeshStandardMaterial({ map: bridgeTex, roughness: 0.8 })
    );
    arena.position.set(0, -0.25, -this.bossZ);
    arena.receiveShadow = true;
    this.world.add(arena);
  }

  private buildHero(): UnitRig {
    const root = new THREE.Group();
    const fb = makeHeroFallback();
    root.add(fb);
    root.rotation.y = Math.PI; // face -Z down the bridge
    root.position.set(this.heroX, 0, 0);
    this.world.add(root);

    // Build dynamic flanking squad companions
    for (let i = 0; i < 6; i++) {
      const sRoot = new THREE.Group();
      const sFb = makeHeroFallback();
      sFb.scale.setScalar(0.58);
      sRoot.add(sFb);
      sRoot.rotation.y = Math.PI;
      sRoot.visible = false;
      this.world.add(sRoot);
      this.squad.push({ root: sRoot, fallback: sFb, glbLoaded: false, phase: i * 0.6 });
    }

    return { root, fallback: fb, glbLoaded: false, phase: 0 };
  }

  private createSingleGateSide(gate: MathGate, x: number): GatePairVisual['left'] {
    const group = new THREE.Group();
    const colors = gateVisualColors(gate);
    const w = 2.75;
    const h = 3.5;

    const frameMat = new THREE.MeshStandardMaterial({
      color: colors.frame,
      emissive: colors.frame,
      emissiveIntensity: 0.25,
      metalness: 0.35,
      roughness: 0.32,
    });

    // Hollow arch (NEVER solid box!)
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, h, 0.28), frameMat);
      p.position.set(s * (w / 2), h / 2, 0);
      p.castShadow = true;
      group.add(p);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.3, 0.34), frameMat);
    lintel.position.set(0, h + 0.08, 0);
    lintel.castShadow = true;
    group.add(lintel);

    const curtainMat = new THREE.MeshBasicMaterial({
      color: colors.curtain,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.14, h - 0.1), curtainMat);
    curtain.position.set(0, h / 2, 0);
    group.add(curtain);

    // Sign placed cleanly in FRONT (+Z) facing camera!
    const signTex = drawGateSign(gate);
    const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.38), signMat);
    sign.position.set(0, 2.02, 0.22);
    group.add(sign);

    group.position.set(x, 0, 0);
    return { group, signMat, curtainMat, frameMat };
  }

  private createMysteryTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 150;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 150);
    ctx.beginPath();
    ctx.roundRect(14, 14, 228, 122, 26);
    ctx.fillStyle = 'rgba(30, 27, 75, 0.58)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.65)';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 72px Arial, sans-serif';
    ctx.fillStyle = '#e0e7ff';
    ctx.fillText('?', 128, 78);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildGatePairs(initialPair: [MathGate, MathGate]): void {
    for (let i = 0; i < this.pairCount; i++) {
      const z = FIRST_GATE_Z + i * GATE_SPACING;
      const container = new THREE.Group();
      container.position.set(0, 0, -z);
      const left = this.createSingleGateSide(initialPair[0], LANE_X[0]);
      const right = this.createSingleGateSide(initialPair[1], LANE_X[1]);
      if (i > 0) {
        [left, right].forEach((side) => {
          side.signMat.map?.dispose();
          side.signMat.map = this.createMysteryTexture();
          side.signMat.needsUpdate = true;
          side.curtainMat.color.setHex(0x818cf8);
          side.curtainMat.opacity = 0.2;
          side.frameMat.color.setHex(0x6366f1);
          side.frameMat.emissive.setHex(0x4f46e5);
        });
      }
      container.add(left.group, right.group);
      this.world.add(container);
      this.gatePairs.push({ index: i, z, resolved: false, left, right });
    }
  }

  private buildMinions(): void {
    // 2 exciting mid-run tower monster duels along the bridge!
    const slots: Array<{ z: number; lane: 0 | 1; ratio: number }> = [
      { z: FIRST_GATE_Z + GATE_SPACING * 2.5, lane: 0, ratio: 0.72 },
      { z: FIRST_GATE_Z + GATE_SPACING * 4.5, lane: 1, ratio: 1.05 },
    ];
    for (const s of slots) {
      const power = Math.max(5, Math.round(this.cfg.startPower * s.ratio));
      const group = new THREE.Group();
      group.position.set(LANE_X[s.lane], 0, -s.z);

      const fb = makeEnemyFallback(0x7c3aed, false);
      group.add(fb);
      const badge = makePowerBadge(`⚔ ${power}`, '#991b1b', '#fecaca');
      badge.position.set(0, 2.75, 0);
      group.add(badge);

      const rig: UnitRig = { root: group, fallback: fb, glbLoaded: false, phase: s.z };
      this.world.add(group);
      this.minions.push({ group, rig, badge, z: s.z, lane: s.lane, power, resolved: false });
    }
  }

  private buildHazards(): void {
    const slots: Array<{ z: number; lane: 0 | 1 }> = [
      { z: FIRST_GATE_Z + GATE_SPACING * 1.5, lane: 1 },
      { z: FIRST_GATE_Z + GATE_SPACING * 3.5, lane: 0 },
      { z: FIRST_GATE_Z + GATE_SPACING * 5.5, lane: 1 },
    ];
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xdc2626,
      emissiveIntensity: 0.5,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.85,
      roughness: 0.2,
    });

    for (const s of slots) {
      const group = new THREE.Group();
      group.position.set(LANE_X[s.lane], 0, -s.z);

      const plate = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 1.4), plateMat);
      plate.position.y = 0.05;
      group.add(plate);

      const spinner = new THREE.Group();
      spinner.position.y = 0.55;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.14, 0.28), bladeMat);
      spinner.add(bar);
      for (const side of [-0.95, 0.95]) {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 4), bladeMat);
        tip.position.set(side, 0, 0);
        tip.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        spinner.add(tip);
      }
      group.add(spinner);

      this.world.add(group);
      this.hazards.push({ group, spinner, z: s.z, lane: s.lane, triggered: false });
    }
  }

  private buildBossAndCastle(): { rig: UnitRig; badge: THREE.Sprite; ring: THREE.Mesh } {
    const bossRoot = new THREE.Group();
    bossRoot.position.set(0, 0, -this.bossZ);
    const palette: Record<Combatant['kind'], number> = {
      goblin: 0x15803d,
      orc: 0x991b1b,
      archer: 0xb45309,
      shield: 0x334155,
      splitter: 0x6d28d9,
      guardian: 0x7f1d1d,
    };
    const fb = makeEnemyFallback(palette[this.cfg.enemyKind], this.cfg.isBoss);
    bossRoot.add(fb);
    bossRoot.scale.setScalar(this.cfg.isBoss ? 1.55 : 1.28);
    this.world.add(bossRoot);

    const badge = makePowerBadge(`👑 ${this.cfg.encounterPower}`, '#991b1b', '#fecaca');
    badge.position.set(0, 2.95, 0);
    bossRoot.add(badge);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.05, 36),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.08, -this.bossZ);
    this.world.add(ring);

    // Fortress backdrop
    this.castleGroup.position.set(0, 0, -this.bossZ - 10);
    const castleFb = new THREE.Group();
    const sMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 2), sMat);
    wall.position.y = 3;
    castleFb.add(wall);
    this.castleGroup.add(castleFb);
    this.castleGroup.userData.fallback = castleFb;
    this.world.add(this.castleGroup);

    // Royal treasure chest right behind boss
    this.chestGroup.position.set(0, 0, -this.bossZ - 4.4);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.85, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.55 })
    );
    box.position.y = 0.42;
    this.chestGroup.add(box);
    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.28, 0.98),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.7, roughness: 0.25 })
    );
    lid.position.y = 0.95;
    this.chestGroup.add(lid);
    this.world.add(this.chestGroup);

    return {
      rig: { root: bossRoot, fallback: fb, glbLoaded: false, phase: 0 },
      badge,
      ring,
    };
  }

  private buildWeatherParticles(): void {
    if (this.biome.weather === 'none') return;
    const count = 140;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = Math.random() * 11;
      positions[i * 3 + 2] = -Math.random() * (this.bossZ + 12);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const color =
      this.biome.weather === 'snow' ? 0xe0f2fe : this.biome.weather === 'sparks' ? 0xc4b5fd : 0xfb923c;
    const mat = new THREE.PointsMaterial({ color, size: this.biome.weather === 'snow' ? 0.22 : 0.16, transparent: true, opacity: 0.85 });
    this.weatherPoints = new THREE.Points(geo, mat);
    this.world.add(this.weatherPoints);
  }

  private attachGlbToRig(rig: UnitRig, isEnemy: boolean, enemyKey?: 'warrior' | 'rogue' | 'mage'): void {
    if (rig.glbLoaded) return;
    const cloned = isEnemy
      ? crownfallModels.cloneEnemy(enemyKey || 'warrior', 1.0)
      : crownfallModels.cloneAllyKnight();
    if (!cloned) return;

    rig.fallback.visible = false;
    rig.root.add(cloned.model);
    rig.glbLoaded = true;

    const mixer = new THREE.AnimationMixer(cloned.model);
    const idleClip = findClip(cloned.animations, ['Idle', 'Unarmed_Idle']);
    const runClip = findClip(cloned.animations, ['Running_A', 'Running_B', 'Walking_A']);
    const atkClip = findClip(cloned.animations, ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', 'Attack']);
    rig.mixer = mixer;
    rig.actions = {
      idle: idleClip ? mixer.clipAction(idleClip) : undefined,
      run: runClip ? mixer.clipAction(runClip) : undefined,
      attack: atkClip ? mixer.clipAction(atkClip) : undefined,
    };
    this.playClip(rig, isEnemy ? 'idle' : 'run');
  }

  private playClip(rig: UnitRig, clip: 'idle' | 'run' | 'attack'): void {
    if (!rig.actions || rig.active === clip) return;
    const action = rig.actions[clip] || rig.actions.idle || rig.actions.run;
    if (!action) return;
    Object.values(rig.actions).forEach((a) => {
      if (a && a !== action) a.fadeOut(0.14);
    });
    action.reset().fadeIn(0.14).play();
    rig.active = clip;
  }

  private upgradeLoadedAssets(): void {
    if (this.done) return;
    this.attachGlbToRig(this.heroRig, false);
    this.squad.forEach((s) => this.attachGlbToRig(s, false));
    this.minions.forEach((m) => this.attachGlbToRig(m.rig, true, 'rogue'));
    const bossKey: 'warrior' | 'mage' | 'rogue' =
      this.cfg.enemyKind === 'archer' ? 'rogue' : this.cfg.enemyKind === 'splitter' ? 'mage' : 'warrior';
    this.attachGlbToRig(this.bossRig, true, bossKey);

    if (!this.castleGroup.userData.glbAttached) {
      const keep = crownfallModels.cloneBuilding('castle', 10.5);
      if (keep) {
        keep.position.y = 0;
        const fb = this.castleGroup.userData.fallback as THREE.Group | undefined;
        if (fb) fb.visible = false;
        this.castleGroup.add(keep);
        for (const side of [-6.2, 6.2]) {
          const tower = crownfallModels.cloneBuilding('tower_a', 8.0);
          if (tower) {
            tower.position.set(side, 0, 1.0);
            this.castleGroup.add(tower);
          }
        }
        this.castleGroup.userData.glbAttached = true;
      }
    }
  }

  private refreshSquadVisibility(): void {
    const count = Math.min(this.squad.length, Math.max(0, Math.floor(Math.log2(Math.max(1, this.heroPower))) - 2));
    this.squad.forEach((s, i) => {
      s.root.visible = i < count;
    });
  }

  private refreshPowerBadgeColors(): void {
    updatePowerBadge(this.heroBadge, String(this.heroPower), '#1d4ed8', '#93c5fd');
    const canBeatBoss = this.heroPower >= this.cfg.encounterPower;
    updatePowerBadge(
      this.bossBadge,
      `${this.cfg.isBoss ? '👑' : '⚔'} ${this.cfg.encounterPower}`,
      canBeatBoss ? '#059669' : '#b91c1c',
      canBeatBoss ? '#a7f3d0' : '#fecaca'
    );
    for (const m of this.minions) {
      if (m.resolved) continue;
      const win = this.heroPower >= m.power;
      updatePowerBadge(
        m.badge,
        `⚔ ${m.power}`,
        win ? '#059669' : '#b91c1c',
        win ? '#a7f3d0' : '#fecaca'
      );
    }
  }

  private spawnBurst(pos: THREE.Vector3, colorHex: number, count = 14): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.copy(pos);
      this.world.add(m);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.5;
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * spd, 3 + Math.random() * 4.5, Math.sin(a) * spd),
        life: 0,
        maxLife: 0.42 + Math.random() * 0.25,
      });
    }
  }

  private shake(amp: number, duration = 0.22): void {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public setPaused(v: boolean): void {
    this.paused = v;
  }

  public setLane(side: 0 | 1): void {
    this.targetX = LANE_X[side];
  }

  public setPower(value: number): void {
    this.heroPower = value;
    this.refreshSquadVisibility();
    this.refreshPowerBadgeColors();
  }

  public setShield(count: number): void {
    this.shieldCount = count;
    this.shieldBubble.visible = count > 0;
  }

  public getProgress(): number {
    return Math.max(0, Math.min(1, this.distance / Math.max(1, this.bossZ)));
  }

  public updateUpcomingGatePair(pair: [MathGate, MathGate]): void {
    // Only reveal the immediate next unresolved gate row to avoid repeating the same labels down the bridge
    const nextRow = this.gatePairs.find((row) => !row.resolved);
    if (!nextRow) return;
    [
      { side: nextRow.left, gate: pair[0] },
      { side: nextRow.right, gate: pair[1] },
    ].forEach(({ side, gate }) => {
      const col = gateVisualColors(gate);
      const tex = drawGateSign(gate);
      side.signMat.map?.dispose();
      side.signMat.map = tex;
      side.signMat.needsUpdate = true;
      side.curtainMat.color.setHex(col.curtain);
      side.curtainMat.opacity = 0.34;
      side.frameMat.color.setHex(col.frame);
      side.frameMat.emissive.setHex(col.frame);
    });
  }

  public burstGateEffect(side: 0 | 1, positive: boolean): void {
    this.spawnBurst(
      new THREE.Vector3(LANE_X[side], 1.5, -this.distance),
      positive ? 0x34d399 : 0xf87171,
      positive ? 18 : 12
    );
    this.shake(positive ? 0.12 : 0.25, 0.18);
  }

  private onPointerDown = (e: PointerEvent): void => {
    sound.unlock();
    this.pointerDown = true;
    this.lastPointerX = e.clientX;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.pointerDown || this.paused) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.targetX = THREE.MathUtils.clamp(
      this.targetX + (dx / Math.max(200, this.host.clientWidth)) * 8.5,
      -BRIDGE_HALF_W + 0.9,
      BRIDGE_HALF_W - 0.9
    );
  };

  private onPointerUp = (): void => {
    this.pointerDown = false;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.key.toLowerCase());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private loop = (now: number): void => {
    if (this.done) return;
    this.raf = requestAnimationFrame(this.loop);
    const rawDt = Math.min((now - this.lastTime) / 1000, 0.045);
    this.lastTime = now;
    if (this.paused) return;

    const dt = this.hitstop > 0 ? rawDt * 0.25 : rawDt;
    if (this.hitstop > 0) this.hitstop = Math.max(0, this.hitstop - rawDt);
    this.elapsed += dt;

    // Keyboard steering
    if (!this.bossApproaching) {
      if (this.keys.has('arrowleft') || this.keys.has('a')) {
        this.targetX = THREE.MathUtils.clamp(this.targetX - dt * 8.5, -BRIDGE_HALF_W + 0.9, BRIDGE_HALF_W - 0.9);
      }
      if (this.keys.has('arrowright') || this.keys.has('d')) {
        this.targetX = THREE.MathUtils.clamp(this.targetX + dt * 8.5, -BRIDGE_HALF_W + 0.9, BRIDGE_HALF_W - 0.9);
      }
      this.distance += dt * RUN_SPEED;
    } else {
      this.duelTimer += dt;
      this.targetX = 0;
    }

    // Move hero & squad
    const prevX = this.heroX;
    this.heroX = THREE.MathUtils.damp(this.heroX, this.targetX, 11, dt);
    const bank = THREE.MathUtils.clamp((this.heroX - prevX) * 2.2, -0.25, 0.25);

    this.heroRig.root.position.set(this.heroX, 0, -this.distance);
    this.heroRig.root.rotation.z = bank;
    this.heroRig.mixer?.update(dt * 1.25);
    this.shieldBubble.rotation.y += dt * 1.5;

    this.squad.forEach((s, i) => {
      if (!s.root.visible) return;
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2) + 1;
      s.root.position.set(
        THREE.MathUtils.damp(s.root.position.x, this.heroX + side * (0.72 + (row % 2) * 0.25), 9, dt),
        0,
        -this.distance + row * 1.1
      );
      s.mixer?.update(dt * 1.25);
    });

    // Gate collision checks (exact front crossing!)
    for (const pair of this.gatePairs) {
      if (pair.resolved) continue;
      if (this.distance >= pair.z - 0.35) {
        pair.resolved = true;
        const side: 0 | 1 = this.heroX < 0 ? 0 : 1;
        const chosen = side === 0 ? pair.left : pair.right;
        chosen.curtainMat.opacity = 0.06;
        this.callbacks.onGate(pair.index, side);
      }
    }

    // Mid-run monster duels
    for (const m of this.minions) {
      if (m.resolved) continue;
      m.rig.mixer?.update(dt);
      if (Math.abs(this.distance - m.z) < 1.2 && Math.abs(this.heroX - LANE_X[m.lane]) < 1.6) {
        m.resolved = true;
        m.group.visible = false;
        this.hitstop = 0.06;
        const win = this.heroPower >= m.power;
        this.spawnBurst(new THREE.Vector3(LANE_X[m.lane], 1.2, -m.z), win ? 0x34d399 : 0xef4444, 18);
        this.shake(win ? 0.18 : 0.32, 0.22);
        this.callbacks.onMinionHit(m.power, m.lane);
      }
    }

    // Spinning hazards
    for (const h of this.hazards) {
      h.spinner.rotation.y += dt * 4.8;
      if (!h.triggered && Math.abs(this.distance - h.z) < 1.0 && Math.abs(this.heroX - LANE_X[h.lane]) < 1.35) {
        h.triggered = true;
        this.spawnBurst(new THREE.Vector3(LANE_X[h.lane], 0.9, -h.z), this.shieldCount > 0 ? 0x38bdf8 : 0xef4444, 14);
        this.shake(0.28, 0.24);
        this.callbacks.onHazard();
      }
    }

    // Boss animation & duel trigger
    this.bossRig.mixer?.update(dt);
    this.bossRing.scale.setScalar(1 + Math.sin(this.elapsed * 4) * 0.07);

    if (!this.bossApproaching && this.distance >= this.bossZ - 3.6) {
      this.bossApproaching = true;
      this.playClip(this.heroRig, 'attack');
      this.playClip(this.bossRig, 'attack');
      this.callbacks.onBossApproach();
      this.spawnBurst(new THREE.Vector3(0, 1.5, -this.bossZ + 1.5), 0xfbbf24, 18);
      this.shake(0.26, 0.28);
    }

    if (this.bossApproaching && this.duelTimer >= 1.15) {
      this.done = true;
      this.callbacks.onFinish();
      return;
    }

    // Weather drift
    if (this.weatherPoints) {
      const pos = this.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += (this.biome.weather === 'snow' ? -2.2 : 1.8) * dt;
        if (arr[i + 1] < 0) arr[i + 1] = 11;
        if (arr[i + 1] > 11) arr[i + 1] = 0;
      }
      pos.needsUpdate = true;
    }

    // Update burst particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.world.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 13 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(Math.max(0.01, 1 - p.life / p.maxLife));
    }

    // Camera follow / duel zoom
    if (!this.bossApproaching) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.heroX * 0.35, 5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 7.6, 4, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, -this.distance + 10.6, 6, dt);
      this.camera.lookAt(this.heroX * 0.25, 1.45, -this.distance - 8.5);
    } else {
      const angle = Math.sin(this.duelTimer * 1.4) * 0.45;
      this.camera.position.x = Math.sin(angle) * 9.5;
      this.camera.position.y = 5.8;
      this.camera.position.z = -this.bossZ + 2 + Math.cos(angle) * 9.5;
      this.camera.lookAt(0, 1.6, -this.bossZ + 0.5);
    }

    this.sun.position.set(this.heroX - 10, 22, -this.distance + 14);
    this.sun.target.position.set(this.heroX, 0, -this.distance - 5);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - rawDt);
      const decay = this.shakeAmp * (this.shakeTime / 0.25);
      this.camera.position.x += (Math.random() - 0.5) * decay * 1.8;
      this.camera.position.y += (Math.random() - 0.5) * decay * 1.2;
    }

    this.renderer.render(this.scene, this.camera);
  };

  public destroy(): void {
    this.done = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.unsubModels?.();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);

    this.heroRig.mixer?.stopAllAction();
    this.bossRig.mixer?.stopAllAction();
    this.squad.forEach((s) => s.mixer?.stopAllAction());
    this.minions.forEach((m) => m.rig.mixer?.stopAllAction());

    this.world.traverse((obj) => {
      if (obj.userData.skipDispose) return;
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        if (mesh.geometry && mesh.geometry !== this.particleGeo) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((mat) => {
          if (!mat) return;
          const std = mat as THREE.MeshStandardMaterial;
          if (std.map) std.map.dispose();
          mat.dispose();
        });
      }
      const sp = obj as THREE.Sprite;
      if (sp.isSprite) {
        sp.material.map?.dispose();
        sp.material.dispose();
      }
    });
    this.particleGeo.dispose();
    this.renderer.dispose();
    if (this.host.contains(canvas)) this.host.removeChild(canvas);
  }
}
