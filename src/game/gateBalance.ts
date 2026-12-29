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
/** No combination of weapon and squad charges faster than this, so no gate flips inside 1.5s. */
export const GATE_CHARGE_MAX_PER_SEC = 10;
/** Squad bullets are a bonus, not the player's own trigger; they charge at half weight. */
export const GATE_SQUAD_CHARGE_WEIGHT = 0.5;
/** A bullet always charges something, however fast the weapon is. */
export const GATE_CHARGE_MIN_PER_BULLET = 0.1;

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
  const perSecondAtThisRate = (GATE_CHARGE_PER_SEC_AT_REFERENCE * step) / 5;
  const pull = perSecondAtThisRate / fireRate;
  return Math.min(step, pull) * weight;
}

/**
 * The charge one bullet adds: the pull's charge split across the pellets, so a five-pellet pull
 * charges the same as a one-pellet pull.
 */
export function gateChargePerBullet(step: number, fire: WeaponFireProfile): number {
  const pellets = sane(fire.pellets, 1);
  return Math.max(GATE_CHARGE_MIN_PER_BULLET, gateChargePerPull(step, fire) / pellets);
}

/**
 * The charge a second of fire adds, counting the squad as extra bullets at their own weight, and
 * capped so no gate flips inside GATE_CHARGE_MAX_PER_SEC's worth of a second.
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

/** The cap a gate's value can reach from charging, by kind. */
export function gateChargeCeiling(kind: string): number {
  return kind === 'squad' ? 2 : 30;
}
