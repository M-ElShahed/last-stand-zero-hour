import type { CityStatus } from './types';
import { clampStars } from '../../game/stageAccess';
import { CITIES } from '../../game/cities';

export interface CampaignCityRef {
  id: string;
  order: number;
  stageNumber?: number;
}

/**
 * Derived from the campaign data rather than written out, so a stage shows up on
 * the map by existing: there is no second list to keep in step.
 */
export const CAMPAIGN_CITY_REFS: readonly CampaignCityRef[] = CITIES.map((city) => ({
  id: city.id,
  order: city.stage,
  stageNumber: city.stage,
}));

export interface CampaignMapProgress {
  cityStatuses: Record<string, CityStatus>;
  cityStars: Record<string, number>;
  selectedCityId: string;
  liberatedCount: number;
  totalCities: number;
}

/**
 * Derives chapter-map city states and stars directly from Last Stand's campaign save.
 * Liberation reads the same field the launch guard reads, so a city the map calls
 * liberated is a city the player can launch.
 */
export function deriveCampaignMapProgress(
  highestStage: number,
  stageStars: Record<string, number>,
  selectedStage: number,
  cities: readonly CampaignCityRef[] = CAMPAIGN_CITY_REFS
): CampaignMapProgress {
  const cityStatuses: Record<string, CityStatus> = {};
  const cityStars: Record<string, number> = {};
  let liberatedCount = 0;

  for (const city of cities) {
    const st = city.stageNumber ?? city.order;
    const stars = clampStars(Math.round(stageStars[`s${st}`] || 0));
    cityStars[city.id] = stars;
    // highestStage only advances on a three-star clear, so a city shown as liberated is a city
    // the player can actually launch, and the map and the guard cannot disagree by construction.
    if (st < highestStage) {
      cityStatuses[city.id] = 'liberated';
      liberatedCount += 1;
    } else if (st === highestStage) {
      cityStatuses[city.id] = 'active';
    } else {
      cityStatuses[city.id] = 'locked';
    }
  }

  const matched =
    cities.find((c) => (c.stageNumber ?? c.order) === selectedStage) ??
    cities[cities.length - 1];

  return {
    cityStatuses,
    cityStars,
    selectedCityId: matched?.id ?? cities[0]?.id ?? 'cairo',
    liberatedCount,
    totalCities: cities.length,
  };
}
