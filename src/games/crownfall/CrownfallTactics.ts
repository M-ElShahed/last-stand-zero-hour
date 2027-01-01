/**
 * Crownfall hybrid strategy layer.
 *
 * Shared, deterministic rules for lane navigation, route progress, and wave pressure.
 * Kept separate from rendering so the combat rules can be tested independently.
 *
 * Routes are no longer a single fixed three-lane table: every stage supplies its own
 * layout (see mapLayouts.ts) and the helpers here take that route set as a parameter.
 */

export type CfWaypoint = readonly [x: number, z: number];
/** One route per lane; lane index is the position in this array. */
export type CfRoutes = ReadonlyArray<ReadonlyArray<CfWaypoint>>;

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

/** Towers that can track flying raiders. Cannon and ballista are ground siege only. */
export const CF_AIR_CAPABLE_TOWERS: readonly CfRangedTowerKind[] = ['tower', 'mage', 'frost', 'watch'] as const;

export function towerHitsAir(kind: CfRangedTowerKind): boolean {
  return (CF_AIR_CAPABLE_TOWERS as readonly string[]).includes(kind);
}

/** Towers built to crack armour. Archers, frost and watch only chip armoured targets. */
export const CF_ARMOR_PIERCING_TOWERS: readonly CfRangedTowerKind[] = ['cannon', 'ballista'] as const;

export type CfEnemyKind =
  | 'raider'
  | 'shield'
  | 'ram'
  | 'boss'
  | 'runner'
  | 'tank'
  | 'assassin'
  | 'healer'
  | 'flyer';

export function isAirEnemy(kind: CfEnemyKind): boolean {
  return kind === 'flyer';
}

export function isArmoredEnemy(kind: CfEnemyKind): boolean {
  return kind === 'tank' || kind === 'ram' || kind === 'boss';
}

/**
 * Damage a given tower deals to a given enemy role. Armour soaks arrows, so a level that
 * sends tanks only falls to the anti-armour towers that level hands the player.
 */
export function towerDamageMultiplier(tower: CfRangedTowerKind, enemy: CfEnemyKind): number {
  if (isArmoredEnemy(enemy)) {
    if (tower === 'ballista') return 1.9;
    if (tower === 'cannon') return 1.55;
    if (tower === 'mage') return 1.1;
    return 0.6;
  }
  if (isAirEnemy(enemy)) {
    // Air units are fast and lightly built; the anti-air towers are the efficient answer.
    if (tower === 'watch') return 1.35;
    if (tower === 'tower') return 1.15;
    return 1.0;
  }
  if (enemy === 'shield' && (tower === 'cannon' || tower === 'mage')) return 1.25;
  return 1.0;
}

/**
 * Default three-lane route set. Used as the stage-1 baseline and by tools that need a
 * plain route table; live stages read their own layout from mapLayouts.ts.
 */
export const CF_ENEMY_ROUTES: CfRoutes = [
  [
    [-5.0, -21.0],
    [-5.0, -13.0],
    [-4.6, -7.0],
    [-3.8, -2.0],
    [-2.0, 3.2],
    [-0.8, 7.8],
    [0, 8.6],
  ],
  [
    [0, -21.0],
    [0, -13.0],
    [0, -7.0],
    [0, -2.0],
    [0, 0.4],
    [0, 3.2],
    [0, 7.8],
    [0, 8.6],
  ],
  [
    [5.0, -21.0],
    [5.0, -13.0],
    [4.6, -7.0],
    [3.8, -2.0],
    [2.0, 3.2],
    [0.8, 7.8],
    [0, 8.6],
  ],
];

function laneRoute(routes: CfRoutes, lane: number): ReadonlyArray<CfWaypoint> {
  const idx = Math.min(Math.max(0, Math.floor(lane)), Math.max(0, routes.length - 1));
  return routes[idx] || [];
}

export function getRouteEndIndex(routes: CfRoutes, lane: number): number {
  return Math.max(0, laneRoute(routes, lane).length - 1);
}

export function getRouteWaypoint(routes: CfRoutes, lane: number, index: number): CfWaypoint {
  const route = laneRoute(routes, lane);
  if (route.length === 0) return [0, 0];
  return route[Math.min(Math.max(0, index), route.length - 1)];
}

/** Lane whose entry is closest to a given spawn X (mid-field spawns, boss reinforcements). */
export function getRouteLaneIndex(routes: CfRoutes, spawnX: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < routes.length; i++) {
    const entry = routes[i][0];
    if (!entry) continue;
    const d = Math.abs(entry[0] - spawnX);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/**
 * Returns the first waypoint along `lane` that lies at or ahead of the enemy's
 * current Z position (toward the Keep at +Z), preventing mid-field spawns
 * (e.g. Boss reinforcements or Assassins returning to lane march) from turning
 * backward toward the spawn edge.
 */
export function getNearestForwardWaypointIndex(routes: CfRoutes, lane: number, x: number, z: number): number {
  const route = laneRoute(routes, lane);
  const end = route.length - 1;
  if (end <= 0) return 0;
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
export function getRouteProgress(
  routes: CfRoutes,
  lane: number,
  routeIndex: number,
  x: number,
  z: number
): number {
  const route = laneRoute(routes, lane);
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
    hpMultiplier: Math.pow(1.105, stagePressure) * (0.7 + wavePressure * 0.36) * (hardcore ? 1.25 : 1),
    speedMultiplier: (1 + Math.min(0.32, stagePressure * 0.012 + wavePressure * 0.02)) * (hardcore ? 1.08 : 1),
    damageMultiplier: (1 + stagePressure * 0.045 + wavePressure * 0.07) * (hardcore ? 1.3 : 1),
    spawnInterval: Math.max(0.45, 1.3 - wavePressure * 0.17 - stagePressure * 0.01),
  };
}

export interface CfWaveCompositionOptions {
  /** Stage sends flying raiders, so its roster must include anti-air towers. */
  air?: boolean;
}

/**
 * Deterministic composition selector so wave pressure can be tuned and tested
 * without coupling enemy selection to Math.random().
 *
 * Uses explicit per-role probability shares that scale cleanly into Endless
 * waves and avoid overwhelming Stage 1 Wave 1 with Runners. `opts.air` adds the
 * flying role for stages whose layout is built around anti-air towers.
 */
export function getEnemyKindForWave(
  stage: number,
  wave: number,
  roll: number,
  isEndless = false,
  opts: CfWaveCompositionOptions = {}
): CfEnemyKind {
  const r = Math.min(0.999999, Math.max(0, roll));
  const effectiveStage = isEndless ? Math.max(stage, 1 + Math.floor((wave - 1) / 2)) : stage;
  const lateWaveBoost = Math.min(0.05, Math.max(0, wave - 2) * 0.012);

  const flyerShare = opts.air && effectiveStage >= 3 && wave >= 2 ? 0.14 + lateWaveBoost : 0;
  const healerShare = effectiveStage >= 3 && wave >= 2 ? 0.08 + lateWaveBoost : 0;
  const assassinShare = effectiveStage >= 2 && wave >= 2 ? 0.10 + lateWaveBoost : 0;
  const tankShare = effectiveStage >= 2 ? 0.12 : 0;
  const ramShare = effectiveStage >= 2 && (wave >= 2 || effectiveStage >= 3) ? 0.09 : 0;
  const runnerShare = effectiveStage === 1 && wave === 1 ? 0.18 : 0.16;
  const shieldShare = 0.18;

  let cursor = 1.0;
  if (flyerShare > 0 && r >= (cursor -= flyerShare)) return 'flyer';
  if (healerShare > 0 && r >= (cursor -= healerShare)) return 'healer';
  if (assassinShare > 0 && r >= (cursor -= assassinShare)) return 'assassin';
  if (tankShare > 0 && r >= (cursor -= tankShare)) return 'tank';
  if (ramShare > 0 && r >= (cursor -= ramShare)) return 'ram';
  if (r >= (cursor -= runnerShare)) return 'runner';
  if (r >= (cursor -= shieldShare)) return 'shield';
  return 'raider';
}
