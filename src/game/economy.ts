/**
 * Pure run-reward math, kept out of GameEngine so the progression simulator and
 * the unit tests can call the same function the game calls.
 */

import {
  FIRST_CLEAR_GOLD_MULTIPLIER,
  HARDCORE_GOLD_MULTIPLIER,
  REPLAY_GOLD_MULTIPLIER,
} from '../shared/data/balanceConfig';

export interface RunGoldInput {
  mode: 'campaign' | 'endless';
  victory: boolean;
  kills: number;
  wave: number;
  maxCombo: number;
  hardcore: boolean;
  alreadyCleared: boolean;
  stageRewardGold: number;
  starsEarned: number;
  /** Extra gold from the stage objective, already resolved by the caller. */
  objectiveBonus: number;
}

/** Endless pays per kill and per wave survived instead of a stage reward. */
export function endlessBaseGold(victory: boolean, kills: number, wave: number): number {
  const raw = 35 + kills * 1.6 + wave * 18;
  return victory ? Math.round(raw) : Math.max(20, Math.round(raw * REPLAY_GOLD_MULTIPLIER));
}

/** Campaign pays the stage reward, doubled for a first clear, cut on a replay. */
export function campaignBaseGold(
  victory: boolean,
  alreadyCleared: boolean,
  stageRewardGold: number,
  starsEarned: number,
  kills: number
): number {
  if (victory) {
    const multiplier = alreadyCleared ? REPLAY_GOLD_MULTIPLIER : FIRST_CLEAR_GOLD_MULTIPLIER;
    return Math.round((stageRewardGold + starsEarned * 15) * multiplier);
  }
  // A loss never earns the first-clear bonus: it pays the replay rate plus a
  // small consolation for kills.
  return Math.round(stageRewardGold * REPLAY_GOLD_MULTIPLIER * 0.6 + Math.min(18, kills * 0.45));
}

export function comboGoldBonus(maxCombo: number): number {
  return Math.min(60, Math.round(maxCombo * 1.2));
}

export function computeRunGold(input: RunGoldInput): number {
  const base =
    input.mode === 'endless'
      ? endlessBaseGold(input.victory, input.kills, input.wave)
      : campaignBaseGold(
          input.victory,
          input.alreadyCleared,
          input.stageRewardGold,
          input.starsEarned,
          input.kills
        );
  const total = base + comboGoldBonus(input.maxCombo) + input.objectiveBonus;
  return Math.round(total * (input.hardcore ? HARDCORE_GOLD_MULTIPLIER : 1));
}
