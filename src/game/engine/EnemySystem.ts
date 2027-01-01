import * as THREE from 'three';
import { createZombieRig, resetZombieRig, type ZombieArchetype, type ZombieRig } from '../characterMesh';
import { createPlating, platingPoolFor } from '../armorPlating';
import { disposeTransientRoot } from './disposal';
import type { ZombieEntity } from './entityTypes';
import { LIBERATION_BOSS_BASE_HP } from '../bossPhases';
import { bossHpForStage } from './bossHp';

/**
 * Enemy construction: the rig pool and the per-archetype stat table.
 *
 * Moved out of GameEngine.ts by PR 1B with every number unchanged - the base HP, the walk speeds,
 * the melee percentages, the stage and wave health scaling, the breach ramp and the brute's plating.
 */

/** Rigs are pooled per archetype, so a run does not build a new skeleton for every zombie. */
export interface EnemyPoolWorld {
  combatGroup: THREE.Group;
  zombiePool: Map<ZombieArchetype, ZombieRig[]>;
}

export function acquireZombieRig(world: EnemyPoolWorld, type: ZombieArchetype): ZombieRig {
  const bucket = world.zombiePool.get(type);
  if (bucket && bucket.length > 0) {
    // Oldest first, so a wave does not keep getting the zombie that just died.
    const reused = bucket.shift()!;
    reused.root.visible = true;
    return reused;
  }
  const created = createZombieRig(type);
  world.combatGroup.add(created.root);
  return created;
}

export function releaseZombie(world: EnemyPoolWorld, z: ZombieEntity): void {
  if (z.chargeBeam) {
    world.combatGroup.remove(z.chargeBeam);
    disposeTransientRoot(z.chargeBeam);
    z.chargeBeam = undefined;
  }
  resetZombieRig(z.rig);
  let bucket = world.zombiePool.get(z.type);
  if (!bucket) {
    bucket = [];
    world.zombiePool.set(z.type, bucket);
  }
  bucket.push(z.rig);
}

export interface EnemyStatInput {
  id: number;
  type: ZombieArchetype;
  rig: ZombieRig;
  /** The stage being played, or null outside a campaign stage. */
  stage: { stage: number; zombieHpScale: number; zombieSpeedScale: number; isChapterBoss?: boolean } | null;
  runMode: 'campaign' | 'endless';
  wave: number;
  normalMaxHp: number;
  roadSpeed: number;
  /** Endless only: which boss this is. Absent means a main boss, which keeps the wave curve. */
  bossKind?: 'mini' | 'main';
}

/** One enemy, with its archetype stats and the stage's scaling applied. */
export function buildZombieEntity(input: EnemyStatInput): ZombieEntity {
  const { id, type, rig, stage, runMode, wave, normalMaxHp, roadSpeed, bossKind } = input;
  const stageScale = stage ? stage.zombieHpScale : 1;
  const waveScale = runMode === 'endless' ? Math.pow(1.12, wave - 1) : 1;
  const totalHpScale = stageScale * waveScale;
  const speedScale = stage ? stage.zombieSpeedScale : 1;

  // Melee damage ramps with the stage instead of landing at full weight on stage 1: one breach
  // costs ~11% of max HP in stage 1 and reaches the intended 22-42% band by stage 15.
  const breachRamp = 0.5 + 0.5 * Math.min(1, ((stage ? stage.stage : 1) - 1) / 14);
  let baseHp = 72;
  /** Bosses come back from `bossMaxHp` already scaled; everything else scales at the end. */
  let bossTotalHp: number | null = null;
  let ownWalkSpeed = 3.0;
  let damage = Math.round(normalMaxHp * 0.23);
  let radius = 0.68;

  if (type === 'runner') {
    baseHp = 52;
    ownWalkSpeed = 5.4;
    damage = Math.round(normalMaxHp * 0.25);
    radius = 0.6;
  } else if (type === 'charger') {
    baseHp = 195;
    ownWalkSpeed = 4.6;
    damage = Math.round(normalMaxHp * 0.36);
    radius = 0.85;
  } else if (type === 'spitter') {
    baseHp = 80;
    ownWalkSpeed = 2.4;
    damage = Math.round(normalMaxHp * 0.22);
    radius = 0.72;
  } else if (type === 'bloater') {
    baseHp = 148;
    ownWalkSpeed = 2.3;
    damage = Math.round(normalMaxHp * 0.38);
    radius = 0.95;
  } else if (type === 'shielder') {
    baseHp = 165;
    ownWalkSpeed = 2.2;
    damage = Math.round(normalMaxHp * 0.28);
    radius = 0.92;
  } else if (type === 'brute') {
    baseHp = 245;
    ownWalkSpeed = 2.3;
    damage = Math.round(normalMaxHp * 0.32);
    radius = 1.05;
  } else if (type === 'boss') {
    // The formula lives in bossHp.ts so a balance harness can read it without a rig or a renderer.
    // It already carries the stage and wave scaling, so the shared multiply below skips bosses.
    bossTotalHp = bossHpForStage(stage, runMode, wave, LIBERATION_BOSS_BASE_HP, bossKind);
    ownWalkSpeed = 1.75;
    damage = Math.round(normalMaxHp * 0.22);
    radius = 1.7;
  }

  // Telegraphed specials (charger/bloater/boss) hit hard enough in Stage 1 to punish standing
  // still inside their red warning zone, while regular melee breaches still ramp by stage.
  damage =
    type === 'charger' || type === 'bloater' || type === 'boss'
      ? damage
      : Math.round(damage * breachRamp);
  const maxHp = bossTotalHp ?? Math.round(baseHp * totalHpScale);
  return {
    id,
    type,
    rig,
    hp: maxHp,
    maxHp,
    speed: (roadSpeed + ownWalkSpeed) * speedScale,
    damage,
    radius,
    seed: Math.random() * 10,
    hitFlashTimer: 0,
    flinch: 0,
    knockbackCd: 0,
    dying: false,
    deathTimer: 0,
    deathVel: new THREE.Vector3(),
    deathSpin: new THREE.Vector3(),
    attackCooldown: 0,
    specialTimer: type === 'boss' ? 2.2 : 2.4,
    chargeState: type === 'charger' ? 'approach' : undefined,
    chargeTimer: 0,
    bossAge: type === 'boss' ? 0 : undefined,
    bossEnraged: false,
    bossPatternToggle: 0,
    bossThrowTimer: type === 'boss' ? 4.8 : undefined,
    bossSlamTimer: type === 'boss' ? 0 : undefined,
    plating: type === 'brute' ? createPlating(platingPoolFor(maxHp)) : undefined,
    breached: false,
  };
}
