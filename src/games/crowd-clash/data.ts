export type GateOp = 'add' | 'multiply' | 'subtract' | 'divide';

export interface GateSpec {
  op: GateOp;
  value: number;
}

export interface GateRowSpec {
  z: number; // distance down the track (positive, e.g. 16 .. 110)
  left: GateSpec;
  right: GateSpec;
  moving?: boolean;
  moveSpeed?: number;
}

export interface AmbushSpec {
  z: number;
  x: number; // -2.1 to 2.1
  count: number;
}

export interface SawTrapSpec {
  z: number;
  laneX: number; // center x or base x if oscillating
  oscillate?: number;
  speed?: number;
}

export interface CoinLineSpec {
  zStart: number;
  count: number;
  x: number;
  stepZ?: number;
}

export interface CrowdStage {
  id: number;
  nameEn: string;
  nameAr: string;
  bossEn: string;
  bossAr: string;
  skyTop: number;
  skyBottom: number;
  fogColor: number;
  groundColor: number;
  groundAccent: number;
  roadColor: number;
  roadStripe: number;
  trimColor: number;
  castleTint: number;
  enemyCount: number;
  trackLength: number;
  gateRows: GateRowSpec[];
  ambushes: AmbushSpec[];
  traps: SawTrapSpec[];
  coinLines: CoinLineSpec[];
  rewardBase: number;
  starThresholds: [number, number, number]; // surviving ratio vs enemyCount or army size
}

export interface CrowdUpgrades {
  startSquad: number; // +2 starting soldiers per level
  coinBonus: number;  // +20% coins per level
  power: number;      // +12% combat strength vs enemies per level
}

export interface CrowdSave {
  highestStage: number;
  totalStars: number;
  coins: number;
  stageStars: Record<string, number>;
  upgrades: CrowdUpgrades;
}

export const CROWD_SAVE_KEY = 'crowd_clash_save_v2';

export const DEFAULT_CROWD_SAVE: CrowdSave = {
  highestStage: 1,
  totalStars: 0,
  coins: 120,
  stageStars: {},
  upgrades: {
    startSquad: 0,
    coinBonus: 0,
    power: 0,
  },
};

export function loadCrowdSave(): CrowdSave {
  try {
    const raw = localStorage.getItem(CROWD_SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CrowdSave>;
      const stageStars = parsed.stageStars || {};
      const totalStars = Object.values(stageStars).reduce((s, v) => s + (Number(v) || 0), 0);
      return {
        highestStage: Math.max(1, Math.min(CROWD_STAGES.length, Number(parsed.highestStage) || 1)),
        totalStars,
        coins: Math.max(0, Math.floor(Number(parsed.coins) || 0)),
        stageStars,
        upgrades: {
          startSquad: Math.max(0, Math.min(8, Number(parsed.upgrades?.startSquad) || 0)),
          coinBonus: Math.max(0, Math.min(8, Number(parsed.upgrades?.coinBonus) || 0)),
          power: Math.max(0, Math.min(8, Number(parsed.upgrades?.power) || 0)),
        },
      };
    }
    // Migrate legacy v1 stage if present
    const legacy = Number(localStorage.getItem('crowd_clash_stage_v1') || 0);
    if (legacy > 1) {
      return {
        ...DEFAULT_CROWD_SAVE,
        highestStage: Math.min(CROWD_STAGES.length, Math.floor(legacy)),
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_CROWD_SAVE, stageStars: {}, upgrades: { ...DEFAULT_CROWD_SAVE.upgrades } };
}

export function persistCrowdSave(save: CrowdSave): void {
  try {
    localStorage.setItem(CROWD_SAVE_KEY, JSON.stringify(save));
  } catch {
    /* ignore */
  }
}

export function getUpgradeCost(level: number): number {
  return 80 + level * 95;
}

export function formatGateOp(spec: GateSpec): string {
  switch (spec.op) {
    case 'multiply': return `×${spec.value}`;
    case 'add': return `+${spec.value}`;
    case 'subtract': return `−${spec.value}`;
    case 'divide': return `÷${spec.value}`;
  }
}

export function applyGateOp(current: number, spec: GateSpec): number {
  let next = current;
  switch (spec.op) {
    case 'multiply': next = current * spec.value; break;
    case 'add': next = current + spec.value; break;
    case 'subtract': next = current - spec.value; break;
    case 'divide': next = Math.floor(current / Math.max(1, spec.value)); break;
  }
  return Math.max(1, Math.min(400, Math.round(next)));
}

export function isPositiveGate(spec: GateSpec): boolean {
  return spec.op === 'add' || spec.op === 'multiply';
}

interface BiomeSeed {
  nameEn: string;
  nameAr: string;
  bossEn: string;
  bossAr: string;
  skyTop: number;
  skyBottom: number;
  fogColor: number;
  groundColor: number;
  groundAccent: number;
  roadColor: number;
  roadStripe: number;
  trimColor: number;
  castleTint: number;
  enemyCount: number;
}

const BIOMES: BiomeSeed[] = [
  {
    nameEn: 'Emerald Valley',
    nameAr: 'وادي الزمرد',
    bossEn: 'Stone Guard',
    bossAr: 'حارس الحجر',
    skyTop: 0x3b82f6,
    skyBottom: 0xdbeafe,
    fogColor: 0xc2e2ff,
    groundColor: 0x4ca65a,
    groundAccent: 0x3a8948,
    roadColor: 0xd5be96,
    roadStripe: 0xe6d3b0,
    trimColor: 0xf5c451,
    castleTint: 0xdc2626,
    enemyCount: 22,
  },
  {
    nameEn: 'Highland Bridge',
    nameAr: 'جسر المرتفعات',
    bossEn: 'Iron Captain',
    bossAr: 'قائد الحديد',
    skyTop: 0x0284c7,
    skyBottom: 0xe0f2fe,
    fogColor: 0xc4e7fb,
    groundColor: 0x4f8c73,
    groundAccent: 0x3a6f59,
    roadColor: 0xbec5cc,
    roadStripe: 0xd5dce2,
    trimColor: 0x38bdf8,
    castleTint: 0xb91c1c,
    enemyCount: 36,
  },
  {
    nameEn: 'Sunfire Canyon',
    nameAr: 'وادي الشمس',
    bossEn: 'Desert Warlord',
    bossAr: 'أمير الصحراء',
    skyTop: 0xea580c,
    skyBottom: 0xfef3c7,
    fogColor: 0xfbd7a2,
    groundColor: 0xd19f5c,
    groundAccent: 0xb9823f,
    roadColor: 0xa67449,
    roadStripe: 0xc79568,
    trimColor: 0xfbbf24,
    castleTint: 0x991b1b,
    enemyCount: 52,
  },
  {
    nameEn: 'Royal Causeway',
    nameAr: 'الطريق الملكي',
    bossEn: 'Castle Crusher',
    bossAr: 'محطم القلاع',
    skyTop: 0x2563eb,
    skyBottom: 0xbfdbfe,
    fogColor: 0xb6d6ff,
    groundColor: 0x3d9960,
    groundAccent: 0x2c7849,
    roadColor: 0xd8c3a5,
    roadStripe: 0xebdac2,
    trimColor: 0xfacc15,
    castleTint: 0x7f1d1d,
    enemyCount: 68,
  },
  {
    nameEn: 'Twilight Citadel',
    nameAr: 'قلعة الشفق',
    bossEn: 'Royal Champion',
    bossAr: 'البطل الملكي',
    skyTop: 0x4f46e5,
    skyBottom: 0xfbcfe8,
    fogColor: 0xc9bdf6,
    groundColor: 0x475e78,
    groundAccent: 0x35485e,
    roadColor: 0x94a3b8,
    roadStripe: 0xb6c4d6,
    trimColor: 0xc084fc,
    castleTint: 0x9f1239,
    enemyCount: 86,
  },
  {
    nameEn: 'Amber Dunes',
    nameAr: 'كثبان العنبر',
    bossEn: 'War Machine',
    bossAr: 'آلة الحرب',
    skyTop: 0xd97706,
    skyBottom: 0xfde68a,
    fogColor: 0xf7cf8a,
    groundColor: 0xc68a42,
    groundAccent: 0xa66e2e,
    roadColor: 0x8f5b34,
    roadStripe: 0xb47b4e,
    trimColor: 0xfde047,
    castleTint: 0x881337,
    enemyCount: 108,
  },
  {
    nameEn: 'Frosthold March',
    nameAr: 'زحف الجليد',
    bossEn: 'The Warden',
    bossAr: 'الحارس الجليدي',
    skyTop: 0x0ea5e9,
    skyBottom: 0xf0f9ff,
    fogColor: 0xd4f0ff,
    groundColor: 0xa8d4e8,
    groundAccent: 0x82b7d1,
    roadColor: 0x6b8fa8,
    roadStripe: 0x92b4cc,
    trimColor: 0x67e8f9,
    castleTint: 0x6d28d9,
    enemyCount: 132,
  },
  {
    nameEn: 'Shadow Ridge',
    nameAr: 'جرف الظلال',
    bossEn: 'Dark General',
    bossAr: 'الجنرال المظلم',
    skyTop: 0x312e81,
    skyBottom: 0x818cf8,
    fogColor: 0x5c5b9e,
    groundColor: 0x3c4b5c,
    groundAccent: 0x2c3745,
    roadColor: 0x64748b,
    roadStripe: 0x94a3b8,
    trimColor: 0xa78bfa,
    castleTint: 0xbe123c,
    enemyCount: 158,
  },
  {
    nameEn: 'Magma Pass',
    nameAr: 'ممر الحمم',
    bossEn: 'The Colossus',
    bossAr: 'العملاق',
    skyTop: 0x7c2d12,
    skyBottom: 0xfb923c,
    fogColor: 0xc26538,
    groundColor: 0x54342d,
    groundAccent: 0x3e2520,
    roadColor: 0x7a5442,
    roadStripe: 0xa37158,
    trimColor: 0xfb923c,
    castleTint: 0x450a0a,
    enemyCount: 185,
  },
  {
    nameEn: 'Crown Keep Siege',
    nameAr: 'حصار التاج الأخير',
    bossEn: 'The Overlord',
    bossAr: 'سيد الحصن',
    skyTop: 0x1d4ed8,
    skyBottom: 0xfef08a,
    fogColor: 0xc6d5ef,
    groundColor: 0x3f8252,
    groundAccent: 0x2c633b,
    roadColor: 0xd4be95,
    roadStripe: 0xead8b5,
    trimColor: 0xfbbf24,
    castleTint: 0x991b1b,
    enemyCount: 220,
  },
];

function buildStage(seed: BiomeSeed, idx: number): CrowdStage {
  const id = idx + 1;
  const trackLength = 104 + Math.min(24, idx * 3);
  const addSmall = 6 + idx * 4;
  const addMed = 10 + idx * 6;
  const addBig = 16 + idx * 9;

  const gateRows: GateRowSpec[] = [
    {
      z: 18,
      left: { op: 'add', value: addSmall },
      right: { op: 'multiply', value: 2 },
    },
    {
      z: 36,
      left: idx % 2 === 0 ? { op: 'subtract', value: 4 + idx * 2 } : { op: 'add', value: addMed },
      right: idx % 2 === 0 ? { op: 'add', value: addMed } : { op: 'subtract', value: 5 + idx * 2 },
      moving: idx >= 2,
      moveSpeed: 1.15 + idx * 0.08,
    },
    {
      z: 56,
      left: { op: 'multiply', value: idx >= 4 ? 3 : 2 },
      right: { op: 'add', value: addBig },
    },
    {
      z: 76,
      left: idx % 2 === 1 ? { op: 'divide', value: 2 } : { op: 'multiply', value: 2 },
      right: idx % 2 === 1 ? { op: 'add', value: addBig + 6 } : { op: 'subtract', value: 6 + idx * 3 },
      moving: idx >= 4,
      moveSpeed: 1.3 + idx * 0.06,
    },
    {
      z: 92,
      left: { op: 'add', value: addBig + idx * 4 },
      right: { op: 'multiply', value: 2 },
    },
  ];

  const ambushes: AmbushSpec[] = [
    { z: 27, x: idx % 2 === 0 ? -1.4 : 1.4, count: Math.max(4, 3 + idx * 2) },
    { z: 47, x: idx % 2 === 0 ? 1.25 : -1.25, count: Math.max(6, 5 + idx * 3) },
    { z: 66, x: 0, count: Math.max(8, 7 + idx * 3) },
  ];
  if (idx >= 3) {
    ambushes.push({ z: 84, x: idx % 2 === 0 ? -1.1 : 1.1, count: Math.max(10, 9 + idx * 3) });
  }

  const traps: SawTrapSpec[] = [
    { z: 42, laneX: 0, oscillate: 1.85, speed: 1.6 + idx * 0.08 },
    { z: 62, laneX: idx % 2 === 0 ? -1.45 : 1.45, oscillate: 0.9, speed: 1.9 },
  ];
  if (idx >= 2) {
    traps.push({ z: 80, laneX: 0, oscillate: 2.1, speed: 2.1 + idx * 0.07 });
  }

  const coinLines: CoinLineSpec[] = [
    { zStart: 9, count: 4, x: 0, stepZ: 1.8 },
    { zStart: 30, count: 4, x: idx % 2 === 0 ? 1.65 : -1.65, stepZ: 1.5 },
    { zStart: 50, count: 5, x: 0, stepZ: 1.5 },
    { zStart: 70, count: 4, x: idx % 2 === 0 ? -1.65 : 1.65, stepZ: 1.5 },
    { zStart: 86, count: 5, x: idx % 2 === 0 ? 1.5 : -1.5, stepZ: 1.4 },
  ];

  return {
    id,
    ...seed,
    trackLength,
    gateRows,
    ambushes,
    traps,
    coinLines,
    rewardBase: 65 + id * 22,
    starThresholds: [1, Math.round(seed.enemyCount * 0.35), Math.round(seed.enemyCount * 0.8)],
  };
}

export const CROWD_STAGES: CrowdStage[] = BIOMES.map((seed, idx) => buildStage(seed, idx));

export function getCrowdStage(id: number): CrowdStage {
  return CROWD_STAGES[Math.max(0, Math.min(CROWD_STAGES.length - 1, id - 1))];
}
