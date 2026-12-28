/**
 * Hero recruit gates (Wave 7).
 *
 * A `+SQUAD` gate handed out an anonymous body, so the choice was "take a number
 * or take damage". A hero gate names the teammate it offers and carries a lock
 * that has to be shot open first, which turns the gate into a small decision:
 * spend the magazine on the lock, or keep it for the wave.
 *
 * Pure: the engine owns the gate entity, this owns the offer and the lock math.
 */

import type { HeroId } from './data';

/** Hits needed to break a hero gate lock, before stage and DPS scaling. */
export const HERO_GATE_LOCK_MIN_HITS = 8;
export const HERO_GATE_LOCK_MAX_HITS = 16;

/**
 * Lock strength in "hits". Later stages and stronger weapons raise it, so the
 * lock stays a real cost instead of a free tap once the player is geared.
 */
export function heroGateLockHits(stage: number, weaponDps: number): number {
  const safeStage = Math.max(1, Math.floor(stage));
  const dps = Math.max(0, weaponDps);
  const raw = 6 + safeStage * 0.55 + dps / 60;
  return Math.max(HERO_GATE_LOCK_MIN_HITS, Math.min(HERO_GATE_LOCK_MAX_HITS, Math.round(raw)));
}

export interface HeroGateOffer {
  heroId: HeroId;
  /** Lock hit points: the gate opens only after this is shot to zero. */
  lockHp: number;
}

/**
 * Picks the hero a gate offers: the first unlocked hero that is not already
 * standing in the squad and is not the one being played. Returns null when the
 * squad has every unlocked hero, so the gate can fall back to another reward.
 */
export function heroGateOffer(
  unlocked: readonly string[],
  deployed: readonly string[],
  activeHeroId: string,
  stage: number,
  weaponDps: number
): HeroGateOffer | null {
  const taken = new Set([...deployed, activeHeroId]);
  const candidate = unlocked.find((id) => !taken.has(id));
  if (!candidate) return null;
  return {
    heroId: candidate as HeroId,
    lockHp: heroGateLockHits(stage, weaponDps),
  };
}

/** Applies one hit to a lock. `broken` is true only on the hit that finishes it. */
export function applyLockDamage(
  currentHp: number,
  damage: number
): { remaining: number; broken: boolean } {
  const remaining = Math.max(0, currentHp - Math.max(0, damage));
  return { remaining, broken: currentHp > 0 && remaining === 0 };
}
