import { getEffectiveWeaponDamage, type WeaponDef } from './data';
import { AMMO_PROFILES, type AmmoConfig } from './weaponAmmo';

export type AttachmentSlot = 'magazine' | 'tactical';
export type AttachmentTier = 0 | 1 | 2 | 3;

export interface AttachmentLevels {
  magazine?: number;
  tactical?: number;
}

/** Cost to go from tier n to n+1, indexed [slot][n]. */
export const ATTACHMENT_COSTS: Record<AttachmentSlot, readonly [number, number, number]> = {
  magazine: [300, 700, 1400],
  tactical: [300, 700, 1400],
};

export interface AttachmentMultipliers {
  magMult: number;
  reloadMult: number;
  damageMult: number;
}

const MAG_MULTS = [1.0, 1.2, 1.4, 1.65] as const;
const RELOAD_MULTS = [1.0, 0.9, 0.82, 0.75] as const;
const DMG_MULTS = [1.0, 1.06, 1.13, 1.22] as const;

export function normalizeAttachmentTier(raw?: number): AttachmentTier {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  if (raw >= 3) return 3;
  if (raw >= 2) return 2;
  if (raw >= 1) return 1;
  return 0;
}

export function attachmentMultipliers(levels: AttachmentLevels = {}): AttachmentMultipliers {
  const magTier = normalizeAttachmentTier(levels.magazine);
  const tacTier = normalizeAttachmentTier(levels.tactical);
  return {
    magMult: MAG_MULTS[magTier],
    reloadMult: RELOAD_MULTS[magTier],
    damageMult: DMG_MULTS[tacTier],
  };
}

export function getAmmoConfigWithAttachments(
  weaponId: string,
  levels: AttachmentLevels = {}
): AmmoConfig {
  const base = AMMO_PROFILES[weaponId] || AMMO_PROFILES.ar_m4;
  const mult = attachmentMultipliers(levels);
  return {
    magazineSize: Math.max(1, Math.floor(base.magazineSize * mult.magMult)),
    reloadSec: Math.max(0.05, Number((base.reloadSec * mult.reloadMult).toFixed(3))),
  };
}

export function getWeaponDamageWithAttachments(
  weapon: WeaponDef,
  level: number,
  levels: AttachmentLevels = {}
): number {
  const base = getEffectiveWeaponDamage(weapon, level);
  const mult = attachmentMultipliers(levels);
  return Math.round(base * mult.damageMult);
}

export function nextAttachmentCost(slot: AttachmentSlot, currentTierRaw?: number): number | null {
  const current = normalizeAttachmentTier(currentTierRaw);
  if (current >= 3) return null;
  return ATTACHMENT_COSTS[slot][current as 0 | 1 | 2];
}

export interface AttachmentPurchaseResult {
  ok: boolean;
  gold: number;
  levels: { magazine: AttachmentTier; tactical: AttachmentTier };
  reason?: 'already_owned' | 'locked_tier' | 'insufficient_gold';
}

export function purchaseAttachmentTier(
  gold: number,
  currentLevels: AttachmentLevels = {},
  slot: AttachmentSlot,
  targetTier: number
): AttachmentPurchaseResult {
  const mag = normalizeAttachmentTier(currentLevels.magazine);
  const tac = normalizeAttachmentTier(currentLevels.tactical);
  const currentForSlot = slot === 'magazine' ? mag : tac;

  if (targetTier <= currentForSlot || targetTier < 1 || targetTier > 3) {
    return {
      ok: false,
      gold,
      levels: { magazine: mag, tactical: tac },
      reason: 'already_owned',
    };
  }
  if (targetTier !== currentForSlot + 1) {
    return {
      ok: false,
      gold,
      levels: { magazine: mag, tactical: tac },
      reason: 'locked_tier',
    };
  }
  const cost = ATTACHMENT_COSTS[slot][currentForSlot as 0 | 1 | 2];
  if (gold < cost) {
    return {
      ok: false,
      gold,
      levels: { magazine: mag, tactical: tac },
      reason: 'insufficient_gold',
    };
  }
  return {
    ok: true,
    gold: gold - cost,
    levels: {
      magazine: slot === 'magazine' ? (targetTier as AttachmentTier) : mag,
      tactical: slot === 'tactical' ? (targetTier as AttachmentTier) : tac,
    },
  };
}
