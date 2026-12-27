import type { HeroId } from './data';

export type UltimateBranchKind =
  | 'airstrike'
  | 'bullet_time'
  | 'overdrive'
  | 'drone_heal'
  | 'thermobaric';

export interface HeroUltimateSpec {
  heroId: HeroId;
  kind: UltimateBranchKind;
  durationSec: number;
  nameEn: string;
  nameAr: string;
}

export const HERO_ULTIMATES: Record<HeroId, HeroUltimateSpec> = {
  marcus: {
    heroId: 'marcus',
    kind: 'airstrike',
    durationSec: 2.1,
    nameEn: 'Airstrike',
    nameAr: 'قصف جوي',
  },
  elena: {
    heroId: 'elena',
    kind: 'bullet_time',
    durationSec: 6.0,
    nameEn: 'Bullet Time',
    nameAr: 'تركيز زمني',
  },
  tarek: {
    heroId: 'tarek',
    kind: 'overdrive',
    durationSec: 6.0,
    nameEn: 'Overdrive',
    nameAr: 'أوفردرايف',
  },
  sara: {
    heroId: 'sara',
    kind: 'drone_heal',
    durationSec: 6.0,
    nameEn: 'Drone + Heal',
    nameAr: 'درون + شفاء',
  },
  nour: {
    heroId: 'nour',
    kind: 'thermobaric',
    durationSec: 4.2,
    nameEn: 'Thermobaric',
    nameAr: 'موجة حرارية',
  },
};

export function getHeroUltimateSpec(heroId: HeroId): HeroUltimateSpec {
  return HERO_ULTIMATES[heroId] ?? HERO_ULTIMATES.marcus;
}
