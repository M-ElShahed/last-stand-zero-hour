/**
 * Crownfall map layouts.
 *
 * Every stage gets its own battlefield instead of the single fixed arena the game used to
 * ship (one castle position, three lanes, only the colour palette changing). A layout decides:
 *   - how many lanes the raiders march down (2, 3 or 4),
 *   - the actual curve of each lane,
 *   - where the Royal Keep stands,
 *   - where the build pads sit, derived from the lanes so they always stay off the road.
 *
 * The generation is deterministic: the same stage always produces the same battlefield, so
 * combat rules, tests and balance runs stay reproducible.
 */

import type { CfRangedTowerKind, CfRoutes, CfWaypoint } from './CrownfallTactics';

export type CfPadKind = CfRangedTowerKind | 'wall' | 'mill';

export interface CfPadSpec {
  id: string;
  slotEn: string;
  slotAr: string;
  kind: CfPadKind;
  x: number;
  z: number;
  costs: number[];
  /** Wall only: how wide it stands, enough to close every road. */
  span?: number;
}

export interface CfLaneSpec {
  route: ReadonlyArray<CfWaypoint>;
  width: number;
  color: number;
  entryX: number;
  endX: number;
}

export type CfHillSpec = readonly [x: number, z: number, sx: number, sy: number, sz: number];

/** Scenery inside the playing field: a round tree, a bush or a rock, placed clear of roads and pads. */
export type CfPropSpec = readonly [kind: 'tree' | 'bush' | 'rock', x: number, z: number, scale: number];

export interface CfMapLayout {
  stage: number;
  laneCount: number;
  lanes: CfLaneSpec[];
  routes: CfRoutes;
  keep: { x: number; z: number };
  plazaRadius: number;
  groundWidth: number;
  groundDepth: number;
  hills: CfHillSpec[];
  treeCount: number;
  pads: CfPadSpec[];
  props: CfPropSpec[];
}

interface StagePlan {
  lanes: 1 | 2 | 3 | 4;
  keepX: number;
  keepZ: number;
  /** How hard the lanes swing away from a straight line. */
  bend: number;
}

/**
 * Hand-tuned per stage so the campaign reads as a journey, not one arena repainted.
 * Lane count changes, the Keep moves left/right and nearer/farther, and the lanes bend differently.
 */
const STAGE_PLANS: StagePlan[] = [
  { lanes: 1, keepX: 0, keepZ: 8.6, bend: 0 }, // 1  Emerald Valley - one long winding road, as in the owner's reference
  { lanes: 2, keepX: 0, keepZ: 9.4, bend: 0.9 }, // 2  Highland Bridge - two fronts over the gorge
  { lanes: 4, keepX: 0, keepZ: 8.2, bend: 0.2 }, // 3  Sunfire Canyon - four narrow canyon runs
  { lanes: 3, keepX: -2.4, keepZ: 8.8, bend: 1.2 }, // 4  Royal Causeway - keep pushed to the west bank
  { lanes: 2, keepX: 2.2, keepZ: 9.6, bend: 0.7 }, // 5  Twilight Citadel - boss, two wide lanes
  { lanes: 4, keepX: 0, keepZ: 7.8, bend: 1.0 }, // 6  Amber Dunes - keep forward, exposed
  { lanes: 3, keepX: 2.6, keepZ: 8.4, bend: 0.5 }, // 7  Frosthold March - keep to the east
  { lanes: 2, keepX: -2.2, keepZ: 9.2, bend: 1.4 }, // 8  Shadow Ridge - tight winding pair
  { lanes: 4, keepX: 0, keepZ: 9.0, bend: 0.8 }, // 9  Magma Pass - four slow switchbacks
  { lanes: 3, keepX: 0, keepZ: 8.0, bend: 1.6 }, // 10 Crown Keep Siege - boss, keep forward
  { lanes: 2, keepX: -2.8, keepZ: 9.6, bend: 0.3 }, // 11 second pass, two straight lanes west
  { lanes: 4, keepX: 2.4, keepZ: 8.2, bend: 1.1 }, // 12 four lanes, keep east
  { lanes: 3, keepX: -2.4, keepZ: 8.8, bend: 0.6 }, // 13 three lanes west
  { lanes: 2, keepX: 0, keepZ: 9.8, bend: 1.3 }, // 14 two long lanes, keep deep
  { lanes: 4, keepX: 0, keepZ: 8.4, bend: 1.5 }, // 15 final siege, four lanes
];

const LANE_ENTRIES: Record<number, number[]> = {
  1: [0],
  2: [-5.6, 5.6],
  3: [-5.8, 0, 5.8],
  4: [-6.9, -2.4, 2.4, 6.9],
};

const LANE_END_OFFSETS: Record<number, number[]> = {
  1: [0],
  2: [-1.8, 1.8],
  3: [-2.1, 0, 2.1],
  4: [-2.5, -0.9, 0.9, 2.5],
};

const LANE_WIDTHS: Record<number, number[]> = {
  1: [2.7],
  2: [3.0, 3.0],
  3: [2.5, 3.4, 2.5],
  4: [2.3, 2.4, 2.4, 2.3],
};

const LANE_COLORS: Record<number, number[]> = {
  1: [0xfbbf24],
  2: [0x60a5fa, 0xf472b6],
  3: [0x60a5fa, 0xfbbf24, 0xf472b6],
  4: [0x38bdf8, 0x60a5fa, 0xf472b6, 0xf0abfc],
};

const LANE_LABELS: Record<number, Array<{ en: string; ar: string }>> = {
  1: [{ en: 'ROAD', ar: 'الطريق' }],
  2: [
    { en: 'WEST', ar: 'غرب' },
    { en: 'EAST', ar: 'شرق' },
  ],
  3: [
    { en: 'WEST', ar: 'غرب' },
    { en: 'CENTER', ar: 'وسط' },
    { en: 'EAST', ar: 'شرق' },
  ],
  4: [
    { en: 'FAR W', ar: 'غرب أقصى' },
    { en: 'WEST', ar: 'غرب' },
    { en: 'EAST', ar: 'شرق' },
    { en: 'FAR E', ar: 'شرق أقصى' },
  ],
};

const SPAWN_Z = -21;
const LANE_SEGMENTS = 7;
const PAD_CLEARANCE = 2.35;

function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** Point on the straight line between two waypoints, used to place pads beside a lane. */
function lanePointAt(route: ReadonlyArray<CfWaypoint>, t: number): { x: number; z: number; nx: number; nz: number } {
  const end = route.length - 1;
  if (end <= 0) {
    const only = route[0] || [0, 0];
    return { x: only[0], z: only[1], nx: 1, nz: 0 };
  }
  const scaled = Math.min(1, Math.max(0, t)) * end;
  const i = Math.min(end - 1, Math.floor(scaled));
  const frac = scaled - i;
  const a = route[i];
  const b = route[i + 1];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.max(0.001, Math.hypot(dx, dz));
  return {
    x: a[0] + dx * frac,
    z: a[1] + dz * frac,
    nx: -dz / len,
    nz: dx / len,
  };
}

function buildLaneRoute(
  entryX: number,
  endX: number,
  keepZ: number,
  bend: number,
  bendDirection: number
): CfWaypoint[] {
  const route: CfWaypoint[] = [];
  const endZ = keepZ - 1.9;
  const bendAmp = (0.55 + bend * 0.95) * bendDirection;
  for (let i = 0; i <= LANE_SEGMENTS; i++) {
    const t = i / LANE_SEGMENTS;
    const eased = smoothstep(t);
    const sway = Math.sin(t * Math.PI) * bendAmp;
    route.push([
      Number((entryX + (endX - entryX) * eased + sway).toFixed(3)),
      Number((SPAWN_Z + (endZ - SPAWN_Z) * t).toFixed(3)),
    ]);
  }
  // Guarantee the lane actually finishes in the courtyard in front of the Keep.
  route[route.length - 1] = [Number(endX.toFixed(3)), Number(endZ.toFixed(3))];
  return route;
}

/** A single road that snakes across the whole field, settling straight in front of the Keep. */
function buildWindingRoute(keepX: number, keepZ: number): CfWaypoint[] {
  const route: CfWaypoint[] = [];
  const endZ = keepZ - 1.9;
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Two and a half swings, fading out over the last stretch so the road meets the gate head-on.
    const sway = Math.sin(t * Math.PI * 2.5) * 4.3 * (1 - smoothstep((t - 0.72) / 0.28));
    route.push([Number((keepX + sway).toFixed(3)), Number((SPAWN_Z + (endZ - SPAWN_Z) * t).toFixed(3))]);
  }
  return route;
}

const COST_TIERS = [
  [30, 58, 95], // front line, closest to the spawn edge
  [26, 50, 85], // mid field
  [20, 40, 72], // rear, near the Keep
];

function pointSegmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 <= 0.0001) return Math.hypot(px - ax, pz - az);
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** Distance from a point to the closest lane centre line. */
function distanceToLanes(x: number, z: number, lanes: CfLaneSpec[]): number {
  let best = Infinity;
  for (const lane of lanes) {
    const route = lane.route;
    for (let i = 0; i < route.length - 1; i++) {
      const d = pointSegmentDistance(x, z, route[i][0], route[i][1], route[i + 1][0], route[i + 1][1]);
      if (d < best) best = d;
    }
  }
  return best;
}

/** True when the point keeps clear of every lane's road surface. */
function clearOfLanes(x: number, z: number, lanes: CfLaneSpec[], margin = 0.55): boolean {
  for (const lane of lanes) {
    const route = lane.route;
    for (let i = 0; i < route.length - 1; i++) {
      const d = pointSegmentDistance(x, z, route[i][0], route[i][1], route[i + 1][0], route[i + 1][1]);
      if (d < lane.width / 2 + margin) return false;
    }
  }
  return true;
}

/** Half a tower's stone base plus a gap to walk through. */
const WALL_TOWER_GAP = 1.75;

/** The wall stands just outside the courtyard, where the roads come together, and closes all of them. */
function buildWall(plan: StagePlan, lanes: CfLaneSpec[], plazaRadius: number): CfPadSpec & { span: number } {
  const z = plan.keepZ - plazaRadius - 1.2;
  let left = Infinity;
  let right = -Infinity;
  for (const { route, width } of lanes) {
    const i = Math.max(1, route.findIndex((p) => p[1] >= z));
    const [ax, az] = route[i - 1];
    const [bx, bz] = route[i];
    const x = ax + ((bx - ax) * (z - az)) / (bz - az);
    left = Math.min(left, x - width / 2);
    right = Math.max(right, x + width / 2);
  }
  return {
    id: 'wall_c',
    slotEn: 'CENTER WALL',
    slotAr: 'سور الوسط',
    kind: 'wall',
    x: Number(((left + right) / 2).toFixed(2)),
    z: Number(z.toFixed(2)),
    span: Number((right - left + 0.5).toFixed(2)),
    costs: [24, 46, 80],
  };
}

function buildPads(plan: StagePlan, lanes: CfLaneSpec[], plazaRadius: number): CfPadSpec[] {
  const wall = buildWall(plan, lanes, plazaRadius);
  const pads: CfPadSpec[] = [];
  const labels = LANE_LABELS[plan.lanes] || LANE_LABELS[3];

  const push = (pad: CfPadSpec, requireClear = true) => {
    // The single road fills the narrow portrait view, so its pads stay inside what a 360-wide phone sees.
    if (Math.abs(pad.x) > (plan.lanes === 1 ? 6.2 : 7.4)) return false;
    if (requireClear && !clearOfLanes(pad.x, pad.z, lanes)) return false;
    if (pad !== wall && Math.abs(pad.x - wall.x) < wall.span / 2 + WALL_TOWER_GAP && Math.abs(pad.z - wall.z) < WALL_TOWER_GAP + 0.3) return false;
    for (const existing of pads) {
      if (Math.hypot(existing.x - pad.x, existing.z - pad.z) < PAD_CLEARANCE) return false;
    }
    pads.push(pad);
    return true;
  };

  /**
   * Slide a candidate pad away from the field centre until it is clear of every lane, so a
   * pad can never end up sitting on a road when lanes converge or when there are four of them.
   */
  const pushSlidingOutward = (pad: CfPadSpec): void => {
    const direction = pad.x >= 0 ? 1 : -1;
    for (let step = 0; step < 7; step++) {
      const candidate: CfPadSpec = { ...pad, x: Number((pad.x + direction * step * 0.65).toFixed(2)) };
      if (push(candidate)) return;
    }
  };

  // Two ranged pads per lane, one on each side of the road, at two depths.
  lanes.forEach((lane, laneIdx) => {
    const label = labels[laneIdx] || labels[0];
    // One road carries the whole horde, so it gets pads all along it, not two depths.
    const slots =
      plan.lanes === 1
        ? ([
            { t: 0.2, depthEn: 'FAR', depthAr: 'بعيد', tier: 0 },
            { t: 0.42, depthEn: 'FRONT', depthAr: 'أمام', tier: 1 },
            { t: 0.62, depthEn: 'MID', depthAr: 'وسط', tier: 1 },
            { t: 0.8, depthEn: 'REAR', depthAr: 'خلف', tier: 2 },
          ] as const)
        : ([
            { t: 0.62, depthEn: 'FRONT', depthAr: 'أمام', tier: 0 },
            { t: 0.34, depthEn: 'REAR', depthAr: 'خلف', tier: 2 },
          ] as const);
    slots.forEach((slot, slotIdx) => {
      const point = lanePointAt(lane.route, slot.t);
      const offset = lane.width / 2 + 1.55;
      [-1, 1].forEach((side, sideIdx) => {
        const x = point.x + point.nx * offset * side;
        const z = point.z + point.nz * offset * side;
        pushSlidingOutward({
          id: `tower_${laneIdx}_${slotIdx}_${sideIdx}`,
          slotEn: `${label.en} ${slot.depthEn}`,
          slotAr: `${label.ar} ${slot.depthAr}`,
          kind: 'tower',
          x: Number(x.toFixed(2)),
          z: Number(z.toFixed(2)),
          costs: COST_TIERS[slot.tier],
        });
      });
    });
  });

  push(wall, false);

  pushSlidingOutward({
    id: 'mill_c',
    slotEn: 'GOLD MILL',
    slotAr: 'منجم الذهب',
    kind: 'mill',
    x: Number((plan.keepX - 4.4).toFixed(2)),
    z: Number((plan.keepZ - 1.4).toFixed(2)),
    costs: [20, 42, 75],
  });

  return pads;
}

/**
 * Pines and rocks along the sides of the field, never on a road, a pad or the courtyard. The middle
 * stays a clean meadow, as in the owner's reference. Deterministic per stage.
 */
function buildProps(stage: number, lanes: CfLaneSpec[], pads: CfPadSpec[], keep: { x: number; z: number }, plazaRadius: number): CfPropSpec[] {
  const props: CfPropSpec[] = [];
  const hash = (a: number, b: number) => {
    const v = Math.sin(a * 127.1 + b * 311.7 + stage * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  // Only along the field's sides: the middle stays a clean meadow, as in the owner's reference.
  for (let zi = 0; zi < 14; zi++) {
    for (const side of [-1, 1]) {
      const roll = hash(zi, side + 3);
      if (roll > 0.7) continue;
      const x = side * (5.6 + hash(zi + 11, side) * 1.2);
      const z = -20 + zi * 2.0 + (hash(side + 9, zi) - 0.5) * 1.0;
      if (!clearOfLanes(x, z, lanes, 0.9)) continue;
      if (pads.some((pad) => Math.hypot(pad.x - x, pad.z - z) < 2.0)) continue;
      if (Math.hypot(keep.x - x, keep.z - z) < plazaRadius + 1.6) continue;
      props.push([roll < 0.55 ? 'tree' : 'rock', Number(x.toFixed(2)), Number(z.toFixed(2)), Number((0.75 + hash(zi + 3, side + 5) * 0.4).toFixed(2))]);
    }
  }
  return props;
}

function buildHills(plan: StagePlan, groundWidth: number): CfHillSpec[] {
  const edge = groundWidth / 2 - 5.5;
  const hills: CfHillSpec[] = [];
  for (let i = 0; i < 7; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    hills.push([
      Number((side * (edge - row * 1.4)).toFixed(1)),
      Number((-24 + row * 9 + (i % 3) * 1.5).toFixed(1)),
      Number((8.4 + (i % 3) * 0.9).toFixed(1)),
      Number((3.0 + (i % 4) * 0.45).toFixed(1)),
      Number((7.4 + (i % 2) * 1.2).toFixed(1)),
    ]);
  }
  hills.push([Number((plan.keepX * 0.4).toFixed(1)), -37.5, 15.0, 3.6, 6.2]);
  return hills;
}

function buildLayout(stage: number): CfMapLayout {
  const plan = STAGE_PLANS[Math.min(STAGE_PLANS.length - 1, Math.max(0, stage - 1))];
  const entries = LANE_ENTRIES[plan.lanes];
  const ends = LANE_END_OFFSETS[plan.lanes];
  const widths = LANE_WIDTHS[plan.lanes];
  const colors = LANE_COLORS[plan.lanes];

  const lanes: CfLaneSpec[] = entries.map((entryX, idx) => {
    const endX = plan.keepX + ends[idx];
    const bendDirection = idx % 2 === 0 ? 1 : -1;
    return {
      entryX,
      endX,
      width: widths[idx],
      color: colors[idx],
      route: plan.lanes === 1 ? buildWindingRoute(plan.keepX, plan.keepZ) : buildLaneRoute(entryX, endX, plan.keepZ, plan.bend, bendDirection),
    };
  });

  const groundWidth = 68 + plan.lanes * 4;
  const keep = { x: plan.keepX, z: plan.keepZ };
  const plazaRadius = plan.lanes === 1 ? 4.2 : plan.lanes >= 4 ? 6.2 : 5.6;
  const pads = buildPads(plan, lanes, plazaRadius);

  return {
    stage,
    laneCount: plan.lanes,
    lanes,
    routes: lanes.map((lane) => lane.route),
    keep,
    plazaRadius,
    groundWidth,
    groundDepth: 86,
    hills: buildHills(plan, groundWidth),
    treeCount: 12 + (stage % 4) * 3,
    pads,
    props: buildProps(stage, lanes, pads, keep, plazaRadius),
  };
}

const LAYOUT_CACHE = new Map<number, CfMapLayout>();

export function getCfMapLayout(stage: number): CfMapLayout {
  const key = Math.max(1, Math.floor(stage) || 1);
  const cached = LAYOUT_CACHE.get(key);
  if (cached) return cached;
  const layout = buildLayout(key);
  LAYOUT_CACHE.set(key, layout);
  return layout;
}

/** Stage 1 keeps the classic three-lane arena; this is the fallback for previews. */
export const CF_DEFAULT_LAYOUT: CfMapLayout = buildLayout(1);
