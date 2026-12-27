import * as THREE from 'three';
import {
  CF_PERKS,
  getCfEffectiveHeroDmgMult,
  getCfEffectiveHeroHp,
  getCfEffectiveWeaponDmg,
  getCfKingdomById,
  type CfHeroDef,
  CF_STAGES,
  type CfStageDef,
  type CfWeaponDef,
} from './data';
import type { PerkDef, PerkId } from '../../shared/data/platformData';
import {
  animateMedievalAlly,
  animateMedievalEnemy,
  animateMedievalHero,
  createMedievalAllyRig,
  createMedievalEnemyRig,
  createMedievalHeroRig,
  type MedievalAllyRig,
  type MedievalEnemyRig,
  type MedievalHeroRig,
} from './medievalMesh';
import { crownfallModels, type CfBuildingModelKey } from './crownfallModels';
import { sound } from '../../game/sound';
import {
  getEnemyKindForWave,
  getNearestForwardWaypointIndex,
  getRouteEndIndex,
  getRouteLaneIndex,
  getRouteProgress,
  getRouteWaypoint,
  getWaveTuning,
  isAirEnemy,
  isRangedTowerKind,
  towerDamageMultiplier,
  towerHitsAir,
  type CfEnemyKind,
  type CfRangedTowerKind,
  type CfRoutes,
} from './CrownfallTactics';
import { getCfMapLayout, type CfMapLayout } from './mapLayouts';

export interface CrownfallHudSnapshot {
  keepHp: number;
  keepMaxHp: number;
  battleCoins: number;
  kills: number;
  wave: number;
  totalWaves: number;
  towersBuilt: number;
  alliesAlive: number;
  ultimateCharge: number;
  ultimateActiveSec: number;
  bossName: string | null;
  bossHp: number;
  bossMaxHp: number;
  hardcore: boolean;
  affordableBuildsCount: number;
  buildPads: Array<{
    id: string;
    slotEn: string;
    slotAr: string;
    kind: PadKind | 'empty';
    level: number;
    maxLevel: number;
    nextCost: number | null;
    wallHp: number;
    wallMaxHp: number;
    targetMode: CfTowerTargetMode;
    upgradePath: CfTowerUpgradePath;
  }>;
  rallyCooldown: number;
  repairCooldown: number;
  hqUnderAttack: boolean;
  standingPadLabel: string | null;
  standingPadProgress: number;
}

export interface CrownfallJoystickState {
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
}

export interface CrownfallFloatEvent {
  id: number;
  xPct: number;
  yPct: number;
  text: string;
  color: string;
  big?: boolean;
}

export interface CrownfallRunResult {
  victory: boolean;
  stageNumber: number;
  mode: 'campaign' | 'endless';
  hardcore: boolean;
  kills: number;
  towersBuilt: number;
  starsEarned: number;
  goldEarned: number;
  bpXpEarned: number;
  waveReached: number;
  bossKilled: boolean;
}

export type CfBuildKind = CfRangedTowerKind;
type PadKind = CfBuildKind | 'barracks' | 'wall' | 'mill';
export type CfTowerTargetMode = 'first' | 'strongest' | 'closest';
export type CfTowerUpgradePath = 'power' | 'range' | 'rapid';
type EnemyKind = CfEnemyKind;

interface BuildPad {
  id: string;
  slotEn: string;
  slotAr: string;
  kind: PadKind;
  x: number;
  z: number;
  level: number;
  maxLevel: number;
  costs: number[];
  group: THREE.Group;
  labelMesh: THREE.Mesh;
  structureGroup: THREE.Group;
  glowRing: THREE.Mesh;
  progressRing: THREE.Mesh;
  standProgress: number;
  standCooldown: number;
  fireCd: number;
  spawnCd: number;
  millCd: number;
  wallHp: number;
  wallMaxHp: number;
  targetMode: CfTowerTargetMode;
  upgradePath: CfTowerUpgradePath;
}

interface CfEnemy {
  id: number;
  kind: EnemyKind;
  laneIndex: number;
  routeIndex: number;
  rig: MedievalEnemyRig;
  /** Flying raiders hover above the road and only anti-air towers can engage them. */
  air: boolean;
  hoverY: number;
  groundShadow: THREE.Mesh | null;
  telegraphTimer: number;
  hp: number;
  maxHp: number;
  speed: number;
  dmg: number;
  rewardCoins: number;
  attackCd: number;
  hitFlash: number;
  dying: boolean;
  deathTimer: number;
  slowTimer: number;
  healCd: number;
  phase: number;
}

interface CfAlly {
  rig: MedievalAllyRig;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  attackCd: number;
  homeX: number;
  homeZ: number;
  phase: number;
}

interface CfArrow {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  dmg: number;
  crit: boolean;
  pierce: number;
  hitIds: Set<number>;
  life: number;
  slowDuration: number;
  splashRadius: number;
  trailTimer: number;
  /** Tower that fired it (null for the King's bow) so armour and air rules apply per shot. */
  towerKind: CfRangedTowerKind | null;
  hitsAir: boolean;
}

interface CfCoin {
  mesh: THREE.Mesh;
  value: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  magnet: boolean;
}

interface CfParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

function makeGrassTexture(baseHex: number, maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  const dark = col.clone().multiplyScalar(0.84);
  const light = col.clone().multiplyScalar(1.16);

  // Smooth base meadow gradient
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, `#${col.getHexString()}`);
  grad.addColorStop(0.5, `#${light.getHexString()}`);
  grad.addColorStop(1, `#${dark.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Soft mossy variation patches (wrapped for seamless tiling)
  for (let i = 0; i < 65; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 24 + Math.random() * 58;
    const patch = ctx.createRadialGradient(x, y, 2, x, y, r);
    const bright = i % 2 === 0;
    patch.addColorStop(0, bright ? 'rgba(255,255,215,0.10)' : 'rgba(10,30,10,0.11)');
    patch.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = patch;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Crisp subtle grass blade tufts
  ctx.lineCap = 'round';
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const h = 4 + Math.random() * 9;
    const lean = (Math.random() - 0.5) * 4;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,200,0.16)' : 'rgba(12,40,12,0.14)';
    ctx.lineWidth = 1.2 + Math.random() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + lean * 0.5, y - h * 0.6, x + lean, y - h);
    ctx.stroke();
  }

  // Delicate wildflower specks
  const flowerColors = ['rgba(254,240,138,0.45)', 'rgba(255,255,255,0.38)', 'rgba(251,191,36,0.32)'];
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = flowerColors[i % flowerColors.length];
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, 1.8 + Math.random() * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 6);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function makeCobbleTexture(baseHex: number, maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  const mortar = col.clone().multiplyScalar(0.58);
  ctx.fillStyle = `#${mortar.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  const drawRoundedRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  // Natural staggered rounded flagstones
  const rows = 10;
  const cols = 6;
  const cellH = size / rows;
  const cellW = size / cols;
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 0 ? 0 : cellW * 0.5;
    for (let ci = -1; ci <= cols; ci++) {
      const jitterX = Math.sin(row * 17.3 + ci * 9.1) * 4;
      const jitterY = Math.cos(row * 7.7 + ci * 13.5) * 2.5;
      const x = ci * cellW + offset + 5 + jitterX;
      const y = row * cellH + 5 + jitterY;
      const w = cellW - 10 + Math.sin(row * 5.2 + ci * 4.7) * 5;
      const h = cellH - 10;

      const shade = 0.9 + ((row * 7 + ci * 13 + 20) % 7) * 0.036;
      const stone = col.clone().multiplyScalar(shade);
      const sg = ctx.createLinearGradient(x, y, x, y + h);
      sg.addColorStop(0, `#${stone.clone().multiplyScalar(1.08).getHexString()}`);
      sg.addColorStop(1, `#${stone.clone().multiplyScalar(0.88).getHexString()}`);
      drawRoundedRect(x, y, w, h, 9);
      ctx.fillStyle = sg;
      ctx.fill();

      // Subtle bevel highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Tiny worn grit speckles
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(x + w * 0.25, y + h * 0.45, 3, 2);
      ctx.fillRect(x + w * 0.68, y + h * 0.7, 2.5, 2.5);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function makePadLabelTexture(icon: string, title: string, costText: string, borderHex: string): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Soft outer glow + rounded medieval medallion plate
  const r = 72;
  const pad = 28;
  const drawPlate = (px: number, py: number, pw: number, ph: number, pr: number) => {
    ctx.beginPath();
    ctx.moveTo(px + pr, py);
    ctx.lineTo(px + pw - pr, py);
    ctx.quadraticCurveTo(px + pw, py, px + pw, py + pr);
    ctx.lineTo(px + pw, py + ph - pr);
    ctx.quadraticCurveTo(px + pw, py + ph, px + pw - pr, py + ph);
    ctx.lineTo(px + pr, py + ph);
    ctx.quadraticCurveTo(px, py + ph, px, py + ph - pr);
    ctx.lineTo(px, py + pr);
    ctx.quadraticCurveTo(px, py, px + pr, py);
    ctx.closePath();
  };

  drawPlate(pad, pad, size - pad * 2, size - pad * 2, r);
  const bgGrad = ctx.createRadialGradient(256, 200, 40, 256, 256, 250);
  bgGrad.addColorStop(0, 'rgba(30, 58, 95, 0.94)');
  bgGrad.addColorStop(1, 'rgba(11, 22, 42, 0.95)');
  ctx.fillStyle = bgGrad;
  ctx.fill();

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 22;
  ctx.stroke();

  // Inner subtle highlight border
  drawPlate(pad + 18, pad + 18, size - (pad + 18) * 2, size - (pad + 18) * 2, r - 14);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 148px sans-serif';
  ctx.fillText(icon, 256, 174);

  ctx.fillStyle = '#f0f9ff';
  ctx.font = '800 58px sans-serif';
  ctx.fillText(title, 256, 304);

  ctx.fillStyle = '#fde047';
  ctx.font = '900 84px sans-serif';
  ctx.fillText(costText, 256, 404);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildRoadRibbonMesh(
  curve: THREE.CatmullRomCurve3,
  width: number,
  segments: number,
  yHeight: number,
  material: THREE.Material
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const length = curve.getLength();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(up, tangent).normalize();
    const half = width * 0.5;
    const lx = pt.x - right.x * half;
    const lz = pt.z - right.z * half;
    const rx = pt.x + right.x * half;
    const rz = pt.z + right.z * half;

    positions.push(lx, yHeight, lz, rx, yHeight, rz);
    const v = (t * length) / 5.5;
    uvs.push(0, v, 1, v);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

export class CrownfallEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rafId = 0;
  private destroyed = false;
  private lastTime = 0;
  private maxPixelRatio = 1.75;
  private minPixelRatio = 0.85;
  private averageFrameMs = 16.7;
  private qualityCheckTimer = 0;

  private lobbyGroup = new THREE.Group();
  private combatGroup = new THREE.Group();
  private lobbyHeroRig: MedievalHeroRig | null = null;
  private lobbyRotation = 0; // MedievalHeroRig naturally faces +Z (toward camera)
  private lobbyDragging = false;
  private lobbyLastX = 0;

  private kingRig: MedievalHeroRig | null = null;
  private kingX = 0;
  private kingZ = 5.4;
  private kingFacing = Math.PI; // faces north (-Z) toward raiders
  private kingMoveDir = new THREE.Vector2(0, 0);
  private joyActive = false;
  private activePointerId: number | null = null;
  private joyOrigin = new THREE.Vector2(0, 0);
  private keys = new Set<string>();

  private mode: 'lobby' | 'combat' = 'lobby';
  private paused = false;
  private runEnded = false;
  private runMode: 'campaign' | 'endless' = 'campaign';
  private hardcore = false;
  private alreadyCleared = false;

  private currentStage: CfStageDef | null = null;
  private lastRunParams: Record<string, unknown> | null = null;
  private currentHero: CfHeroDef | null = null;
  private currentHeroLevel = 1;
  private currentWeapon: CfWeaponDef | null = null;
  private currentWeaponLevel = 1;

  private keepHp = 300;
  private keepMaxHp = 300;
  private hqGroup: THREE.Group | null = null;
  private hqModelSlot: THREE.Group | null = null;
  private hqUsesGlb = false;
  private hqHpBarFill: THREE.Mesh | null = null;
  private hqHpBarGroup: THREE.Group | null = null;
  private hqShakeTimer = 0;
  private hqUnderAttackSec = 0;
  private mapLayout: CfMapLayout = getCfMapLayout(1);
  private routes: CfRoutes = this.mapLayout.routes;
  private standingPadLabel: string | null = null;
  private standingPadProgress = 0;
  private unsubModels: (() => void) | null = null;

  private battleCoins = 30;
  private kills = 0;
  private wave = 1;
  private totalWaves = 3;
  private waveEnemiesLeftToSpawn = 0;
  private spawnTimer = 0;
  private wavePauseTimer = 0;
  private kingFireCd = 0;
  private ultimateCharge = 0;
  private ultimateActiveSec = 0;
  private frostTimer = 0;
  private towerOverdriveTimer = 0;
  private rallyCooldown = 0;
  private repairCooldown = 0;
  private bossKilledThisRun = false;
  private bossEntity: CfEnemy | null = null;
  private activePerks = new Set<PerkId>();
  private hudTimer = 0;
  private nextId = 1;

  private pads: BuildPad[] = [];
  private enemies: CfEnemy[] = [];
  private allies: CfAlly[] = [];
  private arrows: CfArrow[] = [];
  private coins: CfCoin[] = [];
  private particles: CfParticle[] = [];
  private waveBanners: Array<{ sprite: THREE.Sprite; life: number; maxLife: number }> = [];
  private readonly particleGeometry = new THREE.IcosahedronGeometry(0.12, 0);
  private readonly arrowGeometry = new THREE.BoxGeometry(0.11, 0.11, 0.95);
  private readonly coinGeometry = new THREE.CylinderGeometry(0.28, 0.28, 0.1, 10);
  private readonly flyerShadowGeometry = new THREE.CircleGeometry(0.82, 24);
  private readonly flyerShadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x101316,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  private readonly coinMaterial = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.5,
    metalness: 0.85,
    roughness: 0.2,
  });
  private readonly vfxMaterials = new Map<number, THREE.MeshBasicMaterial>();
  private readonly arrowMaterials = new Map<number, THREE.MeshBasicMaterial>();
  private groundRing: THREE.Mesh | null = null;

  private onHudUpdate: (hud: CrownfallHudSnapshot) => void;
  private onFloatingText: (evt: CrownfallFloatEvent) => void;
  private onRunEnd: (result: CrownfallRunResult) => void;
  private onPerkChoices?: (choices: PerkDef[]) => void;
  private onJoystickUpdate?: (joy: CrownfallJoystickState | null) => void;

  private boundResize: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundTouchStart: (e: TouchEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;
  private boundTouchEnd: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (hud: CrownfallHudSnapshot) => void;
      onFloatingText: (evt: CrownfallFloatEvent) => void;
      onRunEnd: (result: CrownfallRunResult) => void;
      onPerkChoices?: (choices: PerkDef[]) => void;
      onJoystickUpdate?: (joy: CrownfallJoystickState | null) => void;
    }
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onFloatingText = callbacks.onFloatingText;
    this.onRunEnd = callbacks.onRunEnd;
    this.onPerkChoices = callbacks.onPerkChoices;
    this.onJoystickUpdate = callbacks.onJoystickUpdate;

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 480);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x5cc4f5);
    this.scene.fog = new THREE.FogExp2(0x7cc8f0, 0.01);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.2, 140);

    // Keep the battlefield responsive on phones without flattening desktop visuals.
    const isLowPowerDevice =
      window.matchMedia('(max-width: 768px)').matches ||
      (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
    const pixelRatioCap = isLowPowerDevice ? 1.5 : 2.0;
    const shadowMapSize = isLowPowerDevice ? 1024 : 2048;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
    this.minPixelRatio = Math.min(1.0, this.maxPixelRatio);
    this.renderer.setPixelRatio(this.maxPixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    // Balance harness (opt-in, zero cost in play): step the simulation at a fixed timestep so
    // wave pacing and keep damage can be measured. In a browser the loop clamps dt to 50ms, so a
    // software-rendered capture runs the game many times slower than wall time and nothing can be
    // timed from it.
    if (typeof window !== 'undefined' && (window as unknown as { __CF_BALANCE__?: boolean }).__CF_BALANCE__) {
      const w = window as unknown as Record<string, unknown>;
      w.__cfStep = (dt: number, steps: number) => {
        for (let i = 0; i < steps; i++) this.stepCombat(dt, performance.now() / 1000);
      };
      w.__cfState = () => ({
        keepHp: this.keepHp,
        keepMaxHp: this.keepMaxHp,
        wave: this.wave,
        totalWaves: this.totalWaves,
        kills: this.kills,
        coins: this.battleCoins,
        enemies: this.enemies.filter((e) => !e.dying).length,
        leftToSpawn: this.waveEnemiesLeftToSpawn,
        runEnded: this.runEnded,
        towers: this.pads.filter((p) => p.kind !== 'wall' && p.level > 0).length,
        pads: this.pads.map((p) => ({ id: p.id, kind: p.kind, level: p.level, cost: p.level < p.maxLevel ? p.costs[p.level] : null })),
        allies: this.allies.length,
      });
      w.__cfStartStage = (stageNumber: number) => {
        if (!this.lastRunParams) return false;
        const target = CF_STAGES[Math.max(0, Math.min(CF_STAGES.length - 1, stageNumber - 1))];
        this.startRun({ ...(this.lastRunParams as object), stage: target } as Parameters<CrownfallEngine['startRun']>[0]);
        return true;
      };
      w.__cfBuild = (padId: string) => this.buildAtPad(padId);
      w.__cfStopLoop = () => {
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.rafId = 0;
        this.renderer.render = () => {};
      };
    }

    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.style.userSelect = 'none';
    container.style.touchAction = 'none';
    container.appendChild(el);

    const hemi = new THREE.HemisphereLight(0xe0f5ff, 0x3f6212, 1.1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff4d6, 2.25);
    sun.position.set(12, 24, 15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    sun.shadow.camera.left = -20;
    sun.shadow.camera.right = 20;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    this.scene.add(sun);

    this.buildLobbyBackdrop();
    this.scene.add(this.lobbyGroup);
    this.combatGroup.visible = false;
    this.scene.add(this.combatGroup);

    this.boundResize = this.handleResize.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundTouchStart = this.handleTouchStart.bind(this);
    this.boundTouchMove = this.handleTouchMove.bind(this);
    this.boundTouchEnd = this.handleTouchEnd.bind(this);
    this.boundKeyDown = (e) => this.keys.add(e.code);
    this.boundKeyUp = (e) => this.keys.delete(e.code);

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    el.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    el.addEventListener('touchstart', this.boundTouchStart, { passive: false });
    el.addEventListener('touchmove', this.boundTouchMove, { passive: false });
    el.addEventListener('touchend', this.boundTouchEnd);
    el.addEventListener('touchcancel', this.boundTouchEnd);

    this.unsubModels = crownfallModels.subscribe(() => {
      if (this.destroyed) return;
      if (this.mode === 'lobby' && this.currentHero && this.currentWeapon) {
        const visualReady = crownfallModels.isHeroVisualReady(this.currentHero.id, this.currentWeapon.id);
        if ((!this.lobbyHeroRig?.usesGlb || !this.lobbyHeroRig?.usesGlbWeapon) && visualReady) {
          this.showLobbyHero(this.currentHero, this.currentWeapon);
        }
      } else if (this.mode === 'combat') {
        if (
          this.kingRig &&
          (!this.kingRig.usesGlb || !this.kingRig.usesGlbWeapon) &&
          this.currentHero &&
          this.currentWeapon &&
          crownfallModels.isHeroVisualReady(this.currentHero.id, this.currentWeapon.id)
        ) {
          this.rebuildKingRig();
        }
        if (this.hqModelSlot && !this.hqUsesGlb && crownfallModels.buildings.castle) {
          this.populateHqModel();
        }
      }
    });

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public refreshLobbyHero(): void {
    if (!this.destroyed && this.mode === 'lobby' && this.currentHero && this.currentWeapon) {
      this.showLobbyHero(this.currentHero, this.currentWeapon);
    }
  }

  private buildLobbyBackdrop(): void {
    // Royal gold-trimmed cobblestone dais for the Medieval Heroes
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.85, 0.36, 28),
      new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.65, metalness: 0.2 })
    );
    pedestal.position.set(0, -0.18, 0);
    pedestal.receiveShadow = true;
    this.lobbyGroup.add(pedestal);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.56, 0.075, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xb45309, emissiveIntensity: 0.5, metalness: 0.85, roughness: 0.2 })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.set(0, 0.02, 0);
    this.lobbyGroup.add(goldRing);

    const grass = new THREE.Mesh(
      new THREE.CircleGeometry(22, 36),
      new THREE.MeshStandardMaterial({
        map: makeGrassTexture(0x3f7d3b, this.renderer.capabilities.getMaxAnisotropy()),
        roughness: 0.92,
      })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.36;
    this.lobbyGroup.add(grass);

    // Royal medieval castle silhouette behind the pedestal
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.72 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.48 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0x92400e, emissiveIntensity: 0.25 });

    const wall = new THREE.Mesh(new THREE.BoxGeometry(14, 2.3, 1.2), stoneMat);
    wall.position.set(0, 0.8, -8.5);
    this.lobbyGroup.add(wall);

    for (let x = -5.5; x <= 5.5; x += 1.35) {
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 1.25), stoneMat);
      merlon.position.set(x, 2.2, -8.5);
      this.lobbyGroup.add(merlon);
    }

    [-3.1, 3.1].forEach((tx) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 4.4, 10), stoneMat);
      tower.position.set(tx, 1.85, -8.2);
      this.lobbyGroup.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.38, 1.9, 10), roofMat);
      roof.position.set(tx, 4.9, -8.2);
      this.lobbyGroup.add(roof);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.7), bannerMat);
      banner.position.set(tx, 2.4, -7.02);
      this.lobbyGroup.add(banner);
    });

    // Warm golden sunset clouds
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.82 });
    [[-4.2, 6.2, -14], [3.8, 6.8, -16], [0.4, 7.6, -18]].forEach(([cx, cy, cz]) => {
      const cloud = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.95 - i * 0.14, 10, 8), cloudMat);
        puff.scale.set(1.5, 0.72, 0.8);
        puff.position.set((i - 1) * 0.95, i === 1 ? 0.2 : 0, 0);
        cloud.add(puff);
      }
      cloud.position.set(cx, cy, cz);
      this.lobbyGroup.add(cloud);
    });
  }

  public showLobbyHero(hero: CfHeroDef, weapon: CfWeaponDef): void {
    this.currentHero = hero;
    this.currentWeapon = weapon;
    this.mode = 'lobby';
    this.paused = false;
    this.combatGroup.visible = false;
    this.lobbyGroup.visible = true;
    this.onJoystickUpdate?.(null);
    sound.setMusicMode('lobby');
    void crownfallModels.ensureHero(hero.id);
    if (hero.id !== 'arthur' && hero.id !== 'lyra') {
      void crownfallModels.ensureWeapon(crownfallModels.weaponKeyFor(weapon.id));
    }

    if (this.lobbyHeroRig) {
      this.disposeCombatTree(this.lobbyHeroRig.root);
      this.lobbyGroup.remove(this.lobbyHeroRig.root);
      this.lobbyHeroRig = null;
    }

    const rig = createMedievalHeroRig(hero, weapon);
    rig.root.position.set(0, 0.02, 0);
    rig.root.rotation.y = this.lobbyRotation;
    // Hide the procedural stand-in until the real KayKit hero and weapon GLBs are ready so nothing pops.
    if (!crownfallModels.isHeroVisualReady(hero.id, weapon.id)) {
      rig.root.visible = false;
    }
    this.lobbyGroup.add(rig.root);
    this.lobbyHeroRig = rig;

    // Distinct royal dusk-gold medieval sky (completely different from Last Stand's bright blue sky!)
    this.scene.background = new THREE.Color(0x2e1f47);
    this.scene.fog = new THREE.FogExp2(0x4c2b59, 0.014);
    this.camera.position.set(0, 1.62, 5.4);
    this.camera.lookAt(0, 0.55, 0);
  }

  public startRun(params: {
    stage: CfStageDef;
    mode: 'campaign' | 'endless';
    hardcore: boolean;
    hero: CfHeroDef;
    heroLevel: number;
    weapon: CfWeaponDef;
    weaponLevel: number;
    alreadyCleared?: boolean;
  }): void {
    this.lastRunParams = params as unknown as Record<string, unknown>;
    sound.unlock();
    this.clearCombat();
    this.mode = 'combat';
    this.paused = false;
    this.runEnded = false;
    this.lobbyGroup.visible = false;
    this.combatGroup.visible = true;

    this.currentStage = params.stage;
    // Each stage ships its own battlefield: lane count, lane curves and Keep position.
    this.mapLayout = getCfMapLayout(params.stage.stage);
    this.routes = this.mapLayout.routes;
    this.runMode = params.mode;
    this.hardcore = params.hardcore;
    this.alreadyCleared = Boolean(params.alreadyCleared);
    this.currentHero = params.hero;
    this.currentHeroLevel = params.heroLevel;
    this.currentWeapon = params.weapon;
    this.currentWeaponLevel = params.weaponLevel;

    const kingdom = getCfKingdomById(params.stage.chapterId);
    this.scene.background = new THREE.Color(kingdom.skyHex);
    this.scene.fog = new THREE.FogExp2(kingdom.skyHex, 0.008);

    // The keep grows with the stage. It used to be flat at ~330-350 while wave 1 grew from 15 to 43
    // enemies and enemy health multiplied 1.13 per stage, so stage 5 onward was lost inside wave 1
    // no matter how the coins were spent (measured, see the balance harness commits).
    const stageKeepBonus = (params.stage.stage - 1) * 45;
    const baseKeep = Math.round(
      (210 + getCfEffectiveHeroHp(params.hero, params.heroLevel) * 1.0 + stageKeepBonus) * (params.hardcore ? 0.65 : 1)
    );
    this.keepMaxHp = baseKeep;
    this.keepHp = baseKeep;
    this.battleCoins = params.stage.startingCoins;
    this.kills = 0;
    this.wave = 1;
    this.totalWaves = params.mode === 'endless' ? 99 : params.stage.waves;
    this.ultimateCharge = 0;
    this.ultimateActiveSec = 0;
    this.frostTimer = 0;
    this.towerOverdriveTimer = 0;
    this.rallyCooldown = 0;
    this.repairCooldown = 0;
    this.bossKilledThisRun = false;
    this.bossEntity = null;
    this.activePerks.clear();

    this.buildBattlefield(kingdom);
    this.spawnKing(params.hero, params.weapon);
    this.beginWave(1);
    sound.setMusicMode('combat');

    this.frameCombatCamera();
    this.emitHud();
  }

  private frameCombatCamera(): void {
    const viewW = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const viewH = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const isPortraitPhone = viewW <= 600 && viewH > viewW;
    if (!isPortraitPhone) {
      this.camera.fov = 46;
      this.camera.position.set(this.mapLayout.keep.x * 0.6, 13.6, 17.6);
      this.camera.lookAt(this.mapLayout.keep.x * 0.5, 0.85, -3.6);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Fit the complete build-pad field (plus Keep) on narrow portrait screens using
    // container dimensions and a moderate FOV so the kingdom stays crisp and readable.
    const xs = [...this.mapLayout.pads.map((pad) => pad.x), this.mapLayout.keep.x];
    const zs = [...this.mapLayout.pads.map((pad) => pad.z), this.mapLayout.keep.z];
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const centerX = (minX + maxX) * 0.5;
    const centerZ = (minZ + maxZ) * 0.5;
    const fov = 52;
    const halfRad = (fov * 0.5 * Math.PI) / 180;
    const horizontalSpan = maxX - minX + 2.2;
    const distForWidth = horizontalSpan / (2 * Math.tan(halfRad) * Math.max(this.camera.aspect, 0.35));
    const distance = Math.max(20.5, Math.min(30, distForWidth));
    const cameraHeight = Math.max(13.2, distance * 0.62);
    const cameraDepth = Math.sqrt(Math.max(1, distance * distance - cameraHeight * cameraHeight));

    this.camera.fov = fov;
    this.camera.position.set(centerX, cameraHeight, centerZ + cameraDepth);
    this.camera.lookAt(centerX, 0.65, centerZ);
    this.camera.updateProjectionMatrix();
  }

  private disposeCombatTree(root: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const sharedMaterials = new Set<THREE.Material>([
      ...this.vfxMaterials.values(),
      ...this.arrowMaterials.values(),
      this.coinMaterial,
      this.flyerShadowMaterial,
    ]);
    const visit = (node: THREE.Object3D): void => {
      if (node.userData?.skipDispose) return;
      const drawable = node as THREE.Object3D & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (drawable.geometry) {
        if (
          drawable.geometry !== this.particleGeometry &&
          drawable.geometry !== this.arrowGeometry &&
          drawable.geometry !== this.coinGeometry &&
          drawable.geometry !== this.flyerShadowGeometry
        ) {
          geometries.add(drawable.geometry);
        }
        const list = Array.isArray(drawable.material)
          ? drawable.material
          : drawable.material
            ? [drawable.material]
            : [];
        for (const material of list) {
          if (sharedMaterials.has(material)) continue;
          materials.add(material);
          for (const value of Object.values(material)) {
            if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
              textures.add(value as THREE.Texture);
            }
          }
        }
      }
      for (const child of node.children) {
        visit(child);
      }
    };
    visit(root);
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
  }

  private clearCombat(): void {
    this.disposeCombatTree(this.combatGroup);
    while (this.combatGroup.children.length > 0) {
      this.combatGroup.remove(this.combatGroup.children[0]);
    }
    this.pads = [];
    this.enemies = [];
    this.allies = [];
    this.arrows = [];
    this.coins = [];
    this.particles = [];
    this.kingRig = null;
    this.groundRing = null;
    this.hqGroup = null;
    this.hqModelSlot = null;
    this.hqUsesGlb = false;
    this.hqHpBarFill = null;
    this.hqHpBarGroup = null;
    this.hqShakeTimer = 0;
    this.hqUnderAttackSec = 0;
    this.standingPadLabel = null;
    this.standingPadProgress = 0;
    this.onJoystickUpdate?.(null);
  }

  private buildBattlefield(kingdom: ReturnType<typeof getCfKingdomById>): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Rich high-resolution textured meadow ground
    const groundTex = makeGrassTexture(kingdom.groundHex, maxAniso);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(this.mapLayout.groundWidth, this.mapLayout.groundDepth),
      new THREE.MeshStandardMaterial({ map: groundTex, color: 0xe8edcf, roughness: 0.96, metalness: 0.01 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.combatGroup.add(ground);

    // Smooth curved dirt shoulders + cobblestone roads following the real enemy routes
    const shoulderColor = new THREE.Color(kingdom.roadHex).multiplyScalar(0.62).getHex();
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: shoulderColor,
      roughness: 0.98,
    });
    const roadTex = makeCobbleTexture(kingdom.roadHex, maxAniso);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      // The cobble texture is a light warm beige, close in value to the grass and to pale
      // enemies. Darkening and cooling it turns the lanes into the dark band enemies read against.
      color: new THREE.Color(0x8b8f96),
      roughness: 0.82,
      metalness: 0.04,
    });

    for (const lane of this.mapLayout.lanes) {
      const pts = lane.route.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const curve = new THREE.CatmullRomCurve3(pts);

      // Soft wider earth/curb shoulder beneath the stone ribbon
      const shoulder = buildRoadRibbonMesh(curve, lane.width + 0.72, 32, 0.015, shoulderMat);
      this.combatGroup.add(shoulder);

      // Crisp rounded flagstone road ribbon
      const ribbon = buildRoadRibbonMesh(curve, lane.width, 32, 0.032, roadMat);
      this.combatGroup.add(ribbon);

      // Clean ground-level directional rune pips instead of tall floating sticks
      const pipMat = new THREE.MeshBasicMaterial({ color: lane.color, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      const pipGeo = new THREE.RingGeometry(0.18, 0.28, 12);
      for (const t of [0.16, 0.34, 0.52, 0.7]) {
        const pt = curve.getPointAt(t);
        const pip = new THREE.Mesh(pipGeo, pipMat);
        pip.rotation.x = -Math.PI / 2;
        pip.position.set(pt.x, 0.046, pt.z);
        this.combatGroup.add(pip);
      }
    }

    // Cobblestone courtyard plaza where the lanes converge in front of the Royal HQ
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(this.mapLayout.plazaRadius, this.mapLayout.plazaRadius + 0.4, 0.06, 28),
      roadMat
    );
    plaza.position.set(this.mapLayout.keep.x, 0.012, this.mapLayout.keep.z - 0.6);
    plaza.receiveShadow = true;
    this.combatGroup.add(plaza);

    // Subtle rolling low-poly hills framing the perimeter so the arena feels like a living valley
    const hillMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(kingdom.groundHex).multiplyScalar(0.78).getHex(),
      roughness: 0.96,
      flatShading: true,
    });
    const hillSpecs: ReadonlyArray<readonly [number, number, number, number, number]> = this.mapLayout.hills;
    for (const [hx, hz, sx, sy, sz] of hillSpecs) {
      const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), hillMat);
      hill.position.set(hx, sy * 0.12, hz);
      hill.scale.set(sx, sy, sz);
      hill.receiveShadow = true;
      this.combatGroup.add(hill);
    }

    // Stylized medieval pine trees along the borders with natural size & shade variation
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1e, roughness: 0.9 });
    const leafBase = new THREE.Color(kingdom.id === 2 ? 0xd97706 : kingdom.id === 3 ? 0x334155 : 0x166534);
    // Keep scenery outside the outermost lane of this stage's layout, so no map buries a road.
    const laneExtent = this.mapLayout.lanes.reduce((m, lane) => Math.max(m, Math.abs(lane.entryX) + lane.width / 2), 0);
    const dressingEdge = Math.max(laneExtent + 1.5, 8.6 + (this.mapLayout.laneCount - 3) * 1.4);
    for (let i = 0; i < this.mapLayout.treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tree = new THREE.Group();
      const s = 0.85 + ((i * 7) % 5) * 0.12;
      const leafMat = new THREE.MeshStandardMaterial({
        color: leafBase.clone().multiplyScalar(0.88 + (i % 4) * 0.08).getHex(),
        roughness: 0.82,
      });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.15, 7), trunkMat);
      trunk.position.y = 0.56;
      trunk.castShadow = true;
      tree.add(trunk);
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.0, 8), leafMat);
      cone1.position.y = 1.9;
      cone1.castShadow = true;
      tree.add(cone1);
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.74, 1.45, 8), leafMat);
      cone2.position.y = 2.9;
      cone2.castShadow = true;
      tree.add(cone2);
      tree.scale.setScalar(s);
      tree.position.set(side * (dressingEdge + 0.5 + (i % 3) * 1.35), 0, -19 + i * 1.9);
      this.combatGroup.add(tree);
    }

    // Environmental dressing: shared low-poly props keep the battlefield readable
    // while adding depth beyond the road/tree silhouettes.
    const rockMat = new THREE.MeshStandardMaterial({ color: kingdom.id === 3 ? 0x475569 : 0x78716c, roughness: 0.96 });
    const shrubMat = new THREE.MeshStandardMaterial({ color: kingdom.id === 2 ? 0x9a3412 : 0x3f7d3b, roughness: 1 });
    const stoneGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const shrubGeo = new THREE.IcosahedronGeometry(0.58, 1);
    const borderStonePositions: Array<[number, number, number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      borderStonePositions.push([
        Number((side * (dressingEdge - 0.9 + (row % 2) * 0.6)).toFixed(2)),
        Number((-17 + row * 6.4 + (i % 3) * 0.8).toFixed(2)),
        Number((0.32 + (i % 4) * 0.07).toFixed(2)),
        Number((0.7 + (i % 3) * 0.2).toFixed(2)),
      ]);
    }
    for (const [x, z, scale, yaw] of borderStonePositions) {
      const stone = new THREE.Mesh(stoneGeo, rockMat);
      stone.position.set(x, scale * 0.48, z);
      stone.scale.set(scale * 1.25, scale, scale * 0.82);
      stone.rotation.set(yaw * 0.18, yaw, yaw * 0.12);
      stone.castShadow = true;
      stone.receiveShadow = true;
      this.combatGroup.add(stone);
    }

    const shrubPositions: Array<[number, number, number]> = [];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      shrubPositions.push([
        Number((side * (dressingEdge - 1.9 + (row % 2) * 0.5)).toFixed(2)),
        Number((-14 + row * 6.2 + (i % 3) * 0.7).toFixed(2)),
        Number((0.65 + (i % 4) * 0.09).toFixed(2)),
      ]);
    }
    for (const [x, z, scale] of shrubPositions) {
      const shrub = new THREE.Mesh(shrubGeo, shrubMat);
      shrub.position.set(x, scale * 0.48, z);
      shrub.scale.set(scale * 1.25, scale * 0.8, scale);
      shrub.rotation.y = (x * z) % Math.PI;
      shrub.castShadow = true;
      this.combatGroup.add(shrub);
    }

    // Small kingdom pennants make the keep approach feel inhabited.
    const bannerPoleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.65, roughness: 0.35 });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: kingdom.id === 2 ? 0xf59e0b : kingdom.id === 3 ? 0x64748b : 0x2563eb,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    for (const offset of [-1, 1]) {
      const x = this.mapLayout.keep.x + offset * (dressingEdge - 0.4);
      const z = this.mapLayout.keep.z - 3.0;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 3.2, 6), bannerPoleMat);
      pole.position.set(x, 1.6, z);
      pole.castShadow = true;
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.25), bannerMat);
      flag.position.set(x + (offset < 0 ? 0.42 : -0.42), 2.55, z);
      flag.rotation.y = offset < 0 ? -0.12 : Math.PI + 0.12;
      this.combatGroup.add(pole, flag);
    }

    // 3D Royal HQ Building at the layout's Keep position (it moves between stages now)
    const hqGroup = new THREE.Group();
    hqGroup.position.set(this.mapLayout.keep.x, 0, this.mapLayout.keep.z);

    // Grand stone bastion plinth + glowing defense perimeter ring around HQ
    const hqPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.55, 3.9, 0.36, 12),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.72, metalness: 0.18 })
    );
    hqPlinth.position.y = 0.18;
    hqPlinth.receiveShadow = true;
    hqGroup.add(hqPlinth);

    const hqTrimRing = new THREE.Mesh(
      new THREE.RingGeometry(3.55, 3.85, 32),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    hqTrimRing.rotation.x = -Math.PI / 2;
    hqTrimRing.position.y = 0.06;
    hqGroup.add(hqTrimRing);

    const hqModelSlot = new THREE.Group();
    hqModelSlot.position.y = 0.34;
    hqGroup.add(hqModelSlot);

    // 3D World-Space HQ Health Bar floating above the HQ building
    const hqHpBarGroup = new THREE.Group();
    hqHpBarGroup.position.set(0, 5.45, 0);
    hqHpBarGroup.scale.setScalar(0.62);

    const hqBadgeCanvas = document.createElement('canvas');
    hqBadgeCanvas.width = 256;
    hqBadgeCanvas.height = 64;
    const hctx = hqBadgeCanvas.getContext('2d')!;
    hctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    hctx.fillRect(6, 6, 244, 52);
    hctx.strokeStyle = '#fbbf24';
    hctx.lineWidth = 4;
    hctx.strokeRect(8, 8, 240, 48);
    hctx.fillStyle = '#fde047';
    hctx.font = '900 30px sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.fillText('🏰 ROYAL HQ', 128, 33);
    const hqBadgeTex = new THREE.CanvasTexture(hqBadgeCanvas);
    const hqBadgeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.65),
      new THREE.MeshBasicMaterial({ map: hqBadgeTex, transparent: true })
    );
    hqBadgeMesh.position.y = 0.48;
    hqHpBarGroup.add(hqBadgeMesh);

    const hqBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9, 0.3),
      new THREE.MeshBasicMaterial({ color: 0x0f172a })
    );
    hqHpBarGroup.add(hqBarBg);

    const hqBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(2.76, 0.21),
      new THREE.MeshBasicMaterial({ color: 0x22c55e })
    );
    hqBarFill.position.z = 0.02;
    hqHpBarGroup.add(hqBarFill);

    hqGroup.add(hqHpBarGroup);
    this.combatGroup.add(hqGroup);

    this.hqGroup = hqGroup;
    this.hqModelSlot = hqModelSlot;
    this.hqHpBarGroup = hqHpBarGroup;
    this.hqHpBarFill = hqBarFill;
    this.populateHqModel();
    this.updateHqHpVisual();

    // Build pads come from the stage layout: two per lane plus the keep-side utility pads.
    // The stage's roster decides which tower each ranged pad builds; the player never picks.
    const roster = this.currentStage?.towerRoster?.length ? this.currentStage.towerRoster : (['tower'] as CfRangedTowerKind[]);
    let rangedPadIndex = 0;
    for (const cfg of this.mapLayout.pads) {
      if (isRangedTowerKind(cfg.kind)) {
        const kind = roster[rangedPadIndex % roster.length];
        rangedPadIndex += 1;
        this.createBuildPad({ ...cfg, kind });
      } else {
        this.createBuildPad({ ...cfg });
      }
    }
  }

  private populateHqModel(): void {
    if (!this.hqModelSlot) return;
    this.disposeCombatTree(this.hqModelSlot);
    while (this.hqModelSlot.children.length > 0) {
      this.hqModelSlot.remove(this.hqModelSlot.children[0]);
    }

    const castle = crownfallModels.cloneBuilding('castle', 4.9);
    if (castle) {
      castle.rotation.y = Math.PI;
      this.hqModelSlot.add(castle);
      this.hqUsesGlb = true;
      return;
    }

    // Procedural fallback HQ while building_castle_blue.gltf loads
    this.hqUsesGlb = false;
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.6, 3.2), stoneMat);
    base.position.y = 1.3;
    base.castShadow = true;
    this.hqModelSlot.add(base);
    [-2.5, 0, 2.5].forEach((tx, idx) => {
      const h = idx === 1 ? 3.8 : 3.2;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, h, 8), stoneMat);
      t.position.set(tx, h / 2, 0);
      t.castShadow = true;
      this.hqModelSlot!.add(t);
      const r = new THREE.Mesh(new THREE.ConeGeometry(1.02, 1.3, 8), roofMat);
      r.position.set(tx, h + 0.65, 0);
      this.hqModelSlot!.add(r);
    });
  }

  private updateHqHpVisual(): void {
    if (!this.hqHpBarFill) return;
    const ratio = Math.max(0.005, Math.min(1, this.keepHp / Math.max(1, this.keepMaxHp)));
    this.hqHpBarFill.scale.x = ratio;
    this.hqHpBarFill.position.x = -(1 - ratio) * 1.63;
    const mat = this.hqHpBarFill.material as THREE.MeshBasicMaterial;
    mat.color.setHex(ratio > 0.6 ? 0x22c55e : ratio > 0.3 ? 0xf59e0b : 0xef4444);
  }

  private getPadVisuals(kind: PadKind): { icon: string; title: string; color: string } {
    if (kind === 'tower') return { icon: '🏹', title: 'ARCHER', color: '#38bdf8' };
    if (kind === 'ballista') return { icon: '🎯', title: 'BALLISTA', color: '#f97316' };
    if (kind === 'mage') return { icon: '🔮', title: 'MAGE', color: '#c084fc' };
    if (kind === 'cannon') return { icon: '💣', title: 'CANNON', color: '#f87171' };
    if (kind === 'frost') return { icon: '❄️', title: 'FROST', color: '#67e8f9' };
    if (kind === 'watch') return { icon: '⚡', title: 'WATCH', color: '#fde047' };
    if (kind === 'barracks') return { icon: '⚔️', title: 'KNIGHTS', color: '#f59e0b' };
    if (kind === 'wall') return { icon: '🧱', title: 'WALL', color: '#a855f7' };
    return { icon: '💰', title: 'GOLD MILL', color: '#34d399' };
  }

  private createBuildPad(cfg: { id: string; slotEn: string; slotAr: string; kind: PadKind; x: number; z: number; costs: number[] }): void {
    const group = new THREE.Group();
    group.position.set(cfg.x, 0.04, cfg.z);

    const displayKind = cfg.kind;
    const vis = this.getPadVisuals(displayKind);
    const labelTex = makePadLabelTexture(vis.icon, vis.title, `🪙 ${cfg.costs[0]}`, vis.color);
    const labelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.75),
      new THREE.MeshBasicMaterial({ map: labelTex, transparent: true })
    );
    labelMesh.rotation.x = -Math.PI / 2;
    // Nudge the label toward the middle of the field. The outer pads sit where the perspective
    // spreads fastest, so their labels used to run off the screen edge mid-word.
    labelMesh.position.x = cfg.x < -4.4 ? 0.95 : cfg.x < -3 ? 0.6 : cfg.x > 4.4 ? -0.95 : cfg.x > 3 ? -0.6 : 0;
    group.add(labelMesh);

    // Affordability pulse ring around the coin square
    const glowRing = new THREE.Mesh(
      new THREE.RingGeometry(1.38, 1.62, 28),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = 0.02;
    group.add(glowRing);

    // Stand-to-build fill ring that grows cleanly while the King stands on this pad
    const progressRing = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 1.55, 32),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    );
    progressRing.rotation.x = -Math.PI / 2;
    progressRing.position.y = 0.035;
    progressRing.visible = false;
    progressRing.scale.setScalar(0.05);
    group.add(progressRing);

    const structureGroup = new THREE.Group();
    group.add(structureGroup);
    this.combatGroup.add(group);

    this.pads.push({
      id: cfg.id,
      slotEn: cfg.slotEn,
      slotAr: cfg.slotAr,
      kind: cfg.kind,
      x: cfg.x,
      z: cfg.z,
      level: 0,
      maxLevel: cfg.costs.length,
      costs: cfg.costs,
      group,
      labelMesh,
      structureGroup,
      glowRing,
      progressRing,
      standProgress: 0,
      standCooldown: 0,
      fireCd: 0.2,
      spawnCd: 1.0,
      millCd: 4.5,
      wallHp: 0,
      wallMaxHp: 0,
      targetMode: 'first',
      upgradePath: 'power',
    });
  }

  private getBuildingModelKeyForPad(kind: PadKind): CfBuildingModelKey {
    if (kind === 'barracks') return 'barracks';
    if (kind === 'mill') return 'windmill';
    if (kind === 'wall') return 'wall';
    if (kind === 'ballista' || kind === 'cannon') return 'tower_catapult';
    if (kind === 'mage' || kind === 'frost') return 'tower_b';
    return 'tower_a';
  }

  private refreshPadVisuals(pad: BuildPad): void {
    const displayKind = pad.kind;
    const vis = this.getPadVisuals(displayKind);
    const nextCost = pad.level < pad.maxLevel ? `🪙 ${pad.costs[pad.level]}` : 'MAX ★';
    const nextTitle = pad.level === 0 ? vis.title : `${vis.title} Lv.${pad.level}`;
    const mat = pad.labelMesh.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.map = makePadLabelTexture(vis.icon, nextTitle, nextCost, pad.level >= pad.maxLevel ? '#34d399' : vis.color);
    mat.needsUpdate = true;

    this.disposeCombatTree(pad.structureGroup);
    while (pad.structureGroup.children.length > 0) {
      pad.structureGroup.remove(pad.structureGroup.children[0]);
    }
    if (pad.level === 0) return;

    // Use real 3D CC0 KayKit Medieval buildings when loaded!
    const modelKey = this.getBuildingModelKeyForPad(pad.kind);
    const targetH =
      pad.kind === 'wall'
        ? 1.55 + pad.level * 0.28
        : pad.kind === 'barracks'
          ? 2.25 + pad.level * 0.35
          : pad.kind === 'mill'
            ? 2.6 + pad.level * 0.35
            : 2.75 + pad.level * 0.55;
    const glbBuilding = crownfallModels.cloneBuilding(modelKey, targetH);
    if (glbBuilding) {
      if (pad.kind === 'wall') {
        glbBuilding.scale.x *= 1.65;
      }
      pad.structureGroup.add(glbBuilding);

      // Distinct elemental / level crest on top of the 3D building so tower roles read instantly
      if (pad.level >= 2) {
        const tierRing = new THREE.Mesh(
          new THREE.TorusGeometry(1.12, 0.07, 8, 24),
          new THREE.MeshStandardMaterial({
            color: pad.level >= 3 ? 0xfbbf24 : 0x38bdf8,
            emissive: pad.level >= 3 ? 0xd97706 : 0x0284c7,
            emissiveIntensity: 0.65,
            metalness: 0.8,
          })
        );
        tierRing.rotation.x = Math.PI / 2;
        tierRing.position.y = 0.14;
        pad.structureGroup.add(tierRing);
      }
      if (pad.kind === 'mage') {
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.38, 12, 12),
          new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 1.3 })
        );
        orb.position.y = targetH + 0.45;
        pad.structureGroup.add(orb);
      } else if (pad.kind === 'frost') {
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.42, 0),
          new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x0891b2, emissiveIntensity: 1.1 })
        );
        crystal.position.y = targetH + 0.45;
        pad.structureGroup.add(crystal);
      } else if (pad.kind === 'watch') {
        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.36, 0),
          new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xca8a04, emissiveIntensity: 1.25 })
        );
        beacon.position.y = targetH + 0.45;
        pad.structureGroup.add(beacon);
      } else if (pad.kind === 'cannon') {
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.34, 1.35, 10),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 })
        );
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, targetH + 0.1, -0.35);
        pad.structureGroup.add(barrel);
      }
      return;
    }

    // Procedural fallback if building GLTF hasn't finished streaming
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: pad.level >= 3 ? 0xfbbf24 : pad.level === 2 ? 0x38bdf8 : 0x2563eb,
      emissive: pad.level >= 3 ? 0xd97706 : 0x000000,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });

    if (isRangedTowerKind(pad.kind)) {
      const h = 2.0 + pad.level * 0.65;
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, h, 1.35), stoneMat);
      body.position.y = h / 2;
      body.castShadow = true;
      pad.structureGroup.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.1, 4), accentMat);
      roof.position.y = h + 0.65;
      roof.rotation.y = Math.PI / 4;
      pad.structureGroup.add(roof);
    } else if (pad.kind === 'barracks') {
      const hall = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3 + pad.level * 0.25, 1.5), woodMat);
      hall.position.y = (1.3 + pad.level * 0.25) / 2;
      pad.structureGroup.add(hall);
    } else if (pad.kind === 'wall') {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.15 + pad.level * 0.32, 0.75), stoneMat);
      wMesh.position.y = (1.15 + pad.level * 0.32) / 2;
      pad.structureGroup.add(wMesh);
    } else if (pad.kind === 'mill') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 1.8 + pad.level * 0.25, 8), stoneMat);
      base.position.y = (1.8 + pad.level * 0.25) / 2;
      pad.structureGroup.add(base);
    }
  }

  private rebuildKingRig(): void {
    if (!this.currentHero || !this.currentWeapon) return;
    if (this.kingRig) {
      this.disposeCombatTree(this.kingRig.root);
      this.combatGroup.remove(this.kingRig.root);
    }
    const rig = createMedievalHeroRig(this.currentHero, this.currentWeapon);
    rig.root.position.set(this.kingX, 0, this.kingZ);
    rig.root.rotation.y = this.kingFacing;
    this.combatGroup.add(rig.root);
    this.kingRig = rig;
  }

  private spawnKing(hero: CfHeroDef, weapon: CfWeaponDef): void {
    const rig = createMedievalHeroRig(hero, weapon);
    this.kingX = this.mapLayout.keep.x;
    this.kingZ = this.mapLayout.keep.z - 4.8;
    this.kingFacing = Math.PI;
    rig.root.position.set(this.kingX, 0, this.kingZ);
    rig.root.rotation.y = this.kingFacing;
    this.combatGroup.add(rig.root);
    this.kingRig = rig;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.78, 1.0, 24),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.82, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(this.kingX, 0.05, this.kingZ);
    this.combatGroup.add(ring);
    this.groundRing = ring;
  }

  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    const stage = this.currentStage!;
    this.waveEnemiesLeftToSpawn = 8 + stage.stage * 2 + waveNum * 5;
    this.spawnTimer = 0.6;
    this.showWaveBanner(`WAVE ${waveNum}`, `${waveNum} / ${this.totalWaves} • HOLD THE KEEP`);
    sound.haptic([18, 40, 18]);
    this.emitFloating(new THREE.Vector3(0, 3.2, -6), `⚔️ WAVE ${waveNum}`, '#fbbf24', true);

    const isFinalWave = this.runMode === 'campaign' && waveNum === this.totalWaves && stage.hasBoss;
    const isEndlessBoss = this.runMode === 'endless' && waveNum % 3 === 0;
    if (isFinalWave || isEndlessBoss) {
      const bossLane = this.mapLayout.lanes[Math.floor(this.mapLayout.laneCount / 2)] || this.mapLayout.lanes[0];
      this.spawnEnemy('boss', bossLane.entryX, -21);
      const kingdom = getCfKingdomById(stage.chapterId);
      this.emitFloating(new THREE.Vector3(bossLane.entryX, 4.0, -14), `👑 ${kingdom.bossNameEn}`, '#ef4444', true);
      sound.setMusicMode('boss');
      sound.haptic([45, 30, 70]);
    }
  }

  private spawnEnemy(kind: EnemyKind, x: number, z: number): void {
    const stage = this.currentStage!;
    const tuning = getWaveTuning(stage.stage, this.wave, this.hardcore);
    const scale = tuning.hpMultiplier;

    const rig = createMedievalEnemyRig(kind);
    const air = isAirEnemy(kind);
    const hoverY = air ? 2.15 : 0;
    rig.root.position.set(x, hoverY, z);
    let groundShadow: THREE.Mesh | null = null;
    if (air) {
      groundShadow = new THREE.Mesh(this.flyerShadowGeometry, this.flyerShadowMaterial);
      groundShadow.rotation.x = -Math.PI / 2;
      groundShadow.position.set(0, 0.04 - hoverY, 0);
      groundShadow.renderOrder = 1;
      rig.root.add(groundShadow);
    }
    this.combatGroup.add(rig.root);

    const baseHp = kind === 'boss' ? 980 : kind === 'tank' ? 360 : kind === 'ram' ? 260 : kind === 'shield' ? 135 : kind === 'healer' ? 115 : kind === 'assassin' ? 85 : kind === 'flyer' ? 70 : kind === 'runner' ? 40 : 60;
    const hp = Math.round(baseHp * scale);
    const laneIndex = getRouteLaneIndex(this.routes, x);
    const routeIndex = z > -18 ? getNearestForwardWaypointIndex(this.routes, laneIndex, x, z) : 0;
    const enemy: CfEnemy = {
      id: this.nextId++,
      kind,
      laneIndex,
      routeIndex,
      rig,
      air,
      hoverY,
      groundShadow,
      telegraphTimer: 0,
      hp,
      maxHp: hp,
      speed: (kind === 'boss' ? 1.6 : kind === 'tank' ? 1.42 : kind === 'ram' ? 1.85 : kind === 'shield' ? 2.15 : kind === 'assassin' ? 3.7 : kind === 'flyer' ? 3.1 : kind === 'runner' ? 4.35 : kind === 'healer' ? 2.05 : 2.9) * tuning.speedMultiplier * stage.enemySpeedScale,
      dmg: Math.round((kind === 'boss' ? 33 : kind === 'tank' ? 23 : kind === 'ram' ? 25 : kind === 'assassin' ? 15 : kind === 'flyer' ? 12 : kind === 'runner' ? 7 : kind === 'healer' ? 6 : 10) * tuning.damageMultiplier),
      rewardCoins: kind === 'boss' ? 28 : kind === 'tank' ? 10 : kind === 'ram' ? 8 : kind === 'healer' ? 7 : kind === 'assassin' ? 6 : kind === 'flyer' ? 6 : kind === 'shield' ? 4 : kind === 'runner' ? 2 : 3,
      attackCd: 0,
      hitFlash: 0,
      dying: false,
      deathTimer: 0,
      slowTimer: 0,
      healCd: 1.2,
      phase: Math.random() * Math.PI * 2,
    };
    this.enemies.push(enemy);
    if (kind === 'boss') this.bossEntity = enemy;
  }

  private spawnAllyKnight(x: number, z: number, bonusLevel = 1): void {
    const rig = createMedievalAllyRig();
    rig.root.position.set(x, 0, z);
    this.combatGroup.add(rig.root);
    const hp = 75 + bonusLevel * 38;
    this.allies.push({
      rig,
      hp,
      maxHp: hp,
      dmg: 14 + bonusLevel * 9,
      speed: 5.2,
      attackCd: 0,
      homeX: x,
      homeZ: Math.min(z - 2.4, 2.5),
      phase: Math.random() * Math.PI * 2,
    });
  }

  private getTowerStats(
    kind: PadKind,
    level: number,
    stage: number,
    upgradePath: CfTowerUpgradePath
  ): { range: number; cooldown: number; damage: number; pierce: number; color: number } {
    const lv = Math.max(1, level);
    const stageNum = Math.max(1, stage);
    const profiles: Record<string, { range: number; cooldown: number; damage: number; stageBonus: number; pierce: number; color: number }> = {
      tower: { range: 13.8, cooldown: 0.92 - lv * 0.11, damage: 15 + lv * 9, stageBonus: 2.2, pierce: 1, color: 0x38bdf8 },
      ballista: { range: 19.5, cooldown: 2.1 - lv * 0.17, damage: 52 + lv * 21, stageBonus: 5.0, pierce: 3, color: 0xf97316 },
      mage: { range: 15.0, cooldown: 1.58 - lv * 0.12, damage: 23 + lv * 11, stageBonus: 2.9, pierce: 1, color: 0xc084fc },
      cannon: { range: 12.5, cooldown: 2.25 - lv * 0.17, damage: 47 + lv * 17, stageBonus: 4.2, pierce: 1, color: 0xf87171 },
      frost: { range: 13.0, cooldown: 1.28 - lv * 0.1, damage: 11 + lv * 6, stageBonus: 1.6, pierce: 1, color: 0x67e8f9 },
      watch: { range: 11.5, cooldown: 0.44 - lv * 0.035, damage: 7 + lv * 3.5, stageBonus: 1.1, pierce: 1, color: 0xfde047 },
    };
    const p = { ...(profiles[kind] || profiles.tower) };
    // Tower damage used to grow only linearly with the stage (+2.2 per stage for an archer) while
    // enemy health compounds at 1.13 per stage, so by stage 15 a tower hit landed for about a
    // fortieth of what it did on stage 1 relative to enemy health. Compounding here keeps the
    // kill rate roughly constant and leaves the rising difficulty to wave size and composition.
    let damage = (p.damage + stageNum * p.stageBonus) * Math.pow(1.09, stageNum - 1);
    if (upgradePath === 'power') {
      damage *= 1.32;
      p.cooldown *= 1.12;
    } else if (upgradePath === 'range') {
      p.range *= 1.28;
      damage *= 0.94;
    } else if (upgradePath === 'rapid') {
      p.cooldown *= 0.72;
      damage *= 0.84;
    }
    return {
      range: p.range,
      cooldown: Math.max(0.22, p.cooldown),
      damage: Math.round(damage),
      pierce: p.pierce,
      color: p.color,
    };
  }

  private fireArrow(
    originX: number,
    originZ: number,
    targetX: number,
    targetZ: number,
    dmg: number,
    crit: boolean,
    pierce: number,
    isFire: boolean,
    spreadOffset = 0,
    effect: {
      slowDuration?: number;
      splashRadius?: number;
      color?: number;
      towerKind?: CfRangedTowerKind;
      hitsAir?: boolean;
      targetY?: number;
    } = {}
  ): void {
    const angle = Math.atan2(targetX - originX, targetZ - originZ) + spreadOffset;
    const speed = 26;
    const originY = 1.35;
    const aimY = effect.targetY ?? originY;
    const horizDist = Math.max(0.5, Math.hypot(targetX - originX, targetZ - originZ));
    const vy = ((aimY - originY) / horizDist) * speed;
    const arrowColor = effect.color ?? (isFire ? 0xf97316 : crit ? 0xfef08a : 0x38bdf8);
    let arrowMaterial = this.arrowMaterials.get(arrowColor);
    if (!arrowMaterial) {
      arrowMaterial = new THREE.MeshBasicMaterial({ color: arrowColor });
      this.arrowMaterials.set(arrowColor, arrowMaterial);
    }
    const mesh = new THREE.Mesh(this.arrowGeometry, arrowMaterial);
    mesh.position.set(originX, originY, originZ);
    mesh.rotation.y = angle;
    this.combatGroup.add(mesh);

    this.arrows.push({
      mesh,
      vx: Math.sin(angle) * speed,
      vy,
      vz: Math.cos(angle) * speed,
      dmg,
      crit,
      pierce,
      hitIds: new Set(),
      life: 1.2,
      slowDuration: effect?.slowDuration || 0,
      splashRadius: effect?.splashRadius || 0,
      trailTimer: 0,
      towerKind: effect?.towerKind ?? null,
      hitsAir: effect?.hitsAir ?? true,
    });
  }

  private spawnCoins(x: number, z: number, totalValue: number): void {
    const mult = this.activePerks.has('ricochet') ? 1.45 : 1.0;
    const adjusted = Math.max(1, Math.round(totalValue * mult));
    const count = Math.min(5, Math.max(1, Math.ceil(adjusted / 6)));
    const each = Math.max(1, Math.round(adjusted / count));
    const outOfReach = z < -10.5;
    const spawnX = THREE.MathUtils.clamp(x, -7.2, 7.2);
    const spawnZ = THREE.MathUtils.clamp(z, -10.2, 8.6);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.coinGeometry, this.coinMaterial);
      m.rotation.x = Math.PI / 2;
      m.position.set(spawnX, 0.65, spawnZ);
      this.combatGroup.add(m);
      this.coins.push({
        mesh: m,
        value: each,
        vx: (Math.random() - 0.5) * 3.8,
        vy: 3.4 + Math.random() * 2.2,
        vz: outOfReach ? 4.5 + Math.random() * 2.0 : (Math.random() - 0.5) * 3.8,
        life: 11.0,
        magnet: outOfReach,
      });
    }
  }

  private getVfxMaterial(color: number): THREE.MeshBasicMaterial {
    let material = this.vfxMaterials.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
      this.vfxMaterials.set(color, material);
    }
    return material;
  }

  private spawnBurst(x: number, y: number, z: number, color: number, count = 6): void {
    const mat = this.getVfxMaterial(color);
    const available = Math.max(0, 120 - this.particles.length);
    const particleCount = Math.min(count, available);
    for (let i = 0; i < particleCount; i++) {
      const m = new THREE.Mesh(this.particleGeometry, mat);
      m.position.set(x, y, z);
      this.combatGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 6,
        vy: 2 + Math.random() * 4,
        vz: (Math.random() - 0.5) * 6,
        life: 0.45,
        maxLife: 0.45,
      });
    }
  }

  public buildAtPad(padId: string): boolean {
    if (this.mode !== 'combat' || this.paused || this.runEnded) return false;
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || pad.level >= pad.maxLevel) return false;
    const cost = pad.costs[pad.level];
    if (this.battleCoins < cost) return false;
    this.battleCoins -= cost;
    pad.level += 1;
    if (pad.kind === 'wall') {
      pad.wallMaxHp = 160 * pad.level;
      pad.wallHp = pad.wallMaxHp;
    }
    if (pad.kind === 'barracks') this.spawnAllyKnight(pad.x * 0.6, pad.z - 1.5, pad.level);
    this.refreshPadVisuals(pad);
    this.spawnBurst(pad.x, 1.2, pad.z, 0xfbbf24, 12);
    this.emitFloating(new THREE.Vector3(pad.x, 2.5, pad.z), `${this.getPadVisuals(pad.kind).icon} Lv.${pad.level}!`, '#34d399', true);
    sound.playGateBuff(true);
    sound.haptic([20, 20, 25]);
    this.emitHud();
    return true;
  }

  public triggerRally(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded || this.rallyCooldown > 0) return;
    this.rallyCooldown = 22;
    this.towerOverdriveTimer = Math.max(this.towerOverdriveTimer, 5.5);
    this.spawnAllyKnight(this.kingX - 1.1, this.kingZ + 0.8, 2);
    this.spawnAllyKnight(this.kingX + 1.1, this.kingZ + 0.8, 2);
    this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '⚔️ ROYAL RALLY!', '#fbbf24', true);
    sound.playGateBuff(true);
    sound.haptic([25, 20, 45]);
    this.emitHud();
  }

  public triggerRepair(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded || this.repairCooldown > 0) return;
    this.repairCooldown = 30;
    const heal = Math.round(this.keepMaxHp * 0.18);
    this.keepHp = Math.min(this.keepMaxHp, this.keepHp + heal);
    this.updateHqHpVisual();
    for (const p of this.pads) {
      if (p.kind === 'wall' && p.level > 0) p.wallHp = Math.min(p.wallMaxHp, p.wallHp + Math.round(p.wallMaxHp * 0.35));
    }
    this.emitFloating(new THREE.Vector3(0, 3.6, 9.6), `🛠️ +${heal} HQ HP`, '#34d399', true);
    sound.playGateBuff(true);
    sound.haptic([20, 20, 30]);
    this.emitHud();
  }

  public setTowerUpgradePath(padId: string, path: CfTowerUpgradePath): void {
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || pad.level === 0 || !isRangedTowerKind(pad.kind)) return;
    pad.upgradePath = path;
    this.emitHud();
  }

  public setTowerTargetMode(padId: string, mode: CfTowerTargetMode): void {
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || pad.level === 0 || !isRangedTowerKind(pad.kind)) return;
    pad.targetMode = mode;
    this.emitHud();
  }

  public triggerUltimate(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded || this.ultimateCharge < 100 || !this.currentHero) return;
    this.ultimateCharge = 0;
    this.ultimateActiveSec = 6.0;
    sound.unlock();
    sound.playUltimate();
    sound.haptic([35, 25, 55]);

    const h = this.currentHero;
    const baseDmg = getCfEffectiveWeaponDmg(this.currentWeapon!, this.currentWeaponLevel) * 4.4;

    if (h.id === 'arthur') {
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '🏹 GOLDEN ARROW STORM!', '#fbbf24', true);
      for (const e of this.enemies) {
        if (!e.dying) this.damageEnemy(e, baseDmg, true);
      }
      this.spawnBurst(0, 1.5, -6, 0xfbbf24, 16);
    } else if (h.id === 'lyra') {
      this.frostTimer = 6.0;
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '❄️ FROSTBITE VOLLEY!', '#38bdf8', true);
    } else if (h.id === 'magnus') {
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '⚔️ ROYAL VANGUARD!', '#ef4444', true);
      for (let i = 0; i < 4; i++) {
        this.spawnAllyKnight(-3 + i * 2, 4.0, 2);
      }
      const heal = Math.round(this.keepMaxHp * 0.3);
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + heal);
      this.updateHqHpVisual();
    } else {
      this.towerOverdriveTimer = 7.0;
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '✨ SOLAR NOVA!', '#34d399', true);
      for (const e of this.enemies) {
        if (!e.dying) this.damageEnemy(e, baseDmg * 1.15, true);
      }
    }
    this.emitHud();
  }

  public selectPerk(id: PerkId): void {
    this.activePerks.add(id);
    sound.unlock();
    sound.playGateBuff(true);
    sound.haptic([18, 25, 22]);
    if (id === 'vampiric') {
      const heal = Math.round(this.keepMaxHp * 0.3);
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + heal);
      this.updateHqHpVisual();
      for (const p of this.pads) {
        if (p.kind === 'wall' && p.level > 0) p.wallHp = p.wallMaxHp;
      }
      this.emitFloating(new THREE.Vector3(0, 3.6, 9.6), `🏰 +${heal} HQ HP`, '#34d399', true);
    } else if (id === 'drone') {
      for (let i = 0; i < 3; i++) this.spawnAllyKnight(-2.2 + i * 2.2, 3.2, 2);
      this.emitFloating(new THREE.Vector3(this.kingX, 2.8, this.kingZ), '⚔️ +3 ROYAL KNIGHTS!', '#fbbf24', true);
    } else {
      this.emitFloating(new THREE.Vector3(this.kingX, 2.8, this.kingZ), '✨ PERK ACTIVE!', '#fbbf24', true);
    }
    this.paused = false;
    this.emitHud();
  }

  private offerPerks(): void {
    if (!this.onPerkChoices || this.runEnded) return;
    const pool = CF_PERKS.filter((pk) => !this.activePerks.has(pk.id));
    if (pool.length === 0) return;
    const picks = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
    this.paused = true;
    this.endDrag();
    this.onPerkChoices(picks);
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.endDrag();
  }

  private damageEnemy(e: CfEnemy, dmg: number, crit: boolean): void {
    if (e.dying) return;
    const fireBonus = this.activePerks.has('incendiary') ? 1.35 : 1.0;
    const finalDmg = Math.max(1, Math.round(dmg * fireBonus));
    e.hp -= finalDmg;
    e.hitFlash = 0.08;
    const ex = e.rig.root.position.x;
    const ez = e.rig.root.position.z;
    this.spawnBurst(ex, e.kind === 'boss' ? 1.8 : 1.0, ez, crit ? 0xfde047 : 0xf8fafc, crit ? 7 : 3);
    if (e.rig.hpBar) e.rig.hpBar.scale.x = Math.max(0.01, e.hp / e.maxHp);
    if (crit || e.kind === 'boss') {
      this.emitFloating(
        new THREE.Vector3(ex, e.kind === 'boss' ? 3.5 : 1.8, ez),
        crit ? `${finalDmg}!` : `${finalDmg}`,
        crit ? '#fde047' : '#ffffff',
        crit
      );
    }
    sound.playHit(crit);
    if (crit) sound.haptic(8);

    if (e.hp <= 0) {
      e.dying = true;
      e.deathTimer = 0.45;
      this.kills += 1;
      this.ultimateCharge = Math.min(100, this.ultimateCharge + (e.kind === 'boss' ? 40 : 5));
      this.spawnCoins(ex, ez, e.rewardCoins);
      this.spawnBurst(ex, 1.0, ez, e.kind === 'boss' ? 0xfbbf24 : 0xef4444, e.kind === 'boss' ? 14 : 5);
      if (e.kind === 'boss') {
        this.bossKilledThisRun = true;
        this.bossEntity = null;
        sound.playExplosion();
        sound.haptic([50, 30, 80]);
      }
    }
  }

  private finishRun(victory: boolean): void {
    if (this.runEnded) return;
    this.runEnded = true;
    this.endDrag();
    const stage = this.currentStage!;
    let starsEarned = 0;
    if (victory) {
      sound.playVictory();
      const pct = this.keepHp / this.keepMaxHp;
      starsEarned = pct >= 0.7 ? 3 : pct >= 0.35 ? 2 : 1;
    }
    const hcMult = this.hardcore ? 1.5 : 1;
    const replayMult = this.alreadyCleared ? 0.6 : 1;
    const towersBuilt = this.pads.filter((p) => p.level > 0).length;
    const baseGold =
      this.runMode === 'endless'
        ? Math.round(35 + this.kills * 1.6 + this.wave * 22)
        : victory
          ? Math.round((stage.rewardGold + starsEarned * 15) * replayMult)
          : Math.round(stage.rewardGold * 0.22 + this.kills * 0.8);
    const goldEarned = Math.round(baseGold * hcMult);
    const bpXpEarned = Math.round(
      (this.runMode === 'endless'
        ? Math.round(30 + this.kills * 1.4)
        : victory
          ? Math.round(stage.rewardBpXp * (this.alreadyCleared ? 0.75 : 1))
          : Math.round(stage.rewardBpXp * 0.28)) * hcMult
    );

    this.emitHud();
    sound.setMusicMode('lobby');
    this.onRunEnd({
      victory,
      stageNumber: this.runMode === 'endless' ? this.wave : stage.stage,
      mode: this.runMode,
      hardcore: this.hardcore,
      kills: this.kills,
      towersBuilt,
      starsEarned,
      goldEarned,
      bpXpEarned,
      waveReached: this.wave,
      bossKilled: this.bossKilledThisRun,
    });
  }

  /** Big centred wave card. A wave arriving was the loudest thing in the game and had no visual. */
  private showWaveBanner(title: string, sub: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 168;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = 'rgba(12, 18, 34, 0.86)';
    ctx.fillRect(0, 16, 512, 136);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 7;
    ctx.strokeRect(8, 24, 496, 120);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.font = '900 58px sans-serif';
    ctx.fillText(title, 256, 70);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '800 26px sans-serif';
    ctx.fillText(sub, 256, 118);
    const tex = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, opacity: 0 })
    );
    sprite.scale.set(6.4, 2.1, 1);
    sprite.position.set(0, 5.6, -1.5);
    this.combatGroup.add(sprite);
    this.waveBanners.push({ sprite, life: 1.9, maxLife: 1.9 });
  }

  private emitFloating(worldPos: THREE.Vector3, text: string, color: string, big = false): void {
    const projected = worldPos.clone().project(this.camera);
    if (projected.z > 1) return;
    const xPct = (projected.x * 0.5 + 0.5) * 100;
    const yPct = (-projected.y * 0.5 + 0.5) * 100;
    if (xPct < 5 || xPct > 95 || yPct < 5 || yPct > 92) return;
    this.onFloatingText({ id: this.nextId++, xPct, yPct, text, color, big });
  }

  private emitHud(): void {
    const affordableBuildsCount = this.pads.filter(
      (p) => p.level < p.maxLevel && this.battleCoins >= p.costs[p.level]
    ).length;
    this.onHudUpdate({
      keepHp: Math.max(0, Math.round(this.keepHp)),
      keepMaxHp: this.keepMaxHp,
      battleCoins: this.battleCoins,
      kills: this.kills,
      wave: this.wave,
      totalWaves: this.totalWaves,
      towersBuilt: this.pads.filter((p) => p.level > 0).length,
      alliesAlive: this.allies.length,
      ultimateCharge: Math.round(this.ultimateCharge),
      ultimateActiveSec: Number(this.ultimateActiveSec.toFixed(1)),
      bossName: this.bossEntity ? getCfKingdomById(this.currentStage!.chapterId).bossNameEn : null,
      bossHp: this.bossEntity ? Math.max(0, Math.round(this.bossEntity.hp)) : 0,
      bossMaxHp: this.bossEntity ? this.bossEntity.maxHp : 0,
      hardcore: this.hardcore,
      affordableBuildsCount,
      buildPads: this.pads.map((p) => ({
        id: p.id,
        slotEn: p.slotEn,
        slotAr: p.slotAr,
        kind: p.level === 0 && p.kind === 'tower' ? 'empty' : p.kind,
        level: p.level,
        maxLevel: p.maxLevel,
        nextCost: p.level < p.maxLevel ? p.costs[p.level] : null,
        wallHp: p.wallHp,
        wallMaxHp: p.wallMaxHp,
        targetMode: p.targetMode,
        upgradePath: p.upgradePath,
      })),
      rallyCooldown: Number(this.rallyCooldown.toFixed(1)),
      repairCooldown: Number(this.repairCooldown.toFixed(1)),
      hqUnderAttack: this.hqUnderAttackSec > 0,
      standingPadLabel: this.standingPadLabel,
      standingPadProgress: Number(this.standingPadProgress.toFixed(2)),
    });
  }

  private stepCombat(dt: number, nowSec: number): void {
    if (!this.currentHero || !this.currentWeapon || !this.kingRig) return;

    if (this.ultimateActiveSec > 0) this.ultimateActiveSec = Math.max(0, this.ultimateActiveSec - dt);
    if (this.frostTimer > 0) this.frostTimer = Math.max(0, this.frostTimer - dt);
    if (this.towerOverdriveTimer > 0) this.towerOverdriveTimer = Math.max(0, this.towerOverdriveTimer - dt);
    this.rallyCooldown = Math.max(0, this.rallyCooldown - dt);
    this.repairCooldown = Math.max(0, this.repairCooldown - dt);
    if (this.hqUnderAttackSec > 0) this.hqUnderAttackSec = Math.max(0, this.hqUnderAttackSec - dt);
    if (this.hqGroup) {
      if (this.hqShakeTimer > 0) {
        this.hqShakeTimer = Math.max(0, this.hqShakeTimer - dt);
        const shake = Math.sin(nowSec * 55) * 0.16 * (this.hqShakeTimer / 0.25);
        this.hqGroup.position.x = shake;
      } else {
        this.hqGroup.position.x = 0;
      }
      if (this.hqHpBarGroup) {
        this.hqHpBarGroup.lookAt(this.camera.position);
      }
    }

    // 1. King 360° Movement (silky virtual thumbstick OR WASD/Arrow keys)
    let mx = this.kingMoveDir.x;
    let mz = this.kingMoveDir.y;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) mx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) mx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) mz -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) mz += 1;
    const mag = Math.hypot(mx, mz);
    if (mag > 0.06) {
      const nx = mx / Math.max(1, mag);
      const nz = mz / Math.max(1, mag);
      const spd = this.currentHero.moveSpeed;
      const fieldHalfWidth = 7.8 + (this.mapLayout.laneCount - 3) * 0.9;
      this.kingX = THREE.MathUtils.clamp(this.kingX + nx * spd * dt, -fieldHalfWidth, fieldHalfWidth);
      this.kingZ = THREE.MathUtils.clamp(this.kingZ + nz * spd * dt, -11.5, this.mapLayout.keep.z - 1.2);
      this.kingFacing = Math.atan2(nx, nz);
    }
    this.kingRig.root.position.set(this.kingX, 0, this.kingZ);
    this.kingRig.root.rotation.y = this.kingFacing;
    animateMedievalHero(this.kingRig, nowSec, mag > 0.06, dt);
    if (this.groundRing) this.groundRing.position.set(this.kingX, 0.05, this.kingZ);

    // 2. King Auto-Bow Shooting
    this.kingFireCd -= dt;
    const speedBonus = this.activePerks.has('overclock') ? 1.3 : 1.0;
    if (this.kingFireCd <= 0) {
      let nearest: CfEnemy | null = null;
      let bestD2 = this.currentWeapon.range * this.currentWeapon.range;
      for (const e of this.enemies) {
        if (e.dying) continue;
        const d2 = (e.rig.root.position.x - this.kingX) ** 2 + (e.rig.root.position.z - this.kingZ) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          nearest = e;
        }
      }
      if (nearest) {
        this.kingFireCd = 1 / (this.currentWeapon.fireRate * speedBonus);
        this.kingRig.drawTimer = 0.22;
        const dmgBase =
          getCfEffectiveWeaponDmg(this.currentWeapon, this.currentWeaponLevel) *
          getCfEffectiveHeroDmgMult(this.currentHero, this.currentHeroLevel) *
          0.68;
        const critChance = this.frostTimer > 0 ? 1.0 : this.currentWeapon.critChance + this.currentHero.critBonus;
        const isCrit = Math.random() < critChance;
        const finalDmg = isCrit ? dmgBase * 1.75 : dmgBase;
        const arrowCount = this.currentWeapon.arrows + (this.activePerks.has('aegis') ? 1 : 0);
        for (let i = 0; i < arrowCount; i++) {
          const offset = arrowCount > 1 ? (i - (arrowCount - 1) / 2) * 0.18 : 0;
          this.fireArrow(
            this.kingX,
            this.kingZ,
            nearest.rig.root.position.x,
            nearest.rig.root.position.z,
            finalDmg,
            isCrit,
            this.currentWeapon.pierce,
            this.activePerks.has('incendiary'),
            offset,
            {
              targetY: nearest.air ? nearest.rig.root.position.y : undefined,
            }
          );
        }
        if (mag <= 0.06) {
          this.kingFacing = Math.atan2(nearest.rig.root.position.x - this.kingX, nearest.rig.root.position.z - this.kingZ);
        }
        sound.playShot('ar');
      }
    }

    // 3. Stand-on-pad Auto-Building + Tower Firing + Barracks Spawning + Gold Mill
    let activeStandingLabel: string | null = null;
    let activeStandingProgress = 0;

    for (const pad of this.pads) {
      if (pad.standCooldown > 0) pad.standCooldown = Math.max(0, pad.standCooldown - dt);
      const canAfford = pad.level < pad.maxLevel && this.battleCoins >= pad.costs[pad.level];
      const distToKing = Math.hypot(this.kingX - pad.x, this.kingZ - pad.z);
      const standingOnPad = distToKing <= 1.95;

      const glowMat = pad.glowRing.material as THREE.MeshBasicMaterial;
      if (canAfford) {
        const pulse = 0.45 + Math.sin(nowSec * 6.5) * 0.35;
        glowMat.opacity = standingOnPad ? 0.95 : pulse;
        glowMat.color.setHex(standingOnPad ? 0xfde047 : 0x34d399);
        pad.glowRing.scale.setScalar(1 + Math.sin(nowSec * 5) * 0.05);
      } else {
        glowMat.opacity = 0;
      }

      if (standingOnPad && canAfford && pad.standCooldown <= 0) {
        pad.standProgress = Math.min(1, pad.standProgress + dt / 0.55);
        pad.progressRing.visible = true;
        pad.progressRing.scale.setScalar(Math.max(0.08, pad.standProgress));
        const displayKind = pad.kind;
        const vis = this.getPadVisuals(displayKind);
        activeStandingLabel = `${vis.icon} ${vis.title} (${pad.costs[pad.level]}🪙)`;
        activeStandingProgress = pad.standProgress;

        if (pad.standProgress >= 1) {
          pad.standProgress = 0;
          pad.standCooldown = 0.65;
          pad.progressRing.visible = false;
          this.buildAtPad(pad.id);
        }
      } else {
        if (pad.standProgress > 0) {
          pad.standProgress = Math.max(0, pad.standProgress - dt * 3.5);
          pad.progressRing.visible = pad.standProgress > 0.02;
          pad.progressRing.scale.setScalar(Math.max(0.08, pad.standProgress));
        } else {
          pad.progressRing.visible = false;
        }
      }

      if (pad.level === 0) continue;

      if (isRangedTowerKind(pad.kind)) {
        pad.fireCd -= dt * (this.towerOverdriveTimer > 0 ? 2.0 : 1.0) * speedBonus;
        if (pad.fireCd <= 0) {
          const stats = this.getTowerStats(pad.kind, pad.level, this.currentStage?.stage || 1, pad.upgradePath);
          const maxR2 = stats.range * stats.range;
          let target: CfEnemy | null = null;
          let bestMetric = pad.targetMode === 'closest' ? Infinity : -1;
          for (const e of this.enemies) {
            if (e.dying) continue;
            if (e.air && !towerHitsAir(pad.kind)) continue;
            const d2 = (e.rig.root.position.x - pad.x) ** 2 + (e.rig.root.position.z - pad.z) ** 2;
            if (d2 >= maxR2) continue;
            if (pad.targetMode === 'strongest') {
              if (!target || e.hp > bestMetric) {
                bestMetric = e.hp;
                target = e;
              }
            } else if (pad.targetMode === 'closest') {
              if (!target || d2 < bestMetric) {
                bestMetric = d2;
                target = e;
              }
            } else {
              const progress = getRouteProgress(this.routes, e.laneIndex, e.routeIndex, e.rig.root.position.x, e.rig.root.position.z);
              if (!target || progress > bestMetric) {
                bestMetric = progress;
                target = e;
              }
            }
          }
          if (target) {
            pad.fireCd = stats.cooldown;
            this.fireArrow(
              pad.x,
              pad.z,
              target.rig.root.position.x,
              target.rig.root.position.z,
              stats.damage,
              pad.level >= 3,
              stats.pierce,
              pad.kind === 'cannon',
              0,
              {
                slowDuration: pad.kind === 'frost' ? 2.4 : 0,
                splashRadius: pad.kind === 'mage' ? 2.2 : pad.kind === 'cannon' ? 2.8 : 0,
                color: stats.color,
                towerKind: pad.kind,
                hitsAir: towerHitsAir(pad.kind),
                targetY: target.air ? target.rig.root.position.y : undefined,
              }
            );
            // Muzzle pop at the tower so a firing tower is visible even when its arrow is off-screen.
            this.spawnBurst(pad.x, 1.5, pad.z, stats.color, 4);
          }
        }
      }

      if (pad.kind === 'barracks') {
        pad.spawnCd -= dt;
        const cap = 2 + pad.level;
        if (pad.spawnCd <= 0 && this.allies.length < cap * 2) {
          pad.spawnCd = Math.max(4.5, 9.5 - pad.level * 1.4);
          this.spawnAllyKnight(pad.x * 0.6, pad.z - 1.6, pad.level);
        }
      }

      if (pad.kind === 'mill') {
        pad.millCd -= dt;
        if (pad.millCd <= 0) {
          pad.millCd = 6.5;
          const gen = pad.level === 3 ? 13 : pad.level === 2 ? 8 : 4;
          this.battleCoins += gen;
          this.spawnBurst(pad.x, 2.4, pad.z, 0xfde047, 5);
          this.emitFloating(new THREE.Vector3(pad.x, 2.6, pad.z), `+${gen} 🪙`, '#fde047', false);
        }
      }
    }
    this.standingPadLabel = activeStandingLabel;
    this.standingPadProgress = activeStandingProgress;

    // 4. Spawn Wave Raiders
    if (this.waveEnemiesLeftToSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = getWaveTuning(this.currentStage?.stage || 1, this.wave, this.hardcore).spawnInterval;
        this.waveEnemiesLeftToSpawn -= 1;
        const lanes = this.mapLayout.lanes;
        const lane = lanes[Math.floor(Math.random() * lanes.length)] || lanes[0];
        const sx = lane.entryX + (Math.random() - 0.5) * 1.4;
        const stageNum = this.currentStage?.stage || 1;
        const kind = getEnemyKindForWave(stageNum, this.wave, Math.random(), this.runMode === 'endless', {
          air: Boolean(this.currentStage?.airWaves),
        });
        this.spawnEnemy(kind, sx, -20 - Math.random() * 2);
      }
    } else if (this.enemies.length === 0 && !this.runEnded) {
      if (this.runMode === 'campaign' && this.wave >= this.totalWaves) {
        this.finishRun(true);
        return;
      }
      this.wavePauseTimer += dt;
      if (this.wavePauseTimer >= 1.6) {
        this.wavePauseTimer = 0;
        this.beginWave(this.wave + 1);
      }
    }

    // 5. Update Arrows
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life -= dt;
      a.mesh.position.x += a.vx * dt;
      a.mesh.position.y += a.vy * dt;
      a.mesh.position.z += a.vz * dt;
      let remove = a.life <= 0;
      a.trailTimer -= dt;
      // Reserve headroom below the 120-particle cap so impact/crit bursts remain visible.
      if (a.trailTimer <= 0 && a.life > 0.08 && this.particles.length < 72) {
        const trailColor = (a.mesh.material as THREE.MeshBasicMaterial).color.getHex();
        this.spawnBurst(a.mesh.position.x, a.mesh.position.y, a.mesh.position.z, trailColor, 1);
        a.trailTimer = 0.065;
      }
      if (!remove) {
        for (const e of this.enemies) {
          if (e.dying || a.hitIds.has(e.id)) continue;
          if (e.air && !a.hitsAir) continue;
          const hitR = e.kind === 'boss' ? 1.55 : e.kind === 'ram' ? 1.2 : e.air ? 1.15 : 0.85;
          const dx = a.mesh.position.x - e.rig.root.position.x;
          const dz = a.mesh.position.z - e.rig.root.position.z;
          const dy = a.mesh.position.y - e.rig.root.position.y;
          // Air targets sit above the road, so their hit volume is checked in 3D.
          if (dx * dx + dz * dz + (e.air ? dy * dy : 0) < hitR * hitR) {
            a.hitIds.add(e.id);
            const towerMult = a.towerKind ? towerDamageMultiplier(a.towerKind, e.kind) : 1;
            this.damageEnemy(e, Math.round(a.dmg * towerMult), a.crit);
            if (a.slowDuration > 0) e.slowTimer = Math.max(e.slowTimer, a.slowDuration);
            if (a.splashRadius > 0) {
              for (const nearby of this.enemies) {
                if (nearby.dying || nearby.id === e.id || a.hitIds.has(nearby.id)) continue;
                if (nearby.air !== e.air) continue;
                const sx = nearby.rig.root.position.x - e.rig.root.position.x;
                const sz = nearby.rig.root.position.z - e.rig.root.position.z;
                if (sx * sx + sz * sz <= a.splashRadius * a.splashRadius) {
                  a.hitIds.add(nearby.id);
                  const nearbyMult = a.towerKind ? towerDamageMultiplier(a.towerKind, nearby.kind) : 1;
                  this.damageEnemy(nearby, Math.round(a.dmg * 0.62 * nearbyMult), a.crit);
                }
              }
            }
            a.pierce -= 1;
            if (a.pierce <= 0) {
              remove = true;
              break;
            }
          }
        }
      }
      if (remove) {
        this.combatGroup.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
    }

    // 6. Update Allied Knights with 3D animations
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const ally = this.allies[i];
      ally.attackCd = Math.max(0, ally.attackCd - dt);
      let target: CfEnemy | null = null;
      let bestD2 = 12 * 12;
      for (const e of this.enemies) {
        if (e.dying) continue;
        // Royal knights are on foot; they cannot reach flying raiders.
        if (e.air) continue;
        const d2 = (e.rig.root.position.x - ally.rig.root.position.x) ** 2 + (e.rig.root.position.z - ally.rig.root.position.z) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          target = e;
        }
      }
      let allyState: 'idle' | 'run' | 'attack' = 'idle';
      if (target) {
        const dx = target.rig.root.position.x - ally.rig.root.position.x;
        const dz = target.rig.root.position.z - ally.rig.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1.25) {
          allyState = 'run';
          ally.rig.root.position.x += (dx / dist) * ally.speed * dt;
          ally.rig.root.position.z += (dz / dist) * ally.speed * dt;
          ally.rig.root.rotation.y = Math.atan2(dx, dz);
        } else {
          allyState = 'attack';
          ally.rig.root.rotation.y = Math.atan2(dx, dz);
          if (ally.attackCd <= 0) {
            ally.attackCd = 0.72;
            this.damageEnemy(target, ally.dmg, false);
          }
        }
      } else {
        const dx = ally.homeX - ally.rig.root.position.x;
        const dz = ally.homeZ - ally.rig.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          allyState = 'run';
          ally.rig.root.position.x += (dx / dist) * ally.speed * 0.7 * dt;
          ally.rig.root.position.z += (dz / dist) * ally.speed * 0.7 * dt;
          ally.rig.root.rotation.y = Math.atan2(dx, dz);
        }
      }
      animateMedievalAlly(ally.rig, dt, allyState, nowSec, ally.phase);

      if (ally.hp <= 0) {
        this.disposeCombatTree(ally.rig.root);
        this.combatGroup.remove(ally.rig.root);
        this.allies.splice(i, 1);
      }
    }

    // 7. Update Enemies — ALL enemies march toward and try to destroy the Royal HQ!
    const wallPad = this.pads.find((p) => p.kind === 'wall');
    const frostMult = this.frostTimer > 0 ? 0.3 : 1.0;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dying) {
        e.deathTimer -= dt;
        animateMedievalEnemy(e.rig, dt, 'death', nowSec, e.phase);
        if (!e.rig.usesGlb) {
          e.rig.root.scale.multiplyScalar(0.9);
        }
        if (e.deathTimer <= 0) {
          this.disposeCombatTree(e.rig.root);
          this.combatGroup.remove(e.rig.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      e.attackCd = Math.max(0, e.attackCd - dt);
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      const enemyFrostMult = e.slowTimer > 0 ? 0.48 : 1;
      const hitPulse = e.hitFlash > 0 ? Math.sin((e.hitFlash / 0.08) * Math.PI) : 0;
      e.rig.root.scale.setScalar(1 + hitPulse * 0.085);
      const ex = e.rig.root.position.x;
      const ez = e.rig.root.position.z;
      // Flying raiders ride a slow hover above the road instead of standing on it.
      if (e.air) {
        e.rig.root.position.y = e.hoverY + Math.sin(nowSec * 2.4 + e.phase) * 0.22;
        if (e.groundShadow) {
          e.groundShadow.position.y = (0.04 - e.rig.root.position.y) / (e.rig.root.scale.y || 1);
        }
      }
      const bossEnraged = e.kind === 'boss' && e.hp / e.maxHp < 0.5;
      if (e.rig.aura) {
        e.rig.aura.rotation.z += dt * (bossEnraged ? 2.8 : 0.9);
        const pulse = 1 + Math.sin(nowSec * 4.5) * (bossEnraged ? 0.16 : 0.07);
        e.rig.aura.scale.setScalar(pulse);
        if (e.kind === 'boss') {
          const auraMat = e.rig.aura.material as THREE.MeshBasicMaterial;
          auraMat.color.setHex(bossEnraged ? 0xff3b30 : 0xef4444);
          auraMat.opacity = bossEnraged ? 0.95 : 0.58;
        }
      }
      const currentEnemyDamage = bossEnraged ? Math.round(e.dmg * 1.35) : e.dmg;
      if (bossEnraged) {
        if (e.telegraphTimer > 0) {
          e.telegraphTimer = Math.max(0, e.telegraphTimer - dt);
          if (e.rig.telegraph) {
            const progress = 1 - e.telegraphTimer / 1.2;
            e.rig.telegraph.scale.setScalar(0.65 + progress * 0.75);
            (e.rig.telegraph.material as THREE.MeshBasicMaterial).opacity = 0.18 + Math.sin(progress * Math.PI * 5) * 0.22;
          }
          if (e.telegraphTimer <= 0) {
            e.healCd = 5.5;
            if (e.rig.telegraph) {
              e.rig.telegraph.visible = false;
              e.rig.telegraph.scale.setScalar(1);
              (e.rig.telegraph.material as THREE.MeshBasicMaterial).opacity = 0;
            }
            this.spawnEnemy('runner', ex - 0.9, ez - 0.8);
            this.spawnEnemy('shield', ex + 0.9, ez - 0.8);
            this.spawnBurst(ex, 2.2, ez, 0xef4444, 8);
            this.emitFloating(new THREE.Vector3(ex, 3.5, ez), '☠️ WARLORD ENRAGED', '#f87171', true);
          }
        } else {
          e.healCd -= dt;
          if (e.healCd <= 0) {
            e.telegraphTimer = 1.2;
            if (e.rig.telegraph) {
              e.rig.telegraph.visible = true;
              e.rig.telegraph.scale.setScalar(0.65);
            }
          }
        }
      } else if (e.kind === 'boss' && (e.telegraphTimer > 0 || e.rig.telegraph?.visible)) {
        e.telegraphTimer = 0;
        if (e.rig.telegraph) {
          e.rig.telegraph.visible = false;
          e.rig.telegraph.scale.setScalar(1);
          (e.rig.telegraph.material as THREE.MeshBasicMaterial).opacity = 0;
        }
      }

      // Healers sustain nearby raiders while marching toward HQ
      if (e.kind === 'healer') {
        e.healCd -= dt;
        if (e.healCd <= 0) {
          e.healCd = 1.35;
          let healed = false;
          for (const allyEnemy of this.enemies) {
            if (allyEnemy.dying || allyEnemy.id === e.id || allyEnemy.hp >= allyEnemy.maxHp) continue;
            const hd = Math.hypot(allyEnemy.rig.root.position.x - ex, allyEnemy.rig.root.position.z - ez);
            if (hd <= 4.2) {
              const healPct = allyEnemy.kind === 'boss' ? 0.025 : 0.075;
              allyEnemy.hp = Math.min(allyEnemy.maxHp, allyEnemy.hp + Math.max(1, Math.round(allyEnemy.maxHp * healPct)));
              if (allyEnemy.rig.hpBar) allyEnemy.rig.hpBar.scale.x = Math.max(0.01, allyEnemy.hp / allyEnemy.maxHp);
              healed = true;
            }
          }
          if (healed) this.spawnBurst(ex, 1.7, ez, 0x4ade80, 3);
        }
      }

      // Check close allied knight first; fast assassins slip past knights to rush the HQ!
      let blockedByAlly: CfAlly | null = null;
      for (const ally of this.allies) {
        if (e.kind !== 'assassin' && !e.air && Math.hypot(ally.rig.root.position.x - ex, ally.rig.root.position.z - ez) < 1.35) {
          blockedByAlly = ally;
          break;
        }
      }

      if (blockedByAlly) {
        animateMedievalEnemy(e.rig, dt, 'attack', nowSec, e.phase);
        if (e.attackCd <= 0) {
          e.attackCd = 0.9;
          blockedByAlly.hp -= currentEnemyDamage;
        }
        continue;
      }

      // Check central Barricade Wall (collision span matches the 3.6-wide wall mesh). Flyers go over it.
      if (!e.air && wallPad && wallPad.level > 0 && wallPad.wallHp > 0 && Math.abs(ex - wallPad.x) < 1.85 && ez > wallPad.z - 1.2 && ez < wallPad.z + 0.4) {
        animateMedievalEnemy(e.rig, dt, 'attack', nowSec, e.phase);
        if (e.attackCd <= 0) {
          e.attackCd = 0.85;
          wallPad.wallHp -= currentEnemyDamage;
          this.spawnBurst(ex, 0.9, wallPad.z, 0xcbd5e1, 3);
          if (wallPad.wallHp <= 0) {
            wallPad.level = Math.max(0, wallPad.level - 1);
            wallPad.wallHp = wallPad.level > 0 ? 160 * wallPad.level : 0;
            this.refreshPadVisuals(wallPad);
            this.emitFloating(new THREE.Vector3(0, 2.2, wallPad.z), '🧱 WALL BREACHED!', '#f87171', true);
            this.emitHud();
          }
        }
        continue;
      }

      // Follow lane route directly to the Royal HQ building!
      const [tx, tz] = getRouteWaypoint(this.routes, e.laneIndex, e.routeIndex);
      const dx = tx - ex;
      const dz = tz - ez;
      const dist = Math.hypot(dx, dz);
      const routeEnd = e.routeIndex >= getRouteEndIndex(this.routes, e.laneIndex);
      if (!routeEnd && dist < 0.72) {
        e.routeIndex += 1;
        continue;
      }
      if (routeEnd && dist > 1.3) {
        const bossPhase = bossEnraged ? 1.22 : 1;
        const step = e.speed * frostMult * enemyFrostMult * bossPhase * dt;
        e.rig.root.position.x += (dx / dist) * step;
        e.rig.root.position.z += (dz / dist) * step;
        e.rig.root.rotation.y = Math.atan2(dx, dz);
        animateMedievalEnemy(e.rig, dt, 'move', nowSec, e.phase);
      } else if (routeEnd) {
        // Enemy reached the Royal HQ perimeter — attack the HQ!
        e.rig.root.rotation.y = Math.atan2(this.mapLayout.keep.x - ex, this.mapLayout.keep.z - ez);
        animateMedievalEnemy(e.rig, dt, 'attack', nowSec, e.phase);
        if (e.attackCd <= 0) {
          e.attackCd = 0.95;
          this.keepHp -= currentEnemyDamage;
          this.hqShakeTimer = 0.25;
          this.hqUnderAttackSec = 1.6;
          this.updateHqHpVisual();
          this.spawnBurst(ex * 0.4, 1.5, this.mapLayout.keep.z - 1.0, 0xf97316, 6);
          sound.haptic(18);
          this.emitFloating(new THREE.Vector3(this.mapLayout.keep.x, 3.8, this.mapLayout.keep.z - 0.6), `-${currentEnemyDamage} 🏰 HQ`, '#f87171', true);
          if (this.keepHp <= 0) {
            this.keepHp = 0;
            this.updateHqHpVisual();
            this.spawnBurst(this.mapLayout.keep.x, 2.2, this.mapLayout.keep.z, 0xef4444, 24);
            sound.playExplosion();
            this.finishRun(false);
            return;
          }
        }
      } else if (!routeEnd && dist > 0.001) {
        const bossPhase = bossEnraged ? 1.22 : 1;
        const step = Math.min(dist, e.speed * frostMult * enemyFrostMult * bossPhase * dt);
        e.rig.root.position.x += (dx / dist) * step;
        e.rig.root.position.z += (dz / dist) * step;
        e.rig.root.rotation.y = Math.atan2(dx, dz);
        animateMedievalEnemy(e.rig, dt, 'move', nowSec, e.phase);
      }
    }

    // Keep enemy silhouettes readable with frame-rate-independent separation.
    const sepStrength = Math.min(1, dt * 14);
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (a.dying) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (b.dying) continue;
        if (a.air !== b.air) continue;
        const dx = b.rig.root.position.x - a.rig.root.position.x;
        const dz = b.rig.root.position.z - a.rig.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < 0.78) {
          const push = (0.78 - dist) * sepStrength;
          const nx = dx / dist;
          const nz = dz / dist;
          a.rig.root.position.x -= nx * push;
          a.rig.root.position.z -= nz * push;
          b.rig.root.position.x += nx * push;
          b.rig.root.position.z += nz * push;
        }
      }
    }

    // 8. Spinning Magnetic 3D Gold Coins (auto-magnetize so no tower kill gold is ever lost!)
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life -= dt;
      c.mesh.rotation.z += dt * 5;
      const dx = this.kingX - c.mesh.position.x;
      const dz = this.kingZ - c.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      // Magnetize immediately when close, out of playable forward range, or shortly after landing
      if (dist < 8.0 || c.mesh.position.z < -10.5 || c.life < 9.9) c.magnet = true;
      if (c.magnet) {
        const pull = 24 * dt;
        const nx = dx / Math.max(0.05, dist);
        const nz = dz / Math.max(0.05, dist);
        c.mesh.position.x += nx * Math.min(dist, pull);
        c.mesh.position.z += nz * Math.min(dist, pull);
        c.mesh.position.y = THREE.MathUtils.lerp(c.mesh.position.y, 1.15, dt * 8);
      } else {
        c.vy -= 14 * dt;
        c.mesh.position.x = THREE.MathUtils.clamp(c.mesh.position.x + c.vx * dt, -7.6, 7.6);
        c.mesh.position.z = THREE.MathUtils.clamp(c.mesh.position.z + c.vz * dt, -10.8, 9.0);
        c.mesh.position.y = Math.max(0.32, c.mesh.position.y + c.vy * dt);
        if (c.mesh.position.y <= 0.33) {
          c.vx *= 0.8;
          c.vz *= 0.8;
        }
      }
      if (dist < 1.15 || c.life <= 0) {
        this.battleCoins += c.value;
        sound.playGateBuff(true);
        this.spawnBurst(c.mesh.position.x, c.mesh.position.y, c.mesh.position.z, 0xfde047, 6);
        this.emitFloating(new THREE.Vector3(this.kingX, 2.3, this.kingZ), `+${c.value}🪙`, '#fde047', false);
        this.combatGroup.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }

    // 8b. Wave banner cards: pop in over 0.15s, hold, fade out.
    for (let i = this.waveBanners.length - 1; i >= 0; i--) {
      const b = this.waveBanners[i];
      b.life -= dt;
      const age = b.maxLife - b.life;
      const pop = Math.min(1, age / 0.15);
      const fade = Math.min(1, Math.max(0, b.life / 0.45));
      const mat = b.sprite.material as THREE.SpriteMaterial;
      mat.opacity = fade;
      b.sprite.scale.set(6.4 * (0.72 + pop * 0.28), 2.1 * (0.72 + pop * 0.28), 1);
      if (b.life <= 0) {
        this.combatGroup.remove(b.sprite);
        mat.map?.dispose();
        mat.dispose();
        this.waveBanners.splice(i, 1);
      }
    }

    // 9. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.vy -= 12 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.scale.setScalar(Math.max(0.01, pt.life / pt.maxLife));
      if (pt.life <= 0) {
        this.combatGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }

    // Dynamic camera tracking centered on the King, lanes, and Royal HQ building
    const keepX = this.mapLayout.keep.x;
    const keepZ = this.mapLayout.keep.z;
    const targetCamX = this.kingX * 0.82 + keepX * 0.3;
    const targetCamZ = 17.6 + (keepZ - 10.2) + this.kingZ * 0.28;
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, targetCamX, Math.min(1, dt * 7));
    this.camera.position.y = 13.6;
    this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, targetCamZ, Math.min(1, dt * 6));
    this.camera.lookAt(this.camera.position.x * 0.92, 0.85, this.kingZ * 0.36 - 3.6);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.loop);
    const rawFrameMs = this.lastTime === 0 ? 16.7 : now - this.lastTime;
    const dt = Math.min(0.05, rawFrameMs / 1000);
    this.lastTime = now;
    const nowSec = now / 1000;

    if (this.mode === 'lobby') {
      if (this.lobbyHeroRig) {
        // A slow turn plus a gentle sway, not a constant 0.35 rad/s spin: the hero reads as
        // standing on the dais rather than rotating on a turntable.
        if (!this.lobbyDragging) this.lobbyRotation += dt * 0.12;
        const sway = this.lobbyDragging ? 0 : Math.sin(nowSec * 0.33) * 0.3;
        this.lobbyHeroRig.root.rotation.y = this.lobbyRotation + sway;
        animateMedievalHero(this.lobbyHeroRig, nowSec, false, dt, { lobby: true });
      }
    } else if (!this.paused && !this.runEnded) {
      // Smooth short spikes and adjust resolution gradually during active combat.
      this.averageFrameMs += (Math.min(50, Math.max(5, rawFrameMs)) - this.averageFrameMs) * 0.06;
      this.qualityCheckTimer += dt;
      if (this.qualityCheckTimer >= 2.5) {
        this.qualityCheckTimer = 0;
        const currentRatio = this.renderer.getPixelRatio();
        let nextRatio = currentRatio;
        if (this.averageFrameMs > 22 && currentRatio > this.minPixelRatio) {
          nextRatio = Math.max(this.minPixelRatio, currentRatio - 0.1);
        } else if (this.averageFrameMs < 15 && currentRatio < this.maxPixelRatio) {
          nextRatio = Math.min(this.maxPixelRatio, currentRatio + 0.05);
        }
        if (Math.abs(nextRatio - currentRatio) >= 0.01) {
          const w = Math.max(this.container.clientWidth, 320);
          const h = Math.max(this.container.clientHeight, 480);
          this.renderer.setPixelRatio(nextRatio);
          this.renderer.setSize(w, h);
        }
      }
      this.stepCombat(dt, nowSec);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private beginDrag(clientX: number, clientY: number): void {
    sound.unlock();
    if (this.mode === 'lobby') {
      this.lobbyDragging = true;
      this.lobbyLastX = clientX;
      return;
    }
    this.joyActive = true;
    this.joyOrigin.set(clientX, clientY);
    this.kingMoveDir.set(0, 0);
    const rect = this.container.getBoundingClientRect();
    this.onJoystickUpdate?.({
      originX: clientX - rect.left,
      originY: clientY - rect.top,
      knobX: clientX - rect.left,
      knobY: clientY - rect.top,
    });
  }

  private updateDrag(clientX: number, clientY: number): void {
    if (this.mode === 'lobby') {
      if (!this.lobbyDragging) return;
      this.lobbyRotation += (clientX - this.lobbyLastX) * 0.012;
      this.lobbyLastX = clientX;
      return;
    }
    if (!this.joyActive) return;
    const dx = clientX - this.joyOrigin.x;
    const dy = clientY - this.joyOrigin.y;
    const maxR = 46;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxR);
    if (dist < 4) {
      this.kingMoveDir.set(0, 0);
    } else {
      const ratio = clampedDist / maxR;
      this.kingMoveDir.set((dx / dist) * ratio, (dy / dist) * ratio);
    }
    const rect = this.container.getBoundingClientRect();
    const ox = this.joyOrigin.x - rect.left;
    const oy = this.joyOrigin.y - rect.top;
    const kx = dist > 0.1 ? ox + (dx / dist) * clampedDist : ox;
    const ky = dist > 0.1 ? oy + (dy / dist) * clampedDist : oy;
    this.onJoystickUpdate?.({ originX: ox, originY: oy, knobX: kx, knobY: ky });
  }

  private endDrag(): void {
    this.lobbyDragging = false;
    this.joyActive = false;
    this.activePointerId = null;
    this.kingMoveDir.set(0, 0);
    this.onJoystickUpdate?.(null);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.pointerType === 'touch') return; // handled by non-passive touch listeners for rock-solid mobile drag
    this.activePointerId = e.pointerId;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.beginDrag(e.clientX, e.clientY);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.updateDrag(e.clientX, e.clientY);
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.endDrag();
  }

  private handleTouchStart(e: TouchEvent): void {
    if (e.touches.length === 0) return;
    e.preventDefault();
    const t = e.touches[0];
    this.beginDrag(t.clientX, t.clientY);
  }

  private handleTouchMove(e: TouchEvent): void {
    if (e.touches.length === 0) return;
    e.preventDefault();
    const t = e.touches[0];
    this.updateDrag(t.clientX, t.clientY);
  }

  private handleTouchEnd(): void {
    this.endDrag();
  }

  private handleResize(): void {
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 480);
    this.camera.aspect = w / h;
    if (this.mode === 'combat') this.frameCombatCamera();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose(): void {
    this.destroyed = true;
    this.unsubModels?.();
    this.unsubModels = null;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.boundPointerDown);
    el.removeEventListener('touchstart', this.boundTouchStart);
    el.removeEventListener('touchmove', this.boundTouchMove);
    el.removeEventListener('touchend', this.boundTouchEnd);
    el.removeEventListener('touchcancel', this.boundTouchEnd);
    sound.setMusicMode('none');
    this.disposeCombatTree(this.combatGroup);
    this.disposeCombatTree(this.lobbyGroup);
    this.renderer.dispose();
    this.particleGeometry.dispose();
    this.arrowGeometry.dispose();
    this.coinGeometry.dispose();
    this.coinMaterial.dispose();
    this.flyerShadowGeometry.dispose();
    this.flyerShadowMaterial.dispose();
    for (const material of this.vfxMaterials.values()) material.dispose();
    for (const material of this.arrowMaterials.values()) material.dispose();
    this.vfxMaterials.clear();
    this.arrowMaterials.clear();
    if (el.parentNode === this.container) {
      this.container.removeChild(el);
    }
  }
}
