/**
 * The stage a run opens on.
 *
 * A campaign stage is always 1..15. Endless is the awkward one: the engine reports the wave as
 * `stageNumber`, so the result screen's Instant Retry hands that number back to `startMission` —
 * wave 40 comes back as stage 40. The anti-cheat session, the run metadata and the telemetry key
 * are all keyed by the stage the run opens on, and the server's allowlist only knows 1..15, so an
 * unclamped 40 meant no session, no receipt and no beacon for exactly the runs that went deep.
 */
export const CAMPAIGN_STAGE_MIN = 1;

export function clampRunStage(
  stage: number | null | undefined,
  stageCount: number,
  fallback: number = CAMPAIGN_STAGE_MIN
): number {
  const count = Math.max(CAMPAIGN_STAGE_MIN, Math.trunc(Number(stageCount)) || CAMPAIGN_STAGE_MIN);
  const raw =
    typeof stage === 'number' && Number.isFinite(stage) ? Math.trunc(stage) : Math.trunc(fallback);
  return Math.min(count, Math.max(CAMPAIGN_STAGE_MIN, raw));
}
