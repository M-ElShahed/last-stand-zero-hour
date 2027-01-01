import * as THREE from 'three';
import type { GateCard } from './GateCard';
import type { ZombieArchetype, ZombieRig } from '../characterMesh';
import type { Plating } from '../armorPlating';

/**
 * The entities the combat loop works on. Moved out of GameEngine.ts by PR 1B exactly as they were:
 * same fields, same optionality, same types, only exported so the engine modules can share them.
 */

export interface ZombieEntity {
  id: number;
  type: ZombieArchetype;
  rig: ZombieRig;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  radius: number;
  seed: number;
  hitFlashTimer: number;
  burnTimer?: number;
  burnDps?: number;
  flinch: number;
  knockbackCd: number;
  dying: boolean;
  deathTimer: number;
  deathVel: THREE.Vector3;
  /** Direction the body falls: the sign of x is which way it tips. See deathFall.ts. */
  deathSpin: THREE.Vector3;
  /** Seconds since the death started, for the fall. */
  deathElapsed?: number;
  attackCooldown: number;
  specialTimer: number;
  // Charger state machine
  chargeState?: 'approach' | 'telegraph' | 'charging' | 'done';
  chargeTimer?: number;
  chargeBeam?: THREE.Mesh;
  /** Ambush Chargers carry heavy frontal rush armor so stationary bursts cannot erase them head-on. */
  ambushArmored?: boolean;
  // Boss enrage & phase tracking
  bossAge?: number;
  /** Seconds to the next footfall while it walks on. */
  bossStepTimer?: number;
  /** Set once it has reached its standoff and hit the ground. */
  bossArrived?: boolean;
  bossEnraged?: boolean;
  bossPatternToggle?: number;
  bossPhase?: 1 | 2 | 3;
  /** Which Endless boss this is. Campaign bosses leave it undefined. */
  bossEndlessKind?: 'mini' | 'main';
  /** The boss's ordinal within its kind, so a main boss can read "Mk II" on screen. */
  bossEndlessMark?: number;
  bossPhaseElapsed?: number;
  bossPhaseShielded?: boolean;
  bossPhaseAnnouncementShown?: boolean;
  bossBaseSpeed?: number;
  bossFollowUpTimer?: number;
  bossFollowUpLaneX?: number;
  bossThrowTimer?: number;
  bossSlamTimer?: number;
  /** Set on a boss escort: the lane it holds and the boss it walks ahead of. */
  escortLane?: number;
  escortOf?: number;
  /** Armour plate in front of the health; only plated archetypes carry one. */
  plating?: Plating;
  breached: boolean;
}

export interface BulletEntity {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  originX: number;
  damage: number;
  crit: boolean;
  pierceLeft: number;
  isArmorPiercing: boolean;
  knockback: number;
  explosive: boolean;
  life: number;
  hitIds: Set<number>;
  /** The weapon that fired this bullet, so a gate is charged by fire rate and pellets, not by count. */
  pellets: number;
  fireRate: number;
  isSquad: boolean;
}

export interface GateEntity {
  id: number;
  pairId?: number;
  group: THREE.Group;
  panelMesh: THREE.Mesh;
  topGlowMat: THREE.MeshBasicMaterial;
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  kind: 'firerate' | 'squad' | 'damage' | 'heal' | 'explosive' | 'trap';
  value: number;
  /** The value the gate was created with: the start of its charge, and what the bar measures from. */
  chargeStart: number;
  /** What the bar is currently drawn at, which eases toward the charge rather than jumping to it. */
  displayCharge?: number;
  /** The charge one trigger pull delivers with the current weapon, for the pulls-left counter. */
  pullCharge?: number;
  /** Hero recruit gates: who the gate offers once its lock is shot open. */
  heroId?: string;
  /** Squad gates: whose card hangs on the gate, which is who joins. */
  cardHeroId?: string;
  card?: GateCard;
  /** Remaining lock hit points; the gate cannot be taken while this is above zero. */
  lockHp?: number;
  lockMaxHp?: number;
  step: number;
  z: number;
  x: number;
  width: number;
  triggered: boolean;
  pulse: number;
}

export interface BarrelEntity {
  mesh: THREE.Group;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  exploded: boolean;
}

export interface CrateEntity {
  group: THREE.Group;
  hpBarFill: THREE.Mesh;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  broken: boolean;
}

export interface ParticleEntity {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scaleRate: number;
  gravity: number;
}

export interface HazardEntity {
  mesh: THREE.Mesh;
  shape: 'circle' | 'lane';
  x: number;
  z: number;
  radius: number; // circle radius or lane half-width
  timer: number;
  maxTimer: number;
  damage: number;
  leavesAcidPool?: boolean;
  label?: string;
  detonated: boolean;
}

export interface AcidPoolEntity {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  radius: number;
  life: number;
  tickTimer: number;
}

export interface GrenadeEntity {
  mesh: THREE.Mesh;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  t: number;
  duration: number;
  isAcidSpit?: boolean;
  acidRadius?: number;
  acidDamage?: number;
}

