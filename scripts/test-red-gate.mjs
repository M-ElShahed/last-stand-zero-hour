import test from 'node:test';
import assert from 'node:assert/strict';

const {
  RED_GATE_START_MAX,
  RED_GATE_START_MIN,
  RED_GATE_START_RAMP_STAGES,
  redGateStartMagnitude,
  redGateStartValue,
} = await import('../src/game/redGate.ts');
const { gateFlipSeconds } = await import('../src/game/gateBalance.ts');

// The rifle the game ships, at its real fire rate.
const rifle = { pellets: 1, fireRate: 5.8 };

test('a red gate starts further from zero as the stage climbs, and stops at the ceiling', () => {
  let previous = 0;
  for (let stage = 1; stage <= 15; stage++) {
    const magnitude = redGateStartMagnitude(stage);
    assert.ok(magnitude >= previous, `stage ${stage} starts at ${magnitude}, less than stage ${stage - 1}`);
    previous = magnitude;
  }
  assert.equal(redGateStartMagnitude(1), RED_GATE_START_MIN);
  assert.equal(redGateStartMagnitude(15), RED_GATE_START_MAX);
  assert.equal(redGateStartMagnitude(1), 10);
  assert.equal(redGateStartMagnitude(RED_GATE_START_RAMP_STAGES), 30);
  // Flat after the ramp: a stage 12 run poses the same red gate as a stage 10 run.
  assert.equal(redGateStartMagnitude(10), redGateStartMagnitude(12));
  // And it does climb in between rather than jumping.
  for (let stage = 2; stage <= RED_GATE_START_RAMP_STAGES; stage++) {
    const delta = redGateStartMagnitude(stage) - redGateStartMagnitude(stage - 1);
    assert.ok(delta >= 1 && delta <= 3, `stage ${stage} jumps by ${delta}, which is not a ramp`);
  }
});

/**
 * The number the change is about: at the gate balance's 7.5 charge a second, a red gate has to take
 * long enough to clear that shooting it is a decision, and short enough that it is still a choice
 * made on the move.
 */
test('clearing a red gate takes between 1.33 and 4.00 seconds at the reference rate', () => {
  for (let stage = 1; stage <= 15; stage++) {
    const value = redGateStartValue(stage);
    const seconds = gateFlipSeconds(value, 5, rifle);
    assert.ok(seconds >= 1.33 - 1e-9, `stage ${stage} clears in ${seconds.toFixed(2)}s, under 1.33s`);
    assert.ok(seconds <= 4.0 + 1e-9, `stage ${stage} clears in ${seconds.toFixed(2)}s, over 4.00s`);
  }
});

test('the value is always negative and a whole number', () => {
  for (let stage = 1; stage <= 15; stage++) {
    const value = redGateStartValue(stage);
    assert.ok(value < 0, `stage ${stage} produced ${value}, which is not a red gate`);
    assert.equal(Number.isInteger(Math.abs(value)), true, `stage ${stage} produced ${value}, not a whole number`);
  }
});

test('a broken stage reads as stage 1 rather than a zero or a negative gate', () => {
  for (const stage of [0, -3, NaN, 999, 2.7]) {
    const magnitude = redGateStartMagnitude(stage);
    assert.ok(Number.isFinite(magnitude) && magnitude >= RED_GATE_START_MIN && magnitude <= RED_GATE_START_MAX);
  }
  assert.equal(redGateStartMagnitude(0), RED_GATE_START_MIN);
  assert.equal(redGateStartMagnitude(2.7), redGateStartMagnitude(2));
});

test('stage 5 starts its red gate at 19, so a retune cannot slip through unnoticed', () => {
  // Pinned because it is the number the ramp is judged by: stage 5 is the last campaign stage most
  // players see, and a change here is a change to what the run feels like at its hardest.
  assert.equal(redGateStartMagnitude(5), 19);
});
