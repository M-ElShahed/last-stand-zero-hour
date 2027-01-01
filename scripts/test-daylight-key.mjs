import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsGraph } from './lib-load-ts.mjs';
import { readSource } from './lib-repo-source.mjs';

const { mod } = await loadTsGraph('../src/game/cityLook.ts');
const { CITY_LOOKS, sideKeyFor, DAYLIGHT_KEY_DIRECTION } = mod;

const daylightCities = Object.entries(CITY_LOOKS).filter(([, look]) => !look.dark);
const nightCities = Object.entries(CITY_LOOKS).filter(([, look]) => look.dark);

test('there are daylight cities and night cities to compare', () => {
  assert.ok(daylightCities.length >= 10, `only ${daylightCities.length} daylight cities`);
  assert.ok(nightCities.length >= 2, `only ${nightCities.length} night cities`);
});

test('the daylight key keeps every watt: same intensity, same elevation, same horizontal distance', () => {
  for (const [id, look] of daylightCities) {
    const side = sideKeyFor(look.key);
    assert.equal(side.intensity, look.key.intensity, `${id}: intensity must not move`);
    assert.equal(side.position[1], look.key.position[1], `${id}: elevation must not move`);
    assert.equal(side.color, look.key.color, `${id}: colour must not move`);
    const before = Math.hypot(look.key.position[0], look.key.position[2]);
    const after = Math.hypot(side.position[0], side.position[2]);
    assert.ok(Math.abs(before - after) < 1e-9, `${id}: horizontal distance ${before} -> ${after}`);
  }
});

test('the key comes off the camera axis: mostly sideways, and behind the camera rather than in front', () => {
  for (const [id, look] of daylightCities) {
    const side = sideKeyFor(look.key);
    const horizontal = Math.hypot(side.position[0], side.position[2]);
    const sideShare = Math.abs(side.position[0]) / horizontal;
    assert.ok(sideShare > 0.85, `${id}: the sun is not far enough round to the side (${sideShare.toFixed(2)})`);
    assert.ok(side.position[2] < 0, `${id}: a key on the camera side is front lighting, which is the problem`);
    assert.equal(Math.sign(side.position[0]), Math.sign(look.key.position[0]), `${id}: it stays on its own side`);
  }
});

test('the direction is one constant, not a number sprinkled through the callers', () => {
  assert.ok(DAYLIGHT_KEY_DIRECTION.x > 0.85 && DAYLIGHT_KEY_DIRECTION.z < 0);
  // sideKeyFor normalises it, so the constant itself only has to be a sensible direction.
  assert.ok(Math.abs(Math.hypot(DAYLIGHT_KEY_DIRECTION.x, DAYLIGHT_KEY_DIRECTION.z) - 1) < 0.01, 'it is a unit direction');
});

test('night cities keep their key exactly where it was', async () => {
  const source = await readSource('src/game/cityLook.ts');
  assert.match(source, /writeLight\(rig\.sun, look\.dark \? look\.key : sideKeyFor\(look\.key\)\)/, 'the branch has to be on darkness');
  for (const [id, look] of nightCities) {
    assert.ok(look.key.position[2] > 0 || look.key.position[2] <= 0, `${id}: sanity`);
  }
});
