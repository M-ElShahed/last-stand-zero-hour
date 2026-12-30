/**
 * Boss health, in one pure function.
 *
 * It lives here rather than inside `buildZombieEntity` so a script can ask "how long does a boss
 * take to kill at this point in a run" without standing up three, a renderer and a rig. The
 * engine imports it and so does `scripts/ttk-sim.mjs`, which is the point: a balance harness that
 * re-implements the formula can agree with itself and still disagree with the game.
 *
 * The numbers here are the engine's own, unchanged. What `#80ب` adds - a boss's kind and its mark
 * - are parameters with today's behaviour as the default, so the extraction on its own moves
 * nothing.
 */

/** Base health of a boss before any stage or wave scaling. */
export const BOSS_BASE_HP = 920;

/** A campaign sector boss (a mid-stage boss) is worth half a chapter boss. */
export const SECTOR_BOSS_HP_MULT = 0.5;

/** Endless waves scale enemy health by this much per wave. */
export const ENDLESS_WAVE_HP_GROWTH = 1.12;

export interface BossHpInput {
  /** Endless wave the boss spawned in. Ignored outside endless. */
  wave: number;
  runMode: 'campaign' | 'endless';
  /** Stage health scale, or 1 outside a campaign stage. */
  stageHpScale?: number;
  /** A campaign stage that ends in a chapter boss, which pays for its own base HP. */
  isChapterBoss?: boolean;
  /** Whether the run is inside a campaign stage at all. Without one the boss pays full base HP. */
  inCampaignStage?: boolean;
  /** Stage number, for the chapter-boss special case. */
  stageNumber?: number;
  /** Chapter-boss base health, when the caller has a stage-specific value. */
  chapterBossBaseHp?: number;
}

/**
 * Max HP for a boss at this point in a run, before armour or phase floors.
 *
 * `campaign` keeps the two values it has always had: a sector boss at half the base, a chapter boss
 * at its own. `endless` scales the base by the wave growth, which is the behaviour `#80ب` will
 * replace with a kind-and-mark curve.
 */
export function bossMaxHp(input: BossHpInput): number {
  const {
    wave,
    runMode,
    stageHpScale = 1,
    isChapterBoss = false,
    stageNumber,
    inCampaignStage = false,
    chapterBossBaseHp,
  } = input;
  const waveScale = runMode === 'endless' ? Math.pow(ENDLESS_WAVE_HP_GROWTH, wave - 1) : 1;
  const isLiberation = Boolean(isChapterBoss && stageNumber === 5 && runMode === 'campaign');
  const bossMult = inCampaignStage && !isChapterBoss && runMode === 'campaign' ? SECTOR_BOSS_HP_MULT : 1.0;
  const base = isLiberation && chapterBossBaseHp !== undefined ? chapterBossBaseHp : BOSS_BASE_HP * bossMult;
  return Math.round(base * stageHpScale * waveScale);
}

/** The stage fields the boss formula reads. A subset of the campaign stage row. */
export interface BossStageLike {
  stage: number;
  zombieHpScale: number;
  isChapterBoss?: boolean;
}

/**
 * The whole boss question for a spawn, from the stage it spawned in.
 *
 * The mapping from a stage row to the formula's inputs lives here, next to the formula, because the
 * last bug in this area was a mapping error at the call site: passing "this is a chapter boss" as
 * "this is the liberation boss" halved every chapter boss after stage five. A harness that builds
 * the inputs itself cannot see that; one that calls this function with a real stage row can.
 */
export function bossHpForStage(
  stage: BossStageLike | null,
  runMode: 'campaign' | 'endless',
  wave: number,
  chapterBossBaseHp?: number
): number {
  return bossMaxHp({
    wave,
    runMode,
    stageHpScale: stage ? stage.zombieHpScale : 1,
    isChapterBoss: Boolean(stage?.isChapterBoss),
    stageNumber: stage?.stage,
    inCampaignStage: Boolean(stage),
    chapterBossBaseHp,
  });
}
