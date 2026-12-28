/**
 * Tactical road pickups.
 *
 * Crates used to give one fixed reward, so opening one was never a decision.
 * They now roll from this table, and the roll is pure so the distribution can be
 * tested without a renderer. Each pickup maps onto a mechanic the engine already
 * has, so a pickup changes the next thirty seconds rather than adding a system.
 */

export type PickupId = 'grenade' | 'overdrive' | 'cryo' | 'repair' | 'sentry';

export interface PickupDef {
  id: PickupId;
  /** How long the effect lasts, or 0 for a one-shot reward. */
  durationSec: number;
  labelEn: string;
  labelAr: string;
  colorHex: string;
}

export const PICKUPS: readonly PickupDef[] = [
  {
    id: 'grenade',
    durationSec: 0,
    labelEn: '+1 GRENADE',
    labelAr: '+1 قنبلة',
    colorHex: '#38bdf8',
  },
  {
    id: 'overdrive',
    durationSec: 7.5,
    labelEn: 'OVERDRIVE 7.5s',
    labelAr: 'أوفردرايف ٧.٥ث',
    colorHex: '#38bdf8',
  },
  {
    id: 'cryo',
    durationSec: 8,
    labelEn: 'CRYO ROUNDS 8s',
    labelAr: 'رصاص متجمد ٨ث',
    colorHex: '#67e8f9',
  },
  {
    id: 'repair',
    durationSec: 0,
    labelEn: '+25% HULL',
    labelAr: '+٢٥٪ دروع',
    colorHex: '#34d399',
  },
  {
    id: 'sentry',
    durationSec: 12,
    labelEn: 'SENTRY DRONE 12s',
    labelAr: 'درون حارس ١٢ث',
    colorHex: '#a78bfa',
  },
] as const;

/** Enemy speed and animation multiplier while cryo rounds are active. */
export const CRYO_ENEMY_SCALE = 0.6;

/** Repair pickup restores this share of max HP. */
export const REPAIR_HEAL_SHARE = 0.25;

/**
 * Picks a pickup from a 0..1 roll. Grenade and overdrive stay the common case;
 * cryo, repair and the sentry drone are the rarer, more situational rewards.
 */
export function rollPickup(roll: number): PickupDef {
  const r = Math.min(0.999999, Math.max(0, roll));
  if (r < 0.34) return PICKUPS[0];
  if (r < 0.66) return PICKUPS[1];
  if (r < 0.85) return PICKUPS[2];
  if (r < 0.93) return PICKUPS[3];
  return PICKUPS[4];
}
