/**
 * Escapes: what it costs when a zombie gets past you alive.
 *
 * A zombie that walks past used to cost nothing, which made the cheapest way to
 * play a stage "shoot nothing and run", and the label it eventually got said the
 * same thing as a lane clip, so the player could not tell the two apart. This
 * module owns the rule so the engine stays a caller and a balance pass edits one
 * place.
 *
 * The shape matters more than the size:
 * - an escape costs a share of that zombie's damage, with a floor, so a walker
 *   and a brute do not cost the same;
 * - the cost is capped per stage as a share of max HP, so a player who loses a
 *   few to a gate they could not take is not finished, and a player who runs the
 *   whole stage still pays a real bill;
 * - the cap is deliberately not lethal: it can bring a run to the edge, never
 *   end it, because the punishment for playing badly is losing, not being killed
 *   by a rule the player never saw.
 */

import {
  LEAK_DAMAGE_CAP_SHARE,
  LEAK_DAMAGE_SHARE,
  LEAK_MIN_DAMAGE,
} from '../shared/data/balanceConfig';

export interface LeakInput {
  /** The zombie's own hit damage. */
  damage: number;
  /** The player's current max HP, so the cap scales with the run. */
  maxHp: number;
  /** Escape damage already paid this stage. */
  damageSoFar: number;
}

export interface LeakResult {
  /** Damage to apply now; 0 when the stage cap is already reached. */
  damage: number;
  /** True when this escape hit the cap and was reduced by it. */
  capped: boolean;
}

/** The most a stage can cost through escapes, never more than the player has. */
export function leakDamageCap(maxHp: number): number {
  return Math.max(0, Math.floor(Math.max(0, maxHp) * LEAK_DAMAGE_CAP_SHARE));
}

export function leakDamage({ damage, maxHp, damageSoFar }: LeakInput): LeakResult {
  const cap = leakDamageCap(maxHp);
  const remaining = Math.max(0, cap - Math.max(0, damageSoFar));
  const wanted = Math.max(LEAK_MIN_DAMAGE, Math.round(Math.max(0, damage) * LEAK_DAMAGE_SHARE));
  const applied = Math.min(wanted, remaining);
  return { damage: applied, capped: applied < wanted };
}

/** The HUD label for an escape. Distinct from BREACH!, which is a lane clip. */
export function leakLabel(damage: number): string {
  return damage > 0 ? `ESCAPED -${damage}` : 'ESCAPED';
}
