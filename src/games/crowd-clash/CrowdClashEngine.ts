import * as THREE from 'three';
import { crownfallModels } from '../crownfall/crownfallModels';
import { sound } from '../../game/sound';
import {
  applyGateOp,
  formatGateOp,
  isPositiveGate,
  type CrowdStage,
  type GateSpec,
} from './data';

export type CrowdPhase = 'ready' | 'running' | 'clash' | 'won' | 'lost';

export interface CrowdHudSnapshot {
  phase: CrowdPhase;
  army: number;
  enemy: number;
  enemyMax: number;
  progress: number; // 0..1
  runCoins: number;
  bossHpRatio: number;
}

export interface CrowdCallbacks {
  onHud: (snap: CrowdHudSnapshot) => void;
  onToast: (text: string, kind: 'good' | 'bad' | 'gold') => void;
  onFinish: (result: {
    victory: boolean;
    survivingArmy: number;
    runCoins: number;
    stars: number;
  }) => void;
}

interface UnitEntry {
  root: THREE.Group;
  fallback: THREE.Group;
  mixer?: THREE.AnimationMixer;
  actions?: {
    idle?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    attack?: THREE.AnimationAction;
  };
  activeClip?: 'idle' | 'run' | 'attack';
  glbLoaded: boolean;
  phase: number;
  popScale: number;
  alive: boolean;
  targetPos?: THREE.Vector3;
}

interface GateEntity {
  group: THREE.Group;
  spec: GateSpec;
  rowZ: number;
  baseX: number;
  width: number;
  curtainMat: THREE.MeshBasicMaterial;
  used: boolean;
  rowIndex: number;
}

interface GateRowRuntime {
  z: number;
  moving: boolean;
  moveSpeed: number;
  offset: number;
  resolved: boolean;
  left: GateEntity;
  right: GateEntity;
}

interface AmbushEntity {
  group: THREE.Group;
  z: number;
  x: number;
  count: number;
  badge: THREE.Sprite;
  units: THREE.Group[];
  resolved: boolean;
}

interface SawTrapEntity {
  group: THREE.Group;
  blade: THREE.Object3D;
  z: number;
  laneX: number;
  oscillate: number;
  speed: number;
  curX: number;
  hitCooldown: number;
}

interface CoinEntity {
  mesh: THREE.Mesh;
  z: number;
  x: number;
  collected: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  spin: THREE.Vector3;
}

const ROAD_HALF_W = 3.25;
const RUN_SPEED = 11.2;
const MAX_VISIBLE_UNITS = 38;
const MAX_VISIBLE_ENEMIES = 30;
const GOLDEN_ANGLE = 2.3999632297;

function createProceduralRoadTexture(roadHex: number, stripeHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const base = `#${roadHex.toString(16).padStart(6, '0')}`;
  const stripe = `#${stripeHex.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle stone/cobble variation
  for (let i = 0; i < 120; i++) {
    const x = (i * 73) % 256;
    const y = (i * 41) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 22 + (i % 14), 12 + (i % 8));
  }
  // Lane divider dashes
  ctx.fillStyle = stripe;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(122, 16, 12, 76);
  ctx.fillRect(122, 144, 12, 76);
  // Subtle edge wear
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralGroundTexture(baseHex: number, accentHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const base = `#${baseHex.toString(16).padStart(6, '0')}`;
  const accent = `#${accentHex.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal alternating mower stripes for vibrant hyper-casual mobile clarity
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.35;
  for (let i = -2; i < 8; i++) {
    ctx.fillRect(0, i * 64, 256, 32);
  }
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#fff' : '#000';
    ctx.beginPath();
    ctx.arc((i * 59) % 256, (i * 97) % 256, 2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 28);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyTexture(topHex: number, bottomHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, `#${topHex.toString(16).padStart(6, '0')}`);
  grad.addColorStop(0.65, `#${bottomHex.toString(16).padStart(6, '0')}`);
  grad.addColorStop(1, `#${bottomHex.toString(16).padStart(6, '0')}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBadgeSprite(text: string, bg: string, border: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 112;
  const ctx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.2, 0.96, 1);
  sprite.renderOrder = 20;
  sprite.userData = { canvas: c, ctx, tex, bg, border, lastText: '' };
  updateBadgeSprite(sprite, text, bg, border);
  return sprite;
}

function updateBadgeSprite(sprite: THREE.Sprite, text: string, bg?: string, border?: string): void {
  const d = sprite.userData as {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    tex: THREE.CanvasTexture;
    bg: string;
    border: string;
    lastText: string;
  };
  const nextBg = bg || d.bg;
  const nextBorder = border || d.border;
  if (d.lastText === text && d.bg === nextBg && d.border === nextBorder) return;
  d.lastText = text;
  d.bg = nextBg;
  d.border = nextBorder;

  const { ctx, canvas } = d;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Rounded pill
  const x = 18;
  const y = 12;
  const w = canvas.width - 36;
  const h = canvas.height - 24;
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();

  ctx.fillStyle = nextBg;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = nextBorder;
  ctx.stroke();

  ctx.font = '900 54px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 8;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  ctx.shadowBlur = 0;

  d.tex.needsUpdate = true;
}

function createGateSignTexture(spec: GateSpec): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const label = formatGateOp(spec);
  const positive = isPositiveGate(spec);

  ctx.clearRect(0, 0, 512, 256);

  // Soft glow backing
  ctx.fillStyle = positive ? 'rgba(6, 78, 59, 0.55)' : 'rgba(127, 29, 29, 0.65)';
  ctx.beginPath();
  ctx.roundRect(24, 24, 464, 208, 40);
  ctx.fill();

  ctx.strokeStyle = positive ? '#a7f3d0' : '#fecaca';
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 132px Arial, sans-serif';
  ctx.lineWidth = 14;
  ctx.strokeStyle = positive ? '#064e3b' : '#7f1d1d';
  ctx.strokeText(label, 256, 118);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 256, 118);

  const sub =
    spec.op === 'multiply'
      ? 'MULTIPLY'
      : spec.op === 'add'
        ? 'RECRUIT'
        : spec.op === 'divide'
          ? 'SHRINK'
          : 'LOSS';
  ctx.font = '900 32px Arial, sans-serif';
  ctx.fillStyle = positive ? '#fef08a' : '#fecaca';
  ctx.fillText(sub, 256, 202);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFallbackWarrior(isEnemy: boolean, isBoss = false): THREE.Group {
  const g = new THREE.Group();
  const bodyColor = isBoss ? 0x7f1d1d : isEnemy ? 0xdc2626 : 0x2563eb;
  const trimColor = isBoss ? 0xfbbf24 : isEnemy ? 0xfca5a5 : 0xfbbf24;

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.24, 0.42, 4, 8),
    new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.55 })
  );
  body.position.y = 0.58;
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 10, 8),
    new THREE.MeshStandardMaterial({ color: isEnemy ? 0xe5e7eb : 0xf3c69f, roughness: 0.7 })
  );
  head.position.y = 1.04;
  head.castShadow = true;
  g.add(head);

  const helm = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    new THREE.MeshStandardMaterial({ color: trimColor, metalness: 0.45, roughness: 0.35 })
  );
  helm.position.y = 1.08;
  g.add(helm);

  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.34, 0.08),
    new THREE.MeshStandardMaterial({ color: trimColor, metalness: 0.4, roughness: 0.35 })
  );
  shield.position.set(-0.26, 0.62, 0.14);
  g.add(shield);

  const sword = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.55, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 })
  );
  sword.position.set(0.27, 0.76, 0.14);
  sword.rotation.x = 0.4;
  g.add(sword);

  if (isBoss) {
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.34, 5),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.4 })
    );
    crown.position.y = 1.38;
    g.add(crown);
  }
  return g;
}

function findClip(clips: THREE.AnimationClip[], names: string[]): THREE.AnimationClip | undefined {
  for (const name of names) {
    const exact = clips.find((c) => c.name === name);
    if (exact) return exact;
  }
  for (const name of names) {
    const low = name.toLowerCase();
    const fuzzy = clips.find((c) => c.name.toLowerCase().includes(low));
    if (fuzzy) return fuzzy;
  }
  return undefined;
}

export class CrowdClashEngine {
  private host: HTMLElement;
  private callbacks: CrowdCallbacks;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private world = new THREE.Group();
  private sun: THREE.DirectionalLight;
  private resizeObserver: ResizeObserver;

  private stage!: CrowdStage;
  private startSquadBonus = 0;
  private powerMult = 1;
  private coinMult = 1;

  private phase: CrowdPhase = 'ready';
  private paused = false;
  private disposed = false;
  private raf = 0;
  private lastTime = 0;
  private elapsed = 0;
  private shakeTime = 0;
  private shakeAmp = 0;
  private hitstop = 0;
  private lastHudEmit = 0;

  private distance = 0;
  private squadX = 0;
  private targetX = 0;
  private armyCount = 10;
  private enemyCount = 20;
  private enemyMax = 20;
  private runCoins = 0;

  private squadGroup = new THREE.Group();
  private squadBadge!: THREE.Sprite;
  private enemyGroup = new THREE.Group();
  private enemyBadge!: THREE.Sprite;
  private bossEntry: UnitEntry | null = null;
  private castleGroup: THREE.Group | null = null;

  private allies: UnitEntry[] = [];
  private foes: UnitEntry[] = [];
  private gateRows: GateRowRuntime[] = [];
  private ambushes: AmbushEntity[] = [];
  private traps: SawTrapEntity[] = [];
  private coins: CoinEntity[] = [];
  private particles: Particle[] = [];
  private clouds: THREE.Group[] = [];

  private clashTimer = 0;
  private clashTickAcc = 0;
  private pointerActive = false;
  private lastPointerX = 0;
  private keys = new Set<string>();
  private unsubModels: (() => void) | null = null;

  private coinGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 14);
  private coinMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xb45309,
    emissiveIntensity: 0.32,
    metalness: 0.78,
    roughness: 0.2,
  });
  private particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

  constructor(host: HTMLElement, callbacks: CrowdCallbacks) {
    this.host = host;
    this.callbacks = callbacks;

    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 240);
    this.camera.position.set(0, 9.2, 12.8);
    this.camera.lookAt(0, 1.2, -7);

    const isMobile = window.innerWidth < 760;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !isMobile,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.7));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    host.appendChild(this.renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x4b5c42, 2.0);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfff4d9, 2.8);
    this.sun.position.set(-14, 26, 18);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
    this.sun.shadow.camera.left = -18;
    this.sun.shadow.camera.right = 18;
    this.sun.shadow.camera.top = 26;
    this.sun.shadow.camera.bottom = -18;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.scene.add(this.world);

    // Preload KayKit characters & castle buildings (shared cache with Crownfall!)
    crownfallModels.preloadCore('arthur');
    void crownfallModels.ensureAllyKnight();
    void crownfallModels.ensureEnemy('warrior');
    void crownfallModels.ensureEnemy('minion');
    void crownfallModels.ensureBuilding('castle');
    void crownfallModels.ensureBuilding('tower_a');
    void crownfallModels.ensureBuilding('wall');

    this.unsubModels = crownfallModels.subscribe(() => {
      this.upgradeLoadedAssets();
    });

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

  public loadStage(
    stage: CrowdStage,
    upgrades: { startSquad: number; coinBonus: number; power: number }
  ): void {
    this.stage = stage;
    this.startSquadBonus = upgrades.startSquad * 2;
    this.coinMult = 1 + upgrades.coinBonus * 0.2;
    this.powerMult = 1 + upgrades.power * 0.12;

    this.clearWorld();

    this.phase = 'ready';
    this.paused = false;
    this.distance = 0;
    this.squadX = 0;
    this.targetX = 0;
    this.armyCount = 10 + this.startSquadBonus;
    this.enemyCount = stage.enemyCount;
    this.enemyMax = stage.enemyCount;
    this.runCoins = 0;
    this.clashTimer = 0;
    this.clashTickAcc = 0;
    this.shakeTime = 0;
    this.hitstop = 0;

    // Sky & fog
    this.scene.background = createSkyTexture(stage.skyTop, stage.skyBottom);
    this.scene.fog = new THREE.Fog(stage.fogColor, 45, 130);

    // Ground & cobbled road
    const totalLen = stage.trackLength + 95;
    const groundTex = createProceduralGroundTexture(stage.groundColor, stage.groundAccent);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, totalLen),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.96 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, -stage.trackLength * 0.5 - 10);
    ground.receiveShadow = true;
    this.world.add(ground);

    const roadTex = createProceduralRoadTexture(stage.roadColor, stage.roadStripe);
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF_W * 2 + 0.3, stage.trackLength + 28),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.01, -stage.trackLength * 0.5);
    road.receiveShadow = true;
    this.world.add(road);

    // Raised curb borders with golden trim posts
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: stage.trimColor,
      metalness: 0.35,
      roughness: 0.35,
    });
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.32, stage.trackLength + 28),
        curbMat
      );
      curb.position.set(side * (ROAD_HALF_W + 0.25), 0.14, -stage.trackLength * 0.5);
      curb.castShadow = true;
      curb.receiveShadow = true;
      this.world.add(curb);

      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.38, stage.trackLength + 28),
        trimMat
      );
      strip.position.set(side * (ROAD_HALF_W + 0.25), 0.18, -stage.trackLength * 0.5);
      this.world.add(strip);
    }

    // Finish arena circle
    const arenaMat = new THREE.MeshStandardMaterial({
      color: stage.roadColor,
      roughness: 0.82,
    });
    const arena = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.08, 32), arenaMat);
    arena.position.set(0, 0.02, -stage.trackLength - 5);
    arena.receiveShadow = true;
    this.world.add(arena);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(6.7, 7.1, 48),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.07, -stage.trackLength - 5);
    this.world.add(ring);

    // Scenic trees, rocks, banners, and clouds
    this.buildScenery(stage);

    // Player Squad group
    this.squadGroup = new THREE.Group();
    this.squadGroup.position.set(0, 0, 0);
    this.world.add(this.squadGroup);

    this.squadBadge = makeBadgeSprite(String(this.armyCount), '#1d4ed8', '#93c5fd');
    this.squadBadge.position.set(0, 3.0, 0);
    this.squadGroup.add(this.squadBadge);
    this.syncAlliesVisual();

    // Dual energy gates
    this.buildGates(stage);

    // Mid-run enemy ambush squads
    this.buildAmbushes(stage);

    // Spinning saw traps
    this.buildTraps(stage);

    // Spinning gold coins
    this.buildCoins(stage);

    // Enemy Castle & Defender Army at finish
    this.buildCastleAndDefenders(stage);

    // Reset camera to heroic framing
    this.camera.position.set(0, 8.8, 12.2);
    this.camera.lookAt(0, 1.3, -8);

    this.upgradeLoadedAssets();
    this.emitHud(true);
  }

  public startRun(): void {
    if (this.phase !== 'ready') return;
    sound.unlock();
    sound.setMusicMode('combat');
    this.phase = 'running';
    this.allies.forEach((a) => this.playUnitClip(a, 'run'));
    this.emitHud(true);
  }

  public setPaused(value: boolean): void {
    this.paused = value;
  }

  private buildScenery(stage: CrowdStage): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.92 });
    const leafColors = [stage.groundColor, stage.groundAccent, 0x2e8b57];
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: stage.trimColor,
      emissive: stage.trimColor,
      emissiveIntensity: 0.15,
      side: THREE.DoubleSide,
    });

    for (let z = 6; z >= -stage.trackLength - 22; z -= 8.5) {
      for (const side of [-1, 1]) {
        const dist = 6.2 + ((Math.abs(z * 7) + (side > 0 ? 3 : 0)) % 9);
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.35, 6), trunkMat);
        trunk.position.y = 0.67;
        trunk.castShadow = true;
        tree.add(trunk);

        const leafMat = new THREE.MeshStandardMaterial({
          color: leafColors[Math.abs(Math.round(z)) % leafColors.length],
          roughness: 0.85,
        });
        const crown1 = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.2, 7), leafMat);
        crown1.position.y = 2.15;
        crown1.castShadow = true;
        tree.add(crown1);
        const crown2 = new THREE.Mesh(new THREE.ConeGeometry(0.82, 1.7, 7), leafMat);
        crown2.position.y = 3.25;
        crown2.castShadow = true;
        tree.add(crown2);

        tree.position.set(side * dist, 0, z);
        tree.scale.setScalar(0.85 + ((Math.abs(Math.round(z * 3)) % 5) * 0.12));
        this.world.add(tree);

        // Occasional road flags right along curb
        if (Math.abs(Math.round(z)) % 17 === 0) {
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.08, 3.6, 6),
            new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5 })
          );
          pole.position.set(side * (ROAD_HALF_W + 0.9), 1.8, z);
          this.world.add(pole);

          const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.68), bannerMat);
          flag.position.set(side * (ROAD_HALF_W + 0.9) - side * 0.6, 3.2, z);
          this.world.add(flag);
        } else if (Math.abs(Math.round(z)) % 25 === 0) {
          const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), rockMat);
          rock.position.set(side * (ROAD_HALF_W + 2.2), 0.35, z);
          rock.scale.set(1.2, 0.72, 1.0);
          rock.castShadow = true;
          this.world.add(rock);
        }
      }
    }

    // Drifting puffy sky clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1,
      metalness: 0,
      transparent: true,
      opacity: 0.88,
    });
    for (let i = 0; i < 14; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1.8 + (p === 1 ? 0.8 : 0), 10, 8), cloudMat);
        puff.position.set((p - 1) * 1.7, p === 1 ? 0.4 : 0, 0);
        puff.scale.y = 0.6;
        cg.add(puff);
      }
      cg.position.set(
        (i % 2 === 0 ? -1 : 1) * (12 + (i * 5) % 24),
        18 + (i % 4) * 3.5,
        -i * 11
      );
      this.clouds.push(cg);
      this.world.add(cg);
    }
  }

  private buildGateSide(spec: GateSpec, x: number, rowIndex: number): GateEntity {
    const group = new THREE.Group();
    const positive = isPositiveGate(spec);
    const frameColor = positive ? 0x10b981 : 0xef4444;
    const width = 2.75;
    const height = 3.55;

    const pillarMat = new THREE.MeshStandardMaterial({
      color: frameColor,
      emissive: frameColor,
      emissiveIntensity: 0.25,
      metalness: 0.35,
      roughness: 0.32,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      metalness: 0.6,
      roughness: 0.28,
    });

    // Hollow arch frame (never blocks view behind!)
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, height, 0.28), pillarMat);
      pillar.position.set(side * (width / 2), height / 2, 0);
      pillar.castShadow = true;
      group.add(pillar);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.36), capMat);
      cap.position.set(side * (width / 2), height + 0.08, 0);
      group.add(cap);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(width + 0.26, 0.28, 0.34), pillarMat);
    lintel.position.set(0, height + 0.06, 0);
    lintel.castShadow = true;
    group.add(lintel);

    // Translucent glowing energy curtain
    const curtainMat = new THREE.MeshBasicMaterial({
      color: positive ? 0x34d399 : 0xf87171,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.16, height - 0.1), curtainMat);
    curtain.position.set(0, height / 2, 0);
    group.add(curtain);

    // Crisp high-contrast sign placed in FRONT (+Z) facing the camera!
    const signTex = createGateSignTexture(spec);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 1.18),
      new THREE.MeshBasicMaterial({ map: signTex, transparent: true })
    );
    sign.position.set(0, 2.08, 0.22);
    group.add(sign);

    group.position.set(x, 0, 0);
    return {
      group,
      spec,
      rowZ: 0,
      baseX: x,
      width,
      curtainMat,
      used: false,
      rowIndex,
    };
  }

  private buildGates(stage: CrowdStage): void {
    stage.gateRows.forEach((row, idx) => {
      const container = new THREE.Group();
      container.position.set(0, 0, -row.z);
      const left = this.buildGateSide(row.left, -1.55, idx);
      const right = this.buildGateSide(row.right, 1.55, idx);
      left.rowZ = row.z;
      right.rowZ = row.z;
      container.add(left.group, right.group);
      this.world.add(container);

      this.gateRows.push({
        z: row.z,
        moving: !!row.moving,
        moveSpeed: row.moveSpeed || 1.2,
        offset: idx * 1.4,
        resolved: false,
        left,
        right,
      });
    });
  }

  private buildAmbushes(stage: CrowdStage): void {
    stage.ambushes.forEach((amb) => {
      const group = new THREE.Group();
      group.position.set(amb.x, 0, -amb.z);

      // Red warning ring underneath ambush squad
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.95, 1.15, 24),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      group.add(ring);

      const units: THREE.Group[] = [];
      const vis = Math.min(amb.count, 8);
      for (let i = 0; i < vis; i++) {
        const w = makeFallbackWarrior(true);
        const angle = i * GOLDEN_ANGLE;
        const r = 0.34 * Math.sqrt(i);
        w.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
        w.scale.setScalar(0.84);
        group.add(w);
        units.push(w);
      }

      const badge = makeBadgeSprite(`⚔ ${amb.count}`, '#b91c1c', '#fecaca');
      badge.position.set(0, 2.55, 0);
      group.add(badge);

      this.world.add(group);
      this.ambushes.push({
        group,
        z: amb.z,
        x: amb.x,
        count: amb.count,
        badge,
        units,
        resolved: false,
      });
    });
  }

  private buildTraps(stage: CrowdStage): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.85,
      roughness: 0.22,
    });
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x991b1b,
      emissiveIntensity: 0.4,
      metalness: 0.5,
      roughness: 0.3,
    });
    const trackMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });

    stage.traps.forEach((t) => {
      const group = new THREE.Group();
      group.position.set(0, 0, -t.z);

      // Floor slot rail
      const slotWidth = (t.oscillate || 0.6) * 2 + 1.1;
      const slot = new THREE.Mesh(new THREE.BoxGeometry(slotWidth, 0.08, 0.36), trackMat);
      slot.position.set(t.laneX, 0.03, 0);
      group.add(slot);

      const bladeGroup = new THREE.Group();
      bladeGroup.position.set(t.laneX, 0.68, 0);

      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.14, 16), steelMat);
      disc.rotation.x = Math.PI / 2;
      disc.castShadow = true;
      bladeGroup.add(disc);

      // Saw teeth
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 4), steelMat);
        tooth.position.set(Math.cos(a) * 1.02, Math.sin(a) * 1.02, 0);
        tooth.rotation.z = a - Math.PI / 2;
        bladeGroup.add(tooth);
      }

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12), hubMat);
      hub.rotation.x = Math.PI / 2;
      bladeGroup.add(hub);

      group.add(bladeGroup);
      this.world.add(group);
      this.traps.push({
        group,
        blade: bladeGroup,
        z: t.z,
        laneX: t.laneX,
        oscillate: t.oscillate || 0,
        speed: t.speed || 1.6,
        curX: t.laneX,
        hitCooldown: 0,
      });
    });
  }

  private buildCoins(stage: CrowdStage): void {
    stage.coinLines.forEach((line) => {
      const step = line.stepZ || 1.6;
      for (let i = 0; i < line.count; i++) {
        const z = line.zStart + i * step;
        const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
        mesh.rotation.z = Math.PI / 2;
        mesh.position.set(line.x, 0.95, -z);
        mesh.castShadow = true;
        this.world.add(mesh);
        this.coins.push({ mesh, z, x: line.x, collected: false });
      }
    });
  }

  private buildCastleAndDefenders(stage: CrowdStage): void {
    const castleZ = -stage.trackLength - 12.5;
    const castle = new THREE.Group();
    castle.position.set(0, 0, castleZ);

    // Fallback stone fortress (replaced automatically when KayKit castle GLB loads)
    const fallback = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: stage.castleTint, roughness: 0.65 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(11.5, 5.2, 2.2), stoneMat);
    wall.position.set(0, 2.6, 0);
    wall.castShadow = true;
    fallback.add(wall);
    for (const side of [-5.2, 5.2]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.75, 8.2, 8), stoneMat);
      tower.position.set(side, 4.1, 0.3);
      tower.castShadow = true;
      fallback.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 2.8, 8), roofMat);
      roof.position.set(side, 9.6, 0.3);
      roof.castShadow = true;
      fallback.add(roof);
    }
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 3.3, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.9 })
    );
    door.position.set(0, 1.65, 1.15);
    fallback.add(door);
    castle.add(fallback);
    castle.userData.fallback = fallback;
    castle.userData.glbAttached = false;

    this.castleGroup = castle;
    this.world.add(castle);

    // Enemy defenders group standing in front of castle
    this.enemyGroup = new THREE.Group();
    this.enemyGroup.position.set(0, 0, -stage.trackLength - 5);
    this.world.add(this.enemyGroup);

    this.enemyBadge = makeBadgeSprite(`☠ ${this.enemyCount}`, '#991b1b', '#fecaca');
    this.enemyBadge.position.set(0, 3.8, 0);
    this.enemyGroup.add(this.enemyBadge);

    // Boss unit leading defenders
    const bossRoot = new THREE.Group();
    const bossFallback = makeFallbackWarrior(true, true);
    bossRoot.add(bossFallback);
    bossRoot.scale.setScalar(1.95);
    bossRoot.position.set(0, 0, 0.9);
    this.enemyGroup.add(bossRoot);
    this.bossEntry = {
      root: bossRoot,
      fallback: bossFallback,
      glbLoaded: false,
      phase: 0,
      popScale: 1,
      alive: true,
    };

    const visEnemies = Math.min(stage.enemyCount, MAX_VISIBLE_ENEMIES);
    for (let i = 0; i < visEnemies; i++) {
      const root = new THREE.Group();
      const fb = makeFallbackWarrior(true);
      root.add(fb);
      const angle = i * GOLDEN_ANGLE;
      const radius = 0.72 * Math.sqrt(i + 1);
      root.position.set(Math.cos(angle) * radius * 1.15, 0, -0.6 - Math.abs(Math.sin(angle)) * radius * 0.72);
      root.scale.setScalar(0.9);
      this.enemyGroup.add(root);
      this.foes.push({
        root,
        fallback: fb,
        glbLoaded: false,
        phase: i * 0.5,
        popScale: 1,
        alive: true,
      });
    }
  }

  private createAllyEntry(index: number): UnitEntry {
    const root = new THREE.Group();
    const fb = makeFallbackWarrior(false);
    root.add(fb);
    root.rotation.y = Math.PI; // face -Z down the track
    const entry: UnitEntry = {
      root,
      fallback: fb,
      glbLoaded: false,
      phase: index * 0.43,
      popScale: 0.25,
      alive: true,
    };
    this.squadGroup.add(root);
    this.attachCharacterGlb(entry, false, false);
    if (this.phase === 'running') {
      this.playUnitClip(entry, 'run');
    }
    return entry;
  }

  private attachCharacterGlb(entry: UnitEntry, isEnemy: boolean, isBoss: boolean): void {
    if (entry.glbLoaded) return;
    const cloned = isEnemy
      ? crownfallModels.cloneEnemy(isBoss ? 'warrior' : Math.random() > 0.45 ? 'minion' : 'warrior', isBoss ? 1.08 : 0.92)
      : crownfallModels.cloneAllyKnight();
    if (!cloned) return;

    entry.fallback.visible = false;
    entry.root.add(cloned.model);
    entry.glbLoaded = true;

    const mixer = new THREE.AnimationMixer(cloned.model);
    const idleClip = findClip(cloned.animations, ['Idle', 'Unarmed_Idle']);
    const runClip = findClip(cloned.animations, ['Running_A', 'Running_B', 'Walking_A']);
    const atkClip = findClip(cloned.animations, ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', 'Attack']);

    const actions: NonNullable<UnitEntry['actions']> = {};
    if (idleClip) actions.idle = mixer.clipAction(idleClip);
    if (runClip) actions.run = mixer.clipAction(runClip);
    if (atkClip) actions.attack = mixer.clipAction(atkClip);
    entry.mixer = mixer;
    entry.actions = actions;

    const desired: 'idle' | 'run' | 'attack' =
      this.phase === 'running' ? 'run' : this.phase === 'clash' ? 'attack' : 'idle';
    this.playUnitClip(entry, desired);
  }

  private playUnitClip(entry: UnitEntry, clip: 'idle' | 'run' | 'attack'): void {
    if (!entry.actions || entry.activeClip === clip) return;
    const next = entry.actions[clip] || entry.actions.run || entry.actions.idle;
    if (!next) return;
    Object.values(entry.actions).forEach((a) => {
      if (a && a !== next) a.fadeOut(0.14);
    });
    next.reset().fadeIn(0.14).play();
    next.time = (entry.phase % 1) * 0.6;
    entry.activeClip = clip;
  }

  private upgradeLoadedAssets(): void {
    if (this.disposed) return;
    this.allies.forEach((a) => this.attachCharacterGlb(a, false, false));
    this.foes.forEach((f) => this.attachCharacterGlb(f, true, false));
    if (this.bossEntry) this.attachCharacterGlb(this.bossEntry, true, true);

    if (this.castleGroup && !this.castleGroup.userData.glbAttached) {
      const keep = crownfallModels.cloneBuilding('castle', 9.2);
      if (keep) {
        keep.position.y = 0;
        const fb = this.castleGroup.userData.fallback as THREE.Group | undefined;
        if (fb) fb.visible = false;
        this.castleGroup.add(keep);

        // Add flanking watchtowers
        for (const side of [-5.8, 5.8]) {
          const tower = crownfallModels.cloneBuilding('tower_a', 7.4);
          if (tower) {
            tower.position.set(side, 0, 0.8);
            this.castleGroup.add(tower);
          }
          const wall = crownfallModels.cloneBuilding('wall', 4.6);
          if (wall) {
            wall.position.set(side * 0.56, 0, 1.4);
            this.castleGroup.add(wall);
          }
        }
        this.castleGroup.userData.glbAttached = true;
      }
    }
  }

  private syncAlliesVisual(): void {
    const targetVis = Math.min(Math.max(1, Math.round(this.armyCount)), MAX_VISIBLE_UNITS);
    while (this.allies.length < targetVis) {
      this.allies.push(this.createAllyEntry(this.allies.length));
    }
    this.allies.forEach((u, i) => {
      const visible = i < targetVis;
      u.root.visible = visible;
      u.alive = visible;
      if (visible) {
        const angle = i * GOLDEN_ANGLE;
        const r = i === 0 ? 0 : 0.44 * Math.sqrt(i);
        u.root.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
      }
    });
    if (this.squadBadge) {
      updateBadgeSprite(this.squadBadge, String(Math.max(0, Math.round(this.armyCount))));
    }
  }

  private spawnBurst(pos: THREE.Vector3, colorHex: number, count = 16, speed = 7.5): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.copy(pos);
      m.scale.setScalar(0.6 + Math.random() * 0.8);
      this.world.add(m);
      const a = Math.random() * Math.PI * 2;
      const up = 2.5 + Math.random() * 5.2;
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * (1 + Math.random() * speed), up, Math.sin(a) * (1 + Math.random() * speed)),
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        gravity: 15,
        spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
      });
    }
  }

  private shake(amp: number, duration = 0.22): void {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private triggerGate(gate: GateEntity): void {
    const prev = this.armyCount;
    const next = applyGateOp(prev, gate.spec);
    this.armyCount = next;
    const positive = isPositiveGate(gate.spec);
    gate.curtainMat.opacity = 0.08;

    this.syncAlliesVisual();
    this.allies.forEach((a) => {
      if (a.alive) a.popScale = positive ? 1.28 : 0.82;
    });

    const fxPos = new THREE.Vector3(this.squadX, 1.4, -this.distance);
    this.spawnBurst(fxPos, positive ? 0x34d399 : 0xf87171, positive ? 18 : 12, 6.5);
    sound.playGateBuff(positive);
    sound.haptic(positive ? 14 : [20, 25, 20]);
    this.shake(positive ? 0.12 : 0.28, positive ? 0.14 : 0.25);

    const delta = next - prev;
    const label = formatGateOp(gate.spec);
    this.callbacks.onToast(
      `${label}  (${delta >= 0 ? '+' : ''}${delta})`,
      positive ? 'good' : 'bad'
    );
    this.emitHud(true);
  }

  private beginFinalClash(): void {
    this.phase = 'clash';
    this.clashTimer = 0;
    this.clashTickAcc = 0;
    this.targetX = 0;
    this.squadX = 0;
    sound.setMusicMode('boss');
    sound.playUltimate();
    this.shake(0.32, 0.3);
    this.callbacks.onToast('⚔ CLASH! ⚔', 'gold');

    this.allies.forEach((a) => this.playUnitClip(a, 'attack'));
    this.foes.forEach((f) => this.playUnitClip(f, 'attack'));
    if (this.bossEntry) this.playUnitClip(this.bossEntry, 'attack');
    this.emitHud(true);
  }

  private finishBattle(victory: boolean): void {
    this.phase = victory ? 'won' : 'lost';
    sound.setMusicMode('none');

    if (victory) {
      sound.playVictory();
      sound.haptic([25, 45, 65]);
      // Confetti burst!
      const pos = new THREE.Vector3(0, 2.5, -this.stage.trackLength - 5);
      this.spawnBurst(pos, 0xfbbf24, 24, 9);
      this.spawnBurst(pos, 0x34d399, 20, 9);
      this.spawnBurst(pos, 0x38bdf8, 20, 9);
      if (this.bossEntry) this.bossEntry.root.visible = false;
      this.foes.forEach((f) => {
        f.root.visible = false;
        f.alive = false;
      });
      this.enemyCount = 0;
      updateBadgeSprite(this.enemyBadge, '0');
    } else {
      sound.playExplosion();
      sound.haptic([40, 30, 50]);
      this.armyCount = 0;
      this.allies.forEach((a) => {
        a.root.visible = false;
        a.alive = false;
      });
      updateBadgeSprite(this.squadBadge, '0');
    }

    const surviving = Math.max(0, Math.round(this.armyCount));
    const ratio = surviving / Math.max(1, this.stage.enemyCount);
    const stars = victory ? (ratio >= 0.7 ? 3 : ratio >= 0.28 ? 2 : 1) : 0;
    const totalCoins = Math.round((this.runCoins + (victory ? this.stage.rewardBase + stars * 30 : 20)) * this.coinMult);

    this.emitHud(true);
    this.callbacks.onFinish({
      victory,
      survivingArmy: surviving,
      runCoins: totalCoins,
      stars,
    });
  }

  private emitHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 90) return;
    this.lastHudEmit = now;
    this.callbacks.onHud({
      phase: this.phase,
      army: Math.max(0, Math.round(this.armyCount)),
      enemy: Math.max(0, Math.round(this.enemyCount)),
      enemyMax: this.enemyMax,
      progress: Math.min(1, this.distance / Math.max(1, this.stage.trackLength)),
      runCoins: Math.round(this.runCoins),
      bossHpRatio: Math.max(0, Math.min(1, this.enemyCount / Math.max(1, this.enemyMax))),
    });
  }

  private onPointerDown = (e: PointerEvent): void => {
    sound.unlock();
    this.pointerActive = true;
    this.lastPointerX = e.clientX;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.pointerActive || this.phase !== 'running' || this.paused) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    const span = Math.max(200, this.host.clientWidth);
    this.targetX = THREE.MathUtils.clamp(this.targetX + (dx / span) * 8.4, -ROAD_HALF_W + 0.85, ROAD_HALF_W - 0.85);
  };

  private onPointerUp = (): void => {
    this.pointerActive = false;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.key.toLowerCase());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private resize(): void {
    if (!this.host.clientWidth || !this.host.clientHeight) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const rawDt = Math.min((now - this.lastTime) / 1000, 0.045);
    this.lastTime = now;
    if (this.paused) return;

    const dt = this.hitstop > 0 ? rawDt * 0.25 : rawDt;
    if (this.hitstop > 0) this.hitstop = Math.max(0, this.hitstop - rawDt);
    this.elapsed += dt;

    // Gentle clouds drift
    for (const c of this.clouds) {
      c.position.x += Math.sin(this.elapsed * 0.1 + c.position.z * 0.05) * dt * 0.25;
    }

    // Animate particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.world.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      const t = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.01, t));
    }

    // Animate moving gates & traps
    for (const row of this.gateRows) {
      if (row.moving && !row.resolved) {
        const shift = Math.sin(this.elapsed * row.moveSpeed + row.offset) * 0.65;
        row.left.group.position.x = row.left.baseX + shift * 0.5;
        row.right.group.position.x = row.right.baseX + shift * 0.5;
      }
    }
    for (const t of this.traps) {
      t.blade.rotation.z += dt * 7.5;
      t.curX = t.laneX + (t.oscillate > 0 ? Math.sin(this.elapsed * t.speed + t.z * 0.1) * t.oscillate : 0);
      t.blade.position.x = t.curX;
      if (t.hitCooldown > 0) t.hitCooldown = Math.max(0, t.hitCooldown - dt);
    }
    for (const c of this.coins) {
      if (!c.collected) {
        c.mesh.rotation.y += dt * 3.8;
        c.mesh.position.y = 0.92 + Math.sin(this.elapsed * 4 + c.z) * 0.12;
      }
    }

    // Phase logic
    if (this.phase === 'ready') {
      // Subtle heroic idle bobbing + orbiting preview camera
      this.allies.forEach((a) => {
        a.popScale = THREE.MathUtils.damp(a.popScale, 1, 9, dt);
        a.root.scale.setScalar(a.popScale);
        a.mixer?.update(dt);
      });
      this.foes.forEach((f) => f.mixer?.update(dt));
      this.bossEntry?.mixer?.update(dt);
      this.camera.position.x = Math.sin(this.elapsed * 0.4) * 1.1;
      this.camera.position.y = 8.4;
      this.camera.position.z = 11.4;
      this.camera.lookAt(0, 1.4, -10);
    } else if (this.phase === 'running') {
      // Keyboard steering
      if (this.keys.has('arrowleft') || this.keys.has('a')) {
        this.targetX = THREE.MathUtils.clamp(this.targetX - dt * 8.2, -ROAD_HALF_W + 0.85, ROAD_HALF_W - 0.85);
      }
      if (this.keys.has('arrowright') || this.keys.has('d')) {
        this.targetX = THREE.MathUtils.clamp(this.targetX + dt * 8.2, -ROAD_HALF_W + 0.85, ROAD_HALF_W - 0.85);
      }

      this.distance += dt * RUN_SPEED;
      const prevX = this.squadX;
      this.squadX = THREE.MathUtils.damp(this.squadX, this.targetX, 11, dt);
      const bank = THREE.MathUtils.clamp((this.squadX - prevX) * 2.2, -0.25, 0.25);

      this.squadGroup.position.set(this.squadX, 0, -this.distance);
      this.allies.forEach((a, i) => {
        if (!a.alive) return;
        a.popScale = THREE.MathUtils.damp(a.popScale, 1, 9, dt);
        a.root.scale.setScalar(a.popScale);
        a.root.rotation.z = bank;
        a.root.position.y = Math.abs(Math.sin(this.elapsed * 11 + i * 0.6)) * 0.08;
        a.mixer?.update(dt * 1.25);
      });

      // Check dual gate collisions
      for (const row of this.gateRows) {
        if (row.resolved) continue;
        if (this.distance >= row.z - 0.45 && this.distance <= row.z + 1.2) {
          row.resolved = true;
          const leftDist = Math.abs(this.squadX - row.left.group.position.x);
          const rightDist = Math.abs(this.squadX - row.right.group.position.x);
          const chosen = leftDist <= rightDist ? row.left : row.right;
          this.triggerGate(chosen);
        }
      }

      // Check mid-run enemy ambush squads
      for (const amb of this.ambushes) {
        if (amb.resolved) continue;
        if (Math.abs(this.distance - amb.z) < 1.35 && Math.abs(this.squadX - amb.x) < 1.85) {
          amb.resolved = true;
          const effectiveLoss = Math.max(1, Math.round(amb.count / this.powerMult));
          this.armyCount = Math.max(1, this.armyCount - effectiveLoss);
          this.syncAlliesVisual();
          this.spawnBurst(new THREE.Vector3(amb.x, 1.1, -amb.z), 0xef4444, 16, 7);
          this.spawnBurst(new THREE.Vector3(amb.x, 1.1, -amb.z), 0xfbbf24, 10, 6);
          sound.playHit(true);
          sound.haptic([20, 20, 20]);
          this.shake(0.28, 0.24);
          this.hitstop = 0.055;
          this.callbacks.onToast(`−${effectiveLoss} CLASH!`, 'bad');
          amb.group.visible = false;
          this.runCoins += Math.round(amb.count * 2);
          this.emitHud(true);
        }
      }

      // Check spinning saw traps
      for (const t of this.traps) {
        if (t.hitCooldown > 0) continue;
        if (Math.abs(this.distance - t.z) < 0.95 && Math.abs(this.squadX - t.curX) < 1.45) {
          t.hitCooldown = 0.65;
          const loss = Math.max(2, Math.round(this.armyCount * 0.16));
          this.armyCount = Math.max(1, this.armyCount - loss);
          this.syncAlliesVisual();
          this.spawnBurst(new THREE.Vector3(t.curX, 0.9, -t.z), 0xf87171, 14, 7.5);
          sound.playHit(false);
          sound.haptic(28);
          this.shake(0.32, 0.24);
          this.callbacks.onToast(`−${loss} SAW!`, 'bad');
          this.emitHud(true);
        }
      }

      // Check coin pickups
      for (const c of this.coins) {
        if (c.collected) continue;
        if (Math.abs(this.distance - c.z) < 1.25 && Math.abs(this.squadX - c.x) < 1.65) {
          c.collected = true;
          c.mesh.visible = false;
          this.runCoins += 5;
          this.spawnBurst(new THREE.Vector3(c.x, 1.0, -c.z), 0xfde047, 6, 4.5);
          sound.playHit(true);
        }
      }

      // Follow camera smoothly
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.squadX * 0.42, 4.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 8.9 + Math.min(2.2, this.armyCount * 0.025), 3, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, -this.distance + 11.8 + Math.min(2.8, this.armyCount * 0.03), 5, dt);
      this.camera.lookAt(this.squadX * 0.25, 1.35, -this.distance - 8.5);

      // Move sun with army for crisp shadows everywhere
      this.sun.position.set(this.squadX - 12, 26, -this.distance + 16);
      this.sun.target.position.set(this.squadX, 0, -this.distance - 6);

      // Trigger final castle clash!
      if (this.distance >= this.stage.trackLength) {
        this.beginFinalClash();
      }
      this.emitHud(false);
    } else if (this.phase === 'clash') {
      this.clashTimer += dt;
      this.clashTickAcc += dt;

      // Both squads rush together!
      const meetZ = -this.stage.trackLength - 4.2;
      this.squadGroup.position.z = THREE.MathUtils.damp(this.squadGroup.position.z, meetZ, 4.5, dt);
      this.squadGroup.position.x = THREE.MathUtils.damp(this.squadGroup.position.x, 0, 5, dt);

      this.allies.forEach((a) => {
        a.mixer?.update(dt * 1.45);
        a.popScale = THREE.MathUtils.damp(a.popScale, 1, 9, dt);
        a.root.scale.setScalar(a.popScale);
      });
      this.foes.forEach((f) => f.mixer?.update(dt * 1.35));
      this.bossEntry?.mixer?.update(dt * 1.35);

      // Cinematic side-angle orbit around clash
      const orbitAngle = Math.sin(this.clashTimer * 0.65) * 0.48;
      this.camera.position.x = Math.sin(orbitAngle) * 14.5;
      this.camera.position.y = 9.5;
      this.camera.position.z = meetZ + Math.cos(orbitAngle) * 14.5;
      this.camera.lookAt(0, 1.6, meetZ - 1.5);

      // Clash attrition ticks
      const dpsScale = Math.max(1.2, Math.max(this.armyCount, this.enemyCount) / 16);
      if (this.clashTickAcc >= 0.09) {
        this.clashTickAcc = 0;
        const enemyLoss = Math.max(1, Math.round(dpsScale * this.powerMult));
        const allyLoss = Math.max(1, Math.round(dpsScale * (1 / this.powerMult)));

        this.enemyCount = Math.max(0, this.enemyCount - enemyLoss);
        this.armyCount = Math.max(0, this.armyCount - allyLoss);

        this.syncAlliesVisual();
        const visFoes = Math.min(Math.ceil((this.enemyCount / Math.max(1, this.enemyMax)) * MAX_VISIBLE_ENEMIES), this.foes.length);
        this.foes.forEach((f, idx) => {
          f.root.visible = idx < visFoes;
        });
        updateBadgeSprite(this.enemyBadge, `☠ ${Math.max(0, Math.round(this.enemyCount))}`);

        this.spawnBurst(
          new THREE.Vector3((Math.random() - 0.5) * 3.5, 1.2, meetZ - 0.6),
          Math.random() > 0.5 ? 0xfbbf24 : 0xef4444,
          6,
          6
        );
        sound.playHit(Math.random() > 0.7);
        this.shake(0.11, 0.12);
        this.emitHud(true);

        if (this.enemyCount <= 0) {
          this.armyCount = Math.max(1, this.armyCount);
          this.finishBattle(true);
        } else if (this.armyCount <= 0) {
          this.finishBattle(false);
        }
      }
    } else if (this.phase === 'won' || this.phase === 'lost') {
      this.allies.forEach((a) => a.mixer?.update(dt));
      this.foes.forEach((f) => f.mixer?.update(dt));
      this.bossEntry?.mixer?.update(dt);
    }

    // Apply camera shake
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - rawDt);
      const decay = this.shakeAmp * (this.shakeTime / 0.25);
      this.camera.position.x += (Math.random() - 0.5) * decay * 2;
      this.camera.position.y += (Math.random() - 0.5) * decay * 1.4;
      if (this.shakeTime === 0) this.shakeAmp = 0;
    }

    this.renderer.render(this.scene, this.camera);
  };

  private clearWorld(): void {
    while (this.world.children.length > 0) {
      const child = this.world.children.pop()!;
      child.traverse((node) => {
        if (node.userData.skipDispose) return;
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) {
          if (mesh.geometry && mesh.geometry !== this.coinGeo && mesh.geometry !== this.particleGeo) {
            mesh.geometry.dispose();
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            if (!m || m === this.coinMat) return;
            const std = m as THREE.MeshStandardMaterial;
            if (std.map) std.map.dispose();
            m.dispose();
          });
        }
        const sprite = node as THREE.Sprite;
        if (sprite.isSprite) {
          sprite.material.map?.dispose();
          sprite.material.dispose();
        }
      });
    }
    this.allies.forEach((a) => a.mixer?.stopAllAction());
    this.foes.forEach((f) => f.mixer?.stopAllAction());
    this.bossEntry?.mixer?.stopAllAction();

    this.allies = [];
    this.foes = [];
    this.bossEntry = null;
    this.castleGroup = null;
    this.gateRows = [];
    this.ambushes = [];
    this.traps = [];
    this.coins = [];
    this.particles = [];
    this.clouds = [];
  }

  public destroy(): void {
    this.disposed = true;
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

    this.clearWorld();
    this.coinGeo.dispose();
    this.coinMat.dispose();
    this.particleGeo.dispose();
    this.renderer.dispose();
    if (this.host.contains(canvas)) this.host.removeChild(canvas);
  }
}
