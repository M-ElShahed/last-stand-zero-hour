/**
 * Per-level tower rosters.
 *
 * Each stage hands the player a fixed set of towers. The player never picks from a menu:
 * the level decides, so a level that sends flyers always ships anti-air towers and a level
 * that sends armoured tanks always ships something that can crack armour.
 *
 * Kept in its own module with no runtime imports so the rules can be tested directly.
 */

import type { CfRangedTowerKind } from './CrownfallTactics';

export interface CfStageLoadout {
  roster: CfRangedTowerKind[];
  /** Level sends flying raiders, which only air-capable towers engage well. */
  airWaves: boolean;
}

export const CF_STAGE_TOWERS: CfStageLoadout[] = [
  { roster: ['tower', 'cannon', 'frost'], airWaves: false }, // 1 - the Wave 1 slice: archer, cannon, frost
  { roster: ['tower', 'cannon'], airWaves: false }, // 2 - armoured tanks arrive, cannon answers
  { roster: ['tower', 'cannon', 'frost'], airWaves: true }, // 3 - first flyers
  { roster: ['watch', 'cannon'], airWaves: true }, // 4 - anti-air watch towers + anti-tank cannon
  { roster: ['ballista', 'watch'], airWaves: true }, // 5 - boss: piercing ballista + anti-air
  { roster: ['tower', 'cannon', 'watch'], airWaves: true }, // 6
  { roster: ['mage', 'ballista'], airWaves: false }, // 7 - ground armour only
  { roster: ['frost', 'cannon', 'watch'], airWaves: true }, // 8
  { roster: ['ballista', 'tower', 'cannon'], airWaves: false }, // 9
  { roster: ['watch', 'ballista', 'frost'], airWaves: true }, // 10 - boss with flyers
  { roster: ['tower', 'cannon'], airWaves: false }, // 11
  { roster: ['mage', 'watch', 'cannon'], airWaves: true }, // 12
  { roster: ['ballista', 'frost', 'watch'], airWaves: true }, // 13
  { roster: ['cannon', 'tower', 'mage'], airWaves: false }, // 14
  { roster: ['watch', 'ballista', 'cannon', 'tower'], airWaves: true }, // 15 - final siege
];
