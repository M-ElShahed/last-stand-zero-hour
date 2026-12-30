/**
 * Squad survivability and per-hero squad perks (Wave 3B).
 *
 * A breach used to delete a squadmate on a flat 42% roll, which the player could
 * neither see nor plan around. The squad now intercepts a breach on a timer, so
 * losing a teammate is a rhythm the player can read, and each deployed hero adds
 * one small, named effect instead of being a recoloured stat stick.
 *
 * Pure: the engine owns the state, this owns the rules.
 */

/** Base seconds between squad interceptions, before dividing by squad size. */
export const SQUAD_GUARD_BASE_SEC = 14;

/** A fuller squad guards more often, but never below this floor. */
export const SQUAD_GUARD_MIN_SEC = 3.5;

export function squadGuardCooldownSec(squadSize: number): number {
  const size = Math.max(1, Math.floor(squadSize));
  return Math.max(SQUAD_GUARD_MIN_SEC, SQUAD_GUARD_BASE_SEC / size);
}

export interface SquadPerks {
  /** Share of max HP healed per pulse, 0 when Sara is not deployed. */
  healPulseShare: number;
  healPulseIntervalSec: number;
  /** Damage multiplier applied to a breaching hit, 1 when Tarek is not deployed. */
  breachDamageMult: number;
  /** Extra damage multiplier against shielded or plated enemies. */
  armorShredMult: number;
  /** Elena: extra damage against the ranged and charging specialists. */
  specialDamageMult: number;
}

/** Values are the plan's, kept in one place so a balance pass edits one line. */
/**
 * The four squad effects, and the gap next to them: **Marcus has none**, on purpose and visibly - his
 * gate shows his ultimate instead of a perk rather than a line that would be a lie. Taking him as a
 * squadmate buys one more gun and no effect, which is a design decision the owner has been asked to
 * make (see `docs/squad-perks.md`). Do not invent a value for him here; a number nobody can read on
 * screen is worse than a named gap.
 */
export const SQUAD_PERK_VALUES = {
  saraHealShare: 0.04,
  saraIntervalSec: 12,
  tarekBreachReduction: 0.2,
  nourArmorShred: 0.35,
  elenaSpecialBonus: 0.3,
} as const;

/**
 * Folds the deployed heroes into one perk set. Duplicates do not stack: a perk
 * is on or off, so the squad is a choice of composition, not a stack count.
 */
export function aggregateSquadPerks(heroIds: readonly string[]): SquadPerks {
  const perks: SquadPerks = {
    healPulseShare: 0,
    healPulseIntervalSec: SQUAD_PERK_VALUES.saraIntervalSec,
    breachDamageMult: 1,
    armorShredMult: 1,
    specialDamageMult: 1,
  };
  for (const id of heroIds) {
    if (id === 'sara') {
      perks.healPulseShare = SQUAD_PERK_VALUES.saraHealShare;
    } else if (id === 'tarek') {
      perks.breachDamageMult = 1 - SQUAD_PERK_VALUES.tarekBreachReduction;
    } else if (id === 'nour') {
      perks.armorShredMult = 1 + SQUAD_PERK_VALUES.nourArmorShred;
    } else if (id === 'elena') {
      perks.specialDamageMult = 1 + SQUAD_PERK_VALUES.elenaSpecialBonus;
    }
  }
  return perks;
}

/** Types Elena's bonus applies to. */
export function isSpecialTarget(type: string): boolean {
  return type === 'spitter' || type === 'charger' || type === 'bloater' || type === 'brute';
}
