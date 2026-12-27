export type CityId = 'cairo' | 'alexandria' | 'khartoum' | 'nairobi' | 'johannesburg';

export interface CityDef {
  id: CityId;
  stage: number;
  nameEn: string;
  nameAr: string;
  shortEn: string;
  shortAr: string;
  durationSec: number;
  zombieCount: number;
  hpScale: number;
  speedScale: number;
  goldReward: number;
  boss: 'none' | 'sector' | 'liberation';
  ambushIntervalSec: number;
  ambushInitialDelaySec: number;
  gateChance: number;
  barrelChance: number;
  crateChance: number;
  eventIntervalMin: number;
  eventIntervalMax: number;
  skyHex: number;
  fogHex: number;
  roadTint: string;
  targetAttemptsMin: number;
  targetAttemptsMax: number;
}

export const CITIES: readonly CityDef[] = [
  {
    id: 'cairo',
    stage: 1,
    nameEn: 'Cairo Outskirts',
    nameAr: 'ضواحي القاهرة',
    shortEn: 'Cairo',
    shortAr: 'القاهرة',
    durationSec: 47,
    zombieCount: 33,
    hpScale: 1.0,
    speedScale: 1.0,
    goldReward: 87,
    boss: 'none',
    ambushIntervalSec: 10.5,
    ambushInitialDelaySec: 8.5,
    gateChance: 0.62,
    barrelChance: 0.24,
    crateChance: 0.14,
    eventIntervalMin: 8.8,
    eventIntervalMax: 10.2,
    skyHex: 0x3b4860,
    fogHex: 0x5c4742,
    roadTint: '#363b45',
    targetAttemptsMin: 1,
    targetAttemptsMax: 2,
  },
  {
    id: 'alexandria',
    stage: 2,
    nameEn: 'Alexandria Port',
    nameAr: 'ميناء الإسكندرية',
    shortEn: 'Alexandria',
    shortAr: 'الإسكندرية',
    durationSec: 52,
    zombieCount: 38,
    hpScale: 1.075,
    speedScale: 1.022,
    goldReward: 140,
    boss: 'none',
    ambushIntervalSec: 9.0,
    ambushInitialDelaySec: 8.0,
    gateChance: 0.55,
    barrelChance: 0.27,
    crateChance: 0.18,
    eventIntervalMin: 8.2,
    eventIntervalMax: 9.5,
    skyHex: 0x39505c,
    fogHex: 0x45606e,
    roadTint: '#303742',
    targetAttemptsMin: 2,
    targetAttemptsMax: 3,
  },
  {
    id: 'khartoum',
    stage: 3,
    nameEn: 'Khartoum Highway',
    nameAr: 'طريق الخرطوم',
    shortEn: 'Khartoum',
    shortAr: 'الخرطوم',
    durationSec: 57,
    zombieCount: 44,
    hpScale: 1.16,
    speedScale: 1.044,
    goldReward: 210,
    boss: 'sector',
    ambushIntervalSec: 10.0,
    ambushInitialDelaySec: 8.0,
    gateChance: 0.48,
    barrelChance: 0.26,
    crateChance: 0.26,
    eventIntervalMin: 7.8,
    eventIntervalMax: 9.0,
    skyHex: 0x5c4a35,
    fogHex: 0x6b563e,
    roadTint: '#2b313c',
    targetAttemptsMin: 3,
    targetAttemptsMax: 4,
  },
  {
    id: 'nairobi',
    stage: 4,
    nameEn: 'Nairobi Overpass',
    nameAr: 'جسر نيروبي',
    shortEn: 'Nairobi',
    shortAr: 'نيروبي',
    durationSec: 62,
    zombieCount: 50,
    hpScale: 1.25,
    speedScale: 1.066,
    goldReward: 300,
    boss: 'none',
    ambushIntervalSec: 8.5,
    ambushInitialDelaySec: 7.5,
    gateChance: 0.44,
    barrelChance: 0.24,
    crateChance: 0.32,
    eventIntervalMin: 6.5,
    eventIntervalMax: 7.8,
    skyHex: 0x1c2436,
    fogHex: 0x222d45,
    roadTint: '#252b36',
    targetAttemptsMin: 4,
    targetAttemptsMax: 6,
  },
  {
    id: 'johannesburg',
    stage: 5,
    nameEn: 'Johannesburg Citadel',
    nameAr: 'قلعة جوهانسبرغ',
    shortEn: 'Joburg',
    shortAr: 'جوهانسبرغ',
    durationSec: 70,
    zombieCount: 58,
    hpScale: 1.36,
    speedScale: 1.09,
    goldReward: 450,
    boss: 'liberation',
    ambushIntervalSec: 8.0,
    ambushInitialDelaySec: 7.0,
    gateChance: 0.4,
    barrelChance: 0.22,
    crateChance: 0.38,
    eventIntervalMin: 7.1,
    eventIntervalMax: 8.3,
    skyHex: 0x2b2f3a,
    fogHex: 0x2f3542,
    roadTint: '#1f2530',
    targetAttemptsMin: 5,
    targetAttemptsMax: 8,
  },
];

export function getCityForStage(stage: number): CityDef {
  const idx = Math.max(0, Math.min(CITIES.length - 1, Math.floor(stage) - 1));
  return CITIES[idx];
}

export function findCityForCampaignStage(stage: number): CityDef | null {
  const rounded = Math.floor(stage);
  return CITIES.find((c) => c.stage === rounded) ?? null;
}
