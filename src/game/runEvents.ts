/**
 * Events inside a run: short goals that interrupt the shooting, each asking for a different skill.
 *
 * Pure rules only - which events a stage can hold, when they start, how long they last and what they
 * pay. What they look like and how they play is in engine/RunEventSystem.ts.
 */

export type RunEventId = 'rush' | 'airdrop' | 'bounty' | 'rescue' | 'artillery' | 'truck';

export interface RunEventDef {
  id: RunEventId;
  /** First stage (or Endless wave) it can appear on. */
  minStage: number;
  seconds: number;
  target: number;
  gold: number;
  titleEn: string;
  titleAr: string;
  rewardEn: string;
  rewardAr: string;
}

const def = (
  id: RunEventId, minStage: number, seconds: number, target: number, gold: number,
  titleEn: string, titleAr: string, rewardEn: string, rewardAr: string
): RunEventDef => ({ id, minStage, seconds, target, gold, titleEn, titleAr, rewardEn, rewardAr });

/** `rush` sets its own target from the size of the horde. */
export const RUN_EVENTS: Record<RunEventId, RunEventDef> = {
  rush: def('rush', 1, 13, 5, 20, 'Horde! Cut them down', 'هجمة! اقضي عليهم', '+12% HP', '+12% صحة'),
  airdrop: def('airdrop', 1, 11, 3, 15, 'Airdrop: run over the boxes', 'إمداد: عدّي على الصناديق', '+1 grenade', '+1 قنبلة'),
  bounty: def('bounty', 2, 12, 1, 45, 'Bounty: drop the marked one', 'مطلوب: اقتل المميّز', 'bounty paid', 'المكافأة وصلت'),
  rescue: def('rescue', 3, 12, 1, 15, 'Rescue: shoot the barricade', 'إنقاذ: اكسر الحاجز', 'joined your squad', 'انضم لفرقتك'),
  artillery: def('artillery', 4, 11, 4, 25, 'Shelling: leave the red lane', 'قصف: اخرج من المسار الأحمر', '+35% ultimate', '+35% ألتيميت'),
  truck: def('truck', 5, 13, 4, 40, 'Loot truck: stop it', 'عربية الغنيمة: وقّفها', 'overdrive', 'أوفردرايف'),
};

/** Where in a campaign stage events begin, as a share of its length. The long stages hold a third. */
export const EVENT_SLOTS = [0.22, 0.5, 0.74] as const;
export const THIRD_SLOT_MIN_SEC = 70;
/** Endless: seconds between the start of one event and the next. */
export const ENDLESS_EVENT_EVERY_SEC = 32;
/** An event must be over this long before the boss walks in. */
const BOSS_MARGIN_SEC = 3;

export interface PlannedEvent {
  id: RunEventId;
  at: number;
}

/** What a tier can draw, in the order it unlocks. */
export function eventsFor(tier: number): RunEventId[] {
  return (Object.keys(RUN_EVENTS) as RunEventId[]).filter((id) => RUN_EVENTS[id].minStage <= Math.max(1, tier));
}

/**
 * The events of one campaign run. Nothing repeats inside a run while there is something else to draw,
 * and a run does not open with the event the previous run opened with.
 */
export function planRunEvents(stage: number, durationSec: number, roll: () => number, lastOpener?: RunEventId): PlannedEvent[] {
  const slots = EVENT_SLOTS.filter((_, i) => i < 2 || durationSec >= THIRD_SLOT_MIN_SEC);
  const plan: PlannedEvent[] = [];
  let pool = eventsFor(stage);
  for (const slot of slots) {
    const at = slot * durationSec;
    if (pool.length === 0) pool = eventsFor(stage).filter((id) => id !== plan[plan.length - 1]?.id);
    const fits = pool.filter((id) => at + RUN_EVENTS[id].seconds + BOSS_MARGIN_SEC <= durationSec);
    const fresh = plan.length === 0 && fits.length > 1 ? fits.filter((id) => id !== lastOpener) : fits;
    if (fresh.length === 0) continue;
    const id = fresh[Math.min(fresh.length - 1, Math.floor(roll() * fresh.length))];
    pool = pool.filter((other) => other !== id);
    plan.push({ id, at });
  }
  return plan;
}

/** One Endless event, never the same twice in a row. */
export function pickEndlessEvent(wave: number, roll: number, last?: RunEventId): RunEventId {
  const pool = eventsFor(wave + 1).filter((id) => id !== last);
  return pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))];
}
