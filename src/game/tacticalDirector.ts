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
    // Charged per zombie downstream, so this reads as enemies per second: 1.7 at stage 1 rising to
    // 2.1 late. The player's auto-fire kills about 1.1 a second at level 1, so the lane now fills
    // slowly and a stationary player is reached, while a moving one can still keep it clear.
    spawnInterval: clamp(0.45 - pressure * 0.06, 0.36, 0.45),
    clusterSize: clamp(2 + Math.floor(pressure * 3), 2, 5),
    maxAlive: clamp(18 + Math.round(pressure * 14), 18, 32),
  };
}

/** Stable thresholds make enemy composition testable and prevent late-game specials from vanishing. */
export function chooseTacticalEnemy(stage: number, wave: number, roll: number): TacticalEnemyKind {
  const r = clamp(roll, 0, 0.999999);
  const tier = Math.max(stage, wave);
  if (tier >= 5 && r > 0.94) return 'brute';
  if (tier >= 4 && r > 0.86) return 'shielder';
  if (tier >= 4 && r > 0.77) return 'bloater';
  if (tier >= 3 && r > 0.66) return 'charger';
  if (tier >= 2 && r > 0.53) return 'spitter';
  if (r > 0.34) return 'runner';
  return 'walker';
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
