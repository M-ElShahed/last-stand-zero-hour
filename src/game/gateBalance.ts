/**
 * How a bullet charges a gate.
 *
 * A gate's value is charged by the bullets that pass through it, and the charge used to be a flat
 * `step` per bullet. That made the charge a property of the weapon rather than of the gate: a
 * five-pellet shotgun put five bullets through in one trigger pull and charged +25, flipping a -15
 * gate green in a single frame, while a slow rifle took many seconds to do the same thing.
 *
 * Two rules, and they pull against each other, so both are stated:
 *
 * 1. One trigger pull never charges more than one step, however many pellets it fires. A pull is
 *    the unit a player can see and react to, and a pull that flips a gate is a pull that skipped
 *    the decision the gate exists to pose.
 * 2. A second of fire charges no more than the reference rate's worth, so a very fast weapon
 *    cannot out-charge a normal one just by firing more bullets.
 *
 * Below the reference rate the charge scales with the weapon's real fire rate - a slow weapon
 * charges a gate slowly, which is what a slow weapon should do. Strict "same charge per second for
 * every weapon" is not compatible with rule 1: equalising the second is what produced the burst in
 * the first place.
 */

/** Trigger pulls per second at which a weapon charges the reference rate. */
export const GATE_CHARGE_REFERENCE_FIRE_RATE = 6;
/** Charge per second a weapon at the reference rate adds, chosen so a -15 gate takes about two seconds. */
export const GATE_CHARGE_PER_SEC_AT_REFERENCE = 7.5;
/**
 * Ceiling on a second of gate charge. With squad bullets excluded the hero alone cannot reach it -
 * the reference rate is the most a weapon adds - so this no longer binds; it stays as the guard
 * that made the burst impossible, and a test asserts no weapon gets near it.
 */
export const GATE_CHARGE_MAX_PER_SEC = 10;
/**
 * Squad bullets charge a gate at zero weight.
 *
 * They used to charge at half weight, and in the engine that was not half of anything: the hero's
 * bullets and every squadmate's bullets each called this module per bullet with no per-second cap
 * in between, so a rifle with four squadmates charged 22.5/s and flipped a -15 gate in 0.67s while
 * this file's own rate function promised 10/s. A gate asks the player whether to spend fire on it;
 * fire the player did not aim is not an answer to that question. So the squad's bullets pass
 * through gates without charging them, and the engine's per-bullet charge is exactly this file's.
 */
export const GATE_SQUAD_CHARGE_WEIGHT = 0;

export interface WeaponFireProfile {
  /** Bullets per trigger pull. */
  pellets: number;
  /** Trigger pulls per second. */
  fireRate: number;
  /** Fired by a squadmate rather than by the player. */
  squad?: boolean;
}

const sane = (value: number, fallback: number) =>
  Number.isFinite(value) && value > 0 ? value : fallback;

/**
 * The charge one trigger pull adds.
 *
 * A weapon at the reference fire rate charges the reference rate per second; a faster weapon
 * charges less per pull so its second stays the same. A slow weapon's pull is capped at one step,
 * so a slow weapon charges slowly rather than charging a whole gate per pull.
 */
export function gateChargePerPull(step: number, fire: WeaponFireProfile): number {
  const fireRate = sane(fire.fireRate, 1);
  const weight = fire.squad ? GATE_SQUAD_CHARGE_WEIGHT : 1;
  if (weight <= 0) return 0;
  const perSecondAtThisRate = (GATE_CHARGE_PER_SEC_AT_REFERENCE * step) / 5;
  const pull = perSecondAtThisRate / fireRate;
  return Math.min(step, pull) * weight;
}

/**
 * The charge one bullet adds: the pull's charge split across the pellets, so a five-pellet pull
 * charges the same as a one-pellet pull.
 */
export function gateChargePerBullet(step: number, fire: WeaponFireProfile): number {
  const pull = gateChargePerPull(step, fire);
  // No floor. A floor here was an inflator: with a stacked fire-rate buff the theoretical pull gets
  // small, and a minimum per bullet then charged MORE than the pull was worth - review measured a
  // smg with Tarek's ultimate, Overdrive and a 1.65x fire-rate buff flipping a -15 gate in 1.50s,
  // 10 steps a second instead of 7.5. A bullet that adds a tiny charge is correct; a bullet that
  // adds more than its share is the burst this whole change exists to prevent.
  if (pull <= 0) return 0;
  const pellets = sane(fire.pellets, 1);
  return pull / pellets;
}

/**
 * The charge a second of fire adds, counting the squad as extra bullets at their own weight, and
 * capped so no gate flips inside GATE_CHARGE_MAX_PER_SEC's worth of a second.
 *
 * This is the rate while the weapon is actually firing at `fire.fireRate`. In play a magazine
 * reload or a frame limit can deliver fewer bullets than that, and the gate then charges slower -
 * slower is fine, faster never is.
 */
export function gateChargePerSecond(step: number, fire: WeaponFireProfile, squadCount: number = 0): number {
  const fireRate = sane(fire.fireRate, 1);
  const pellets = sane(fire.pellets, 1);
  const squad = Number.isFinite(squadCount) && squadCount > 0 ? Math.floor(squadCount) : 0;
  const heroRate = gateChargePerBullet(step, fire) * pellets * fireRate;
  const squadRate = gateChargePerBullet(step, { ...fire, squad: true }) * pellets * fireRate * squad;
  return Math.min(GATE_CHARGE_MAX_PER_SEC, heroRate + squadRate);
}

/**
 * How long a gate at `value` takes to reach zero at this weapon's charge rate. The number the
 * balance is actually about: a gate should pose a decision, which means it cannot flip in a blink.
 */
export function gateFlipSeconds(value: number, step: number, fire: WeaponFireProfile, squadCount: number = 0): number {
  const rate = gateChargePerSecond(step, fire, squadCount);
  const distance = Math.abs(Number.isFinite(value) ? value : 0);
  return rate > 0 ? distance / rate : Number.POSITIVE_INFINITY;
}

/**
 * The value a gate is *read* at when the player walks into it.
 *
 * The board rounds its label (`-14.799999999999999%` is a float artefact), so the gate has to be
 * resolved at the number it showed. Rounding only the label let a gate read `0` in green and then
 * fire `TRAP JAM` because the raw value was still -0.3. `|| 0` also folds -0 into 0 so nothing
 * downstream can test `-0 < 0` and disagree with the label.
 */
export function gateAppliedValue(value: number): number {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  return rounded === 0 ? 0 : rounded;
}

/**
 * The longest gap between two shots that still counts as firing.
 *
 * A gap longer than this is a pause, not a rate: a jammed weapon, an empty lane, a reload or the
 * run ending. Folding a two-second pause into the moving average would tell the next bullet the gun
 * fires every two seconds, and that bullet would then charge a whole step. Review found exactly
 * that path before it shipped.
 */
export function isFiringGap(intervalSec: number, requestedRate: number): boolean {
  const rate = Number.isFinite(requestedRate) && requestedRate > 0 ? requestedRate : 1;
  return Number.isFinite(intervalSec) && intervalSec > 0 && intervalSec <= Math.max(0.25, 2 / rate);
}

/** Fold a measured shot interval into the average, or restart the average after a pause. */
export function nextShotInterval(previousSec: number, intervalSec: number, requestedRate: number): number {
  if (!isFiringGap(intervalSec, requestedRate)) return 0;
  return previousSec > 0 ? previousSec * 0.7 + intervalSec * 0.3 : intervalSec;
}

/** The rate the gun is actually delivering, never above what the buffs asked for. */
export function deliveredFireRate(requestedRate: number, shotIntervalSec: number): number {
  const rate = Number.isFinite(requestedRate) && requestedRate > 0 ? requestedRate : 1;
  if (!(shotIntervalSec > 0)) return rate;
  return Math.min(rate, 1 / shotIntervalSec);
}

/** The cap a gate's value can reach from charging, by kind. */
export function gateChargeCeiling(kind: string): number {
  return kind === 'squad' ? 2 : 30;
}

export interface GateBulletHitInput {
  step: number;
  kind: string;
  value: number;
  pellets: number;
  fireRate: number;
  squad: boolean;
}

export interface GateBulletHitResult {
  /** The gate's value after the bullet. */
  value: number;
  /** The charge this bullet delivered before the ceiling clamped it. */
  charge: number;
  /** True when the value actually moved; false when it was already at the ceiling. */
  changed: boolean;
}

/**
 * One bullet landing on one gate: the charge it delivers, clamped to that gate's ceiling.
 *
 * This lived inside the engine's bullet loop, where nothing could test it and where the ceiling and
 * the charge model could drift apart. The engine now only decides that a bullet hit a gate and what
 * to redraw; the arithmetic is here.
 */
export function applyBulletToGate({
  step,
  kind,
  value,
  pellets,
  fireRate,
  squad,
}: GateBulletHitInput): GateBulletHitResult {
  const current = Number.isFinite(value) ? value : 0;
  const charge = gateChargePerBullet(step, { pellets, fireRate, squad });
  if (!Number.isFinite(charge) || charge <= 0) return { value: current, charge: 0, changed: false };
  const next = Math.min(gateChargeCeiling(kind), current + charge);
  return { value: next, charge, changed: next !== current };
}
