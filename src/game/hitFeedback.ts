/**
 * How hard a kill lands: the camera kick, and the stall, as numbers rather than as taste.
 *
 * Two things were already here and one was not. The stall exists (`HitStopController`, triggered on a
 * kill at 0.042 s, or 0.085 s for a boss). The camera kick does not: `shakeIntensity` is set by an
 * ultimate and by nothing else, so an ordinary kill - the thing a player does a hundred times a run -
 * moves the frame not at all, while the ultimate moves it by 0.1 to 0.32 depending on the hero.
 *
 * So this module holds the kick, and it holds one rule that matters: a kill must never shake as hard as
 * the weakest ultimate, or the ultimate stops meaning anything. That is asserted against the real
 * ULTIMATE_VFX table rather than against a number copied here, so retuning a hero cannot quietly make
 * ordinary kills as loud as their signature move.
 *
 * The stall stays where it is for now, including the boss's 0.085 s - which is over the 60 ms ceiling
 * the owner set for a stall. That is a decision to put to him, not one to take here, so the numbers are
 * exported and the engine keeps its existing behaviour.
 */
export interface HitFeedback {
  /** Camera shake intensity, on the same scale as ULTIMATE_VFX[hero].shake. */
  kick: number;
  /** Seconds of stall. */
  stall: number;
}

/** A normal kill: a flinch, not a jolt. */
export const KILL_FEEDBACK: HitFeedback = { kick: 0.05, stall: 0.042 };
/** A boss: the same stall it already had, and a harder kick - still under every ultimate. */
export const BOSS_KILL_FEEDBACK: HitFeedback = { kick: 0.085, stall: 0.085 };

/**
 * The weakest ultimate in the game, as the ceiling for any kill kick. Read from the table at call time
 * so a new hero with a softer ultimate lowers the ceiling instead of silently being exceeded.
 */
export function weakestUltimateShake(table: Record<string, { shake: number }>): number {
  const values = Object.values(table).map((v) => v.shake).filter((v) => Number.isFinite(v) && v > 0);
  return values.length ? Math.min(...values) : 0;
}

export function killFeedbackFor(type: string): HitFeedback {
  return type === 'boss' ? BOSS_KILL_FEEDBACK : KILL_FEEDBACK;
}

/**
 * The kick a kill is allowed to apply, clamped under the weakest ultimate. A pure function so the rule
 * is testable without an engine: pass the table, get the number the engine should use.
 */
export function allowedKick(wanted: number, weakestUltimate: number): number {
  if (!Number.isFinite(weakestUltimate) || weakestUltimate <= 0) return wanted;
  // Strictly below, with a margin: "equal to the weakest ultimate" is already too loud.
  return Math.min(wanted, weakestUltimate * 0.9);
}

/**
 * The damage number's pop: the number is where the player's eye is when something dies, so it grows into
 * its full size fast and then holds.
 *
 * Two rules from the owner: it must not bounce past full size (an overshoot reads as a cartoon, and it
 * also makes the number harder to read at exactly the moment it matters), and it must not delay the
 * rise or the fade - it is a scale track, not a second animation. 100 ms from 0.6 to 1, ease-out.
 *
 * The CSS keyframes are the thing that actually draws; this is the same curve as data, so the test can
 * hold the two together instead of trusting a hand-edited percentage.
 */
export const DAMAGE_POP = { from: 0.6, to: 1, ms: 100 } as const;

export function popScaleAt(elapsedMs: number, from: number = DAMAGE_POP.from, ms: number = DAMAGE_POP.ms): number {
  if (elapsedMs <= 0) return from;
  if (elapsedMs >= ms) return 1;
  const t = elapsedMs / ms;
  // Ease-out: fast first, settling exactly on 1. Never above 1.
  return from + (1 - from) * (1 - (1 - t) * (1 - t));
}
