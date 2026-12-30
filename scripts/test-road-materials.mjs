import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { BARRIER_PROFILE, POLE_PROFILE, ROAD_PROFILE, ROAD_PROFILE_WET, SIDEWALK_PROFILE } = await import(
  '../src/game/roadMaterials.ts'
);

/**
 * Under the daylight sun the bridge read flat: the concrete kerb and the galvanised guardrail were
 * both `metalness 0.12, roughness 0.78`, so the rail had no highlight to catch and the kerb looked
 * like painted card. These assert the property that makes each surface read as its material, not a
 * number copied from the code.
 */
const inRange = (value, lo, hi) => typeof value === 'number' && value >= lo && value <= hi;

test('metal surfaces are metallic and concrete is not', () => {
  assert.ok(inRange(POLE_PROFILE.metalness, 0.6, 1), `painted steel at ${POLE_PROFILE.metalness}`);
  assert.ok(inRange(BARRIER_PROFILE.metalness, 0.25, 1), `galvanised rail at ${BARRIER_PROFILE.metalness}`);
  assert.ok(inRange(SIDEWALK_PROFILE.metalness, 0, 0.1), `concrete is not a conductor: ${SIDEWALK_PROFILE.metalness}`);
  assert.ok(
    SIDEWALK_PROFILE.roughness > BARRIER_PROFILE.roughness,
    'concrete has to be rougher than the steel beside it, or both read as the same surface'
  );
});

test('a wet road is glossier than a dry one, and neither is a mirror', () => {
  assert.ok(ROAD_PROFILE_WET.roughness < ROAD_PROFILE.roughness, 'wet asphalt is glossier');
  assert.ok(ROAD_PROFILE_WET.metalness > ROAD_PROFILE.metalness, 'and reflects more');
  for (const profile of [ROAD_PROFILE, ROAD_PROFILE_WET, SIDEWALK_PROFILE, BARRIER_PROFILE, POLE_PROFILE]) {
    assert.ok(inRange(profile.roughness, 0.05, 1), `roughness ${profile.roughness} is outside a usable range`);
    assert.ok(inRange(profile.metalness, 0, 1), `metalness ${profile.metalness} is outside 0..1`);
  }
});

test('the road builder reads the profiles instead of repeating them', async () => {
  const env = await readFile(new URL('../src/game/environment.ts', import.meta.url), 'utf8');
  assert.match(env, /from '\.\/roadMaterials'/, 'the profiles must come from the module the test reads');
  assert.match(env, /roughness: BARRIER_PROFILE\.roughness/);
  assert.match(env, /metalness: POLE_PROFILE\.metalness/);
  assert.doesNotMatch(
    env,
    /metalness: 0\.12,/,
    'the flat two-surface value that made the rail and the kerb look the same must be gone'
  );
});
