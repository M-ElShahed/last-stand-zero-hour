import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/**
 * The engine's side of the gate balance, checked as source.
 *
 * Review's point on the gate harness: it covers the maths, and nothing covers the line in
 * `GameEngine.ts` that calls the maths. The bug that started all of this was exactly there - the
 * engine charged from a different function than the tests exercised, and every test stayed green
 * while the game flipped gates in 0.17s.
 *
 * This is deliberately a text assertion, with the trade-off stated: it breaks if the call site is
 * reformatted, and it cannot prove the numbers are right. What it can do is fail loudly if the
 * charge stops being computed from the bullet's own fire profile, if a squad bullet starts charging
 * again, or if activation stops reading the rounded value the board shows.
 */
const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');

test('the engine charges a gate from the bullet profile, through the tested module', () => {
  assert.match(
    engine,
    /import \{[^}]*gateChargePerBullet[^}]*\} from '\.\/gateBalance';/,
    'the engine must import gateChargePerBullet from the module the tests exercise'
  );
  assert.match(
    engine,
    /gateChargePerBullet\(g\.step, \{ pellets: b\.pellets, fireRate: b\.fireRate, squad: b\.isSquad \}\)/,
    'the charge must come from the bullet that hit the gate, not from the weapon in hand'
  );
});

test('a bullet that charges nothing does not charge the gate', () => {
  assert.match(
    engine,
    /const charge = gateChargePerBullet\([\s\S]{0,200}?if \(charge > 0\) \{/,
    'squad bullets come back at zero weight, so the engine must skip a zero charge rather than add it'
  );
});

test('a gate resolves at the value the board shows', () => {
  assert.match(
    engine,
    /const appliedValue = gateAppliedValue\(g\.value\);/,
    'activation must read the rounded value, or a gate reading 0 can still hand out a penalty'
  );
  assert.match(
    engine,
    /const value = gateAppliedValue\(gate\.value\);/,
    'the board and the effect must take their number from the same function'
  );
  assert.match(
    engine,
    /gateAppliedValue\(g\.value\) >= 0 \? 0x10b981 : 0xf87171/,
    'the hit particles must use the rounded value too, or the colour disagrees with the label'
  );
});

test('the gate value is clamped to the kind ceiling where it is charged', () => {
  // The clamp moved out of the loop and into `applyGateCharge`, which is where the ceiling rule is
  // now tested by behaviour. What this pins is that the one place that adds charge still goes
  // through it, so the rule cannot be bypassed by an inline Math.min.
  assert.match(
    engine,
    /g\.value = applyGateCharge\(g, charge\);/,
    'charge must go through applyGateCharge, which stops at the gate kind ceiling'
  );
  assert.doesNotMatch(
    engine,
    /g\.value = Math\.min\(gateChargeCeiling/,
    'and must not clamp inline, where no test can reach it'
  );
});
