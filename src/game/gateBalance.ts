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

/** Trigger pulls per second at which a pull charges a full step. Faster weapons are capped here. */
export const GATE_CHARGE_REFERENCE_FIRE_RATE = 6;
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

/** The charge one trigger pull adds: a full step, capped by the reference fire rate. */
export function gateChargePerPull(step: number, fire: WeaponFireProfile): number {
  const fireRate = sane(fire.fireRate, 1);
  const weight = fire.squad ? GATE_SQUAD_CHARGE_WEIGHT : 1;
  const rateCap = Math.min(1, GATE_CHARGE_REFERENCE_FIRE_RATE / fireRate);
  return step * rateCap * weight;
}

/**
 * The charge one bullet adds: the pull's charge split across the pellets, so a five-pellet pull
 * charges the same as a one-pellet pull.
 */
export function gateChargePerBullet(step: number, fire: WeaponFireProfile): number {
  const pellets = sane(fire.pellets, 1);
  return Math.max(GATE_CHARGE_MIN_PER_BULLET, gateChargePerPull(step, fire) / pellets);
}

/** The charge a second of fire adds, which is what the rate cap bounds. */
export function gateChargePerSecond(step: number, fire: WeaponFireProfile): number {
  const fireRate = sane(fire.fireRate, 1);
  return gateChargePerPull(step, fire) * fireRate;
}

/** The cap a gate's value can reach from charging, by kind. */
export function gateChargeCeiling(kind: string): number {
  return kind === 'squad' ? 2 : 30;
}
