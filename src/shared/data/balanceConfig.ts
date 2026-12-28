/**
 * Last Stand economy and tuning constants.
 *
 * One file owns the numbers that decide how long progression takes and how the
 * run reward is shaped, so a balance pass edits a value here instead of hunting
 * for literals across the engine, the data tables and the UI.
 *
 * The upgrade curve is deliberately shallow: a first pass through chapter one's
 * fifteen stages pays about 31,742 gold (scripts/progression-sim.mjs prints it and
 * models all fifteen from cities.ts), so a level curve that costs tens of
 * thousands per item would put the content out of reach.
 */

/** Multiplier applied to every upgrade step: cost(level) = base * growth^(level-1). */
export const UPGRADE_GROWTH = 1.14;

/** Growth the legacy 20-level curve used, needed to price refunds for levels it already sold. */
export const LEGACY_UPGRADE_GROWTH = 1.28;

/** Highest level a hero or weapon can be upgraded to. */
export const MAX_EQUIPMENT_LEVEL = 12;

/** Levels above this exist only in legacy saves written before the curve change. */
export const LEGACY_MAX_EQUIPMENT_LEVEL = 20;

export const HERO_UPGRADE_BASE_COST = 220;
export const WEAPON_UPGRADE_BASE_COST = 180;

/** Gold to unlock each hero beyond Marcus. */
export const HERO_UNLOCK_COSTS: Record<'elena' | 'tarek' | 'sara' | 'nour', number> = {
  elena: 750,
  tarek: 1600,
  sara: 2600,
  nour: 3800,
};

/** A stage cleared for the first time pays this much of its listed reward. */
export const FIRST_CLEAR_GOLD_MULTIPLIER = 2.5;

/** Replaying an already cleared stage pays this much of its listed reward. */
export const REPLAY_GOLD_MULTIPLIER = 0.6;

/** Hardcore runs scale the whole payout. */
export const HARDCORE_GOLD_MULTIPLIER = 1.5;

/** Gold awarded the moment a kill lands, before the end-of-run summary. */
export const KILL_GOLD = {
  regular: 1,
  special: 4,
  boss: 120,
} as const;

/** Upper bound of the per-kill roll, so a kill pays between KILL_GOLD and this. */
export const KILL_GOLD_MAX = {
  regular: 2,
  special: 8,
  boss: 250,
} as const;

/** Floating kill-gold text is coalesced into one toast at this cadence. */
export const GOLD_TOAST_INTERVAL_SEC = 0.5;

/**
 * Escapes. A zombie that gets past you alive costs a share of its own damage,
 * floored so a walker still registers, and capped per stage as a share of max HP
 * so repeated leaks read as a rhythm rather than a death sentence.
 */
export const LEAK_DAMAGE_SHARE = 0.45;
export const LEAK_MIN_DAMAGE = 4;
export const LEAK_DAMAGE_CAP_SHARE = 0.3;

/** Squad intercepts a breach on this cooldown, divided by the number of mates. */
export const SQUAD_GUARD_COOLDOWN_SEC = 14;

/** Endless waves scale enemy health by this much per wave. */
export const ENDLESS_HP_GROWTH = 1.12;
