/**
 * The hero's weapon, as a list of parts with real sizes.
 *
 * The old builder was a handful of boxes and cylinders: a receiver, a barrel, a handguard, a
 * magazine, a stock and one optic block. From the lobby camera it read as a shape rather than a
 * weapon, and nothing on it changed when the player upgraded a magazine or a tactical attachment in
 * the Armory - the upgrade changed a number in the profile and nothing the player could see.
 *
 * This module is the whole model as data, so a test can check that a sniper is longer and thinner
 * than a shotgun, that every class has the parts a weapon needs (grip, trigger, magazine, muzzle
 * device, optic, stock), and that the attachment tiers actually change geometry.
 */

export type WeaponClassId = 'rifle' | 'smg' | 'shotgun' | 'sniper';

export type WeaponMaterialId = 'metal' | 'polymer' | 'accent' | 'glow' | 'rubber';

export type WeaponShape =
  | { kind: 'box'; size: [number, number, number] }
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

  const receiverZ = -0.05;
  const front = -dims.receiver * 0.5;

  // Receiver: upper and lower split, so the weapon has a seam instead of one slab.
  parts.push({
    name: 'receiver_upper',
    shape: { kind: 'box', size: [RECEIVER_CROSS[classId][0], RECEIVER_CROSS[classId][1], dims.receiver] },
    position: [0, 0.03, receiverZ],
    material: 'polymer',
  });
  parts.push({
    name: 'receiver_lower',
    shape: { kind: 'box', size: [RECEIVER_CROSS[classId][0] * 0.92, 0.06, dims.receiver * 0.92] },
    position: [0, -0.035, receiverZ],
    material: 'metal',
  });
  // Ejection port and charging handle: two small details that read as machined.
  parts.push({
    name: 'ejection_port',
    shape: { kind: 'box', size: [0.02, 0.03, 0.12] },
    position: [0.055, 0.035, receiverZ - 0.02],
    material: 'metal',
  });
  parts.push({
    name: 'charging_handle',
    shape: { kind: 'box', size: [0.03, 0.02, 0.07] },
    position: [0.045, 0.06, receiverZ + 0.12],
    material: 'metal',
  });

  // Barrel, muzzle device and a gas block on everything but the shotgun, which gets a heat shield.
  const barrelZ = front - dims.barrel * 0.5;
  parts.push({
    name: 'barrel',
    shape: {
      kind: 'cylinder',
      radiusTop: classId === 'shotgun' ? 0.042 : 0.022,
      radiusBottom: classId === 'shotgun' ? 0.042 : 0.024,
      height: dims.barrel,
      segments: 10,
    },
    position: [0, 0.02, barrelZ],
    rotation: [Math.PI / 2, 0, 0],
    material: 'metal',
  });
  parts.push({
    name: 'muzzle_device',
    shape: {
      kind: 'cylinder',
      radiusTop: classId === 'shotgun' ? 0.05 : 0.03,
      radiusBottom: classId === 'shotgun' ? 0.048 : 0.028,
      height: 0.09,
      segments: 10,
    },
    position: [0, 0.02, front - dims.barrel + 0.02],
    rotation: [Math.PI / 2, 0, 0],
    material: 'accent',
  });
  if (classId !== 'shotgun') {
    parts.push({
      name: 'gas_block',
      shape: { kind: 'box', size: [0.05, 0.05, 0.05] },
      position: [0, 0.045, front - dims.barrel * 0.28],
      material: 'metal',
    });
  }

  // Handguard with rail teeth: the detail that reads at portrait size.
  const guardLen = dims.barrel * 0.56;
  const handguardBottom = -0.005 - 0.085 * 0.5;
  parts.push({
    name: 'handguard',
    shape: { kind: 'box', size: [0.095, 0.085, guardLen] },
    position: [0, -0.005, front - guardLen * 0.4],
    material: 'metal',
  });
  for (let i = 0; classId !== 'shotgun' && i < 4; i++) {
    parts.push({
      name: `rail_tooth_${i}`,
      shape: { kind: 'box', size: [0.07, 0.012, 0.03] },
      position: [0, 0.048, front - guardLen * 0.18 - i * 0.075],
      material: 'metal',
    });
  }

  // A pump shotgun is read from the tube and the pump, not from its length: the tube runs under the
  // barrel to the muzzle, and the ribbed pump sleeve is the one part of a shotgun that has no
  // counterpart on a rifle. This is the silhouette the M870 was missing.
  if (classId === 'shotgun') {
    const tubeLen = dims.barrel * 0.9;
    const tubeY = 0.02 - 0.058;
    parts.push({
      name: 'magazine_tube',
      shape: {
        kind: 'cylinder',
        radiusTop: SHOTGUN_TUBE_RADIUS,
        radiusBottom: SHOTGUN_TUBE_RADIUS,
        height: tubeLen,
        segments: 10,
      },
      position: [0, tubeY, front - tubeLen * 0.5],
      rotation: [Math.PI / 2, 0, 0],
      material: 'metal',
    });
    parts.push({
      name: 'magazine_tube_cap',
      shape: { kind: 'cylinder', radiusTop: 0.03, radiusBottom: 0.028, height: 0.03, segments: 10 },
      position: [0, tubeY, front - tubeLen - 0.005],
      rotation: [Math.PI / 2, 0, 0],
      material: 'accent',
    });
    const pumpZ = front - dims.barrel * 0.34;
    parts.push({
      name: 'pump_grip',
      shape: {
        kind: 'cylinder',
        radiusTop: SHOTGUN_PUMP_RADIUS,
        radiusBottom: SHOTGUN_PUMP_RADIUS,
        height: SHOTGUN_PUMP_LENGTH,
        segments: 12,
      },
      position: [0, tubeY, pumpZ],
      rotation: [Math.PI / 2, 0, 0],
      material: 'polymer',
    });
    // Ribs, because a smooth sleeve reads as a pipe. Three is enough at the size the gun is drawn.
    for (let rib = 0; rib < 3; rib++) {
      parts.push({
        name: `pump_rib_${rib}`,
        shape: {
          kind: 'cylinder',
          radiusTop: SHOTGUN_PUMP_RADIUS + 0.004,
          radiusBottom: SHOTGUN_PUMP_RADIUS + 0.004,
          height: 0.012,
          segments: 12,
        },
        position: [0, tubeY, pumpZ + 0.05 - rib * 0.05],
        rotation: [Math.PI / 2, 0, 0],
        material: 'rubber',
      });
    }
  }

  // Magazine: a straight body plus a base plate, longer per tier. A shotgun has none.
  if (dims.mag > 0) {
    const magLen = dims.mag + magTier * MAG_EXTENSION_PER_TIER;
    parts.push({
      name: 'magazine',
      shape: { kind: 'box', size: [0.062, magLen, 0.095] },
      position: [0, -magLen * 0.5 - 0.05, -0.09],
      rotation: [0.16, 0, 0],
      material: 'metal',
    });
    parts.push({
      name: 'magazine_base',
      shape: { kind: 'box', size: [0.07, 0.02, 0.1] },
      position: [0, -magLen - 0.055, -0.075],
      rotation: [0.16, 0, 0],
      material: magTier > 0 ? 'accent' : 'metal',
    });
    // A band per tier, so an upgraded magazine is legible from the lobby camera.
    for (let tier = 1; tier <= magTier; tier++) {
      parts.push({
        name: `mag_band_${tier}`,
        shape: { kind: 'box', size: [0.066, 0.014, 0.099] },
        position: [0, -0.09 - tier * 0.062, -0.088],
        rotation: [0.16, 0, 0],
        material: 'accent',
      });
    }
  }

  // Grip, trigger guard and trigger.
  parts.push({
    name: 'grip',
    shape: { kind: 'box', size: [0.06, 0.16, 0.07] },
    position: [0, -0.11, 0.1],
    rotation: [-0.32, 0, 0],
    material: 'polymer',
  });
  parts.push({
    name: 'trigger_guard',
    shape: { kind: 'box', size: [0.045, 0.012, 0.1] },
    position: [0, -0.085, 0.03],
    material: 'metal',
  });
  parts.push({
    name: 'trigger',
    shape: { kind: 'box', size: [0.014, 0.04, 0.014] },
    position: [0, -0.065, 0.045],
    material: 'metal',
  });

  // Stock: tube plus butt pad.
  parts.push({
    name: 'stock_tube',
    shape: { kind: 'box', size: [0.06, 0.07, dims.stock] },
    position: [0, 0.01, dims.receiver * 0.5 + dims.stock * 0.5],
    material: 'metal',
  });
  parts.push({
    name: 'stock_pad',
    shape: { kind: 'box', size: [0.075, 0.12, 0.05] },
    position: [0, -0.005, dims.receiver * 0.5 + dims.stock + 0.02],
    material: 'rubber',
  });

  // Sights: a red dot for the short guns, a scope with a lens for the sniper, and a bead for the
  // shotgun - a pump gun with a box optic on a rail is an AR wearing a long barrel.
  if (dims.optic === 'bead') {
    parts.push({
      name: 'bead_sight',
      shape: { kind: 'cylinder', radiusTop: 0.009, radiusBottom: 0.009, height: 0.02, segments: 8 },
      position: [0, 0.072, front - dims.barrel + 0.035],
      material: 'accent',
    });
  } else if (dims.optic === 'scope') {
    parts.push({
      name: 'scope_body',
      shape: { kind: 'cylinder', radiusTop: 0.04, radiusBottom: 0.036, height: 0.36, segments: 10 },
      position: [0, 0.11, -0.04],
      rotation: [Math.PI / 2, 0, 0],
      material: 'metal',
    });
    parts.push({
      name: 'scope_lens',
      shape: { kind: 'cylinder', radiusTop: 0.034, radiusBottom: 0.034, height: 0.012, segments: 12 },
      position: [0, 0.11, -0.22],
      rotation: [Math.PI / 2, 0, 0],
      material: 'glow',
    });
  } else {
    parts.push({
      name: 'optic_body',
      shape: { kind: 'box', size: [0.07, 0.065, 0.13] },
      position: [0, 0.105, -0.04],
      material: 'metal',
    });
    parts.push({
      name: 'optic_lens',
      shape: { kind: 'box', size: [0.05, 0.045, 0.014] },
      position: [0, 0.108, -0.108],
      material: 'glow',
    });
  }

  // Tactical attachment: a light/laser module on a mount under the handguard.
  //
  // It has to be a shape the player can see while holding the weapon, not a detail that only exists
  // in the showcase camera: the module is nearly as wide and as tall as the handguard it hangs from,
  // and it carries a glowing band so it reads at the distance a run is actually played at. What it
  // must not do is change the class silhouette - it sits entirely inside the handguard's length and
  // above the magazine, so a rifle is still read as a rifle with everything equipped.
  if (tacTier > 0) {
    const moduleZ = front - guardLen * 0.45;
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
  return { classId, parts, muzzleZ };
}
