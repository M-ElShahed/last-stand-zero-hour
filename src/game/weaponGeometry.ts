/**
 * The hero's weapon, as a list of parts with real sizes.
 *
 * Each gun is drawn from its side view: receivers, grips, magazines and stocks are outlines cut out
 * of a plate, the way the real parts read, and barrels, tubes and scopes are turned on the barrel's
 * axis. Outlines are [z, y] points in the gun's own space: -z is forward, y is up.
 *
 * This module is the whole model as data, so a test can check that a sniper is longer and thinner
 * than a shotgun, that every class has the parts a weapon needs (grip, trigger, magazine, muzzle
 * device, optic, stock), and that the attachment tiers actually change geometry.
 */

export type WeaponClassId = 'rifle' | 'smg' | 'shotgun' | 'sniper';

export type WeaponMaterialId = 'metal' | 'steel' | 'polymer' | 'accent' | 'glow' | 'rubber' | 'shell';

export type WeaponShape =
  | { kind: 'box'; size: [number, number, number] }
  /** A side-view outline around its own centre, `size[0]` thick. */
  | { kind: 'profile'; size: [number, number, number]; outline: Array<[number, number]> }
  | { kind: 'cylinder'; radiusTop: number; radiusBottom: number; height: number; segments: number };

export interface WeaponPart {
  name: string;
  shape: WeaponShape;
  position: [number, number, number];
  rotation?: [number, number, number];
  material: WeaponMaterialId;
}

export interface WeaponAttachmentLevels {
  magazine?: number;
  tactical?: number;
}

export interface WeaponGeometry {
  classId: WeaponClassId;
  parts: WeaponPart[];
  muzzleZ: number;
  /** Where the supporting hand holds the fore-end. */
  supportZ: number;
}

const CLASS_OF: Record<string, WeaponClassId> = {
  ar_m4: 'rifle',
  ar_ak: 'rifle',
  smg_mp5: 'smg',
  sg_m870: 'shotgun',
  sr_m24: 'sniper',
};

const CLASS_DIMENSIONS: Record<
  WeaponClassId,
  { barrel: number; receiver: number; mag: number; stock: number; optic: 'red_dot' | 'scope' | 'bead' }
> = {
  rifle: { barrel: 0.66, receiver: 0.44, mag: 0.24, stock: 0.3, optic: 'red_dot' },
  smg: { barrel: 0.4, receiver: 0.36, mag: 0.3, stock: 0.2, optic: 'red_dot' },
  // Shorter and wider than the rifle, and a lot shorter than the sniper. The M870 used to carry a
  // 0.74 barrel on the rifle template, which made it longer than the M4 and straight as a bolt gun:
  // it read as a sniper in the lobby because that is what its proportions were.
  shotgun: { barrel: 0.5, receiver: 0.5, mag: 0, stock: 0.26, optic: 'bead' },
  sniper: { barrel: 0.98, receiver: 0.46, mag: 0.18, stock: 0.36, optic: 'scope' },
};

/**
 * How thick the receiver is, per class. A shotgun's is the chunkiest thing on the gun, which is half
 * of what says "shotgun" at a glance; the barrel length is the other half.
 */
const RECEIVER_CROSS: Record<WeaponClassId, [number, number]> = {
  rifle: [0.11, 0.08],
  smg: [0.11, 0.075],
  shotgun: [0.14, 0.105],
  sniper: [0.105, 0.075],
};

/** The tube magazine under a pump shotgun's barrel. */
export const SHOTGUN_TUBE_RADIUS = 0.026;
/** The pump sleeve the player's hand would hold, and its ribs. */
export const SHOTGUN_PUMP_RADIUS = 0.04;
export const SHOTGUN_PUMP_LENGTH = 0.16;

export function weaponClassOf(weaponId: string): WeaponClassId {
  return CLASS_OF[weaponId] ?? 'rifle';
}

const clampTier = (value: number | undefined): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(3, Math.round(value as number)));
};

/** How much longer the magazine gets at each tier. A tier 3 mag is visibly a drum. */
export const MAG_EXTENSION_PER_TIER = 0.075;
/** The tactical module's cross-section and length. Chunky enough to read while a run is played. */
export const TACTICAL_MODULE_WIDTH = 0.104;
export const TACTICAL_MODULE_HEIGHT = 0.075;
export const TACTICAL_MODULE_LENGTH = 0.14;
/** The bracket between the handguard and the module. */
export const TACTICAL_MOUNT_HEIGHT = 0.045;

export function weaponGeometry(
  weaponId: string,
  attachments: WeaponAttachmentLevels = {}
): WeaponGeometry {
  const classId = weaponClassOf(weaponId);
  const dims = CLASS_DIMENSIONS[classId];
  const magTier = clampTier(attachments.magazine);
  const tacTier = clampTier(attachments.tactical);
  const parts: WeaponPart[] = [];

  const front = -dims.receiver * 0.5;
  const muzzleEnd = front - dims.barrel;
  const [receiverWidth] = RECEIVER_CROSS[classId];

  const plate = (name: string, width: number, material: WeaponMaterialId, points: Array<[number, number]>, x = 0) => {
    const zs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const [z0, z1, y0, y1] = [Math.min(...zs), Math.max(...zs), Math.min(...ys), Math.max(...ys)];
    const [cz, cy] = [(z0 + z1) / 2, (y0 + y1) / 2];
    parts.push({
      name,
      shape: { kind: 'profile', size: [width, y1 - y0, z1 - z0], outline: points.map(([z, y]) => [z - cz, y - cy]) },
      position: [x, cy, cz],
      material,
    });
  };
  /** Turned on the barrel's axis, from `back` forward to `tip`. */
  const turned = (
    name: string, material: WeaponMaterialId, y: number, back: number, tip: number,
    rBack: number, rTip = rBack, x = 0, segments = 14
  ) =>
    parts.push({
      name,
      shape: { kind: 'cylinder', radiusTop: rTip, radiusBottom: rBack, height: back - tip, segments },
      position: [x, y, (back + tip) / 2],
      rotation: [-Math.PI / 2, 0, 0],
      material,
    });
  const block = (name: string, material: WeaponMaterialId, size: [number, number, number], position: [number, number, number]) =>
    parts.push({ name, shape: { kind: 'box', size }, position, material });

  /** A detachable magazine: `curve` is how far its foot swings forward. */
  const magazine = (top: number, backZ: number, depth: number, width: number, curve: number) => {
    const length = dims.mag + magTier * MAG_EXTENSION_PER_TIER;
    const swing = (t: number) => -curve * t * t * (length / dims.mag);
    const steps = [0, 0.25, 0.5, 0.75, 1];
    plate('magazine', width, 'metal', [
      ...steps.map((t): [number, number] => [backZ + swing(t), top - length * t]),
      ...steps.slice().reverse().map((t): [number, number] => [backZ - depth + swing(t), top - length * t]),
    ]);
    const foot = backZ - depth / 2 + swing(1);
    block('magazine_base', magTier > 0 ? 'accent' : 'rubber', [width + 0.01, 0.018, depth + 0.012], [0, top - length - 0.006, foot]);
    // A pressed rib down the body, then a band per tier, so an upgraded magazine can be counted.
    for (let i = 1; i < 4; i++) {
      const t = i / 4;
      block(`mag_rib_${i}`, 'metal', [width + 0.006, 0.01, depth * 0.72], [0, top - length * t, backZ - depth / 2 + swing(t)]);
    }
    for (let tier = 1; tier <= magTier; tier++) {
      const t = (0.07 + tier * 0.062) / length;
      block(`mag_band_${tier}`, 'accent', [width + 0.008, 0.014, depth + 0.006], [0, top - length * t, backZ - depth / 2 + swing(t)]);
    }
  };
  const triggerGroup = (y: number) => {
    plate('trigger_guard', 0.03, 'metal', [
      [0.085, y], [0.078, y - 0.05], [0.0, y - 0.052], [-0.02, y],
      [-0.01, y], [0.005, y - 0.042], [0.07, y - 0.041], [0.076, y],
    ]);
    plate('trigger', 0.014, 'steel', [[0.05, y + 0.005], [0.036, y + 0.005], [0.03, y - 0.022], [0.022, y - 0.034], [0.032, y - 0.034], [0.042, y - 0.02]]);
  };
  const pistolGrip = (y: number) =>
    plate('grip', 0.052, 'polymer', [
      [0.082, y], [0.142, y], [0.15, y - 0.03], [0.182, y - 0.13], [0.176, y - 0.146],
      [0.112, y - 0.148], [0.104, y - 0.11], [0.09, y - 0.085], [0.094, y - 0.06], [0.078, y - 0.035],
    ]);
  const redDot = (y: number) => {
    plate('optic_mount', 0.05, 'metal', [[0.02, y - 0.05], [-0.1, y - 0.05], [-0.085, y - 0.02], [0.005, y - 0.02]]);
    turned('optic_body', 'metal', y, 0.03, -0.11, 0.032, 0.036);
    turned('optic_lens', 'glow', y, -0.106, -0.112, 0.03);
    turned('optic_rear_lens', 'glow', y, 0.033, 0.028, 0.026);
    block('optic_turret', 'metal', [0.03, 0.022, 0.03], [0, y + 0.038, -0.035]);
  };
  const railTeeth = (y: number, from: number, to: number) => {
    const count = Math.floor((from - to) / 0.034);
    for (let i = 0; i < count; i++) {
      block(`rail_tooth_${i}`, 'metal', [0.052, 0.012, 0.018], [0, y, from - 0.017 - i * 0.034]);
    }
  };

  let guard: [number, number];
  if (classId === 'rifle') {
    // M4 carbine: flat-top receiver, quad rail, front sight tower, collapsing stock.
    plate('receiver_upper', receiverWidth, 'metal', [[0.17, -0.01], [0.17, 0.046], [0.15, 0.07], [-0.27, 0.07], [-0.27, -0.01]]);
    plate('receiver_lower', 0.088, 'metal', [
      [0.17, -0.008], [0.17, -0.04], [0.145, -0.058], [0.0, -0.06], [-0.04, -0.064],
      [-0.046, -0.112], [-0.158, -0.104], [-0.162, -0.008],
    ]);
    railTeeth(0.074, 0.13, -0.27);
    guard = [-0.27, -0.63];
    plate('handguard', 0.095, 'polymer', [[guard[0], 0.0625], [guard[1], 0.0625], [guard[1], -0.0225], [guard[0], -0.0225]]);
    for (let i = 0; i < 10; i++) {
      const z = guard[0] - 0.02 - i * 0.034;
      block(`guard_side_tooth_${i}`, 'metal', [0.104, 0.032, 0.018], [0, 0.02, z]);
      block(`guard_top_tooth_${i}`, 'metal', [0.052, 0.014, 0.018], [0, 0.067, z]);
    }
    turned('barrel', 'steel', 0.02, front, muzzleEnd, 0.02, 0.017);
    plate('gas_block', 0.032, 'metal', [[-0.635, 0.0], [-0.705, 0.0], [-0.7, 0.045], [-0.682, 0.118], [-0.664, 0.118], [-0.64, 0.05]]);
    turned('muzzle_device', 'steel', 0.02, muzzleEnd + 0.07, muzzleEnd - 0.01, 0.025, 0.026);
    for (const z of [0.016, 0.034, 0.052]) turned(`muzzle_slot_${z}`, 'rubber', 0.02, muzzleEnd + z + 0.008, muzzleEnd + z, 0.0268);
    magazine(-0.075, -0.05, 0.096, 0.054, 0.05);
    block('charging_handle', 'metal', [0.1, 0.014, 0.035], [0, 0.064, 0.17]);
    triggerGroup(-0.058);
    pistolGrip(-0.055);
    turned('stock_tube', 'steel', 0.03, 0.42, 0.16, 0.025);
    plate('stock_body', 0.06, 'polymer', [
      [0.25, 0.058], [0.45, 0.064], [0.466, 0.05], [0.466, -0.1], [0.44, -0.106], [0.415, -0.07], [0.32, -0.002], [0.25, -0.002],
    ]);
    block('stock_pad', 'rubber', [0.066, 0.165, 0.022], [0, -0.02, 0.475]);
    redDot(0.132);
  } else if (classId === 'smg') {
    // MP5: a pressed steel tube with the cocking tube over the barrel, and a deeply curved magazine.
    plate('receiver_upper', receiverWidth, 'metal', [[0.13, 0.0], [0.13, 0.052], [0.108, 0.075], [-0.21, 0.075], [-0.23, 0.06], [-0.23, 0.0]]);
    plate('receiver_rib', receiverWidth + 0.006, 'metal', [[0.11, 0.022], [0.11, 0.034], [-0.2, 0.034], [-0.2, 0.022]]);
    plate('receiver_lower', 0.084, 'polymer', [[0.13, 0.002], [0.128, -0.035], [0.1, -0.055], [-0.03, -0.055], [-0.05, 0.002]]);
    plate('magwell', 0.07, 'metal', [[-0.045, 0.002], [-0.05, -0.075], [-0.14, -0.07], [-0.145, 0.002]]);
    guard = [-0.225, -0.45];
    plate('handguard', 0.095, 'polymer', [[guard[0], 0.03], [-0.43, 0.026], [guard[1], 0.01], [guard[1], -0.03], [-0.42, -0.05], [-0.25, -0.055], [guard[0], -0.045]]);
    turned('cocking_tube', 'metal', 0.056, -0.2, -0.475, 0.021);
    block('cocking_handle', 'metal', [0.05, 0.018, 0.022], [-0.035, 0.064, -0.4]);
    turned('barrel', 'steel', 0.012, front, muzzleEnd, 0.019, 0.016);
    turned('muzzle_device', 'steel', 0.012, muzzleEnd + 0.045, muzzleEnd - 0.005, 0.023);
    turned('front_sight_ring', 'metal', 0.088, -0.452, -0.474, 0.03);
    turned('front_sight_hole', 'rubber', 0.088, -0.45, -0.476, 0.022);
    magazine(-0.06, -0.058, 0.07, 0.046, 0.085);
    triggerGroup(-0.052);
    pistolGrip(-0.05);
    plate('stock_body', 0.056, 'polymer', [
      [0.125, 0.054], [0.17, 0.05], [0.22, 0.034], [0.37, 0.034], [0.37, -0.1], [0.345, -0.105], [0.27, -0.058], [0.18, -0.02], [0.125, -0.02],
    ]);
    block('stock_pad', 'rubber', [0.062, 0.144, 0.02], [0, -0.034, 0.378]);
    redDot(0.137);
  } else if (classId === 'shotgun') {
    // M870: a slab-sided receiver, the barrel over its magazine tube, and walnut furniture.
    plate('receiver_upper', receiverWidth, 'metal', [[0.2, -0.022], [0.2, 0.05], [0.165, 0.083], [-0.28, 0.083], [-0.3, 0.07], [-0.3, -0.022]]);
    plate('receiver_lower', 0.1, 'metal', [[0.17, -0.02], [0.15, -0.046], [-0.03, -0.046], [-0.06, -0.02]]);
    block('loading_port', 'rubber', [0.06, 0.006, 0.15], [0, -0.024, -0.15]);
    turned('barrel', 'steel', 0.036, front, muzzleEnd, 0.032, 0.029);
    turned('muzzle_device', 'steel', 0.036, muzzleEnd + 0.03, muzzleEnd - 0.005, 0.034);
    const tubeY = -0.03;
    turned('magazine_tube', 'steel', tubeY, front, muzzleEnd + 0.05, SHOTGUN_TUBE_RADIUS);
    turned('magazine_tube_cap', 'metal', tubeY, muzzleEnd + 0.055, muzzleEnd + 0.02, 0.031, 0.027);
    plate('barrel_clamp', 0.05, 'metal', [[-0.655, 0.05], [-0.675, 0.05], [-0.675, -0.05], [-0.655, -0.05]]);
    guard = [-0.33, -0.61];
    plate('handguard', 0.095, 'polymer', [[guard[0], -0.008], [guard[1], -0.008], [guard[1], -0.056], [-0.59, -0.072], [-0.36, -0.078], [guard[0], -0.062]]);
    const pumpZ = (guard[0] + guard[1]) / 2;
    turned('pump_grip', 'polymer', tubeY - 0.012, pumpZ + SHOTGUN_PUMP_LENGTH / 2, pumpZ - SHOTGUN_PUMP_LENGTH / 2, SHOTGUN_PUMP_RADIUS);
    for (let rib = 0; rib < 6; rib++) {
      block(`pump_rib_${rib}`, 'rubber', [0.0965, 0.042, 0.007], [0, -0.036, guard[0] - 0.055 - rib * 0.034]);
    }
    triggerGroup(-0.044);
    pistolGrip(-0.056);
    plate('stock_body', 0.062, 'polymer', [
      [0.19, 0.056], [0.25, 0.034], [0.3, 0.03], [0.36, 0.05], [0.58, 0.036], [0.58, -0.125], [0.56, -0.13], [0.4, -0.07], [0.26, -0.048], [0.08, -0.06], [0.08, -0.03],
    ]);
    block('stock_pad', 'rubber', [0.068, 0.17, 0.026], [0, -0.045, 0.592]);
    // Spare shells on the left side of the receiver.
    plate('shell_carrier', 0.012, 'rubber', [[0.04, 0.06], [0.04, 0.0], [-0.2, 0.0], [-0.2, 0.06]], -receiverWidth / 2 - 0.004);
    for (let i = 0; i < 5; i++) {
      const at: [number, number, number] = [-receiverWidth / 2 - 0.018, 0.036, 0.016 - i * 0.048];
      parts.push({ name: `shell_${i}`, shape: { kind: 'cylinder', radiusTop: 0.016, radiusBottom: 0.016, height: 0.082, segments: 10 }, position: at, material: 'shell' });
      parts.push({ name: `shell_base_${i}`, shape: { kind: 'cylinder', radiusTop: 0.0172, radiusBottom: 0.0172, height: 0.02, segments: 10 }, position: [at[0], at[1] - 0.048, at[2]], material: 'accent' });
    }
    parts.push({ name: 'bead_sight', shape: { kind: 'cylinder', radiusTop: 0.008, radiusBottom: 0.008, height: 0.018, segments: 8 }, position: [0, 0.076, muzzleEnd + 0.02], material: 'accent' });
  } else {
    // M24: a bolt action in a one-piece stock, a heavy barrel and a long scope.
    plate('receiver_upper', receiverWidth, 'metal', [[0.18, -0.005], [0.18, 0.05], [0.16, 0.07], [-0.26, 0.07], [-0.28, 0.055], [-0.28, -0.005]]);
    plate('receiver_lower', 0.06, 'metal', [[0.06, -0.06], [0.06, -0.08], [-0.2, -0.08], [-0.2, -0.06]]);
    guard = [-0.2, -0.72];
    plate('handguard', 0.095, 'polymer', [[guard[0], 0.018], [-0.7, 0.014], [guard[1], 0.0], [guard[1], -0.02], [-0.68, -0.045], [-0.3, -0.064], [guard[0], -0.067]]);
    plate('stock_body', 0.084, 'polymer', [
      [-0.21, 0.018], [0.15, 0.018], [0.185, 0.034], [0.21, 0.005], [0.27, -0.006], [0.31, 0.014], [0.34, 0.05], [0.58, 0.05],
      [0.6, 0.036], [0.6, -0.112], [0.57, -0.12], [0.43, -0.084], [0.3, -0.074], [0.24, -0.06], [-0.21, -0.067],
    ]);
    plate('grip', 0.064, 'polymer', [[0.1, -0.055], [0.34, -0.05], [0.31, -0.085], [0.262, -0.11], [0.244, -0.15], [0.226, -0.16], [0.186, -0.156], [0.16, -0.125], [0.132, -0.09]]);
    block('stock_pad', 'rubber', [0.09, 0.168, 0.026], [0, -0.032, 0.612]);
    turned('barrel', 'steel', 0.032, front, muzzleEnd, 0.027, 0.019);
    turned('muzzle_device', 'steel', 0.032, muzzleEnd + 0.08, muzzleEnd - 0.01, 0.029);
    for (const z of [0.02, 0.045]) turned(`muzzle_slot_${z}`, 'rubber', 0.032, muzzleEnd + z + 0.01, muzzleEnd + z, 0.0298);
    magazine(-0.06, -0.03, 0.13, 0.056, 0);
    triggerGroup(-0.062);
    parts.push({ name: 'bolt_handle', shape: { kind: 'cylinder', radiusTop: 0.008, radiusBottom: 0.01, height: 0.09, segments: 8 }, position: [0.085, 0.012, 0.13], rotation: [0, 0, 0.9], material: 'steel' });
    parts.push({ name: 'bolt_knob', shape: { kind: 'cylinder', radiusTop: 0.017, radiusBottom: 0.014, height: 0.03, segments: 10 }, position: [0.124, -0.02, 0.13], rotation: [0, 0, 0.9], material: 'rubber' });
    const scopeY = 0.138;
    turned('scope_body', 'metal', scopeY, 0.16, -0.24, 0.021);
    turned('scope_bell', 'metal', scopeY, -0.2, -0.26, 0.021, 0.04);
    turned('scope_objective', 'metal', scopeY, -0.26, -0.34, 0.04);
    turned('scope_eyepiece', 'metal', scopeY, 0.21, 0.13, 0.034, 0.03);
    turned('scope_lens', 'glow', scopeY, -0.336, -0.343, 0.035);
    turned('scope_rear_lens', 'glow', scopeY, 0.213, 0.206, 0.028);
    block('scope_turret_top', 'metal', [0.032, 0.036, 0.032], [0, scopeY + 0.034, -0.05]);
    block('scope_turret_side', 'metal', [0.036, 0.03, 0.03], [0.036, scopeY, -0.05]);
    for (const z of [0.07, -0.16]) plate(`scope_ring_${z}`, 0.05, 'metal', [[z + 0.016, 0.066], [z + 0.016, scopeY + 0.027], [z - 0.016, scopeY + 0.027], [z - 0.016, 0.066]]);
    if (tacTier === 0) {
      // A folded bipod under the fore-end, where the tactical module hangs once it is bought.
      for (const x of [-0.034, 0.034]) turned(`bipod_leg_${x}`, 'metal', -0.072, -0.4, -0.68, 0.0095, 0.0095, x, 8);
      block('bipod_mount', 'metal', [0.085, 0.03, 0.04], [0, -0.062, -0.67]);
    }
  }
  block('ejection_port', 'rubber', [0.008, 0.032, 0.11], [receiverWidth / 2, 0.036, -0.075]);

  const handguard = parts.find((p) => p.name === 'handguard')!;
  const handguardBottom = handguard.position[1] - (handguard.shape as { size: [number, number, number] }).size[1] * 0.5;

  // Tactical attachment: a light/laser module on a mount under the handguard.
  //
  // It has to be a shape the player can see while holding the weapon, not a detail that only exists
  // in the showcase camera: the module is nearly as wide and as tall as the handguard it hangs from,
  // and it carries a glowing band so it reads at the distance a run is actually played at. What it
  // must not do is change the class silhouette - it sits entirely inside the handguard's length and
  // above the magazine, so a rifle is still read as a rifle with everything equipped.
  if (tacTier > 0) {
    const moduleZ = (guard[0] + guard[1]) / 2;
    const moduleTop = handguardBottom - TACTICAL_MOUNT_HEIGHT;
    const moduleY = moduleTop - TACTICAL_MODULE_HEIGHT * 0.5;
    parts.push({
      name: 'tactical_mount',
      shape: { kind: 'box', size: [0.07, TACTICAL_MOUNT_HEIGHT, 0.06] },
      position: [0, handguardBottom - TACTICAL_MOUNT_HEIGHT * 0.5, moduleZ + 0.03],
      material: 'metal',
    });
    parts.push({
      name: 'tactical_module',
      shape: { kind: 'box', size: [TACTICAL_MODULE_WIDTH, TACTICAL_MODULE_HEIGHT, TACTICAL_MODULE_LENGTH] },
      position: [0, moduleY, moduleZ],
      material: 'metal',
    });
    parts.push({
      name: 'tactical_glow_band',
      shape: {
        kind: 'box',
        size: [TACTICAL_MODULE_WIDTH + 0.002, TACTICAL_MODULE_HEIGHT * 0.44, TACTICAL_MODULE_LENGTH * 0.92],
      },
      position: [0, moduleY, moduleZ],
      material: 'glow',
    });
    // A glowing rear cap: from the combat camera the weapon is seen from above and behind, so the
    // module's back face is the one surface of it that faces the player. At the size a run draws the
    // weapon (a few pixels across) brightness is what carries the upgrade, not shape.
    parts.push({
      name: 'tactical_glow_rear',
      shape: { kind: 'box', size: [TACTICAL_MODULE_WIDTH * 0.96, TACTICAL_MODULE_HEIGHT * 0.8, 0.008] },
      position: [0, moduleY, moduleZ + TACTICAL_MODULE_LENGTH * 0.5 - 0.005],
      material: 'glow',
    });
    for (let tier = 1; tier <= tacTier; tier++) {
      parts.push({
        name: `tactical_lens_${tier}`,
        shape: { kind: 'cylinder', radiusTop: 0.019, radiusBottom: 0.019, height: 0.016, segments: 10 },
        position: [0, moduleY - TACTICAL_MODULE_HEIGHT * 0.5 - 0.004, moduleZ - 0.045 + (tier - 1) * 0.045],
        rotation: [Math.PI / 2, 0, 0],
        material: 'glow',
      });
    }
  }

  const muzzleZ = front - dims.barrel - 0.02;
  return { classId, parts, muzzleZ, supportZ: guard[0] - 0.07 };
}
