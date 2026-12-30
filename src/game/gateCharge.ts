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

/**
 * How full the gate's bar should be drawn, 0..1.
 *
 * The pips above were the right idea and the wrong unit. A gate's charge per pull is not its `step`:
 * `gateChargePerPull` returns `min(step, (7.5 * step / 5) / fireRate)`, so the pulls it actually takes
 * depend on the weapon - an M4 at 5.8 rounds a second needs about eleven pulls where the Vector-X needs
 * twenty and an M24 three. The pips were drawn from `distance / step`, which is the nominal count, so a
 * pip filled every four shots or so: the bar sat still, then jumped, and the player shooting the gate
 * was told something untrue about a choice he had already made.
 *
 * A continuous fill cannot disagree with the charge, because it is the charge.
 */
export function gateChargeFill(start: number, current: number, ceiling = 0): number {
  if (!Number.isFinite(start) || !Number.isFinite(current)) return 0;
  // A gate that starts negative fills toward zero, where it flips. A gate that starts positive - the
  // heal gate - fills toward its ceiling instead, and the old ratio sent it backwards: it divided by
  // (0 - start), so a heal gate read as empty for the whole of its charge.
  const target = start < 0 ? 0 : Number.isFinite(ceiling) ? ceiling : 0;
  const span = target - start;
  if (span === 0) return 1;
  return Math.max(0, Math.min(1, (current - start) / span));
}

/**
 * One step of the fill easing toward its target, for the frames after a hit.
 *
 * The panel is a canvas texture, so redrawing it costs an upload; it is redrawn while the fill is still
 * moving and not otherwise. `rate` is per-second, so the animation is the same speed whatever the frame
 * rate - which is the thing that makes it read as movement rather than as a flicker.
 */
export function gateChargeEase(display: number, target: number, dt: number, rate = 9): number {
  const from = Number.isFinite(display) ? display : 0;
  const to = Number.isFinite(target) ? target : 0;
  const step = Math.max(0, Math.min(1, (Number.isFinite(dt) ? dt : 0) * rate));
  const next = from + (to - from) * step;
  // Land exactly, so the easing terminates instead of creeping toward the target forever.
  return Math.abs(to - next) < 0.002 ? to : next;
}

/**
 * How many trigger pulls are left, from the charge still owed and the charge one pull delivers.
 *
 * The fill answers "how far along"; this answers "how many more", which is the question Mahmoud asked
 * in the first place. It has to use the pull's real charge - the one the weapon's fire rate produces -
 * or it is the old pip count again in a new coat.
 */
export function gatePullsRemaining(current: number, pullCharge: number, target = 0): number {
  if (!Number.isFinite(current)) return 0;
  const aim = Number.isFinite(target) ? target : 0;
  if (current >= aim) return 0;
  const perPull = Number.isFinite(pullCharge) && pullCharge > 0 ? pullCharge : 0;
  if (perPull === 0) return 0;
  return Math.max(0, Math.ceil((aim - current) / perPull - 1e-9));
}
