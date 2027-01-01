/**
 * A write may add to a profile; it may never take away what only grows.
 *
 * The account document is written whole (`setDoc`, no merge), so a device holding an older copy can
 * hand the server a shorter list of unlocks than the one already stored. This function is the floor
 * for the things that genuinely only move up.
 *
 * GOLD IS NOT ONE OF THEM. Gold is spent: a purchase writes a smaller balance on purpose, and
 * clamping it to the stored value would make every hero, weapon and upgrade free. Gold is safe to
 * write as it stands only because `profileWriteGate` refuses any account write before a
 * server-confirmed read of that account has landed.
 */

/** Counters that only ever move up. Daily counters and streaks are deliberately not here: they reset. */
const MONOTONIC_NUMERIC = [
  'highestStage',
  'totalStars',
  'totalKills',
  'endlessBestWave',
  'bestSquadReached',
  'battlePassXp',
  'battlePassClaimedTier',
] as const;

/**
 * Sets that only grow. A union keeps an entry the other copy lost - including the heroes and weapons
 * a player paid for, which a stale copy would otherwise write back as a shorter list.
 */
const MONOTONIC_LIST = [
  'claimedMissions',
  'discoveredZombies',
  'unlockedHeroes',
  'unlockedWeapons',
] as const;

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export function mergeProfileMonotonic<T extends object>(previous: T | null | undefined, next: T): T {
  if (!previous) return next;
  const storedProfile = previous as Record<string, unknown>;
  const incomingProfile = next as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...incomingProfile };

  for (const key of MONOTONIC_NUMERIC) {
    const stored = asNumber(storedProfile[key]);
    const incoming = asNumber(incomingProfile[key]);
    if (stored > incoming) merged[key] = stored;
  }

  for (const key of MONOTONIC_LIST) {
    const union = new Set([...asStringList(storedProfile[key]), ...asStringList(incomingProfile[key])]);
    if (union.size > 0) merged[key] = Array.from(union);
  }

  const storedStars = (storedProfile.stageStars ?? {}) as Record<string, unknown>;
  const incomingStars = { ...((incomingProfile.stageStars ?? {}) as Record<string, unknown>) };
  for (const [stage, stars] of Object.entries(storedStars)) {
    if (asNumber(stars) > asNumber(incomingStars[stage])) incomingStars[stage] = stars;
  }
  merged.stageStars = incomingStars;

  return merged as T;
}


/**
 * The Hub's gold grant, as arithmetic that can be tested: it always adds to the balance read inside
 * the same transaction. A grant computed from a stale read would otherwise be erased by the write.
 */
export function applyGoldGrant<T extends { gold?: number }>(stored: T | null | undefined, granted: number): T {
  const base = stored ? { ...stored } : ({} as T);
  const current = asNumber((base as { gold?: number }).gold);
  (base as { gold?: number }).gold = Math.min(9999999, current + Math.max(0, Math.round(granted)));
  return base;
}
