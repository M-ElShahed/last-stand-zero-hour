import type { CityStatus } from './types';
import { clampStars } from '../../game/stageAccess';

export interface AfricaCityRef {
  id: string;
  order: number;
  stageNumber?: number;
}

export const AFRICA_CITY_REFS: readonly AfricaCityRef[] = [
  { id: 'cairo', order: 1, stageNumber: 1 },
  { id: 'alexandria', order: 2, stageNumber: 2 },
  { id: 'khartoum', order: 3, stageNumber: 3 },
  { id: 'nairobi', order: 4, stageNumber: 4 },
  { id: 'johannesburg', order: 5, stageNumber: 5 },
];

export interface AfricaMapProgress {
  cityStatuses: Record<string, CityStatus>;
  cityStars: Record<string, number>;
  selectedCityId: string;
  liberatedCount: number;
  totalAfricaCities: number;
}

/**
 * Derives Africa Liberation Map city states and stars directly from Last Stand's campaign save.
 * Chapters 2-3 stages (>5) keep Johannesburg selected until their regional continents unlock.
 */
export function deriveAfricaMapProgress(
  highestStage: number,
  stageStars: Record<string, number>,
  selectedStage: number,
  cities: readonly AfricaCityRef[] = AFRICA_CITY_REFS
): AfricaMapProgress {
  const cityStatuses: Record<string, CityStatus> = {};
  const cityStars: Record<string, number> = {};
  let liberatedCount = 0;

  for (const city of cities) {
    const st = city.stageNumber ?? city.order;
    const stars = clampStars(Math.round(stageStars[`s${st}`] || 0));
    cityStars[city.id] = stars;
    // Liberation reads the same field the launch guard reads. highestStage only advances on a
    // three-star clear, so a city shown as liberated is a city the player can actually launch,
    // and the map and the guard cannot disagree by construction. Stars stay a rating.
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
    selectedCityId: matched?.id ?? 'cairo',
    liberatedCount,
    totalAfricaCities: cities.length,
  };
}
