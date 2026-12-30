/**
 * How much of a gate's charge is left, as pips a player can count.
 *
 * Mahmoud, in the group: "the red and green gates, I need to know how many hits are left before it
 * changes - there is no clear indicator, and it does not have to be a number, anything visual will
 * do." He is describing a real gap: the panel printed a percentage that moved by fractions, so the
 * only way to know how close a gate was to flipping was to remember what it said a second ago and
 * do arithmetic on it while being shot at.
 *
 * A pip per trigger pull is the answer that needs no arithmetic: the gate's start and its step are
 * both known when it is created, so the number of pulls it takes is fixed, and a filled pip is a
 * pull that already happened. The bar fills, the pips run out, the gate flips - read in one glance
 * from the middle of the road.
 */

/**
 * Pips across the gate: one per pull, capped so a cheap gate does not draw a comb and an expensive
 * one does not draw a single sliver.
 */
export const GATE_PIPS_MAX = 8;
export const GATE_PIPS_MIN = 1;

/** How far along that distance the gate is, clamped to 0..1. Works for a gate that starts above zero. */
export function gateChargeProgress(start: number, current: number): number {
  if (!Number.isFinite(start) || !Number.isFinite(current)) return 0;
  if (start === 0) return 1;
  const progress = (current - start) / (0 - start);
  return Math.max(0, Math.min(1, progress));
}

/** How many pulls this gate takes from where it starts. */
export function gatePullsTotal(start: number, step: number): number {
  const distance = Math.abs(Number.isFinite(start) ? start : 0);
  const perPull = Number.isFinite(step) && step > 0 ? step : 1;
  return Math.max(0, Math.ceil(distance / perPull - 1e-9));
}

/** How many pips are drawn: one per pull, within the cap. */
export function gatePipCount(start: number, step: number): number {
  return Math.max(GATE_PIPS_MIN, Math.min(GATE_PIPS_MAX, gatePullsTotal(start, step)));
}

/**
 * How many pips are filled. Rounded up on the last sliver so a gate one shot from flipping reads as
 * nearly full rather than as empty: the pips answer "how many are left", and the answer has to be
 * right at the moment it matters.
 */
export function gatePipsFilled(start: number, current: number, step: number): number {
  const total = gatePipCount(start, step);
  const progress = gateChargeProgress(start, current);
  if (progress >= 1) return total;
  return Math.max(0, Math.min(total, Math.floor(progress * total + 1e-9)));
}

/** Pips left, which is the number the player is actually asking for. */
export function gatePipsRemaining(start: number, current: number, step: number): number {
  return gatePipCount(start, step) - gatePipsFilled(start, current, step);
}

/** True once the gate has crossed zero: it is about to flip or has flipped. */
export function gateAtFlipPoint(start: number, current: number): boolean {
  return gateChargeProgress(start, current) >= 1;
}
