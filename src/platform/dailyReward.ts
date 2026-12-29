import { DAILY_STREAK_REWARDS, type DailyStreakReward } from '../shared/data/platformData';

/** The guest save Last Stand reads. Kept here so the Hub and the game cannot disagree. */
export const GUEST_LAST_STAND_KEY = 'last_stand_guest_profile_v1';

/** The gold ceiling firestore.rules and the game both use. */
export const MAX_PROFILE_GOLD = 9999999;

export interface DailyClaimPlan {
  nextDay: number;
  reward: DailyStreakReward;
  xpGain: number;
  nextXp: number;
}

/**
 * What today's claim pays.
 *
 * The XP half is the platform's; the gold half belongs to Last Stand, which is why it is
 * returned separately instead of being folded into the platform total.
 */
export function planDailyClaim(streak: number, platformXp: number): DailyClaimPlan {
  const safeStreak = Math.max(0, Math.floor(streak));
  const nextDay = (safeStreak % 7) + 1;
  const reward = DAILY_STREAK_REWARDS[nextDay - 1] ?? DAILY_STREAK_REWARDS[0];
  const xpGain = reward.bpXp + Math.round(reward.gold / 2);
  return { nextDay, reward, xpGain, nextXp: Math.max(0, platformXp) + xpGain };
}

/**
 * Credits gold into a guest save.
 *
 * Returns the JSON to store plus the new balance. A missing or unreadable save still gets a
 * balance written: Last Stand merges whatever is stored over its own defaults when it loads,
 * so a partial save is safe and the promised gold is not silently dropped.
 */
export function creditGuestGold(raw: string | null, amount: number): { raw: string; balance: number } {
  const granted = Math.max(0, Math.round(amount));
  let parsed: Record<string, unknown> = {};
  if (raw) {
    try {
      const candidate = JSON.parse(raw);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      /* corrupt save: start from an empty object rather than losing the credit */
    }
  }
  const current = typeof parsed.gold === 'number' && Number.isFinite(parsed.gold) ? parsed.gold : 0;
  const balance = Math.min(MAX_PROFILE_GOLD, Math.max(0, current) + granted);
  return { raw: JSON.stringify({ ...parsed, gold: balance }), balance };
}
