/**
 * A finished run, as an amount to add to whatever profile the account turns out to hold.
 *
 * A run can end before the account has been read from the server. Refusing the write then is right,
 * but the run must not be lost with it: the delta is kept and applied on top of the confirmed
 * profile when it lands, which is why it is expressed as additions and maxima rather than as a whole
 * profile built from the device copy.
 */
export interface RunDelta {
  gold: number;
  kills: number;
  battlePassXp: number;
  highestStage: number;
  stageNumber: number;
  starsEarned: number;
  endlessBestWave: number;
  bestSquadReached: number;
  discoveredZombies: string[];
}

export function runDeltaFrom(
  result: { goldEarned: number; kills: number; bpXpEarned: number; stageNumber: number; starsEarned: number; waveReached: number; bestSquad?: number },
  extras: { intelGold?: number; dailyGold?: number; discoveredZombies?: string[] } = {}
): RunDelta {
  const gold = (result.goldEarned || 0) + (extras.intelGold || 0) + (extras.dailyGold || 0);
  return {
    gold,
    kills: result.kills || 0,
    battlePassXp: result.bpXpEarned || 0,
    highestStage: result.stageNumber || 1,
    stageNumber: result.stageNumber || 1,
    starsEarned: result.starsEarned || 0,
    endlessBestWave: result.waveReached || 0,
    bestSquadReached: result.bestSquad || 1,
    discoveredZombies: extras.discoveredZombies ?? [],
  };
}

export function applyRunDelta<T extends Record<string, any>>(profile: T, delta: RunDelta): T {
  const stageStars = { ...((profile.stageStars ?? {}) as Record<string, number>) };
  const currentStars = typeof stageStars[String(delta.stageNumber)] === 'number' ? stageStars[String(delta.stageNumber)] : 0;
  if (delta.starsEarned > currentStars) stageStars[String(delta.stageNumber)] = delta.starsEarned;

  const discovered = new Set<string>([
    ...(Array.isArray(profile.discoveredZombies) ? profile.discoveredZombies : []),
    ...delta.discoveredZombies,
  ]);

  return {
    ...profile,
    gold: Math.min(9999999, (profile.gold || 0) + delta.gold),
    totalKills: (profile.totalKills || 0) + delta.kills,
    battlePassXp: (profile.battlePassXp || 0) + delta.battlePassXp,
    highestStage: Math.max(profile.highestStage || 1, delta.highestStage),
    totalStars: Math.max(profile.totalStars || 0, 0),
    stageStars,
    endlessBestWave: Math.max(profile.endlessBestWave || 0, delta.endlessBestWave),
    bestSquadReached: Math.max(profile.bestSquadReached || 1, delta.bestSquadReached),
    discoveredZombies: Array.from(discovered),
  };
}
