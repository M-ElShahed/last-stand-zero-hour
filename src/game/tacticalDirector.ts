export type TacticalEnemyKind = 'walker' | 'runner' | 'charger' | 'spitter' | 'bloater' | 'shielder' | 'brute';

export interface TacticalProfileInput {
  stage: number;
  wave: number;
  elapsedSec: number;
  durationSec: number;
  hpRatio: number;
  squadCount: number;
  weaponDps: number;
  killsPerMinute: number;
  activeEnemies: number;
  hardcore: boolean;
}

export interface TacticalProfile {
  pressure: number;
  spawnInterval: number;
  clusterSize: number;
  maxAlive: number;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Pure, bounded pressure model: player performance nudges pacing without rubber-banding damage. */
export function calculateTacticalProfile(input: TacticalProfileInput): TacticalProfile {
  const stage = Math.max(1, input.stage);
  const wave = Math.max(1, input.wave);
  const progress = clamp(input.elapsedSec / Math.max(1, input.durationSec), 0, 1);
  const healthStress = 1 - clamp(input.hpRatio, 0, 1);
  const squadPower = clamp((input.squadCount - 1) / 3, 0, 1);
  const dpsPower = clamp((input.weaponDps - 75) / 260, 0, 1);
  const clearSpeed = clamp((input.killsPerMinute - 12) / 38, 0, 1);
  const playerPower = dpsPower * 0.45 + squadPower * 0.25 + clearSpeed * 0.3;
  const stagePressure = clamp((stage - 1) / 14, 0, 1);
  const wavePressure = clamp((wave - 1) / 10, 0, 1);
  const pressure = clamp(
    0.16 + stagePressure * 0.38 + wavePressure * 0.22 + progress * 0.12 +
      playerPower * 0.22 - healthStress * 0.16 - (input.hardcore ? 0.04 : 0),
    0.08,
    1
  );

  return {
    pressure,
    spawnInterval: clamp(1.6 - pressure * 1.0, 0.62, 1.6),
    clusterSize: clamp(2 + Math.floor(pressure * 3), 2, 5),
    maxAlive: clamp(18 + Math.round(pressure * 14), 18, 32),
  };
}

/**
 * What the ambush spawns, by stage.
 *
 * The ambush runs on its own timer from the first second of every stage, so it
 * needs its own ladder or it puts a charger in stage 1 no matter what the
 * formations do. Walkers from the start, runners join at 2, the charger at 4.
 */
export function ambushKindsFor(stage: number): TacticalEnemyKind[] {
  const kinds: TacticalEnemyKind[] = ['walker'];
  if (stage >= 2) kinds.push('runner');
  if (stage >= 4) kinds.push('charger');
  return kinds;
}

/**
 * What the scripted mid-stage Horde Surge spawns, by stage.
 *
 * The surge fires once per campaign stage at the halfway mark and used to pick
 * its kinds inline (`i % 3 === 0 ? 'runner' : 'walker'`), so it put three runners
 * in stage 1 and a charger in stage 2 no matter what the ladder said. It reads
 * the same thresholds as everything else: runners from 2, shielders from 3,
 * chargers from 4.
 */
export function surgeKindsFor(stage: number): TacticalEnemyKind[] {
  const kinds: TacticalEnemyKind[] = ['walker'];
  if (stage >= 2) kinds.push('runner');
  if (stage >= 3) kinds.push('shielder');
  if (stage >= 4) kinds.push('charger');
  return kinds;
}

/** The surge wave itself: how many, and which kind each slot gets. */
export function planSurge(stage: number): { count: number; kinds: TacticalEnemyKind[] } {
  const safeStage = Math.max(1, stage);
  const count = 7 + Math.floor(safeStage / 3);
  const allowed = new Set(surgeKindsFor(safeStage));
  const kinds: TacticalEnemyKind[] = [];
  for (let i = 0; i < count; i += 1) {
    let kind: TacticalEnemyKind = 'walker';
    if (i % 3 === 0 && allowed.has('runner')) kind = 'runner';
    if (i === 0 && allowed.has('charger')) kind = 'charger';
    if (i === 1 && allowed.has('shielder')) kind = 'shielder';
    kinds.push(kind);
  }
  return { count, kinds };
}

/** The first stage each kind can appear on, derived from every spawn ladder the engine runs. */
export function firstSpawnStages(): Partial<Record<TacticalEnemyKind, number>> {
  const first: Partial<Record<TacticalEnemyKind, number>> = {};
  for (let stage = 1; stage <= 15; stage += 1) {
    for (const kind of ambushKindsFor(stage)) {
      if (first[kind] === undefined) first[kind] = stage;
    }
    for (const kind of surgeKindsFor(stage)) {
      if (first[kind] === undefined) first[kind] = stage;
    }
    for (let roll = 0; roll < 1; roll += 0.005) {
      for (const unit of planFormation({ stage, wave: 1, roll, maxUnits: 99 }).units) {
        if (first[unit.type] === undefined) first[unit.type] = stage;
      }
    }
  }
  return first;
}

/** Small deterministic separation impulse; returns a new horizontal position. */
export function separateCrowd(
  x: number,
  z: number,
  neighbors: Array<{ x: number; z: number }>,
  radius: number,
  maxX: number
): number {
  let push = 0;
  for (const other of neighbors) {
    const dx = x - other.x;
    const dz = z - other.z;
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq > 0.0001 && distanceSq < radius * radius) {
      const distance = Math.sqrt(distanceSq);
      push += (dx / distance) * ((radius - distance) / radius) * 0.12;
    }
  }
  return clamp(x + clamp(push, -0.28, 0.28), -maxX, maxX);
}

/**
 * Authored encounter formations (Wave 2A).
 *
 * The spawner used to roll one enemy at a time, so the specialised archetypes
 * arrived as soup: a shielder with nothing to shield, a spitter alone in front.
 * A formation spawns a designed group instead, which is what turns the enemy
 * behaviours into something the player can read and answer.
 *
 * Lane offsets are fractions of the road half-width, so a formation lands the
 * same way on every device. Negative z is further from the player.
 */

export type FormationId = 'sprinkle' | 'swarm' | 'phalanx' | 'pincer' | 'bloater_wall' | 'armored_line';

export interface FormationUnit {
  type: TacticalEnemyKind;
  /** -1..1 across the road; scaled by the caller to the real half-width. */
  laneOffset: number;
  zOffset: number;
}

export interface FormationPlan {
  id: FormationId;
  units: FormationUnit[];
}

export interface FormationInput {
  stage: number;
  wave: number;
  /** 0..1 roll from the caller; the function itself stays deterministic. */
  roll: number;
  /** Hard ceiling, usually the tactical profile's remaining alive budget. */
  maxUnits: number;
  /** Endless Iron Wall mutator bias toward armored units. */
  armoredBias?: boolean;
  /** Endless Toxic Fog mutator bias toward spitters/casters. */
  casterBias?: boolean;
}

function trim(units: FormationUnit[], maxUnits: number): FormationUnit[] {
  if (maxUnits <= 0) return [];
  return units.slice(0, Math.min(units.length, maxUnits));
}

/**
 * Picks a formation for this spawn, on the ladder the chapter commits to.
 *
 * The ladder is one kind at a time so each has a stage where it is the new thing:
 * walker 1, runner 2, shielder and spitter 3, charger 4, bloater 5, brute 7. Before
 * this, runners were in the opening formation and the brute arrived at 4, so every
 * type was on the road in the first few stages and none of them landed.
 *
 * The ambush has its own ladder (`ambushKindsFor`), because it spawns independently
 * of these formations and would otherwise put a charger in stage 1 on its own.
 */
export function planFormation(input: FormationInput): FormationPlan {
  const tier = Math.max(input.stage, input.wave);
  const rawRoll = Math.min(0.999999, Math.max(0, input.roll));
  const roll =
    input.armoredBias && tier >= 4
      ? Math.max(rawRoll, 0.95)
      : input.casterBias && tier >= 3 && rawRoll > 0.35
        ? Math.max(rawRoll, 0.69)
        : rawRoll;

  if (tier >= 7 && roll > 0.94) {
    return {
      id: 'armored_line',
      units: trim(
        [
          { type: 'brute', laneOffset: 0, zOffset: -27 },
          { type: 'walker', laneOffset: -0.62, zOffset: -24 },
          { type: 'walker', laneOffset: 0.62, zOffset: -24 },
        ],
        input.maxUnits
      ),
    };
  }

  if (tier >= 5 && roll > 0.88) {
    // Bloaters walk behind a thin screen: kill them at range or the blast lands on you.
    return {
      id: 'bloater_wall',
      units: trim(
        [
          { type: 'bloater', laneOffset: -0.35, zOffset: -30 },
          { type: 'walker', laneOffset: -0.75, zOffset: -24 },
          { type: 'walker', laneOffset: 0.75, zOffset: -24 },
          { type: 'bloater', laneOffset: 0.35, zOffset: -30 },
        ],
        input.maxUnits
      ),
    };
  }

  if (tier >= 4 && roll > 0.78) {
    // Two telegraphed charges on the outer lanes: one sidestep clears both.
    return {
      id: 'pincer',
      units: trim(
        [
          { type: 'charger', laneOffset: -0.78, zOffset: -26 },
          { type: 'charger', laneOffset: 0.78, zOffset: -26 },
          { type: 'runner', laneOffset: 0, zOffset: -22 },
        ],
        input.maxUnits
      ),
    };
  }

  if (tier >= 3 && roll > 0.66) {
    // Shield wall in front of casters: flank or blow up the front, do not spray it.
    return {
      id: 'phalanx',
      units: trim(
        [
          { type: 'shielder', laneOffset: -0.42, zOffset: -24 },
          { type: 'shielder', laneOffset: 0.42, zOffset: -24 },
          { type: 'spitter', laneOffset: -0.2, zOffset: -29 },
          { type: 'spitter', laneOffset: 0.2, zOffset: -29 },
        ],
        input.maxUnits
      ),
    };
  }

  if (tier >= 2 && roll > 0.28) {
    return {
      id: 'swarm',
      units: trim(
        [
          { type: 'runner', laneOffset: -0.6, zOffset: -25 },
          { type: 'runner', laneOffset: 0, zOffset: -26 },
          { type: 'runner', laneOffset: 0.6, zOffset: -25 },
          { type: 'walker', laneOffset: -0.25, zOffset: -28 },
          { type: 'walker', laneOffset: 0.25, zOffset: -28 },
        ],
        input.maxUnits
      ),
    };
  }

  return {
    id: 'sprinkle',
    units: trim(
      [
        { type: 'walker', laneOffset: -0.5, zOffset: -27 },
        { type: 'walker', laneOffset: 0.5, zOffset: -28 },
        { type: 'walker', laneOffset: 0, zOffset: -26 },
      ],
      input.maxUnits
    ),
  };
}
