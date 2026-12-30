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
    /import \{[^}]*applyBulletToGate[^}]*\} from '\.\/gateBalance';/,
    'the engine must import the gate-charge function from the module the tests exercise'
  );
  assert.match(
    engine,
    /applyBulletToGate\(\{[\s\S]{0,200}?pellets: b\.pellets,[\s\S]{0,80}?fireRate: b\.fireRate,[\s\S]{0,80}?squad: b\.isSquad,/,
    'the charge must come from the bullet that hit the gate, not from the weapon in hand'
  );
  assert.match(
    engine,
    /g\.value = hit\.value;/,
    'the engine must take the value the tested function returns, not recompute it'
  );
});

test('a bullet that charges nothing does not charge the gate', () => {
  assert.match(
    engine,
    /const hit = applyBulletToGate\([\s\S]{0,400}?if \(hit\.charge > 0\) \{/,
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

test('the gate value is clamped to the kind ceiling where it is charged', async () => {
  const gateBalance = await readFile(new URL('../src/game/gateBalance.ts', import.meta.url), 'utf8');
  assert.match(
    gateBalance,
    /const next = Math\.min\(gateChargeCeiling\(kind\), current \+ charge\);/,
    'charge must stop at the gate kind ceiling, in the one place that adds it'
  );
  assert.doesNotMatch(
    engine,
    /g\.value = Math\.min\(/,
    'the engine must not clamp on its own: two places that add charge is how they drift apart'
  );
});
