/**
 * The frame takes the hit. A punch, not a camera move.
 *
 * A kill's camera kick moves the frame under a pixel: measured on the real camera (fov 48, height 8.0,
 * behind 10.6, 390x844), a 0.05 kick moves it 0.89 px frame-to-frame at d=60, and motion that reads as
 * a flinch starts around 4 px. Reaching that band by raising the kick needs 0.22, which forces every
 * ultimate in the game 2.5-3x louder to keep the hierarchy - five heroes' signature moves retuned to fix
 * a kill. So the kill scales the canvas instead, and the camera, the shake and the ultimate table are
 * left exactly where they are.
 *
 * Measured on the same frame, 1.01 moves the edges 4.22 px and the corner 4.65 px: inside the 4-6 px
 * band, at every depth, and it cannot disorient because the camera never moves.
 *
 * The rules it has to keep:
 *   - it scales the canvas element, not the HUD: the HUD is DOM above the canvas, so the frame takes the
 *     hit and the buttons and counters do not move;
 *   - one punch at a time: a second kill refreshes the timer and never adds amplitude, so three kills in
 *     three frames cannot stack past a single kill's scale;
 *   - it is not routed through `shakeIntensity`: an ultimate's shake and a kill's punch are different
 *     mechanisms and both may run at once;
 *   - it comes back to exactly 1 and clears the transform, because a canvas left at 0.9999 is
 *     permanently, invisibly scaled and every glyph drawn into it is soft - the kind of thing nobody
 *     finds for a month.
 */

/**
 * The most a punch is allowed to scale the frame, as a delta from 1.
 *
 * One number, exported, because it is a policy and not an implementation detail: a kill is a flinch and
 * must never grow into a zoom. The test reads this constant rather than repeating the number, so the
 * guard cannot drift away from the thing it guards.
 */
export const PUNCH_CEILING = 0.02;

/** A normal kill: the smallest punch that still reads at 390 px wide. */
export const KILL_PUNCH = { scale: 1 + 0.01, ms: 100 } as const;
/** A boss lands harder - at the ceiling, and still only a flinch. */
export const BOSS_KILL_PUNCH = { scale: 1 + PUNCH_CEILING, ms: 100 } as const;

/**
 * Scale at `elapsedMs` into a punch: full amplitude on the first frame, exactly 1 at the end and after.
 *
 * Exactly 1 matters. A canvas left at 0.9999 is permanently, invisibly scaled and every piece of text
 * drawn into it is a little soft. The caller also clears the transform rather than writing scale(1), so
 * the element goes back to having no transform at all.
 */
export function punchScaleAt(elapsedMs: number, peak: number, ms: number = KILL_PUNCH.ms): number {
  if (elapsedMs <= 0) return peak;
  if (elapsedMs >= ms) return 1;
  const t = elapsedMs / ms;
  const ease = (1 - t) * (1 - t);
  return 1 + (peak - 1) * ease;
}
