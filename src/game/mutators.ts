/**
 * Endless mutators (Wave 4).
 *
 * Endless scaled enemy health by 1.12 per wave and nothing else, so every run
 * past wave ten felt the same and the mode was a stat wall rather than a mode.
 * A mutator changes one rule for a few waves, which is what makes a run worth
 * replaying and worth comparing on a leaderboard.
 *
 * Pure: the engine reads the active mutator, this decides which one is active.
 */

export type MutatorId = 'none' | 'overclock' | 'toxic_fog' | 'iron_wall' | 'frenzy';

export interface MutatorDef {
  id: MutatorId;
  labelEn: string;
  labelAr: string;
  colorHex: string;
  /** Multiplier on enemy movement and animation speed. */
  enemySpeedMult: number;
  /** Multiplier on the run's gold payout. */
  goldMult: number;
  /** Reload is skipped entirely while active. */
  noReload: boolean;
  /** Spawn mix leans on armoured archetypes. */
  armoredBias: boolean;
  /** Spawn mix leans on ranged casters. */
  casterBias: boolean;
}

export const MUTATORS: Record<MutatorId, MutatorDef> = {
  none: {
    id: 'none',
    labelEn: 'STANDARD',
    labelAr: 'عادي',
    colorHex: '#94a3b8',
    enemySpeedMult: 1,
    goldMult: 1,
    noReload: false,
    armoredBias: false,
    casterBias: false,
  },
  overclock: {
    id: 'overclock',
    labelEn: 'OVERCLOCK · no reload',
    labelAr: 'أوفروكلوك · بدون تلقيم',
    colorHex: '#fbbf24',
    enemySpeedMult: 1,
    goldMult: 1,
    noReload: true,
    armoredBias: false,
    casterBias: false,
  },
  toxic_fog: {
    id: 'toxic_fog',
    labelEn: 'TOXIC FOG · more spitters',
    labelAr: 'ضباب سام · باصقين أكتر',
    colorHex: '#84cc16',
    enemySpeedMult: 1,
    goldMult: 1.1,
    noReload: false,
    armoredBias: false,
    casterBias: true,
  },
  iron_wall: {
    id: 'iron_wall',
    labelEn: 'IRON WALL · armoured',
    labelAr: 'سور حديد · مدرعين',
    colorHex: '#94a3b8',
    enemySpeedMult: 0.95,
    goldMult: 1.25,
    noReload: false,
    armoredBias: true,
    casterBias: false,
  },
  frenzy: {
    id: 'frenzy',
    labelEn: 'FRENZY · +25% speed, +50% gold',
    labelAr: 'جنون · سرعة +٢٥٪ وذهب +٥٠٪',
    colorHex: '#f87171',
    enemySpeedMult: 1.25,
    goldMult: 1.5,
    noReload: false,
    armoredBias: false,
    casterBias: false,
  },
};

/** A new mutator rolls in every this many waves. */
export const MUTATOR_INTERVAL_WAVES = 3;

const ROTATION: readonly MutatorId[] = ['overclock', 'toxic_fog', 'iron_wall', 'frenzy'];

/**
 * The mutator active on a given wave. Waves 1-2 stay standard so the player
 * always starts a run on known ground; after that a new rule arrives every
 * MUTATOR_INTERVAL_WAVES, cycling through the rotation.
 */
export function mutatorForWave(wave: number): MutatorDef {
  const safeWave = Math.max(1, Math.floor(wave));
  if (safeWave <= 2) return MUTATORS.none;
  const index = Math.floor((safeWave - 3) / MUTATOR_INTERVAL_WAVES) % ROTATION.length;
  return MUTATORS[ROTATION[index]];
}

/** Boss waves in endless: every fifth wave, so a run has landmarks. */
export const ENDLESS_BOSS_INTERVAL_WAVES = 5;

export function isEndlessBossWave(wave: number): boolean {
  return Math.max(1, Math.floor(wave)) % ENDLESS_BOSS_INTERVAL_WAVES === 0;
}

/** Endless gold grows with the wave, not just with kills. */
export function endlessWaveGold(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.round(Math.pow(safeWave, 1.45) * 14);
}
