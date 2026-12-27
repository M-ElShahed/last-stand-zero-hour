/**
 * Armour plating for heavy enemies.
 *
 * A plated enemy carries a plate pool in front of its health. While the plate holds it eats most of
 * each hit, so the enemy cannot be waved away with a few stray rounds - it has to be picked out and
 * finished, which is what makes it a decision about where the magazine goes. Explosions bypass it,
 * the same way they already bypass a riot shield.
 *
 * Pure so the rule can be tested without a renderer; the engine only stores the pool.
 */

export interface Plating {
  pool: number;
  maxPool: number;
  broken: boolean;
}

/** Share of an incoming hit the plate eats while it is intact. */
export const PLATING_ABSORB = 0.7;

/** Plate pool as a share of the enemy's max health, so it scales with stage health scaling. */
export const PLATING_POOL_SHARE = 0.8;

export function createPlating(maxPool: number): Plating {
  const pool = Math.max(1, Math.round(maxPool));
  return { pool, maxPool: pool, broken: false };
}

export function platingPoolFor(maxHp: number): number {
  return Math.max(1, Math.round(maxHp * PLATING_POOL_SHARE));
}

/**
 * Applies one hit to the plate. Returns the damage that reaches health, the part the plate ate, and
 * whether this hit broke it. A broken plate passes everything through from then on.
 */
export function applyPlating(plating: Plating, damage: number): { through: number; absorbed: number; broke: boolean } {
  if (plating.broken || plating.pool <= 0) return { through: damage, absorbed: 0, broke: false };
  const absorbed = Math.min(plating.pool, Math.max(0, damage) * PLATING_ABSORB);
  const through = Math.max(0, damage - absorbed);
  plating.pool = Math.max(0, plating.pool - absorbed);
  const broke = plating.pool <= 0;
  if (broke) plating.broken = true;
  return { through, absorbed, broke };
}
