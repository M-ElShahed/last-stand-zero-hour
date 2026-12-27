import { findCityForCampaignStage } from './cities';

export interface StageEncounterProfile {
  eventIntervalMin: number;
  eventIntervalMax: number;
  gateChance: number;
  barrelChance: number;
  crateChance: number;
}

const CHAPTER_PROFILES: Record<number, StageEncounterProfile> = {
  1: { eventIntervalMin: 8.8, eventIntervalMax: 10.2, gateChance: 0.62, barrelChance: 0.24, crateChance: 0.14 },
  2: { eventIntervalMin: 7.9, eventIntervalMax: 9.2, gateChance: 0.50, barrelChance: 0.28, crateChance: 0.22 },
  3: { eventIntervalMin: 7.2, eventIntervalMax: 8.5, gateChance: 0.42, barrelChance: 0.26, crateChance: 0.32 },
};

export function getStageEncounterProfile(stage: number): StageEncounterProfile {
  const boundedStage = Math.min(15, Math.max(1, Math.floor(stage)));
  const city = findCityForCampaignStage(boundedStage);
  if (city) {
    return {
      eventIntervalMin: city.eventIntervalMin,
      eventIntervalMax: city.eventIntervalMax,
      gateChance: city.gateChance,
      barrelChance: city.barrelChance,
      crateChance: city.crateChance,
    };
  }
  const chapter = Math.ceil(boundedStage / 5);
  return CHAPTER_PROFILES[chapter] ?? CHAPTER_PROFILES[1];
}

export function chooseStageEncounter(profile: StageEncounterProfile, roll: number): 'gate' | 'barrel' | 'crate' {
  const boundedRoll = Math.min(0.999999, Math.max(0, roll));
  if (boundedRoll < profile.gateChance) return 'gate';
  if (boundedRoll < profile.gateChance + profile.barrelChance) return 'barrel';
  return 'crate';
}
