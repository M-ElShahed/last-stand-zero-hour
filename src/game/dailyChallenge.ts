import { CITIES } from './cities.ts';
import { MUTATORS, type MutatorDef, type MutatorId } from './mutators.ts';

/**
 * One Endless run a day that is the same for everybody: the same city and the same twist, so two
 * people can compare the wave they reached. The record stays on the device, like the other settings.
 */

export const DAILY_REWARD_GOLD = 150;

/** The twists in turn, each with the wave that earns the reward: what a new player can just about reach. */
const TWISTS: ReadonlyArray<{ id: MutatorId; target: number }> = [
  { id: 'overclock', target: 6 },
  { id: 'toxic_fog', target: 4 },
  { id: 'iron_wall', target: 5 },
  { id: 'frenzy', target: 4 },
];
const DAY_MS = 86_400_000;

export interface DailyChallenge {
  date: string;
  city: (typeof CITIES)[number];
  twist: MutatorDef;
  targetWave: number;
}

/** The challenge of a day given as `YYYY-MM-DD`. Neighbouring days never share a city or a twist. */
export function dailyChallenge(date: string): DailyChallenge {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS) || 0;
  const twist = TWISTS[day % TWISTS.length];
  return {
    date,
    // 7 shares no factor with 15, so every city comes round before one repeats.
    city: CITIES[(day * 7) % CITIES.length],
    twist: MUTATORS[twist.id],
    targetWave: twist.target,
  };
}

export interface DailyRecord {
  date: string;
  best: number;
  paid: boolean;
}

/**
 * The record after a run, and the gold that run has just earned. A new day starts a new record.
 * Gold needs the server to agree on the day, or moving the phone's clock forward would pay again.
 */
export function recordDailyRun(prev: DailyRecord | null, date: string, wave: number, serverDay?: string): { record: DailyRecord; gold: number } {
  const today = prev?.date === date ? prev : { date, best: 0, paid: false };
  const reached = serverDay === date && wave >= dailyChallenge(date).targetWave;
  return {
    record: { date, best: Math.max(today.best, wave), paid: today.paid || reached },
    gold: reached && !today.paid ? DAILY_REWARD_GOLD : 0,
  };
}

const KEY = 'ls_daily_challenge';

export function loadDailyRecord(date: string): DailyRecord {
  const fresh = { date, best: 0, paid: false };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as DailyRecord | null;
    return saved?.date === date ? saved : fresh;
  } catch {
    return fresh;
  }
}

export function saveDailyRecord(record: DailyRecord): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    /* A private window keeps no record. */
  }
}
