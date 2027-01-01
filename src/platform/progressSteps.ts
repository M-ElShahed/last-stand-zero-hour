/**
 * The writes that bring a stored score up to a player's real one.
 *
 * firestore.rules lets one write raise a score only so far, so that nobody can jump to the top. A
 * player who got further than that before their score was stored was refused on that write and on
 * every one after it, and never appeared. Each step here is one the rules accept.
 */
export interface Progress {
  highestStage: number;
  totalStars: number;
  totalKills: number;
  endlessBestWave: number;
}

const FIRST: Progress = { highestStage: 5, totalStars: 25, totalKills: 50000, endlessBestWave: 50 };
/** What one update may add, for the public board and for the player's own profile. */
export const LEADERBOARD_STEP: Progress = { highestStage: 3, totalStars: 15, totalKills: 50000, endlessBestWave: 100 };
export const PROFILE_STEP: Progress = { ...LEADERBOARD_STEP, highestStage: 5 };

const KEYS = Object.keys(FIRST) as Array<keyof Progress>;

export function progressSteps(stored: Progress | null, target: Progress, step: Progress): Progress[] {
  const steps: Progress[] = [];
  let from = stored;
  do {
    const next = { ...FIRST };
    for (const key of KEYS) next[key] = Math.min(target[key], from ? from[key] + step[key] : FIRST[key]);
    steps.push(next);
    from = next;
  } while (KEYS.some((key) => from![key] < target[key]));
  return steps;
}

/**
 * The first save that stopped half way, or null. An account that has gone past it anywhere has been
 * played since, and is left alone.
 */
export function unfinishedFirstSave<T extends Progress>(stored: Progress | null, kept: T | null): T | null {
  if (!stored || !kept) return null;
  const behind = KEYS.some((key) => stored[key] < kept[key]);
  return behind && KEYS.every((key) => stored[key] <= kept[key]) ? kept : null;
}
