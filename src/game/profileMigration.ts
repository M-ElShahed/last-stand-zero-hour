/**
 * One-time migration for saves written before the upgrade curve was shortened.
 *
 * The cap moved from 20 to MAX_EQUIPMENT_LEVEL. A save that already paid for
 * levels above the cap would silently lose that gold, so the clamp refunds the
 * spent value once and the caller persists the result.
 */

import { HERO_UPGRADE_BASE_COST, WEAPON_UPGRADE_BASE_COST } from '../shared/data/balanceConfig';
import { clampEquipmentLevel, clampEquipmentRefund } from '../shared/data/platformData';

/**
 * A full legacy roster at level 20 refunds more gold than a single profile write
 * is allowed to carry. Cap the refund so the migration always lands; the profile
 * keeps the levels, the rest is a known and accepted loss.
 */
export const MAX_MIGRATION_REFUND = 90000;

export interface EquipmentLevelMigration {
  heroLevels: Record<string, number>;
  weaponLevels: Record<string, number>;
  refundGold: number;
  changed: boolean;
}

function migrateLevels(
  levels: Record<string, number> | undefined,
  baseCost: number
): { levels: Record<string, number>; refund: number; changed: boolean } {
  const next: Record<string, number> = {};
  let refund = 0;
  let changed = false;
  for (const [id, raw] of Object.entries(levels ?? {})) {
    const level = Number.isFinite(raw) ? Math.floor(raw) : 1;
    const clamped = clampEquipmentLevel(level);
    if (clamped !== level) {
      refund += clampEquipmentRefund(baseCost, level);
      changed = true;
    }
    next[id] = clamped;
  }
  return { levels: next, refund, changed };
}

export function migrateEquipmentLevels(
  heroLevels: Record<string, number> | undefined,
  weaponLevels: Record<string, number> | undefined
): EquipmentLevelMigration {
  const heroes = migrateLevels(heroLevels, HERO_UPGRADE_BASE_COST);
  const weapons = migrateLevels(weaponLevels, WEAPON_UPGRADE_BASE_COST);
  return {
    heroLevels: heroes.levels,
    weaponLevels: weapons.levels,
    refundGold: Math.min(MAX_MIGRATION_REFUND, heroes.refund + weapons.refund),
    changed: heroes.changed || weapons.changed,
  };
}
