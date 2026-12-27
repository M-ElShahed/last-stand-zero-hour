import { calculateTacticalProfile, chooseTacticalEnemy } from './tacticalDirector';
import { ammoConfigFor, consumeRound, createAmmoState, startReload, tickAmmo } from './weaponAmmo';

/**
 * Pure, renderer-free core lane combat rules & deterministic Cairo simulator (PR 2C).
 *
 * Keeps lane commitment distances, dodgeable hit envelopes, firing corridor width,
 * and Charger Ambush cadence in one shared source of truth imported by both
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

/** Physical Charger + escort wave cadence (drives telegraphed red lane attacks from real enemies). */
export const CAIRO_CHARGER_INITIAL_DELAY_SEC = 8.5;
export const CAIRO_CHARGER_AMBUSH_INTERVAL_SEC = 10.5;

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

export type SimWeaponId = 'ar_m4' | 'sg_m870';

export interface CairoSimResult {
  victory: boolean;
  hpRemaining: number;
  maxHp: number;
  kills: number;
  breaches: number;
  chargerHitsTaken: number;
  reloads: number;
  elapsedSec: number;
}

interface SimZombie {
  x: number;
  z: number;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  type: 'walker' | 'runner' | 'charger';
  breached: boolean;
  chargeState?: 'approach' | 'telegraph' | 'charging' | 'done';
  chargeTimer?: number;
}

function makeSimZombie(
  type: 'walker' | 'runner' | 'charger',
  x: number,
  z: number,
  normalMaxHp: number
): SimZombie {
  if (type === 'charger') {
    return {
      x,
      z,
      hp: 195,
      speed: ROAD_SCROLL_SPEED + 4.6,
      damage: Math.round(normalMaxHp * 0.36),
      radius: 0.85,
      type,
      breached: false,
      chargeState: 'approach',
      chargeTimer: 0,
    };
  }
  const ownWalkSpeed = type === 'runner' ? 5.4 : 3.0;
  const baseDamage = Math.round(normalMaxHp * (type === 'runner' ? 0.25 : 0.23));
  return {
    x,
    z,
    hp: type === 'runner' ? 52 : 72,
    speed: ROAD_SCROLL_SPEED + ownWalkSpeed,
    damage: Math.round(baseDamage * 0.5),
    radius: type === 'runner' ? 0.6 : 0.68,
    type,
    breached: false,
  };
}

/**
 * Deterministic fixed-timestep simulation of Cairo Stage 1 matching GameEngine's
 * real Charger Ambush enemies, tactical waves, Horde Surge, weapon magazines, and reload windows.
 */
export function simulateCairoRun(
  strategy: 'stationary' | 'dodging',
  weaponId: SimWeaponId = 'ar_m4'
): CairoSimResult {
  const dt = 0.05;
  const durationSec = 47;
  const maxHp = 120;
  let hp = maxHp;

  const isShotgun = weaponId === 'sg_m870';
  const shotDamage = isShotgun ? 22 * 4.5 : 19; // accounts for spread pellet hit rate at range
  const baseFireRate = isShotgun ? 2.15 : 5.8;
  const weaponRange = isShotgun ? 27 : 40;
  const ammoConfig = ammoConfigFor(weaponId);
  const ammo = createAmmoState(ammoConfig);

  let damageMult = 1.0;
  let fireRateMult = 1.0;
  let squadCount = 1;
  let playerX = 0;

  let t = 0;
  let kills = 0;
  let breaches = 0;
  let chargerHitsTaken = 0;
  let fireCd = 0.18;
  let spawnCd = 0.65;
  let gateCd = 7.5;
  let ambushCd = CAIRO_CHARGER_INITIAL_DELAY_SEC;
  let surgeDone = false;
  let rngStep = 1337;

  const nextRoll = (): number => {
    rngStep = (rngStep * 1664525 + 1013904223) >>> 0;
    return rngStep / 4294967296;
  };

  const zombies: SimZombie[] = [];

  while (t < durationSec && hp > 0) {
    t += dt;

    // Strategy movement:
    // - 'stationary': remains fixed at center lane x = 0.
    // - 'dodging': sidesteps active Charger red beams and aligns with incoming horde lanes + green gates.
    if (strategy === 'dodging') {
      const dangerousCharger = zombies.find(
        (z) =>
          z.type === 'charger' &&
          (z.chargeState === 'telegraph' || z.chargeState === 'charging') &&
          z.z < PLAYER_Z_POS + 1.2
      );
      let desiredX = 0;
      if (dangerousCharger) {
        desiredX = dangerousCharger.x >= 0 ? -2.2 : 2.2;
      } else {
        const front = zombies.reduce<SimZombie | null>(
          (best, z) => (!best || z.z > best.z ? z : best),
          null
        );
        desiredX = front ? Math.max(-2.4, Math.min(2.4, front.x)) : 0;
      }
      const maxMove = 10.5 * dt;
      playerX += Math.sign(desiredX - playerX) * Math.min(Math.abs(desiredX - playerX), maxMove);
    }

    // Paired gates arrive every ~9s: active player collects positive lane buffs.
    gateCd -= dt;
    if (gateCd <= 0) {
      gateCd = 9.0;
      if (strategy === 'dodging') {
        if (hp < maxHp * 0.72) {
          hp = Math.min(maxHp, hp + Math.round(maxHp * 0.18));
        } else if (squadCount < 2 && t > 15) {
          squadCount += 1;
        } else if (Math.round(t) % 2 === 0) {
          damageMult += 0.1;
        } else {
          fireRateMult += 0.1;
        }
      }
    }

    // Mid-stage Horde Surge at 50% duration.
    if (!surgeDone && t >= durationSec * 0.5) {
      surgeDone = true;
      for (let i = 0; i < 7; i++) {
        const lane = ((i % 3) - 1) * 2.1;
        const type = i % 3 === 0 ? 'runner' : 'walker';
        zombies.push(makeSimZombie(type, lane, -38 - (i % 2) * 3, maxHp));
      }
    }

    // Physical Charger Ambush squad: 1 Charger + 2 escort zombies in player's lane.
    ambushCd -= dt;
    if (ambushCd <= 0 && t < durationSec - 4.5) {
      ambushCd = CAIRO_CHARGER_AMBUSH_INTERVAL_SEC;
      const laneX = Math.max(-ROAD_LANE_HALF_WIDTH + 0.6, Math.min(ROAD_LANE_HALF_WIDTH - 0.6, playerX));
      zombies.push(makeSimZombie('runner', laneX - 0.45, -20.5, maxHp));
      zombies.push(makeSimZombie('walker', laneX + 0.45, -21.5, maxHp));
      zombies.push(makeSimZombie('charger', laneX, -23.5, maxHp));
    }

    // Tactical regular zombie spawns.
    spawnCd -= dt;
    if (spawnCd <= 0 && t < durationSec - 3) {
      const profile = calculateTacticalProfile({
        stage: 1,
        wave: 1,
        elapsedSec: t,
        durationSec,
        hpRatio: hp / maxHp,
        squadCount,
        weaponDps: shotDamage * baseFireRate * damageMult * (1 + (squadCount - 1) * 0.35),
        killsPerMinute: t > 0 ? (kills / t) * 60 : 0,
        activeEnemies: zombies.length,
        hardcore: false,
      });
      const cluster = Math.min(profile.clusterSize, Math.max(0, profile.maxAlive - zombies.length));
      for (let i = 0; i < cluster; i++) {
        const type = chooseTacticalEnemy(1, 1, nextRoll()) === 'runner' ? 'runner' : 'walker';
        const lane = (nextRoll() * 2 - 1) * (ROAD_LANE_HALF_WIDTH - 0.55);
        zombies.push(makeSimZombie(type, lane, -27 - nextRoll() * 5, maxHp));
      }
      spawnCd = profile.spawnInterval * Math.max(1, cluster);
    }

    // Auto-fire with squad multiplier & magazine reloads.
    tickAmmo(ammo, ammoConfig, dt);
    let target: SimZombie | null = null;
    let bestScore = Infinity;
    for (const z of zombies) {
      const dz = PLAYER_Z_POS - z.z;
      if (dz < -0.5 || dz > weaponRange) continue;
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
        const totalShotDmg = shotDamage * damageMult * (1 + (squadCount - 1) * 0.35) * 1.05;
        target.hp -= totalShotDmg;
        if (target.hp <= 0) {
          kills += 1;
          zombies.splice(zombies.indexOf(target), 1);
        }
        if (ammo.inMagazine <= 0) startReload(ammo, ammoConfig);
      }
    }

    // Move zombies & resolve Charger / regular lane-committed breaches.
    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i];
      const distZ = PLAYER_Z_POS - z.z;
      if (z.type === 'charger') {
        if (z.chargeState === 'approach') {
          z.z += z.speed * dt;
          z.x += Math.max(-1, Math.min(1, playerX - z.x)) * 1.8 * dt;
          if (z.z >= -16) {
            z.chargeState = 'telegraph';
            z.chargeTimer = 1.0;
          }
        } else if (z.chargeState === 'telegraph') {
          z.chargeTimer = (z.chargeTimer || 0) - dt;
          if ((z.chargeTimer || 0) <= 0) z.chargeState = 'charging';
        } else if (z.chargeState === 'charging') {
          z.z += 23.5 * dt;
          if (!z.breached && isChargerHit(playerX, z.x, PLAYER_Z_POS - z.z)) {
            z.breached = true;
            hp = Math.max(0, hp - z.damage);
            chargerHitsTaken += 1;
          }
          if (z.z > PLAYER_Z_POS + 4) zombies.splice(i, 1);
        }
        continue;
      }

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
    chargerHitsTaken,
    reloads: ammo.reloads,
    elapsedSec: Number(t.toFixed(2)),
  };
}
