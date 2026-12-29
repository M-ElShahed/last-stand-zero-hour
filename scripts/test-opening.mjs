import test from 'node:test';
import assert from 'node:assert/strict';

const {
  OPENING_CALM_FLOOR_STAGE,
  OPENING_CALM_MAX_SEC,
  OPENING_CALM_MIN_SEC,
  OPENING_HARDCORE_PENALTY_SEC,
  openingCalmSec,
} = await import('../src/game/opening.ts');

/**
 * A run opened with 0.65s of empty road, which is a reaction rather than a decision. The calm now
 * has to be long enough to read the lane and aim.
 */
test('the opening calm is between 1.5 and 2.5 seconds on every stage', () => {
  assert.equal(OPENING_CALM_MIN_SEC, 1.5);
  assert.equal(OPENING_CALM_MAX_SEC, 2.5);
  for (let stage = 1; stage <= 15; stage++) {
    const calm = openingCalmSec(stage);
    assert.ok(calm >= 1.5 - 1e-9 && calm <= 2.5 + 1e-9, `stage ${stage} gave ${calm}`);
  }
});

test('the opening stage gets the full calm and it eases to the floor', () => {
  assert.equal(openingCalmSec(1), 2.5);
  assert.ok(openingCalmSec(3) < openingCalmSec(1), 'the calm shortens as the campaign moves');
  assert.equal(openingCalmSec(OPENING_CALM_FLOOR_STAGE), 1.5);
  assert.equal(openingCalmSec(15), 1.5, 'it stays at the floor past the floor stage');
});

test('hardcore takes half a second and never goes below the floor', () => {
  assert.equal(openingCalmSec(1, true), 2.5 - OPENING_HARDCORE_PENALTY_SEC);
  assert.equal(openingCalmSec(10, true), 1.5, 'hardcore on a late stage is still the floor');
  assert.ok(openingCalmSec(10, true) >= OPENING_CALM_MIN_SEC);
});

test('a nonsense stage reads as the first one', () => {
  for (const stage of [0, -3, NaN]) {
    assert.equal(openingCalmSec(stage), OPENING_CALM_MAX_SEC, `stage ${stage} must open like stage 1`);
  }
});
