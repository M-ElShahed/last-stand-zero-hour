/**
 * Crownfall hybrid strategy layer.
 *
 * Shared, deterministic rules for lane navigation, route progress, and wave pressure.
 * Kept separate from rendering so the combat rules can be tested independently.
 */

export type CfRouteLane = 'left' | 'center' | 'right';
export type CfWaypoint = readonly [x: number, z: number];
export type CfRangedTowerKind = 'tower' | 'ballista' | 'mage' | 'cannon' | 'frost' | 'watch';

export const CF_RANGED_TOWER_KINDS: readonly CfRangedTowerKind[] = [
  'tower',
  'ballista',
  'mage',
  'cannon',
  'frost',
  'watch',
] as const;

export function isRangedTowerKind(kind: string): kind is CfRangedTowerKind {
  return (CF_RANGED_TOWER_KINDS as readonly string[]).includes(kind);
}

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

/**
 * Returns the first waypoint along `lane` that lies at or ahead of the enemy's
 * current Z position (toward the Keep at +Z), preventing mid-field spawns
 * (e.g. Boss reinforcements or Assassins returning to lane march) from turning
 * backward toward the spawn edge.
 */
export function getNearestForwardWaypointIndex(lane: CfRouteLane, x: number, z: number): number {
  const route = CF_ENEMY_ROUTES[lane];
  const end = route.length - 1;
  for (let i = 0; i <= end; i++) {
    if (route[i][1] >= z - 0.5) {
      return i;
    }
  }
  let closestIdx = end;
  let bestD2 = Infinity;
  for (let i = 0; i <= end; i++) {
    const dx = route[i][0] - x;
    const dz = route[i][1] - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      closestIdx = i;
    }
  }
  return closestIdx;
}

/**
 * Continuous normalized progress [0..1] along a lane so "first" tower targeting
 * compares enemies fairly across lanes with different waypoint counts and
 * within the same road segment.
 */
export function getRouteProgress(lane: CfRouteLane, routeIndex: number, x: number, z: number): number {
  const route = CF_ENEMY_ROUTES[lane];
  const end = route.length - 1;
  if (end <= 0) return 1;
  const clampedIdx = Math.min(Math.max(0, routeIndex), end);
  if (clampedIdx === 0) {
    const startZ = route[0][1];
    const endZ = route[end][1];
    return Math.min(1, Math.max(0, (z - startZ) / Math.max(0.001, endZ - startZ)));
  }
  const prev = route[clampedIdx - 1];
  const curr = route[clampedIdx];
  const segLen = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
  const rem = Math.hypot(curr[0] - x, curr[1] - z);
  const segFrac = segLen > 0.001 ? Math.min(1, Math.max(0, 1 - rem / segLen)) : 1;
  return Math.min(1, Math.max(0, (clampedIdx - 1 + segFrac) / end));
}

export function getWaveTuning(stage: number, wave: number, hardcore: boolean) {
  const stagePressure = Math.max(0, stage - 1);
  const wavePressure = Math.max(0, wave - 1);
  return {
    hpMultiplier: Math.pow(1.22, stagePressure) * (1 + wavePressure * 0.22) * (hardcore ? 1.35 : 1),
    speedMultiplier: (1 + Math.min(0.45, stagePressure * 0.02 + wavePressure * 0.035)) * (hardcore ? 1.12 : 1),
    damageMultiplier: (1 + stagePressure * 0.08 + wavePressure * 0.12) * (hardcore ? 1.45 : 1),
    spawnInterval: Math.max(0.36, 0.98 - wavePressure * 0.065 - stagePressure * 0.018),
  };
}

export type CfEnemyKind = 'raider' | 'shield' | 'ram' | 'boss' | 'runner' | 'tank' | 'assassin' | 'healer';

/**
 * Deterministic composition selector so wave pressure can be tuned and tested
 * without coupling enemy selection to Math.random().
 *
 * Uses explicit per-role probability shares that scale cleanly into Endless
 * waves and avoid overwhelming Stage 1 Wave 1 with Runners.
 */
export function getEnemyKindForWave(
  stage: number,
  wave: number,
  roll: number,
  isEndless = false
): CfEnemyKind {
  const r = Math.min(0.999999, Math.max(0, roll));
  const effectiveStage = isEndless ? Math.max(stage, 1 + Math.floor((wave - 1) / 2)) : stage;
  const lateWaveBoost = Math.min(0.05, Math.max(0, wave - 2) * 0.012);

  const healerShare = effectiveStage >= 3 && wave >= 2 ? 0.08 + lateWaveBoost : 0;
  const assassinShare = effectiveStage >= 2 && wave >= 2 ? 0.10 + lateWaveBoost : 0;
  const tankShare = effectiveStage >= 2 ? 0.12 : 0;
  const ramShare = effectiveStage >= 2 && (wave >= 2 || effectiveStage >= 3) ? 0.09 : 0;
  const runnerShare = effectiveStage === 1 && wave === 1 ? 0.18 : 0.16;
  const shieldShare = 0.18;

  let cursor = 1.0;
  if (healerShare > 0 && r >= (cursor -= healerShare)) return 'healer';
  if (assassinShare > 0 && r >= (cursor -= assassinShare)) return 'assassin';
  if (tankShare > 0 && r >= (cursor -= tankShare)) return 'tank';
  if (ramShare > 0 && r >= (cursor -= ramShare)) return 'ram';
  if (r >= (cursor -= runnerShare)) return 'runner';
  if (r >= (cursor -= shieldShare)) return 'shield';
  return 'raider';
}
