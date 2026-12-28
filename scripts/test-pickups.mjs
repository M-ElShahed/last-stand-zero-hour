import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadPickups() {
  const src = await readFile(new URL('../src/game/pickups.ts', import.meta.url), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const mod = await loadPickups();

test('the roll covers every pickup and never returns undefined', () => {
  for (let i = 0; i <= 100; i += 1) {
    const pickup = mod.rollPickup(i / 100);
    assert.ok(pickup && typeof pickup.id === 'string', `roll ${i / 100} must resolve to a pickup`);
  }
  const ids = new Set([0, 0.2, 0.5, 0.75, 0.88, 0.97].map((r) => mod.rollPickup(r).id));
  assert.deepEqual([...ids].sort(), ['cryo', 'grenade', 'overdrive', 'repair', 'sentry']);
});

test('roll boundaries stay out of range and out-of-range input is clamped', () => {
  assert.equal(mod.rollPickup(-5).id, 'grenade');
  assert.equal(mod.rollPickup(5).id, 'sentry');
  assert.equal(mod.rollPickup(0.339).id, 'grenade');
  assert.equal(mod.rollPickup(0.341).id, 'overdrive');
  assert.equal(mod.rollPickup(0.661).id, 'cryo');
  assert.equal(mod.rollPickup(0.851).id, 'repair');
  assert.equal(mod.rollPickup(0.929).id, 'repair');
  assert.equal(mod.rollPickup(0.931).id, 'sentry');
});

test('timed pickups carry a duration and one-shot pickups do not', () => {
  const byId = Object.fromEntries(mod.PICKUPS.map((p) => [p.id, p]));
  assert.equal(byId.grenade.durationSec, 0);
  assert.equal(byId.repair.durationSec, 0);
  assert.ok(byId.overdrive.durationSec > 0);
  assert.ok(byId.cryo.durationSec > 0);
  assert.equal(byId.sentry.durationSec, 12, 'the sentry drone holds the lane for 12s');
});

test('cryo slows enemies without stopping them', () => {
  assert.ok(mod.CRYO_ENEMY_SCALE > 0.3 && mod.CRYO_ENEMY_SCALE < 1);
});

test('repair heals a meaningful but not full share of hull', () => {
  assert.ok(mod.REPAIR_HEAL_SHARE > 0.1 && mod.REPAIR_HEAL_SHARE < 0.5);
});
