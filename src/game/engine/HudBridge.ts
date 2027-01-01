import * as THREE from 'three';
import { bossMarkLabel, endlessClockAt } from '../endlessClock';
import type { ChapterTheme } from '../data';
import { resolveBossPhase, BOSS_PHASES, type BossKind } from '../bossPhases';
import { getStageObjective, calculateObjectiveProgress } from '../stageObjectives';
import type { AmmoConfig, AmmoState } from '../weaponAmmo';
import { MUTATORS, type MutatorDef, type MutatorId } from '../mutators';
import type { HumanoidRig } from '../characterMesh';
import type { ZombieEntity } from './entityTypes';
import type { RunEventHud } from './RunEventSystem';
import { bossArrival } from '../bossPresentation';

/**
 * The combat HUD snapshot and the one function that builds it.
 *
 * Moved out of GameEngine.ts by PR 1B. Every number, threshold and string is unchanged; the engine's
 * fields arrive in one object instead of off `this`, which is what puts the renderer's whole contract
 * in one file.
 */

export interface CombatHudSnapshot {
  hp: number;
  maxHp: number;
  squadCount: number;
  kills: number;
  progress: number;
  wave: number;
  ultimateCharge: number;
  ultimateActiveSec: number;
  grenades: number;
  bossName: string | null;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: 1 | 2 | 3;
  bossPhaseMax: 1 | 2 | 3;
  bossPhaseShielded: boolean;
  bossAgeEnrage: boolean;
  bossBanner: string | null;
  /** Seconds the boss's name keeps its arrival highlight. Adds no height to the bar. */
  bossArrivalSec: number;
  /** One-line counter hint for an archetype's first appearance, or null. */
  spotlightHintEn: string | null;
  spotlightHintAr: string | null;
  bossEnraged: boolean;
  bossEnrageLeft: number;
  activeBuffs: string[];
  overdriveSec: number;
  weaponJammedSec: number;
  hardcore: boolean;
  combo: number;
  objectiveTitleEn: string;
  objectiveTitleAr: string;
  objectiveProgress: number;
  objectiveTarget: number;
  objectiveComplete: boolean;
  objectiveEnabled: boolean;
  /** The event running on the road, or its result for a moment after. */
  event: RunEventHud | null;
  /** The hero who joined the squad a moment ago. */
  recruitId: string | null;
  /** Rounds left in the magazine, and its size, for the ammo readout. */
  ammoInMagazine: number;
  ammoMagazineSize: number;
  ammoReloading: boolean;
  /** Seconds left on the reload, one decimal, 0 when not reloading. */
  ammoReloadSecLeft: number;
  /** 0..1 lateral dodge dash cooldown readiness. */
  dodgeReadiness: number;
  /** Active Endless mutator id & labels (`'none'` in campaign or opening waves). */
  mutatorId: MutatorId;
  mutatorLabelEn: string;
  mutatorLabelAr: string;
  mutatorColorHex: string;
  /** True while a perk drop is owed, so the HUD chip is up. */
  perkReady: boolean;
  /** Endless run clock as MM:SS; empty in campaign, which has its own stage timer. */
  runClock: string;
  /** Seconds until the next Endless boss, and which kind it is. */
  nextBossInSec: number;
  nextBossKind: 'mini' | 'main';
  /** Roman mark of the next main boss, so the HUD can say Mk II. */
  nextBossMark: string;
  /** Which mode the run is in, so the HUD can show Endless-only readouts. */
  runMode: 'campaign' | 'endless';
}

export interface HudSource {
  hp: number;
  maxHp: number;
  squadRigs: HumanoidRig[];
  kills: number;
  wave: number;
  ultimateCharge: number;
  ultimateActiveSec: number;
  grenades: number;
  combo: number;
  hardcore: boolean;
  overdriveSec: number;
  weaponJammedSec: number;
  fireRateMult: number;
  damageMult: number;
  explosiveAmmo: boolean;
  runMode: 'campaign' | 'endless';
  runTime: number;
  bestSquad: number;
  bossKilledThisRun: boolean;
  maxCombo: number;
  currentStage: { stage: number; durationSec: number; isChapterBoss?: boolean } | null;
  currentChapter: ChapterTheme;
  bossEntity: ZombieEntity | null;
  bossBanner: string | null;
  bossArrivalSec: number;
  spotlightHintEn: string | null;
  spotlightHintAr: string | null;
  playerX: number;
  playerZ: number;
  camera: THREE.PerspectiveCamera;
  ammo: AmmoState;
  ammoConfig: AmmoConfig;
  dodgeReadiness: number;
  mutator?: MutatorDef;
  /** A perk drop is owed: the HUD shows the chip that opens the picker. */
  perkReady?: boolean;
  event?: RunEventHud | null;
  recruitId?: string | null;
}


export function buildHudSnapshot(src: HudSource): CombatHudSnapshot {
  const buffs: string[] = [];
  if (src.fireRateMult > 1.05) buffs.push(`ROF +${Math.round((src.fireRateMult - 1) * 100)}%`);
  if (src.fireRateMult < 0.95) buffs.push(`ROF ${Math.round((src.fireRateMult - 1) * 100)}%`);
  if (src.damageMult > 1.05) buffs.push(`DMG +${Math.round((src.damageMult - 1) * 100)}%`);
  if (src.damageMult < 0.95) buffs.push(`DMG ${Math.round((src.damageMult - 1) * 100)}%`);
  if (src.explosiveAmmo) buffs.push('BLAST AMMO');

  const progress =
    src.runMode === 'endless'
      ? (src.runTime % 20) / 20
      : Math.min(1, src.runTime / (src.currentStage?.durationSec || 45));

  const objective = getStageObjective(src.currentStage?.stage || 1);
  const objectiveProgress = calculateObjectiveProgress(objective, {
    kills: src.kills,
    bestSquad: src.bestSquad,
    elapsedSec: src.runTime,
    bossKilled: src.bossKilledThisRun,
    maxCombo: src.maxCombo,
  });

  const bossAge = src.bossEntity?.bossAge || 0;
  const bossKind: BossKind = src.currentStage?.isChapterBoss ? 'liberation' : 'sector';
  const bossPhaseSpec = src.bossEntity
    ? resolveBossPhase(bossKind, Math.max(0, src.bossEntity.hp / Math.max(1, src.bossEntity.maxHp)))
    : BOSS_PHASES[bossKind][0];
  const bossPhaseMax = (BOSS_PHASES[bossKind][BOSS_PHASES[bossKind].length - 1]?.phase ?? 2) as 1 | 2 | 3;
  const bossEnrageLeft = src.bossEntity && bossPhaseSpec.ageEnrage ? Math.max(0, Math.ceil(28 - bossAge)) : 0;

  const endlessClock = endlessClockAt(src.runTime);
  const endlessActive = src.runMode === 'endless';

  return {
    hp: Math.ceil(src.hp),
    maxHp: src.maxHp,
    squadCount: 1 + src.squadRigs.length,
    kills: src.kills,
    progress,
    wave: src.wave,
    ultimateCharge: Math.floor(src.ultimateCharge),
    ultimateActiveSec: Number(src.ultimateActiveSec.toFixed(1)),
    grenades: src.grenades,
    // An Endless boss is a mini-boss or a main boss, not the chapter boss of whatever campaign the
    // player happens to be carrying: the bar said the campaign name for every Endless boss, so the
    // one piece of text that could have told the player which boss this is told them something else.
    bossName: src.bossEntity
      ? src.bossEntity.bossEndlessKind
        ? bossArrival(src.bossEntity.bossEndlessKind, src.bossEntity.bossEndlessMark ?? 1).barName
        : src.currentChapter.bossNameEn
      : null,
    bossHp: src.bossEntity ? Math.max(0, Math.ceil(src.bossEntity.hp)) : 0,
    bossMaxHp: src.bossEntity ? src.bossEntity.maxHp : 0,
    bossPhase: src.bossEntity?.bossPhase ?? bossPhaseSpec.phase,
    bossPhaseMax,
    bossPhaseShielded: Boolean(src.bossEntity?.bossPhaseShielded),
    bossAgeEnrage: bossPhaseSpec.ageEnrage,
    bossBanner: src.bossBanner,
    bossArrivalSec: src.bossArrivalSec,
    spotlightHintEn: src.spotlightHintEn,
    spotlightHintAr: src.spotlightHintAr,
    bossEnraged: Boolean(src.bossEntity?.bossEnraged),
    bossEnrageLeft,
    activeBuffs: buffs,
    overdriveSec: Number(src.overdriveSec.toFixed(1)),
    weaponJammedSec: Number(src.weaponJammedSec.toFixed(1)),
    hardcore: src.hardcore,
    combo: src.combo,
    objectiveTitleEn: objective.titleEn,
    objectiveTitleAr: objective.titleAr,
    objectiveProgress: objectiveProgress.value,
    objectiveTarget: objectiveProgress.target,
    objectiveComplete: objectiveProgress.complete,
    runMode: src.runMode,
    runClock: endlessActive ? endlessClock.clock : '',
    nextBossInSec: endlessActive ? Math.ceil(endlessClock.nextBossInSec) : 0,
    nextBossKind: endlessClock.nextBossKind,
    nextBossMark: bossMarkLabel(endlessClock.nextMainBossMark),
    objectiveEnabled: src.runMode === 'campaign',
    ammoInMagazine: src.ammo.inMagazine,
    ammoMagazineSize: src.ammoConfig.magazineSize,
    ammoReloading: src.ammo.reloading,
    ammoReloadSecLeft: Number(Math.max(0, src.ammo.reloadRemaining).toFixed(1)),
    dodgeReadiness: src.dodgeReadiness,
    mutatorId: (src.mutator ?? MUTATORS.none).id,
    mutatorLabelEn: (src.mutator ?? MUTATORS.none).labelEn,
    mutatorLabelAr: (src.mutator ?? MUTATORS.none).labelAr,
    mutatorColorHex: (src.mutator ?? MUTATORS.none).colorHex,
    perkReady: Boolean(src.perkReady),
    event: src.event ?? null,
    recruitId: src.recruitId ?? null,
  };
}
