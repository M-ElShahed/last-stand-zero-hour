/**
 * The Endless run's clock, kept out of the engine so the cadence can be tested in seconds.
 *
 * Endless used to derive its wave from a single expression inside the combat loop, so the only
 * thing a player could read was the wave number, and the boss cadence was whatever that expression
 * happened to imply. Here the run's timeline is a value: given the elapsed seconds, it says the
 * wave, when the next mini-boss and main boss are due, and which main boss mark is up.
 */

/** Seconds per wave. */
export const ENDLESS_WAVE_SEC = 20;
/** A mini-boss is due on every multiple of this, in seconds of run time. */
export const ENDLESS_MINI_BOSS_SEC = 120;
/** A main boss is due on every multiple of this. A main boss wins when both land together. */
export const ENDLESS_MAIN_BOSS_SEC = 300;
/** No player input for this long stops the run's clock, so an idle player cannot escalate. */
export const ENDLESS_AFK_SEC = 12;

export type BossKind = 'mini' | 'main';

export interface BossEvent {
  /** Run time, in seconds, at which the boss is due. */
  at: number;
  kind: BossKind;
  /** 1-based mark for main bosses: 1 is Mk I, 2 is Mk II. Mini-bosses carry their ordinal too. */
  mark: number;
}

export interface EndlessClock {
  /** 1-based wave number at this elapsed time. */
  wave: number;
  /** Seconds until the next boss of either kind, never negative. */
  nextBossInSec: number;
  nextBossKind: BossKind;
  /** Which main boss is next, 1-based, so the HUD can say Mk II. */
  nextMainBossMark: number;
  /** Run time as MM:SS, which is what the HUD shows. */
  clock: string;
}

const atLeast0 = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/**
 * Every boss due in `(fromSec, toSec]`. A main boss and a mini-boss landing on the same second
 * produce one event, the main one: two bosses at once is not a difficulty step, it is a bug the
 * player sees.
 */
export function bossEventsBetween(fromSec: number, toSec: number): BossEvent[] {
  const from = atLeast0(fromSec);
  const to = atLeast0(toSec);
  if (to <= from) return [];
  const events: BossEvent[] = [];
  for (let at = Math.floor(from / ENDLESS_MINI_BOSS_SEC) * ENDLESS_MINI_BOSS_SEC + ENDLESS_MINI_BOSS_SEC; at <= to; at += ENDLESS_MINI_BOSS_SEC) {
    const isMain = at % ENDLESS_MAIN_BOSS_SEC === 0;
    events.push({
      at,
      kind: isMain ? 'main' : 'mini',
      mark: isMain ? at / ENDLESS_MAIN_BOSS_SEC : at / ENDLESS_MINI_BOSS_SEC,
    });
  }
  // Main bosses that do not coincide with a mini-boss multiple still have to fire.
  for (let at = Math.floor(from / ENDLESS_MAIN_BOSS_SEC) * ENDLESS_MAIN_BOSS_SEC + ENDLESS_MAIN_BOSS_SEC; at <= to; at += ENDLESS_MAIN_BOSS_SEC) {
    if (at % ENDLESS_MINI_BOSS_SEC === 0) continue;
    events.push({ at, kind: 'main', mark: at / ENDLESS_MAIN_BOSS_SEC });
  }
  return events.sort((a, b) => a.at - b.at);
}

/** MM:SS, the form the HUD shows. Hours are folded into minutes so the width never changes. */
export function formatClock(elapsedSec: number): string {
  const total = Math.floor(atLeast0(elapsedSec));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Roman marks for main bosses: 1 → I, 2 → II, 4 → IV. Falls back to the number past ten. */
export function bossMarkLabel(mark: number): string {
  const numerals: [number, string][] = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  if (!Number.isFinite(mark) || mark < 1) return 'I';
  let remaining = Math.floor(mark);
  if (remaining > 10) return String(remaining);
  let out = '';
  for (const [value, glyph] of numerals) {
    while (remaining >= value) {
      out += glyph;
      remaining -= value;
    }
  }
  return out;
}

export function endlessClockAt(elapsedSec: number): EndlessClock {
  const elapsed = atLeast0(elapsedSec);
  const wave = Math.floor(elapsed / ENDLESS_WAVE_SEC) + 1;
  const [next] = bossEventsBetween(elapsed, elapsed + ENDLESS_MAIN_BOSS_SEC + ENDLESS_MINI_BOSS_SEC);
  const nextMainIndex = Math.floor(elapsed / ENDLESS_MAIN_BOSS_SEC) + 1;
  return {
    wave,
    nextBossInSec: next ? Math.max(0, next.at - elapsed) : 0,
    nextBossKind: next ? next.kind : 'main',
    nextMainBossMark: nextMainIndex,
    clock: formatClock(elapsed),
  };
}

export interface ClockGate {
  /** The run is paused by the player. */
  paused: boolean;
  /** The player has given no input for ENDLESS_AFK_SEC, so escalation must not advance. */
  idle: boolean;
}

/**
 * The run's elapsed time after one frame.
 *
 * Pausing banks nothing: while paused no time accrues, so a player who pauses for a minute comes
 * back to the wave they left, not one they never fought. The same rule covers an idle player in
 * Endless, whose clock stops rather than escalating them to a boss they are not fighting.
 */
export function advanceRunClock(elapsedSec: number, dtSec: number, gate: ClockGate): number {
  const elapsed = atLeast0(elapsedSec);
  const dt = atLeast0(dtSec);
  if (gate.paused || gate.idle) return elapsed;
  return elapsed + dt;
}

/** True when the player has been silent long enough for the Endless clock to stop. */
export function isIdle(sinceInputSec: number): boolean {
  return atLeast0(sinceInputSec) >= ENDLESS_AFK_SEC;
}

/**
 * The slice of a frame the simulation is allowed to advance by.
 *
 * Zero while the Endless clock is stopped for a quiet player, because a stopped clock that the rest of
 * the simulation ignores is not a stopped run - it is a frozen wave with the damage, kills, gold and
 * combo still running, which pays a player for putting the phone down. Campaign is untouched: its
 * stages end on their timer.
 */
export function simulationDt(
  dtSec: number,
  options: { runMode: 'campaign' | 'endless'; idle: boolean }
): number {
  if (options.runMode === 'endless' && options.idle) return 0;
  return atLeast0(dtSec);
}
