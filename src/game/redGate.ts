/**
 * How red the "both lanes are red" gate pair starts, by stage.
 *
 * From stage 2 the encounter director sometimes makes both lanes start red, so a player who does
 * not shoot one open has to walk into a penalty. That value was the constant -10 at every stage,
 * which meant a stage 10 run posed the same decision as a stage 2 run: clear it in 1.33 seconds or
 * take the hit.
 *
 * The magnitude now climbs with the stage, in whole numbers so the board reads a number a player
 * can use, and it stops at 30. The cap is the interesting number: at 7.5 charge a second (the gate
 * balance's reference rate) a -30 gate takes 4.00s of sustained fire to clear, which is where the
 * choice stops being a reflex and starts being a decision. The ramp is linear from stage 1 to
 * stage 10 and flat after it:
 *
 *   stage 1   -10   1.33s
 *   stage 3   -14   1.87s
 *   stage 5   -19   2.53s
 *   stage 7   -23   3.07s
 *   stage 10+ -30   4.00s
 *
 * Endless passes its wave in the same slot, so the ramp is the same ramp.
 */

/** A red gate starts at least this far from zero, whatever the stage. */
export const RED_GATE_START_MIN = 10;
/** And never further than this: 4.00s of fire at the reference rate. */
export const RED_GATE_START_MAX = 30;
/** The stage at which the ramp reaches its ceiling. */
export const RED_GATE_START_RAMP_STAGES = 10;

const bounded = (stage: number) => {
  if (!Number.isFinite(stage)) return 1;
  return Math.min(15, Math.max(1, Math.floor(stage)));
};

/**
 * The magnitude a red gate starts at on this stage, always positive.
 * Stage 1 is the floor; the ramp reaches the ceiling at RED_GATE_START_RAMP_STAGES (10) and stays
 * there.
 */
export function redGateStartMagnitude(stage: number): number {
  const s = bounded(stage);
  const span = RED_GATE_START_MAX - RED_GATE_START_MIN;
  const climbed = (span * Math.min(s - 1, RED_GATE_START_RAMP_STAGES - 1)) / (RED_GATE_START_RAMP_STAGES - 1);
  const magnitude = Math.round(RED_GATE_START_MIN + climbed);
  return Math.min(RED_GATE_START_MAX, Math.max(RED_GATE_START_MIN, magnitude));
}

/** The value a red gate is spawned with: negative, and the magnitude above. */
export function redGateStartValue(stage: number): number {
  return -redGateStartMagnitude(stage);
}
