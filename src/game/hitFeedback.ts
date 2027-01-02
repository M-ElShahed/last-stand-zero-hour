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
  /** Peak scale of the canvas punch - the part of the hit the player actually feels. */
  punch: number;
}

/**
 * The frame takes the hit. A punch, not a camera move: the 3D canvas is scaled about its centre for a
 * few frames and comes back to exactly 1.
 *
 * This exists because the shake could not do the job. Measured on the real camera (fov 48, height 8.0,
 * behind 10.6, 390x844), a kill's 0.05 kick moves the frame by 0.89 px frame-to-frame at d=60 - under
 * one pixel, which is below what a player feels; motion that reads as a flinch starts around 4 px. To
 * reach 4-6 px by raising the kick alone, the kick has to go to 0.22, which forces every ultimate in the
 * game 2.5-3x louder to keep the hierarchy. A 1.01 punch puts 4.2-4.7 px of motion at the edges of the
 * same frame and leaves the camera, the clamp and the ultimate table exactly where they are.
 *
 * It scales the canvas element, not the HUD: the HUD is DOM above the canvas, so the frame takes the
 * hit and the buttons and counters do not move. One punch at a time - a second kill refreshes the timer
 * and never adds to the amplitude, so three kills in three frames cannot stack into a bigger scale.
 */
export const KILL_PUNCH = { scale: 1.01, ms: 100 } as const;
/** A boss lands harder, and still shorter than the strongest ultimate's shake. */
export const BOSS_KILL_PUNCH = { scale: 1.02, ms: 100 } as const;

/** A normal kill: a flinch, not a jolt. */
export const KILL_FEEDBACK: HitFeedback = { kick: 0.05, stall: 0.042, punch: KILL_PUNCH.scale };
/** A boss: the same stall it already had, and a harder kick - still under every ultimate. */
export const BOSS_KILL_FEEDBACK: HitFeedback = { kick: 0.085, stall: 0.085, punch: BOSS_KILL_PUNCH.scale };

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

/**
 * Scale at `elapsedMs` into a punch: full amplitude on the first frame, exactly 1 at the end and after.
 *
 * Exactly 1 matters. A canvas left at 0.9999 is permanently, invisibly scaled and every piece of text
 * drawn into it is a little soft - the kind of thing nobody finds for a month. The caller also clears
 * the transform rather than writing scale(1), so the element goes back to having no transform at all.
 */
export function punchScaleAt(elapsedMs: number, peak: number, ms: number = KILL_PUNCH.ms): number {
  if (elapsedMs <= 0) return peak;
  if (elapsedMs >= ms) return 1;
  const t = elapsedMs / ms;
  const ease = (1 - t) * (1 - t);
  return 1 + (peak - 1) * ease;
}
