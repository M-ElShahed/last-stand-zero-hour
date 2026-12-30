import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { SHADOW_FOCUS_Z, SHADOW_FRUSTUM_HALF, shadowFilterFor, contactShadowVisible } = await import(
  '../src/game/lighting.ts'
);

test('both tiers that draw shadows get the soft filter', () => {
  assert.equal(shadowFilterFor(true), 'soft', 'a tier that draws shadows must draw soft ones');
  assert.equal(shadowFilterFor(false), 'hard', 'a tier with no shadows keeps the unused hard setting');
});

test('a painted contact shadow hides exactly when real shadows are on', () => {
  assert.equal(contactShadowVisible(true), false, 'two shadows under one body stack into a smear');
  assert.equal(contactShadowVisible(false), true, 'with no real shadow the painted one is all there is');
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
    /contactShadow\.visible = contactShadowVisible\(this\.renderer\.shadowMap\.enabled\)/,
    'the painted shadow must follow the renderer, not a literal'
  );
});

test('every zombie body casts a shadow, not only the heavy two', async () => {
  const mesh = await readFile(new URL('../src/game/characterMesh.ts', import.meta.url), 'utf8');
  const zombieBlock = mesh.slice(mesh.indexOf("const mesh = obj as THREE.Mesh;\n        // Every body casts"));
  assert.match(zombieBlock.slice(0, 400), /mesh\.castShadow = true;/, 'all zombie bodies cast');
  assert.doesNotMatch(
    zombieBlock.slice(0, 400),
    /castShadow = type === 'boss' \|\| type === 'brute'/,
    'the old two-body rule must be gone'
  );
});
