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
  animateMedievalEnemy,
  animateMedievalHero,
  createMedievalEnemyRig,
  createMedievalHeroRig,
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
import { CfFx } from './fx';
import { cfIconImage, loadCfIconImages } from './icons';
import { buildScenery, contactShadowMaterial, disposeScenery, loadScenery, type CfSceneryItem } from './scenery';
import { offerHand, perkOfferDue, perksExhausted } from '../../game/perkOffer';
import { CF_ENEMY_STATS, CF_HERO_DAMAGE_SCALE, CF_COMPANY_RANKS, CF_MAX_ALIVE, cfRankSize, cfRoadDensity, cfSpawnDelay, cfStageHpTrim, cfTowerStats, cfWaveEnemyCount, type CfTowerStats } from './cfBalance';
import { CF_PAD_STAND_RADIUS, stepPadStand, type CfPadStand } from './build';
import { CF_CAMERA_FOV, cfCameraPose } from './camera';
import { HordeRenderer, type CfCrowdKey } from './horde';
import { CF_MUSIC_ID, loadCrownfallSounds, type CfSfx } from './sounds';

/** How near the hero must walk for dropped gold to fly to them. */
const CF_COIN_MAGNET_RADIUS = 3.2;

/** The baked character each crowd enemy is drawn with, and how big it is. */
const CF_HORDE_KINDS: ReadonlyArray<{ kind: EnemyKind; model: CfCrowdKey; scale: number }> = [
  { kind: 'raider', model: 'raider', scale: 1.05 },
  { kind: 'runner', model: 'runner', scale: 1.0 },
  { kind: 'shield', model: 'shield', scale: 1.25 },
  { kind: 'flyer', model: 'bat', scale: 1.4 },
];
/** Who stands on top of each ranged tower; the cannon has its catapult instead. */
const CF_TOWER_CREW: Record<CfRangedTowerKind, CfCrowdKey | null> = {
  tower: 'archer',
  ballista: 'archer',
  watch: 'archer',
  frost: 'wizard',
  mage: 'wizard',
  cannon: null,
};
const CF_TOWER_SOUND: Record<CfRangedTowerKind, CfSfx> = {
  tower: 'cf_bow',
  ballista: 'cf_bow',
  watch: 'cf_bow',
  frost: 'cf_magic',
  mage: 'cf_magic',
  cannon: 'cf_catapult',
};
const CF_CREW_CAPACITY = 16;
const CF_CREW_SCALE = 1.25;
/** Height of the floor the crew stands on in the tower model, before stretching. */
const CF_TOWER_DECK_Y = 1.4;
/** Each level makes the tower a little taller. */
const towerStretch = (level: number): number => 0.95 + level * 0.12;
/** Seconds a crew's shooting clip takes after each shot. */
const CF_CREW_SHOT_SEC = 0.7;
// shortcut: 400 per kind covers every campaign wave alive at once; an endless wave past that hides the overflow, raise it if endless ever gets there.
const CF_HORDE_CAPACITY = 400;

export interface CrownfallHudSnapshot {
  keepHp: number;
  keepMaxHp: number;
  battleCoins: number;
  kills: number;
  wave: number;
  totalWaves: number;
  towersBuilt: number;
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
  /** A perk drop is owed; the HUD shows the chip that opens it. */
  perkReady: boolean;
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
  /** Single bodies, for the results screen; `kills` counts whole ranks for missions. */
  soldiersKilled: number;
}

export type CfBuildKind = CfRangedTowerKind;
type PadKind = CfBuildKind | 'wall' | 'mill';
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
  stand: CfPadStand;
  /** The label is drawn lit (affordable) or dimmed; cached so the material only changes on a flip. */
  lit: boolean;
  /** 0..1 rise animation of the building after a build; 1 when settled. */
  riseT: number;
  /** Where the tower last aimed, and how far its crew is through the shooting clip (1 = at rest). */
  aimYaw: number;
  shotT: number;
  fireCd: number;
  millCd: number;
  wallSpan: number;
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
  /** Place in the rank: how far right of the lane's middle this one marches. */
  lateral: number;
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
  for (let i = 0; i < 260; i++) {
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

/**
 * Packed-dirt road: soft warm blotches and a few pebbles, no stones laid in a grid. The old
 * flagstone grid read as blocks from the high camera, which is what made the map look like Minecraft.
 */
function makeDirtTexture(baseHex: number, maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  // Seeded, so every run paints the same road.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blot = (x: number, y: number, r: number, fill: string) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 1, x + ox, y + oy, r);
        g.addColorStop(0, fill);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  for (let i = 0; i < 40; i++) {
    blot(rnd() * size, rnd() * size, 40 + rnd() * 90, i % 2 ? 'rgba(255,245,215,0.12)' : 'rgba(120,80,30,0.07)');
  }
  for (let i = 0; i < 22; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 2 + rnd() * 4;
    ctx.fillStyle = 'rgba(70,45,20,0.25)';
    ctx.beginPath();
    ctx.ellipse(x + 1, y + 1.5, r, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(235,215,180,0.55)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * A build pad as the reference draws it: a dashed white square on the grass with the price and a
 * coin inside, and a small icon naming the tower. No slab: the pad is a mark on the ground.
 */
/** Light per kingdom; 0 is the lobby's sunset. */
const CF_MOODS: Record<number, { sky: number; bounce: number; fill: number; sun: number; power: number; from: [number, number, number] }> = {
  0: { sky: 0xe2dcff, bounce: 0xa8825a, fill: 2.2, sun: 0xffdcb0, power: 3, from: [-9, 12, 12] },
  1: { sky: 0xcfe6ff, bounce: 0x7fa04a, fill: 1.35, sun: 0xffeac2, power: 2.9, from: [-14, 22, 7] },
  2: { sky: 0xffeedd, bounce: 0xa8843c, fill: 1.5, sun: 0xffd9a0, power: 3.1, from: [-18, 17, 6] },
  3: { sky: 0xc4d4ff, bounce: 0x6a769c, fill: 1.7, sun: 0xe6ecff, power: 2.7, from: [-12, 22, 9] },
};

/** Tree colour where it is not the models' own green: autumn orange, frosted teal. */
const CF_LEAVES: Record<number, number> = { 2: 0xe07b24, 3: 0x6fb3c9 };
/** Small differences from tree to tree. */
const CF_LEAF_SHADES = [new THREE.Color(1, 1, 1), new THREE.Color(0.86, 0.95, 0.9), new THREE.Color(1.15, 1.1, 0.85)];

/** The lobby's evening sky, violet overhead to peach at the walls. One texture for the session. */
let sunsetTexture: THREE.CanvasTexture | null = null;
function makeSunsetTexture(): THREE.CanvasTexture {
  if (sunsetTexture) return sunsetTexture;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#43317f');
  g.addColorStop(0.2, '#8a569f');
  g.addColorStop(0.36, '#ee9a80');
  g.addColorStop(0.46, '#ffd9a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  sunsetTexture = new THREE.CanvasTexture(c);
  sunsetTexture.colorSpace = THREE.SRGBColorSpace;
  return sunsetTexture;
}

/** The meadow: one clean colour, lighter where the fight is and a little deeper toward the edges. */
function makeMeadowTexture(hex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const base = new THREE.Color(hex);
  ctx.fillStyle = `#${base.clone().multiplyScalar(0.92).getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);
  const g = ctx.createRadialGradient(128, 138, 10, 128, 138, 72);
  g.addColorStop(0, `#${base.clone().multiplyScalar(1.3).getHexString()}`);
  g.addColorStop(1, `#${base.clone().multiplyScalar(0.92).getHexString()}`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePadLabelTexture(icon: string, _title: string, costText: string, borderHex: string): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const inset = 40;
  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  // A faint fill so the square reads on bright grass, then the dashed outline.
  roundRect(inset, inset, size - inset * 2, size - inset * 2, 36);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.setLineDash([54, 30]);
  ctx.lineWidth = 20;
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.save();
  ctx.translate(4, 6);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.setLineDash([]);

  // Tower icon, small, in the tower's colour ring.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const drawing = cfIconImage(icon);
  if (drawing) ctx.drawImage(drawing, 181, 72, 150, 150);

  // Price with a drawn coin, the biggest thing on the pad.
  const priceFont = '900 128px sans-serif';
  ctx.font = priceFont;
  const text = costText.replace('🪙', '');
  const coinR = 38;
  const textW = ctx.measureText(text).width;
  const total = textW + 14 + coinR * 2;
  const left = 256 - total / 2;
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(30, 41, 20, 0.55)';
  ctx.strokeText(text, left + textW / 2, 330);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, left + textW / 2, 330);
  if (costText.includes('🪙')) {
    const cx = left + textW + 14 + coinR;
    const coin = cfIconImage('🪙');
    if (coin) ctx.drawImage(coin, cx - coinR * 1.25, 330 - coinR * 1.25, coinR * 2.5, coinR * 2.5);
  }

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
  private kingMinZ = -11.5;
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
  private unsubModels: (() => void) | null = null;

  private battleCoins = 30;
  /** Gold earned but not dropped yet: one soldier is worth less than a coin. */
  private goldOwed = 0;
  /** Kills counted in whole ranks. Boons, the ultimate and missions run on this, not on single bodies. */
  private rankKills = 0;
  private kills = 0;
  private wave = 1;
  private totalWaves = 3;
  private waveEnemiesLeftToSpawn = 0;
  private spawnTimer = 0;
  private companyLane = 0;
  private dustTimer = 0;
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
  private perkOffersTaken = 0;
  private perkOfferPending = false;
  private perkOfferHand: PerkDef[] | null = null;
  private hudTimer = 0;
  private nextId = 1;

  private pads: BuildPad[] = [];
  private enemies: CfEnemy[] = [];
  /** Foot-soldier kinds drawn as one instanced column each, not one skinned model per enemy. */
  private hordes = new Map<EnemyKind, HordeRenderer>();
  private crews = new Map<CfCrowdKey, HordeRenderer>();
  private arrows: CfArrow[] = [];
  private coins: CfCoin[] = [];
  private readonly fx = new CfFx();
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private sceneryPlan: CfSceneryItem[] = [];
  private sceneryLeaves: number | undefined;
  private scenery: THREE.Group | null = null;
  private lobbyScenery: THREE.Group | null = null;
  private waveBanners: Array<{ sprite: THREE.Sprite; life: number; maxLife: number }> = [];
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
    // 2048 on phones too: the shadow box below now hugs the field, and at 1024 every shadow was a blur.
    const shadowMapSize = 2048;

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
    // Neutral keeps the palette's greens, reds and blues as drawn; ACES washed them toward grey.
    this.renderer.toneMapping = THREE.NeutralToneMapping;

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
        pads: this.pads.map((p) => ({ id: p.id, kind: p.kind, level: p.level, cost: p.level < p.maxLevel ? p.costs[p.level] : null, x: p.x, z: p.z })),
        hero: { x: this.kingX, z: this.kingZ },
      });
      w.__cfStartStage = (stageNumber: number, overrides: object = {}) => {
        if (!this.lastRunParams) return false;
        const target = CF_STAGES[Math.max(0, Math.min(CF_STAGES.length - 1, stageNumber - 1))];
        this.startRun({ ...(this.lastRunParams as object), ...overrides, stage: target } as Parameters<CrownfallEngine['startRun']>[0]);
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

    // The look of each kingdom is set by applyMood; these are the lamps it turns.
    const hemi = new THREE.HemisphereLight();
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight();
    sun.target.position.set(0, 0, -5);
    this.hemi = hemi;
    this.sun = sun;
    this.applyMood(1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    // The box hugs the playing field (and the lobby dais at the origin), so the map's texels go to
    // what the camera sees.
    sun.shadow.camera.left = -17;
    sun.shadow.camera.right = 17;
    sun.shadow.camera.top = 21;
    sun.shadow.camera.bottom = -21;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 70;
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun, sun.target);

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

    void loadCrownfallSounds().then(() => {
      if (!this.destroyed) sound.startMusic();
    });
    this.unsubModels = crownfallModels.subscribe(() => {
      if (this.destroyed) return;
      this.addLobbyScenery();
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
        this.addLoadedCrowds();
        this.addScenery();
        for (const pad of this.pads) {
          if (pad.level > 0 && pad.structureGroup.children.length === 0) this.refreshPadVisuals(pad);
        }
        if (this.hqModelSlot && !this.hqUsesGlb && crownfallModels.buildings.castle) {
          this.populateHqModel();
        }
      }
    });

    // Signs drawn before their icons were decoded get redrawn with them.
    void loadCfIconImages().then(() => {
      if (!this.destroyed) for (const pad of this.pads) this.refreshPadVisuals(pad);
    });
    void loadScenery().then(
      () => {
        if (this.destroyed) return;
        this.addLobbyScenery();
        this.addScenery();
      },
      () => undefined // the next battle tries again
    );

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
  }

  /** The kingdom behind the hero: the keep, its walls, houses and pines, from the same models as the map. */
  private addLobbyScenery(): void {
    if (this.lobbyScenery) return;
    const plan: CfSceneryItem[] = [];
    for (let i = -4; i <= 4; i++) plan.push({ key: i === 0 ? 'gate' : 'wall', x: i * 2.3, z: -7.4, y: -0.36, scale: 1.15, stretch: [1, 1.3, 1] });
    for (const side of [-1, 1]) {
      plan.push({ key: side < 0 ? 'homeB' : 'homeA', x: side * 2.35, z: -5.2, y: -0.36, scale: 1.25, rot: side * -0.5 });
      plan.push({ key: 'homeA', x: side * 4.6, z: -6, y: -0.36, scale: 1.4, rot: side * -0.3 });
      plan.push({ key: 'grovePine', x: side * 4.2, z: -11, y: -0.36, scale: 2, rot: side });
      plan.push({ key: 'treeA', x: side * 1.75, z: -3.4, y: -0.36, scale: 0.85, rot: side * 2 });
      plan.push({ key: 'treeB', x: side * 2.9, z: -2.9, y: -0.36, scale: 0.9, rot: side });
      plan.push({ key: side < 0 ? 'mountainB' : 'mountainC', x: side * 6.4, z: -27, y: -0.36, scale: 3.3, rot: side });
      plan.push({ key: 'flagBlue', x: side * 1.15, z: -7.2, y: 1.2, scale: 3.4, rot: -Math.PI / 2 });
    }
    const group = buildScenery(plan);
    const castle = crownfallModels.cloneBuilding('castle', 6.4);
    if (!group || !castle) return;
    castle.position.set(0, -0.36, -11.5);
    castle.rotation.y = Math.PI;
    this.lobbyScenery = group;
    this.lobbyGroup.add(group, castle);
  }

  public showLobbyHero(hero: CfHeroDef, weapon: CfWeaponDef): void {
    this.applyMood(0);
    this.addLobbyScenery();
    this.currentHero = hero;
    this.currentWeapon = weapon;
    this.mode = 'lobby';
    this.paused = false;
    this.combatGroup.visible = false;
    this.lobbyGroup.visible = true;
    this.onJoystickUpdate?.(null);
    sound.setMusicMode('lobby', CF_MUSIC_ID);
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
    this.scene.background = makeSunsetTexture();
    this.scene.fog = new THREE.FogExp2(0xe79a86, 0.012);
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
    // The hero may walk as far up the road as the farthest pad; a fixed limit left that pad out of reach.
    this.kingMinZ = Math.min(-11.5, ...this.mapLayout.pads.map((p) => p.z));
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
    this.rankKills = 0;
    this.goldOwed = 0;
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
    this.perkOffersTaken = 0;
    this.perkOfferPending = false;
    this.perkOfferHand = null;

    this.buildBattlefield(kingdom);
    this.spawnKing(params.hero, params.weapon);
    this.beginWave(1);
    sound.setMusicMode('combat', CF_MUSIC_ID);

    this.frameCombatCamera();
    this.emitHud();
  }

  /** Where the battle camera wants to be for the hero's current spot. */
  private combatCameraPose() {
    return cfCameraPose({
      aspect: this.camera.aspect,
      heroX: this.kingX,
      heroZ: this.kingZ,
      keepX: this.mapLayout.keep.x,
      keepZ: this.mapLayout.keep.z,
      fieldHalfWidth: this.fieldHalfWidth(),
    });
  }

  private fieldHalfWidth(): number {
    return Math.max(7.8, 7.8 + (this.mapLayout.laneCount - 3) * 0.9);
  }

  /** Snaps the camera onto its pose, for the first frame of a run and after a resize. */
  private frameCombatCamera(): void {
    const pose = this.combatCameraPose();
    this.camera.fov = CF_CAMERA_FOV;
    this.camera.position.set(pose.x, pose.y, pose.z);
    this.camera.lookAt(pose.lookX, 0, pose.lookZ);
    this.camera.updateProjectionMatrix();
  }

  private disposeCombatTree(root: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const sharedMaterials = new Set<THREE.Material>([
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
    for (const crowd of [...this.hordes.values(), ...this.crews.values()]) crowd.dispose();
    this.hordes.clear();
    this.crews.clear();

    this.arrows = [];
    this.coins = [];
    this.fx.clear();
    this.combatGroup.remove(this.fx.mesh);
    if (this.scenery) disposeScenery(this.scenery);
    this.scenery = null;
    this.kingRig = null;
    this.groundRing = null;
    this.hqGroup = null;
    this.hqModelSlot = null;
    this.hqUsesGlb = false;
    this.hqHpBarFill = null;
    this.hqHpBarGroup = null;
    this.hqShakeTimer = 0;
    this.hqUnderAttackSec = 0;
    this.onJoystickUpdate?.(null);
  }

  /** Time of day per kingdom: a clear morning, an autumn late afternoon, a cold bright day. */
  private applyMood(kingdomId: number): void {
    const mood = CF_MOODS[kingdomId] ?? CF_MOODS[1];
    this.hemi.color.setHex(mood.sky);
    this.hemi.groundColor.setHex(mood.bounce);
    this.hemi.intensity = mood.fill;
    this.sun.color.setHex(mood.sun);
    this.sun.intensity = mood.power;
    this.sun.position.set(...mood.from);
  }

  /** Puts the map's models in once they have arrived; the model subscription calls it again. */
  private addScenery(): void {
    if (this.scenery || this.sceneryPlan.length === 0) return;
    this.scenery = buildScenery(this.sceneryPlan, this.sceneryLeaves);
    if (this.scenery) this.combatGroup.add(this.scenery);
  }

  private buildBattlefield(kingdom: ReturnType<typeof getCfKingdomById>): void {
    this.applyMood(kingdom.id);
    this.combatGroup.add(this.fx.mesh);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // A clean, flat, saturated meadow as in the reference: no grain, no tiling, so the road,
    // the pads and the horde are what the eye reads.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(this.mapLayout.groundWidth, this.mapLayout.groundDepth),
      new THREE.MeshStandardMaterial({ map: makeMeadowTexture(kingdom.groundHex), roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.combatGroup.add(ground);

    // Smooth curved dirt shoulders + cobblestone roads following the real enemy routes
    // A soft, slightly darker sand edge, so the trail blends into the grass.
    const shoulderColor = new THREE.Color(0xb99a63).getHex();
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: shoulderColor,
      roughness: 0.98,
    });
    const roadTex = makeDirtTexture(0xd7ae76, maxAniso);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      // A warm packed-dirt road, as in the owner's reference: the red soldiers read
      // against it, and it parts clearly from the grass.
      color: new THREE.Color(0xffffff),
      roughness: 0.95,
      metalness: 0.04,
    });

    for (const lane of this.mapLayout.lanes) {
      const pts = lane.route.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const curve = new THREE.CatmullRomCurve3(pts);

      // A slightly darker earth edge under the dirt, so the road fades into the grass
      const shoulder = buildRoadRibbonMesh(curve, lane.width + 0.5, 48, 0.015, shoulderMat);
      this.combatGroup.add(shoulder);

      const ribbon = buildRoadRibbonMesh(curve, lane.width, 48, 0.032, roadMat);
      this.combatGroup.add(ribbon);
    }

    // Dirt courtyard where the lanes converge in front of the Royal HQ
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(this.mapLayout.plazaRadius, this.mapLayout.plazaRadius + 0.4, 0.06, 28),
      roadMat
    );
    plaza.position.set(this.mapLayout.keep.x, 0.012, this.mapLayout.keep.z - 0.6);
    plaza.receiveShadow = true;
    this.combatGroup.add(plaza);

    // Keep scenery outside the outermost lane of this stage's layout, so no map buries a road.
    // Measured over every bend, not the spawn point: a winding road swings far wider than it starts.
    const laneExtent = this.mapLayout.lanes.reduce(
      (m, lane) => Math.max(m, ...lane.route.map(([x]) => Math.abs(x) + lane.width / 2)),
      0
    );
    const dressingEdge = Math.max(laneExtent + 1.5, 8.6 + (this.mapLayout.laneCount - 3) * 1.4);
    const keep = this.mapLayout.keep;
    const plan: CfSceneryItem[] = [];
    this.sceneryPlan = plan;
    const noise = (n: number) => {
      const v = Math.sin(n * 127.1 + this.mapLayout.stage * 74.7) * 43758.5453;
      return v - Math.floor(v);
    };
    this.sceneryLeaves = CF_LEAVES[kingdom.id];
    const leaf = (n: number) => CF_LEAF_SHADES[Math.floor(noise(n) * CF_LEAF_SHADES.length)];
    const stone = new THREE.Color(kingdom.id === 3 ? 0x8fa3cc : 0xffffff);

    // Mountains frame the sides, pines climb at their feet, and the middle stays a clean meadow,
    // as in the owner's reference.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 10; i++) {
        const n = noise(i * 7 + side);
        const z = -31 + i * 4.9;
        plan.push({
          key: (['mountainA', 'mountainB', 'mountainC'] as const)[i % 3],
          x: side * (dressingEdge + 5.6 + n * 1.4),
          z,
          scale: 3.6 + n * 1.1,
          stretch: [1, 0.72, 1],
          rot: Math.floor(n * 6) * (Math.PI / 3),
          tint: stone,
        });
        const key = n > 0.5 ? 'grovePine' : 'groveRound';
        plan.push({ key, x: side * (dressingEdge + 1.5 + n * 0.7), z: z + 2.1, scale: 1.35 + n * 0.3, rot: n * 6.28, tint: leaf(i + 40) });
      }
    }
    // The few props the layout puts inside the field sit near its edges.
    for (const [kind, x, z, scale] of this.mapLayout.props) {
      const n = noise(x * 3.1 + z);
      if (kind === 'rock') {
        plan.push({ key: n > 0.5 ? 'rockC' : 'rockE', x, z, scale: scale * 2.6, rot: n * 6.28, tint: stone });
      } else {
        plan.push({ key: n > 0.35 ? 'treeA' : 'treeB', x, z, scale: scale * 1.75, rot: n * 6.28, tint: leaf(x * z) });
        if (n > 0.6) plan.push({ key: 'rockA', x: x + 0.7, z: z + 0.5, scale: 1.7, rot: n * 9, tint: stone });
      }
    }

    // The horde's camp: a walled yard with an open gate on every road, its barracks and tents behind.
    const campZ = this.mapLayout.routes[0][0][1] - 3.2;
    const wallZ = campZ + 3.3;
    const camp = new THREE.Mesh(
      new THREE.PlaneGeometry(dressingEdge * 2 + 2, 7),
      new THREE.MeshStandardMaterial({ color: 0xa9705a, roughness: 1 })
    );
    camp.rotation.x = -Math.PI / 2;
    camp.position.set(0, 0.02, campZ);
    camp.receiveShadow = true;
    this.combatGroup.add(camp);
    let from = -dressingEdge - 1;
    const gates = this.mapLayout.lanes.map((lane) => ({ x: lane.entryX, half: lane.width / 2 + 0.5 })).sort((a, b) => a.x - b.x);
    for (const gate of [...gates, null]) {
      const to = gate ? gate.x - gate.half : dressingEdge + 1;
      const sections = Math.round((to - from) / 2.2);
      for (let i = 0; i < sections; i++) {
        const length = (to - from) / sections;
        plan.push({ key: 'wall', x: from + (i + 0.5) * length, z: wallZ, scale: 1, stretch: [length / 2, 1.15, 1] });
      }
      if (!gate) break;
      plan.push({ key: 'gate', x: gate.x, z: wallZ, scale: 1, stretch: [gate.half, 1.35, 1] });
      for (const side of [-1, 1]) plan.push({ key: 'flagRed', x: gate.x + side * (gate.half + 0.1), y: 1.2, z: wallZ, scale: 4, rot: -Math.PI / 2 });
      from = gate.x + gate.half;
    }
    plan.push({ key: 'barracksRed', x: -dressingEdge * 0.55, z: campZ - 1.2, scale: 2 });
    plan.push({ key: 'barracksRed', x: dressingEdge * 0.55, z: campZ - 1.2, scale: 2 });
    for (const side of [-1, 1]) {
      plan.push({ key: 'towerRed', x: side * (dressingEdge + 0.8), z: wallZ, scale: 1.7 });
      plan.push({ key: 'tent', x: side * (dressingEdge - 0.6), z: campZ + 0.4, scale: 2.8, rot: side * 0.5 });
      plan.push({ key: 'barrel', x: side * (dressingEdge - 2), z: wallZ - 1, scale: 2.6 });
      plan.push({ key: 'crate', x: side * (dressingEdge - 2.7), z: wallZ - 1.1, scale: 2.8, rot: 0.4 });
    }

    // The village the keep protects, round the back of its courtyard where no road or pad reaches.
    const around = this.mapLayout.plazaRadius + 1.7;
    for (const [i, [key, angle, scale]] of ([['homeB', 0.12, 1.9], ['homeA', 0.55, 1.8], ['well', 0.9, 1.5], ['homeA', 1.2, 1.8]] as const).entries()) {
      for (const side of [-1, 1]) {
        const x = keep.x + side * Math.cos(angle) * around;
        const z = keep.z + 0.4 + Math.sin(angle) * around;
        plan.push({ key: side < 0 && key === 'well' ? 'homeB' : key, x, z, scale, rot: side * -0.35 + noise(i) * 0.5 });
      }
    }
    for (const side of [-1, 1]) plan.push({ key: 'flagBlue', x: keep.x + side * 3.2, y: 0.34, z: keep.z - 2, scale: 4.6, rot: -Math.PI / 2 });
    this.addScenery();

    // 3D Royal HQ Building at the layout's Keep position (it moves between stages now)
    const hqGroup = new THREE.Group();
    hqGroup.position.set(this.mapLayout.keep.x, 0, this.mapLayout.keep.z);

    // Grand stone bastion plinth + glowing defense perimeter ring around HQ
    const hqPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.55, 3.9, 0.36, 12),
      // Light sunlit stone: the old slate grey read as a dark hole under the keep from the high camera.
      new THREE.MeshStandardMaterial({ color: 0xc9bfa8, roughness: 0.85, metalness: 0.05 })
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
    // Set back a little, so the bigger keep does not swallow the soldiers at its gate.
    hqModelSlot.position.set(0, 0.34, 0.7);
    hqGroup.add(hqModelSlot);
    const hqContact = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2).rotateX(-Math.PI / 2), contactShadowMaterial());
    hqContact.position.set(0, 0.38, 0.7);
    hqGroup.add(hqContact);

    // 3D World-Space HQ Health Bar floating above the HQ building
    const hqHpBarGroup = new THREE.Group();
    hqHpBarGroup.position.set(0, 8.4, 0.7);
    hqHpBarGroup.scale.setScalar(0.95);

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
    const badge = cfIconImage('🏰');
    if (badge) hctx.drawImage(badge, 14, 11, 42, 42);
    hctx.fillText('ROYAL HQ', 150, 34);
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

    this.addLoadedCrowds();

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

    const castle = crownfallModels.cloneBuilding('castle', 7.8);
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
    if (kind === 'wall') return { icon: '🧱', title: 'WALL', color: '#a855f7' };
    return { icon: '💰', title: 'GOLD MILL', color: '#34d399' };
  }

  private createBuildPad(cfg: { id: string; slotEn: string; slotAr: string; kind: PadKind; x: number; z: number; costs: number[]; span?: number }): void {
    const group = new THREE.Group();
    // Above the courtyard's disc, which used to hide half of the mill's price square.
    group.position.set(cfg.x, 0.06, cfg.z);

    const displayKind = cfg.kind;
    const vis = this.getPadVisuals(displayKind);
    const labelTex = makePadLabelTexture(vis.icon, vis.title, `🪙${cfg.costs[0]}`, vis.color);
    const labelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 2.2),
      new THREE.MeshBasicMaterial({ map: labelTex, transparent: true })
    );
    labelMesh.rotation.x = -Math.PI / 2;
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
      stand: { progress: 0, cooldown: 0, armed: false },
      lit: true,
      riseT: 1,
      // Towers start out looking up the road.
      aimYaw: Math.PI,
      shotT: 1,
      fireCd: 0.2,
      millCd: 4.5,
      wallSpan: cfg.span ?? 0,
      wallHp: 0,
      wallMaxHp: 0,
      targetMode: 'first',
      upgradePath: 'power',
    });
  }

  // Ranged towers are built by buildRangedTower.
  private getBuildingModelKeyForPad(kind: PadKind): CfBuildingModelKey {
    return kind === 'wall' ? 'wall' : 'windmill';
  }

  /** Adds a renderer for every baked character that has arrived; called again as the rest stream in. */
  private addLoadedCrowds(): void {
    const add = <K,>(into: Map<K, HordeRenderer>, key: K, modelKey: CfCrowdKey, capacity: number) => {
      const model = crownfallModels.crowds[modelKey];
      if (!model || into.has(key)) return;
      const crowd = new HordeRenderer(model, capacity);
      into.set(key, crowd);
      this.combatGroup.add(crowd.mesh);
    };
    for (const spec of CF_HORDE_KINDS) add(this.hordes, spec.kind, spec.model, CF_HORDE_CAPACITY);
    for (const key of Object.values(CF_TOWER_CREW)) if (key) add(this.crews, key, key, CF_CREW_CAPACITY);
  }

  private refreshPadVisuals(pad: BuildPad): void {
    const displayKind = pad.kind;
    const vis = this.getPadVisuals(displayKind);
    const nextCost = pad.level < pad.maxLevel ? `🪙${pad.costs[pad.level]}` : 'MAX';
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
    if (isRangedTowerKind(pad.kind)) {
      this.buildRangedTower(pad);
      return;
    }

    // Use real 3D CC0 KayKit Medieval buildings when loaded!
    const modelKey = this.getBuildingModelKeyForPad(pad.kind);
    const targetH =
      pad.kind === 'wall'
        ? 1.55 + pad.level * 0.28
        : pad.kind === 'mill'
          ? 2.6 + pad.level * 0.35
          : 2.75 + pad.level * 0.55;
    const glbBuilding = crownfallModels.cloneBuilding(modelKey, targetH);
    if (glbBuilding) {
      if (pad.kind === 'wall') {
        // Whole sections side by side, so a wide wall is longer and not stretched.
        const size = new THREE.Box3().setFromObject(glbBuilding).getSize(new THREE.Vector3());
        const sections = Math.max(1, Math.round(pad.wallSpan / size.x));
        const step = pad.wallSpan / sections;
        glbBuilding.scale.x *= step / size.x;
        for (let i = 0; i < sections; i++) {
          const section = i === 0 ? glbBuilding : glbBuilding.clone(true);
          section.position.x = (i - (sections - 1) / 2) * step;
          pad.structureGroup.add(section);
        }
      } else {
        pad.structureGroup.add(glbBuilding);
      }

      if (pad.level >= 2) this.addTierRing(pad);
      return;
    }

    // Procedural fallback if building GLTF hasn't finished streaming
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 });

    if (pad.kind === 'wall') {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(pad.wallSpan, 1.15 + pad.level * 0.32, 0.75), stoneMat);
      wMesh.position.y = (1.15 + pad.level * 0.32) / 2;
      pad.structureGroup.add(wMesh);
    } else if (pad.kind === 'mill') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 1.8 + pad.level * 0.25, 8), stoneMat);
      base.position.y = (1.8 + pad.level * 0.25) / 2;
      pad.structureGroup.add(base);
    }
  }

  /**
   * A ranged tower as the reference draws it: a stout stone tower with an open top. The archer or
   * wizard standing on it is drawn with the crews; the cannon keeps the catapult that comes with the model.
   */
  private buildRangedTower(pad: BuildPad): void {
    const tower = crownfallModels.cloneBuilding('tower_catapult', 2.5);
    // Still streaming: the model subscription builds this pad when the tower arrives.
    if (!tower) return;
    tower.position.y = 0;
    // Wider than it is tall, so it reads as a fighting platform and never hides the road.
    tower.scale.set(1.75, towerStretch(pad.level), 1.75);
    const catapult = tower.getObjectByName('catapult_turret_blue');
    if (catapult) {
      catapult.visible = !CF_TOWER_CREW[pad.kind as CfRangedTowerKind];
      catapult.scale.setScalar(1.25);
      catapult.rotation.y = pad.aimYaw;
    }
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), contactShadowMaterial());
    contact.position.y = 0.01;
    pad.structureGroup.add(tower, contact);
    if (pad.level >= 2) this.addTierRing(pad);
  }

  /** A glowing ring at the foot of an upgraded building: blue at level 2, gold at level 3. */
  private addTierRing(pad: BuildPad): void {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.07, 8, 24),
      new THREE.MeshStandardMaterial({
        color: pad.level >= 3 ? 0xfbbf24 : 0x38bdf8,
        emissive: pad.level >= 3 ? 0xd97706 : 0x0284c7,
        emissiveIntensity: 0.65,
        metalness: 0.8,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    pad.structureGroup.add(ring);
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
    this.waveEnemiesLeftToSpawn = cfWaveEnemyCount(stage.stage, waveNum);
    this.spawnTimer = 0.6;
    this.companyLane = Math.floor(Math.random() * this.mapLayout.lanes.length);
    this.showWaveBanner(`WAVE ${waveNum}`, `${waveNum} / ${this.totalWaves} • HOLD THE KEEP`);
    sound.playSfx('cf_horn');
    sound.haptic([18, 40, 18]);
    this.emitFloating(new THREE.Vector3(0, 3.2, -6), `⚔️ WAVE ${waveNum}`, '#fbbf24', true);

    const isFinalWave = this.runMode === 'campaign' && waveNum === this.totalWaves && stage.hasBoss;
    const isEndlessBoss = this.runMode === 'endless' && waveNum % 3 === 0;
    if (isFinalWave || isEndlessBoss) {
      const bossLane = this.mapLayout.lanes[Math.floor(this.mapLayout.laneCount / 2)] || this.mapLayout.lanes[0];
      this.spawnEnemy('boss', bossLane.entryX, -21);
      const kingdom = getCfKingdomById(stage.chapterId);
      this.emitFloating(new THREE.Vector3(bossLane.entryX, 4.0, -14), `👑 ${kingdom.bossNameEn}`, '#ef4444', true);
      sound.setMusicMode('boss', CF_MUSIC_ID);
      sound.playSfx('cf_horn', { pitchScale: 0.75, force: true });
      sound.haptic([45, 30, 70]);
    }
  }

  private spawnEnemy(kind: EnemyKind, x: number, z: number, lateral = 0): void {
    const stage = this.currentStage!;
    const tuning = getWaveTuning(stage.stage, this.wave, this.hardcore);
    const scale = tuning.hpMultiplier * cfStageHpTrim(stage.stage);

    // A horde kind needs only a transform: the soldier itself is drawn by its HordeRenderer.
    const rig: MedievalEnemyRig = this.hordes.has(kind) ? { root: new THREE.Group(), hitMeshes: [] } : createMedievalEnemyRig(kind);
    const air = isAirEnemy(kind);
    const hoverY = air ? 2.15 : 0;
    rig.root.position.set(x, hoverY, z);
    let groundShadow: THREE.Mesh | null = null;
    // The bat casts its own shadow; only the stand-in shown before it loads needs a disc.
    if (air && !this.hordes.has(kind)) {
      groundShadow = new THREE.Mesh(this.flyerShadowGeometry, this.flyerShadowMaterial);
      groundShadow.rotation.x = -Math.PI / 2;
      groundShadow.position.set(0, 0.04 - hoverY, 0);
      groundShadow.renderOrder = 1;
      rig.root.add(groundShadow);
    }
    this.combatGroup.add(rig.root);

    const base = CF_ENEMY_STATS[kind];
    const hp = Math.round(base.hp * scale);
    const laneIndex = getRouteLaneIndex(this.routes, x - lateral);
    const routeIndex = z > -18 ? getNearestForwardWaypointIndex(this.routes, laneIndex, x, z) : 0;
    const enemy: CfEnemy = {
      id: this.nextId++,
      kind,
      laneIndex,
      routeIndex,
      lateral,
      rig,
      air,
      hoverY,
      groundShadow,
      telegraphTimer: 0,
      hp,
      maxHp: hp,
      speed: base.speed * tuning.speedMultiplier * stage.enemySpeedScale,
      dmg: Math.round(base.dmg * tuning.damageMultiplier),
      rewardCoins: base.reward,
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

  private getTowerStats(
    kind: PadKind,
    level: number,
    stage: number,
    upgradePath: CfTowerUpgradePath
  ): CfTowerStats {
    return cfTowerStats(kind, level, stage, upgradePath);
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
    const outOfReach = z < this.kingMinZ + 1;
    const spawnX = THREE.MathUtils.clamp(x, -7.2, 7.2);
    const spawnZ = THREE.MathUtils.clamp(z, this.kingMinZ, 8.6);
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

  private spawnBurst(x: number, y: number, z: number, color: number, count = 6): void {
    this.fx.sparks(x, y, z, color, count);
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
    this.refreshPadVisuals(pad);
    pad.riseT = 0;
    this.fx.dust(pad.x, pad.z, 0xe8d3a8, 10, 1.8);
    this.fx.ring(pad.x, pad.z, 0xfde68a, 2.4);
    this.fx.sparks(pad.x, 1.4, pad.z, 0xfbbf24, 12);
    this.emitFloating(new THREE.Vector3(pad.x, 2.5, pad.z), `${this.getPadVisuals(pad.kind).icon} Lv.${pad.level}!`, '#34d399', true);
    sound.playSfx('cf_build', { force: true });
    sound.haptic([20, 20, 25]);
    this.emitHud();
    return true;
  }

  public triggerRally(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded || this.rallyCooldown > 0) return;
    this.rallyCooldown = 22;
    this.towerOverdriveTimer = Math.max(this.towerOverdriveTimer, 5.5);
    for (const pad of this.pads) if (pad.level > 0) this.fx.ring(pad.x, pad.z, 0xfbbf24, 2.2, 0.6);
    this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '⚔️ ROYAL RALLY!', '#fbbf24', true);
    sound.playSfx('cf_horn', { force: true });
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
    sound.playSfx('cf_build', { force: true });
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
    sound.playSfx('cf_horn', { pitchScale: 1.25, force: true });
    sound.playSfx('cf_boulder', { force: true });
    sound.haptic([35, 25, 55]);

    this.fx.ring(this.kingX, this.kingZ, 0xfde68a, 9, 0.8);
    this.fx.ring(this.kingX, this.kingZ, 0xffffff, 5, 0.5);
    const h = this.currentHero;
    const baseDmg = getCfEffectiveWeaponDmg(this.currentWeapon!, this.currentWeaponLevel) * 4.4;

    if (h.id === 'arthur') {
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '🏹 GOLDEN ARROW STORM!', '#fbbf24', true);
      for (const e of this.enemies) {
        if (!e.dying) this.damageEnemy(e, baseDmg, true);
      }
    } else if (h.id === 'lyra') {
      this.frostTimer = 6.0;
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '❄️ FROSTBITE VOLLEY!', '#38bdf8', true);
    } else if (h.id === 'magnus') {
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '⚔️ ROYAL VANGUARD!', '#ef4444', true);
      // The hero fights alone (Crownfall plan, decision 5): the vanguard is a blow, not summoned knights.
      for (const e of this.enemies) {
        if (!e.dying && Math.hypot(e.rig.root.position.x - this.mapLayout.keep.x, e.rig.root.position.z - this.mapLayout.keep.z) < 9) {
          this.damageEnemy(e, baseDmg * 1.3, true);
        }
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
    sound.playSfx('cf_magic', { pitchScale: 0.75, force: true });
    this.perkOfferPending = false;
    this.perkOffersTaken += 1;
    this.perkOfferHand = null;
    sound.unlock();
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
      this.towerOverdriveTimer = Math.max(this.towerOverdriveTimer, 12);
      this.emitFloating(new THREE.Vector3(this.kingX, 2.8, this.kingZ), '🥁 WAR DRUMS!', '#fbbf24', true);
    } else {
      this.emitFloating(new THREE.Vector3(this.kingX, 2.8, this.kingZ), '✨ PERK ACTIVE!', '#fbbf24', true);
    }
    this.paused = false;
    this.emitHud();
  }

  /**
   * Opens a perk drop from the HUD chip: the hand for the player, or null when none is owed.
   * Same rules as Last Stand (`src/game/perkOffer.ts`): the engine only raises the flag, the
   * player opens it when it suits them, and reopening shows the same hand.
   */
  public offerPerkChoices(): PerkDef[] | null {
    if (this.runEnded || !this.perkOfferPending) return null;
    const choices = offerHand(this.perkOfferHand, CF_PERKS, this.activePerks);
    if (choices.length === 0) {
      this.perkOfferPending = false;
      this.perkOfferHand = null;
      this.emitHud();
      return null;
    }
    this.perkOfferHand = choices;
    this.paused = true;
    this.endDrag();
    return choices;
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
    const chest = e.rig.root.position.y + (e.kind === 'boss' ? 1.8 : 0.9);
    this.fx.hit(ex, chest, ez, crit ? 0xffd84a : 0xffffff, crit ? 1.3 : 0.8);
    this.fx.sparks(ex, chest, ez, crit ? 0xfde047 : 0xffe9c9, crit ? 5 : 2);
    if (e.rig.hpBar) e.rig.hpBar.scale.x = Math.max(0.01, e.hp / e.maxHp);
    if (crit || e.kind === 'boss') {
      this.emitFloating(
        new THREE.Vector3(ex, e.kind === 'boss' ? 3.5 : 1.8, ez),
        crit ? `${finalDmg}!` : `${finalDmg}`,
        crit ? '#fde047' : '#ffffff',
        crit
      );
    }
    sound.playSfx('cf_hit', { gainScale: crit ? 1.3 : 0.8 });
    if (crit) sound.haptic(8);

    if (e.hp <= 0) {
      e.dying = true;
      e.deathTimer = 0.45;
      this.kills += 1;
      const share = 1 / cfRankSize(e.kind);
      this.rankKills += share;
      // A drop is owed at 15 ranks, then every 20, while there is a card left to deal.
      if (!this.perkOfferPending && perkOfferDue(this.rankKills, this.perkOffersTaken) && !perksExhausted(CF_PERKS, this.activePerks)) {
        this.perkOfferPending = true;
        this.perkOfferHand = null;
        this.emitFloating(new THREE.Vector3(this.kingX, 2.9, this.kingZ), '🎁 ROYAL BOON', '#fbbf24', true);
        sound.haptic([14, 20, 14]);
      }
      this.ultimateCharge = Math.min(100, this.ultimateCharge + (e.kind === 'boss' ? 40 : 5 * share));
      sound.playSfx('cf_down', { pitchScale: e.kind === 'boss' ? 0.65 : 1 });
      this.goldOwed += e.rewardCoins;
      if (this.goldOwed >= 3) {
        const drop = Math.floor(this.goldOwed);
        this.goldOwed -= drop;
        this.spawnCoins(ex, ez, drop);
      }
      this.fx.dust(ex, ez, 0xe8d3a8, 3);
      if (e.kind === 'boss') {
        this.fx.explosion(ex, ez, 2.2);
        this.fx.ring(ex, ez, 0xfbbf24, 6, 0.7);
      }
      if (e.kind === 'boss') {
        this.bossKilledThisRun = true;
        this.bossEntity = null;
        sound.playSfx('cf_boulder', { pitchScale: 0.8, force: true });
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
        ? Math.round(35 + this.rankKills * 1.6 + this.wave * 22)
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
    sound.setMusicMode('lobby', CF_MUSIC_ID);
    this.onRunEnd({
      victory,
      stageNumber: this.runMode === 'endless' ? this.wave : stage.stage,
      mode: this.runMode,
      hardcore: this.hardcore,
      kills: Math.round(this.rankKills),
      soldiersKilled: this.kills,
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
      perkReady: this.perkOfferPending && !this.runEnded,
      repairCooldown: Number(this.repairCooldown.toFixed(1)),
      hqUnderAttack: this.hqUnderAttackSec > 0,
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
        this.hqGroup.position.x = this.mapLayout.keep.x + shake;
      } else {
        this.hqGroup.position.x = this.mapLayout.keep.x;
      }
      if (this.hqHpBarGroup) {
        this.hqHpBarGroup.quaternion.copy(this.camera.quaternion);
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
      const fieldHalfWidth = this.fieldHalfWidth();
      this.kingX = THREE.MathUtils.clamp(this.kingX + nx * spd * dt, -fieldHalfWidth, fieldHalfWidth);
      this.kingZ = THREE.MathUtils.clamp(this.kingZ + nz * spd * dt, this.kingMinZ, this.mapLayout.keep.z - 2.4);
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
          CF_HERO_DAMAGE_SCALE;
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
        sound.playSfx('cf_bow');
      }
    }

    // 3. Stand-on-pad building + tower firing + gold mill
    const kingMoving = mag > 0.06;
    for (const pad of this.pads) {
      const canAfford = pad.level < pad.maxLevel && this.battleCoins >= pad.costs[pad.level];
      const onPad = Math.hypot(this.kingX - pad.x, this.kingZ - pad.z) <= CF_PAD_STAND_RADIUS;
      const built = stepPadStand(pad.stand, onPad, kingMoving, canAfford, dt);
      pad.progressRing.visible = pad.stand.progress > 0.02;
      pad.progressRing.scale.setScalar(Math.max(0.08, pad.stand.progress));
      if (built) this.buildAtPad(pad.id);

      // A pad the player can pay for is lit and pulses; one they cannot is dimmed, so the board
      // itself says where the gold should go.
      if (canAfford !== pad.lit) {
        pad.lit = canAfford;
        const labelMat = pad.labelMesh.material as THREE.MeshBasicMaterial;
        // Dimmed by fading, not greying: a grey dashed square vanishes into the grass.
        labelMat.opacity = canAfford || pad.level >= pad.maxLevel ? 1 : 0.62;
      }
      const glowMat = pad.glowRing.material as THREE.MeshBasicMaterial;
      if (canAfford) {
        glowMat.opacity = onPad ? 0.95 : 0.45 + Math.sin(nowSec * 6.5) * 0.35;
        glowMat.color.setHex(onPad ? 0xfde047 : 0x34d399);
        pad.glowRing.scale.setScalar(1 + Math.sin(nowSec * 5) * 0.05);
      } else {
        glowMat.opacity = 0;
      }

      // A new or upgraded building rises out of the pad with a small overshoot.
      if (pad.riseT < 1) {
        pad.riseT = Math.min(1, pad.riseT + dt / 0.42);
        const u = pad.riseT - 1; // easeOutBack
        pad.structureGroup.scale.set(1, Math.max(0.02, 1 + 2.70158 * u ** 3 + 1.70158 * u ** 2), 1);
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
            pad.aimYaw = Math.atan2(target.rig.root.position.x - pad.x, target.rig.root.position.z - pad.z);
            pad.shotT = 0;
            sound.playSfx(CF_TOWER_SOUND[pad.kind], { gainScale: 0.6, pitchScale: pad.kind === 'mage' ? 0.8 : pad.kind === 'ballista' ? 0.85 : 1 });
            const catapult = pad.structureGroup.getObjectByName('catapult_turret_blue');
            if (catapult) catapult.rotation.y = pad.aimYaw;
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

    // 4. Spawn Wave Raiders
    if (this.waveEnemiesLeftToSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.length < CF_MAX_ALIVE) {
        const lanes = this.mapLayout.lanes;
        // A whole company takes one road, so it reads as a column and the player can go and meet it.
        if (this.waveEnemiesLeftToSpawn % CF_COMPANY_RANKS === 0) this.companyLane = Math.floor(Math.random() * lanes.length);
        this.waveEnemiesLeftToSpawn -= 1;
        const stageNum = this.currentStage?.stage || 1;
        this.spawnTimer = cfSpawnDelay(
          getWaveTuning(stageNum, this.wave, this.hardcore).spawnInterval / cfRoadDensity(stageNum, this.wave),
          this.waveEnemiesLeftToSpawn
        );
        const lane = lanes[this.companyLane] || lanes[0];
        const kind = getEnemyKindForWave(stageNum, this.wave, Math.random(), this.runMode === 'endless', {
          air: Boolean(this.currentStage?.airWaves),
        });
        const rank = cfRankSize(kind);
        const gap = Math.min(0.72, (lane.width * 0.72) / Math.max(1, rank - 1));
        const startZ = -20 - Math.random() * 0.8;
        for (let i = 0; i < rank; i++) {
          const lateral = rank > 1 ? (i - (rank - 1) / 2) * gap : (Math.random() - 0.5) * 1.2;
          this.spawnEnemy(kind, lane.entryX + lateral, startZ - Math.random() * 0.35, lateral);
        }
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
      if (a.trailTimer <= 0 && a.life > 0.08) {
        const trailColor = (a.mesh.material as THREE.MeshBasicMaterial).color.getHex();
        this.fx.trail(a.mesh.position.x, a.mesh.position.y, a.mesh.position.z, trailColor);
        a.trailTimer = 0.04;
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
              if (a.towerKind === 'cannon') {
                sound.playSfx('cf_boulder', { gainScale: 0.7 });
                this.fx.explosion(e.rig.root.position.x, e.rig.root.position.z, a.splashRadius / 2.2);
              } else {
                this.fx.ring(e.rig.root.position.x, e.rig.root.position.z, (a.mesh.material as THREE.MeshBasicMaterial).color.getHex(), a.splashRadius);
              }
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

    // 7. Update Enemies — ALL enemies march toward and try to destroy the Royal HQ!
    const wallPad = this.pads.find((p) => p.kind === 'wall');
    const frostMult = this.frostTimer > 0 ? 0.3 : 1.0;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dying) {
        e.deathTimer -= dt;
        animateMedievalEnemy(e.rig, dt, 'death', nowSec, e.phase);
        if (this.hordes.has(e.kind)) {
          // Knocked back up the road, spinning, and gone by the time it would land.
          const t = 1 - Math.max(0, e.deathTimer) / 0.45;
          e.rig.root.position.y = Math.sin(t * Math.PI) * 1.1;
          e.rig.root.position.z -= 3.2 * dt;
          e.rig.root.rotation.y += 11 * dt;
          e.rig.root.scale.setScalar(1 - t * t * 0.85);
        } else if (!e.rig.usesGlb) {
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

      // Check central Barricade Wall (it closes every road). Flyers go over it.
      if (!e.air && wallPad && wallPad.level > 0 && wallPad.wallHp > 0 && Math.abs(ex - wallPad.x) < wallPad.wallSpan / 2 + 0.1 && ez > wallPad.z - 1.2 && ez < wallPad.z + 0.4) {
        animateMedievalEnemy(e.rig, dt, 'attack', nowSec, e.phase);
        if (e.attackCd <= 0) {
          e.attackCd = 0.85;
          wallPad.wallHp -= currentEnemyDamage;
          this.fx.dust(ex, wallPad.z - 0.4, 0xd6d3d1, 1);
          if (wallPad.wallHp <= 0) {
            for (let k = -2; k <= 2; k++) this.fx.dust(wallPad.x + (k * wallPad.wallSpan) / 5, wallPad.z, 0xc9c4bd, 4, 2);
          }
          if (wallPad.wallHp <= 0) {
            wallPad.level = Math.max(0, wallPad.level - 1);
            wallPad.wallHp = wallPad.level > 0 ? 160 * wallPad.level : 0;
            this.refreshPadVisuals(wallPad);
            this.emitFloating(new THREE.Vector3(wallPad.x, 2.2, wallPad.z), '🧱 WALL BREACHED!', '#f87171', true);
            this.emitHud();
          }
        }
        continue;
      }

      // Follow lane route directly to the Royal HQ building!
      const [tx, tz] = getRouteWaypoint(this.routes, e.laneIndex, e.routeIndex);
      // Each soldier keeps its own file, offset square to the road, so ranks stay abreast round the bends.
      const [px, pz] = getRouteWaypoint(this.routes, e.laneIndex, e.routeIndex - 1);
      const [qx, qz] = getRouteWaypoint(this.routes, e.laneIndex, e.routeIndex + 1);
      const roadLen = Math.hypot(qx - px, qz - pz) || 1;
      const dx = tx + ((qz - pz) / roadLen) * e.lateral - ex;
      const dz = tz - ((qx - px) / roadLen) * e.lateral - ez;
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
          sound.playSfx('cf_gate');
          this.fx.hit(ex, 1, ez + 0.7, 0xffb066);
          this.fx.dust(ex, ez + 0.9, 0xcfc6b8, 1);
          sound.haptic(18);
          this.emitFloating(new THREE.Vector3(this.mapLayout.keep.x, 3.8, this.mapLayout.keep.z - 0.6), `-${currentEnemyDamage} 🏰 HQ`, '#f87171', true);
          if (this.keepHp <= 0) {
            this.keepHp = 0;
            this.updateHqHpVisual();
            for (const [ox, oz] of [[0, 0], [-1.8, -1], [1.7, -0.6], [0.4, 1.6]]) this.fx.explosion(this.mapLayout.keep.x + ox, this.mapLayout.keep.z + oz, 2);
            sound.playSfx('cf_boulder', { pitchScale: 0.8, force: true });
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
        const dz = b.rig.root.position.z - a.rig.root.position.z;
        if (dz > 0.78 || dz < -0.78) continue;
        const dx = b.rig.root.position.x - a.rig.root.position.x;
        const room = cfRankSize(a.kind) > 1 && cfRankSize(b.kind) > 1 ? 0.55 : 0.78;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < room) {
          const push = (room - dist) * sepStrength;
          const nx = dx / dist;
          const nz = dz / dist;
          a.rig.root.position.x -= nx * push;
          a.rig.root.position.z -= nz * push;
          b.rig.root.position.x += nx * push;
          b.rig.root.position.z += nz * push;
        }
      }
    }

    // Dust off the road: a few puffs a second over the whole column, however long it is.
    this.dustTimer -= dt;
    if (this.dustTimer <= 0 && this.enemies.length > 0) {
      this.dustTimer = Math.max(0.05, 0.5 / this.enemies.length);
      const e = this.enemies[Math.floor(Math.random() * this.enemies.length)];
      if (!e.dying && !e.air) this.fx.dust(e.rig.root.position.x, e.rig.root.position.z, 0xe2c793);
    }

    // Write every foot soldier into its kind's column: one draw per kind however many march.
    for (const horde of this.hordes.values()) horde.count = 0;
    for (const e of this.enemies) {
      const horde = this.hordes.get(e.kind);
      // A soldier spawned before its crowd arrived still walks as its own rig.
      if (!horde || e.rig.hitMeshes.length > 0 || horde.count >= horde.capacity) continue;
      const i = horde.count;
      horde.count = i + 1;
      const root = e.rig.root;
      const kindScale = CF_HORDE_KINDS.find((k) => k.kind === e.kind)!.scale;
      horde.setInstance(i, root.position.x, root.position.z, root.rotation.y, root.scale.x * kindScale, e.phase, root.position.y);
    }
    for (const horde of this.hordes.values()) {
      horde.update(nowSec);
      horde.flush();
    }

    // Tower crews: each plays its shooting clip once per shot, then holds its aim.
    for (const crew of this.crews.values()) crew.count = 0;
    for (const pad of this.pads) {
      if (pad.level === 0 || !isRangedTowerKind(pad.kind)) continue;
      pad.shotT = Math.min(1, pad.shotT + dt / CF_CREW_SHOT_SEC);
      const crewKey = CF_TOWER_CREW[pad.kind];
      const crew = crewKey && this.crews.get(crewKey);
      if (!crew || crew.count >= crew.capacity) continue;
      const i = crew.count;
      crew.count = i + 1;
      const deckY = CF_TOWER_DECK_Y * towerStretch(pad.level) * pad.structureGroup.scale.y;
      crew.setInstance(i, pad.x, pad.z, pad.aimYaw, CF_CREW_SCALE, (pad.shotT % 1) * Math.PI * 2, deckY);
    }
    for (const crew of this.crews.values()) {
      crew.update(0, 0);
      crew.flush();
    }

    // 8. Gold on the ground: it waits for the hero to walk near, then flies in. Gold left
    // lying a while flies in by itself, so no kill's gold is ever lost, only slower.
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life -= dt;
      c.mesh.rotation.z += dt * 5;
      const dx = this.kingX - c.mesh.position.x;
      const dz = this.kingZ - c.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < CF_COIN_MAGNET_RADIUS || c.mesh.position.z < this.kingMinZ || c.life < 3.5) c.magnet = true;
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
        c.mesh.position.z = THREE.MathUtils.clamp(c.mesh.position.z + c.vz * dt, this.kingMinZ - 0.3, 9.0);
        c.mesh.position.y = Math.max(0.32, c.mesh.position.y + c.vy * dt);
        if (c.mesh.position.y <= 0.33) {
          c.vx *= 0.8;
          c.vz *= 0.8;
        }
      }
      if (dist < 1.15 || c.life <= 0) {
        this.battleCoins += c.value;
        sound.playSfx('cf_coin');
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

    // 9. Effects
    this.fx.update(dt);

    // The camera eases after the hero at a fixed height and angle: it follows, it never shakes.
    const pose = this.combatCameraPose();
    const ease = Math.min(1, dt * 3.2);
    this.camera.position.set(
      THREE.MathUtils.lerp(this.camera.position.x, pose.x, ease),
      pose.y,
      THREE.MathUtils.lerp(this.camera.position.z, pose.z, ease)
    );
    this.camera.lookAt(this.camera.position.x, 0, this.camera.position.z - (pose.z - pose.lookZ));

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
    for (const group of [this.scenery, this.lobbyScenery]) if (group) disposeScenery(group);
    this.renderer.dispose();
    this.arrowGeometry.dispose();
    this.coinGeometry.dispose();
    this.coinMaterial.dispose();
    this.flyerShadowGeometry.dispose();
    this.flyerShadowMaterial.dispose();
    for (const material of this.arrowMaterials.values()) material.dispose();
    this.fx.dispose();
    this.arrowMaterials.clear();
    if (el.parentNode === this.container) {
      this.container.removeChild(el);
    }
  }
}
