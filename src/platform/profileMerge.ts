/**
 * A write may add to a profile; it may never take away from one.
 *
 * The account document is written whole (`setDoc`, no merge), so a device holding an older or
 * seeded copy can hand the server a smaller balance than the one already stored. Firestore's rules
 * only cap how fast gold can grow (`next.gold <= prev.gold + 100000`); they put no floor on a
 * write. This function is that floor, applied inside the write itself.
 */

/** Counters that only ever move up. Daily counters and streaks are deliberately not here: they reset. */
const MONOTONIC_NUMERIC = [
  'gold',
  'highestStage',
  'totalStars',
  'totalKills',
  'endlessBestWave',
  'bestSquadReached',
  'battlePassXp',
  'battlePassClaimedTier',
] as const;

/** Sets that only grow. A union keeps an entry the other copy lost. */
const MONOTONIC_LIST = ['claimedMissions', 'discoveredZombies'] as const;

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
