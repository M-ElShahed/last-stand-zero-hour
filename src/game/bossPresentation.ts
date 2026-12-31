/**
 * How a boss reads on screen, by kind, in one place.
 *
 * Endless puts two bosses through the same `type: 'boss'`: a mini-boss every two minutes, a main
 * boss every five. Everything downstream used to treat them as one thing, so a mini-boss walked in
 * with no call at all, at the main boss's size, and died with the main boss's blast and
 * slow-motion. The player could not tell it from the big one, and the arrival was a sound and a
 * buzz at the horizon.
 *
 * `type` stays `'boss'` on purpose. It drives damage, armour, knockback and the phase table, and
 * changing it in fifty-five places to change a colour is how a balance change gets smuggled in as a
 * rename. The discriminator is `bossEndlessKind`, which the clock already stamps at spawn, and this
 * file is where the drawing code reads it.
 *
 * Campaign bosses (`sector`, `liberation`) come back with today's numbers unchanged, so nothing
 * about a campaign boss moves.
 */
import { bossMarkLabel } from './endlessClock';
import type { BossKind } from './bossPhases';

/**
 * How a boss announces itself when it walks on.
 *
 * There is no banner. A banner above the boss bar is a panel that grows upward into the road, and
 * the boss walks in behind it: measured on a 390-wide screen at the arrival frame, the mini-boss's
 * body sat from y 60 to 153 with the panel covering 65 to 153, so 88 of its 93 pixels were behind
 * the thing announcing it. The announcement hid what it was announcing, which is a worse version of
 * the problem it was written to fix.
 *
 * The bar already carries the boss's name, and the name is now the only place the kind is said. A
 * flash on that name costs no height and covers no road.
 */
export interface BossArrival {
  /** Seconds the name on the health bar holds its arrival highlight. */
  flashSec: number;
  /** The name on the boss health bar. */
  barName: string;
}

/** The moment a boss dies: the blast, the slow-motion and the haptic. */
export interface BossDeath {
  radius: number;
  damage: number;
  color: number;
  slowMoSec: number;
  haptic: number[];
}

/** A mini-boss is the same body at this fraction of the main boss's size. */
export const MINI_BOSS_RIG_SCALE = 0.72;

/**
 * The rig multiplier for this kind, applied on top of the archetype's own scale.
 *
 * A mini-boss is meant to read as a smaller thing than the main boss at the same distance, which
 * is the one cue that survives a phone screen and a crowd. Size alone is not enough, which is why
 * the arrival line and the bar name say it too.
 */
export function bossRigScaleMult(kind: BossKind): number {
  return kind === 'mini' ? MINI_BOSS_RIG_SCALE : 1;
}

/**
 * The arrival flash and the bar name for a boss of this kind.
 *
 * `mark` is the boss's ordinal within its kind, so the main boss reads "Mk II" instead of being
 * one anonymous boss after another. Campaign kinds get no flash: they already announce themselves
 * with the chapter boss's name through their own path.
 */
export function bossArrival(kind: BossKind, mark = 1, chapterBossName = ''): BossArrival {
  if (kind === 'mini') {
    return { flashSec: 2, barName: 'MINI-BOSS' };
  }
  if (kind === 'main') {
    return { flashSec: 2.6, barName: `BOSS Mk ${bossMarkLabel(mark)}` };
  }
  return { flashSec: 0, barName: chapterBossName };
}

/**
 * The death of a boss of this kind.
 *
 * Everything except `mini` keeps the numbers the engine has always used, so the campaign boss and
 * the Endless main boss die exactly as they did. A mini-boss dies smaller and shorter: the point of
 * the distinction is that the player sees which one they just killed.
 */
export function bossDeath(kind: BossKind): BossDeath {
  if (kind === 'mini') {
    return { radius: 3.6, damage: 90, color: 0xff8a3d, slowMoSec: 0.3, haptic: [30, 20, 50] };
  }
  return { radius: 6, damage: 200, color: 0xff2a55, slowMoSec: 0.75, haptic: [50, 30, 80] };
}
