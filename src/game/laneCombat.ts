import { calculateTacticalProfile, chooseTacticalEnemy } from './tacticalDirector';
import { ammoConfigFor, consumeRound, createAmmoState, startReload, tickAmmo } from './weaponAmmo';

/**
 * Pure, renderer-free core lane combat rules & deterministic Cairo simulator (PR 2C).
 *
 * Keeps lane commitment distances, dodgeable hit envelopes, firing corridor width,
 * and telegraphed lane-rush constants in one shared source of truth imported by both
 * GameEngine and `scripts/test-core-loop.mjs`.
 */

export const ROAD_LANE_HALF_WIDTH = 3.45;
export const PLAYER_Z_POS = 5.2;
export const ROAD_SCROLL_SPEED = 4.2;

/** Enemies lock laterally into their lane this far ahead of the player and never steer late. */
export const LANE_COMMIT_DIST_Z = 11.0;

export const BLOATER_TRIGGER_DIST_Z = 2.2;
export const BLOATER_PLAYER_BLAST_RADIUS = 1.38;
export const CHARGER_HIT_HALF_WIDTH = 0.96;

export const CAIRO_LANE_RUSH_INTERVAL_SEC = 9.5;
export const CAIRO_LANE_RUSH_TELEGRAPH_SEC = 1.25;
export const CAIRO_LANE_RUSH_HALF_WIDTH = 1.25;
export const CAIRO_LANE_RUSH_DAMAGE_RATIO = 0.34;

export interface ZombieLaneStepInput {
  currentX: number;
  playerX: number;
  distZ: number;
  type: string;
  moveDt: number;
  maxHalfWidth?: number;
}

/**
 * Advances lateral enemy tracking only while outside LANE_COMMIT_DIST_Z.
 * Once inside commitment distance, the enemy walks straight down its locked lane
 * so a player who sidesteps cleanly dodges the attack.
 */
export function computeZombieLaneStepX(input: ZombieLaneStepInput): number {
  const limit = input.maxHalfWidth ?? ROAD_LANE_HALF_WIDTH;
  if (input.distZ <= LANE_COMMIT_DIST_Z) {
    return Math.max(-limit, Math.min(limit, input.currentX));
  }
  const dx = input.playerX - input.currentX;
  const dir = Math.max(-1, Math.min(1, dx));
  const trackStrength = input.type === 'runner' ? 1.15 : 0.55;
  const nextX = input.currentX + dir * trackStrength * input.moveDt;
  return Math.max(-limit, Math.min(limit, nextX));
}

/** Narrow lane-sized contact envelope so shifting one lane sidesteps walkers/runners cleanly. */
export function isLaneBreachHit(
  playerX: number,
  enemyX: number,
  distZ: number,
  enemyRadius: number
): boolean {
  if (Math.abs(distZ) >= 1.0) return false;
  const hitHalfWidth = Math.min(0.84, enemyRadius * 0.65 + 0.34);
  return Math.abs(playerX - enemyX) < hitHalfWidth;
}

export function isBloaterBlastHit(playerX: number, enemyX: number, distZ: number): boolean {
  return distZ < BLOATER_TRIGGER_DIST_Z && Math.abs(playerX - enemyX) < BLOATER_PLAYER_BLAST_RADIUS;
}

export function isChargerHit(playerX: number, enemyX: number, distZ: number): boolean {
  return Math.abs(distZ) < 1.1 && Math.abs(playerX - enemyX) < CHARGER_HIT_HALF_WIDTH;
}

/**
 * Directional firing lane half-width: tight enough that center-camping cannot
 * turret-snipe far left/right lanes without aligning, wider only at close range.
 */
export function allowedFiringHalfWidth(dz: number, targetRadius: number): number {
  return (dz < 6.5 ? 2.15 : 1.38) + targetRadius * 0.4;
}

export interface CairoSimResult {
  victory: boolean;
  hpRemaining: number;
  maxHp: number;
  kills: number;
  breaches: number;
  rushHitsTaken: number;
  elapsedSec: number;
}

interface SimZombie {
  x: number;
  z: number;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  type: string;
  breached: boolean;
}

interface SimHazard {
  x: number;
  halfWidth: number;
  timer: number;
  damage: number;
}

/**
 * Deterministic fixed-timestep simulation of Cairo Stage 1 (Marcus Lv1, AR M4 Lv1, 47s).
 * Proves the core lane contract: standing still in the center loses, while actively
 * switching lanes to dodge telegraphed slams and collect lane buffs wins cleanly.
 */
export function simulateCairoRun(strategy: 'stationary' | 'dodging'): CairoSimResult {
  const dt = 0.05;
  const durationSec = 47;
  const maxHp = 120;
  let hp = maxHp;

  const baseWeaponDmg = 19;
  const baseFireRate = 5.8;
  const ammoConfig = ammoConfigFor('ar_m4');
  const ammo = createAmmoState(ammoConfig);

  let damageMult = 1.0;
  let fireRateMult = 1.0;
  let playerX = 0;
  let targetX = 0;

  let t = 0;
  let kills = 0;
  let breaches = 0;
  let rushHitsTaken = 0;
  let fireCd = 0.18;
  let spawnCd = 0.65;
  let gateCd = 7.5;
  let rushCd = CAIRO_LANE_RUSH_INTERVAL_SEC;
  let surgeDone = false;
  let rngStep = 0;

  const nextRoll = (): number => {
    rngStep = (rngStep * 1664525 + 1013904223) >>> 0;
    return rngStep / 4294967296;
  };

  const zombies: SimZombie[] = [];
  const hazards: SimHazard[] = [];

  while (t < durationSec && hp > 0) {
    t += dt;

    // Strategy movement:
    // - 'stationary': sits at x = 0, never moves.
    // - 'dodging': steps out of active lane hazards and shifts toward targetable zombies / gates.
    if (strategy === 'dodging') {
      const activeHazard = hazards[0];
      if (activeHazard && Math.abs(playerX - activeHazard.x) <= activeHazard.halfWidth + 0.35) {
        targetX = activeHazard.x >= 0 ? -2.0 : 2.0;
      } else {
        const front = zombies.reduce<SimZombie | null>(
          (best, z) => (!best || z.z > best.z ? z : best),
          null
        );
        targetX = front ? Math.max(-2.4, Math.min(2.4, front.x)) : 0;
      }
      const step = Math.sign(targetX - playerX) * Math.min(Math.abs(targetX - playerX), 10.5 * dt);
      playerX += step;
    }

    // Paired buff gates arrive periodically: dodging player claims +DMG / +FR / +HEAL gates.
    gateCd -= dt;
    if (gateCd <= 0) {
      gateCd = 9.0;
      if (strategy === 'dodging') {
        if (hp < maxHp * 0.75) {
          hp = Math.min(maxHp, hp + Math.round(maxHp * 0.18));
        } else if (Math.round(t) % 2 === 0) {
          damageMult += 0.1;
        } else {
          fireRateMult += 0.1;
        }
      }
    }

    // Mid-stage surge at 50% duration.
    if (!surgeDone && t >= durationSec * 0.5) {
      surgeDone = true;
      for (let i = 0; i < 7; i++) {
        const lane = ((i % 3) - 1) * 2.1;
        const type = i % 3 === 0 ? 'runner' : 'walker';
        zombies.push({
          x: lane,
          z: -36 - (i % 2) * 3,
          hp: type === 'runner' ? 52 : 72,
          speed: ROAD_SCROLL_SPEED + (type === 'runner' ? 5.4 : 3.0),
          damage: Math.round(maxHp * (type === 'runner' ? 0.25 : 0.23) * 0.5),
          radius: type === 'runner' ? 0.6 : 0.68,
          type,
          breached: false,
        });
      }
    }

    // Telegraphed lane rush targeting player's current lane.
    rushCd -= dt;
    if (rushCd <= 0 && t < durationSec - 2.5) {
      rushCd = CAIRO_LANE_RUSH_INTERVAL_SEC;
      hazards.push({
        x: playerX,
        halfWidth: CAIRO_LANE_RUSH_HALF_WIDTH,
        timer: CAIRO_LANE_RUSH_TELEGRAPH_SEC,
        damage: Math.round(maxHp * CAIRO_LANE_RUSH_DAMAGE_RATIO),
      });
    }

    // Enemy spawning via tactical profile.
    spawnCd -= dt;
    if (spawnCd <= 0 && t < durationSec - 3) {
      const profile = calculateTacticalProfile({
        stage: 1,
        wave: 1,
        elapsedSec: t,
        durationSec,
        hpRatio: hp / maxHp,
        squadCount: 1,
        weaponDps: baseWeaponDmg * baseFireRate * damageMult,
        killsPerMinute: t > 0 ? (kills / t) * 60 : 0,
        activeEnemies: zombies.length,
        hardcore: false,
      });
      const cluster = Math.min(profile.clusterSize, Math.max(0, profile.maxAlive - zombies.length));
      for (let i = 0; i < cluster; i++) {
        const type = chooseTacticalEnemy(1, 1, nextRoll());
        const lane = (nextRoll() * 2 - 1) * (ROAD_LANE_HALF_WIDTH - 0.55);
        zombies.push({
          x: lane,
          z: -27 - nextRoll() * 5,
          hp: type === 'runner' ? 52 : 72,
          speed: ROAD_SCROLL_SPEED + (type === 'runner' ? 5.4 : 3.0),
          damage: Math.round(maxHp * (type === 'runner' ? 0.25 : 0.23) * 0.5),
          radius: type === 'runner' ? 0.6 : 0.68,
          type,
          breached: false,
        });
      }
      spawnCd = profile.spawnInterval * Math.max(1, cluster);
    }

    // Resolve hazards.
    for (let i = hazards.length - 1; i >= 0; i--) {
      const hz = hazards[i];
      hz.timer -= dt;
      if (hz.timer <= 0) {
        if (Math.abs(playerX - hz.x) <= hz.halfWidth) {
          hp = Math.max(0, hp - hz.damage);
          rushHitsTaken += 1;
        }
        hazards.splice(i, 1);
      }
    }

    // Auto-fire along directional lane cone.
    tickAmmo(ammo, ammoConfig, dt);
    let target: SimZombie | null = null;
    let bestScore = Infinity;
    for (const z of zombies) {
      const dz = PLAYER_Z_POS - z.z;
      if (dz < -0.5 || dz > 40) continue;
      const absDx = Math.abs(z.x - playerX);
      if (absDx > allowedFiringHalfWidth(dz, z.radius)) continue;
      const score = dz + absDx * 1.4;
      if (score < bestScore) {
        bestScore = score;
        target = z;
      }
    }

    if (target) {
      fireCd -= dt;
      if (fireCd <= 0 && consumeRound(ammo)) {
        fireCd = 1 / (baseFireRate * fireRateMult);
        target.hp -= baseWeaponDmg * damageMult * 1.06;
        if (target.hp <= 0) {
          kills += 1;
          zombies.splice(zombies.indexOf(target), 1);
        }
        if (ammo.inMagazine <= 0) startReload(ammo, ammoConfig);
      }
    }

    // Move zombies & resolve lane-committed breach hits.
    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i];
      const distZ = PLAYER_Z_POS - z.z;
      z.z += z.speed * dt;
      z.x = computeZombieLaneStepX({
        currentX: z.x,
        playerX,
        distZ,
        type: z.type,
        moveDt: dt,
      });
      if (!z.breached && isLaneBreachHit(playerX, z.x, PLAYER_Z_POS - z.z, z.radius)) {
        z.breached = true;
        hp = Math.max(0, hp - z.damage);
        breaches += 1;
      }
      if (z.z > PLAYER_Z_POS + 4.5) {
        zombies.splice(i, 1);
      }
    }
  }

  return {
    victory: hp > 0,
    hpRemaining: hp,
    maxHp,
    kills,
    breaches,
    rushHitsTaken,
    elapsedSec: Number(t.toFixed(2)),
  };
}
