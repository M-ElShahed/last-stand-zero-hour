import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { SHADOW_FOCUS_Z, SHADOW_FRUSTUM_HALF, shadowFilterFor, contactShadowFor } = await import(
  '../src/game/lighting.ts'
);

test('both tiers that draw shadows get the soft filter', () => {
  assert.equal(shadowFilterFor(true), 'soft', 'a tier that draws shadows must draw soft ones');
  assert.equal(shadowFilterFor(false), 'hard', 'a tier with no shadows keeps the unused hard setting');
});

test('the painted contact shadow follows the time of day, not just the shadow setting', () => {
  // This rule was absolute until the daylight pass: hidden whenever real shadows were on, because two
  // shadows under one body stacked into a smear. That held at night. In daylight the city's key sits on
  // the camera side of the hero, so its cast shadow lands behind him and the frame has none - so the
  // painted disc carries it, tight and at half strength.
  const night = contactShadowFor(true, false);
  assert.equal(night.visible, false, 'at night the sun does the work and the painted one would smear');
  const day = contactShadowFor(true, true);
  assert.equal(day.visible, true, 'in daylight the cast shadow is behind him, so the painted one draws');
  assert.ok(day.opacity < 1 && day.opacity > 0, `half strength, not full: ${day.opacity}`);
  assert.ok(day.scale < 1, `and tighter than the real thing: ${day.scale}`);
  const none = contactShadowFor(false, false);
  assert.equal(none.visible, true, 'with no real shadow the painted one is all there is');
  assert.equal(none.opacity, 1, 'and at full strength');
  assert.equal(none.scale, 1);
});

test('the shadow camera is aimed at the fight, not at the origin', () => {
  assert.ok(SHADOW_FOCUS_Z < 0, 'the squad and the zombies walk in front of the hero, at negative z');
  assert.ok(SHADOW_FRUSTUM_HALF > Math.abs(SHADOW_FOCUS_Z) / 2, 'the frustum has to reach past the fight');
});

test('the engine reads the rig from the module rather than repeating its numbers', async () => {
  const engine = await readFile(new URL('../src/game/GameEngine.ts', import.meta.url), 'utf8');
  assert.match(engine, /shadowFilterFor\(this\.graphics\.shadows\)/, 'the filter must come from the module');
  assert.doesNotMatch(
    engine,
    /this\.graphics\.tier === 'high' \? THREE\.PCFSoftShadowMap/,
    'the soft filter must not be tied to the high tier alone'
  );
  assert.match(engine, /this\.sunLight\.target\.position\.set\(0, 0, SHADOW_FOCUS_Z\)/);
  assert.match(engine, /const d = SHADOW_FRUSTUM_HALF;/);
  assert.match(
    engine,
    /applyContactShadow\(this\.heroRig\.contactShadow\)/,
    'the painted shadow must go through the time-of-day rule, not a literal'
  );
});

test('every zombie body casts a shadow, not only the heavy two', async () => {
  const mesh = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
  const zombieBlock = mesh.slice(mesh.indexOf("const cloned = modelStore.cloneZombie(type"));
  assert.match(zombieBlock.slice(0, 900), /mesh\.castShadow = true;/, 'all zombie bodies cast');
  assert.doesNotMatch(
    zombieBlock.slice(0, 900),
    /castShadow = type === 'boss' \|\| type === 'brute'/,
    'the old two-body rule must be gone'
  );
});
