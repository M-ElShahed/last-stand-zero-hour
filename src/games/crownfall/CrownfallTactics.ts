/**
 * Crownfall hybrid strategy layer.
 *
 * Shared, deterministic rules for lane navigation and wave pressure.
 * Kept separate from rendering so the combat rules can be tested independently.
 */

export type CfRouteLane = 'left' | 'center' | 'right';
export type CfWaypoint = readonly [x: number, z: number];

export const CF_ENEMY_ROUTES: Record<CfRouteLane, readonly CfWaypoint[]> = {
  left: [
    [-5.0, -21.0],
    [-5.0, -13.0],
    [-4.6, -7.0],
    [-3.8, -2.0],
    [-2.0, 3.2],
    [-0.8, 7.8],
    [0, 8.6],
  ],
  center: [
    [0, -21.0],
    [0, -13.0],
    [0, -7.0],
    [0, -2.0],
    [0, 0.4],
    [0, 3.2],
    [0, 7.8],
    [0, 8.6],
  ],
  right: [
    [5.0, -21.0],
    [5.0, -13.0],
    [4.6, -7.0],
    [3.8, -2.0],
    [2.0, 3.2],
    [0.8, 7.8],
    [0, 8.6],
  ],
};

export function getRouteLane(spawnX: number): CfRouteLane {
  if (spawnX < -2) return 'left';
  if (spawnX > 2) return 'right';
  return 'center';
}

export function getRouteEndIndex(lane: CfRouteLane): number {
  return CF_ENEMY_ROUTES[lane].length - 1;
}

export function getRouteWaypoint(lane: CfRouteLane, index: number): CfWaypoint {
  const route = CF_ENEMY_ROUTES[lane];
  return route[Math.min(Math.max(0, index), route.length - 1)];
}

export function getWaveTuning(stage: number, wave: number, hardcore: boolean) {
  const stagePressure = Math.max(0, stage - 1);
  const wavePressure = Math.max(0, wave - 1);
  return {
    hpMultiplier: Math.pow(1.12, stagePressure) * (1 + wavePressure * 0.12),
    speedMultiplier: 1 + Math.min(0.24, stagePressure * 0.009 + wavePressure * 0.018),
    damageMultiplier: (1 + stagePressure * 0.035 + wavePressure * 0.055) * (hardcore ? 1.2 : 1),
    spawnInterval: Math.max(0.52, 1.28 - wavePressure * 0.055 - stagePressure * 0.012),
  };
}

export type CfEnemyKind = 'raider' | 'shield' | 'ram' | 'boss' | 'runner' | 'tank' | 'assassin' | 'healer';

/**
 * Deterministic composition selector so wave pressure can be tuned and tested
 * without coupling enemy selection to Math.random().
 */
export function getEnemyKindForWave(stage: number, wave: number, roll: number): CfEnemyKind {
  const r = Math.min(0.999999, Math.max(0, roll));
  if (stage >= 3 && wave >= 2 && r > 0.92) return 'healer';
  if (stage >= 2 && wave >= 2 && r > 0.82) return 'assassin';
  if (stage >= 2 && r > 0.70) return 'tank';
  if (r > 0.56) return 'runner';
  if (r > 0.40) return 'shield';
  if (stage >= 2 && r > 0.32) return 'ram';
  return 'raider';
}

