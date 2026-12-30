import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { codeOnly, readSource } from './lib-repo-source.mjs';

/**
 * The death fall. Mahmoud: the zombies roll along the ground, look wrong, and half of them are
 * underground. The cause was a spin of -11.5 rad/s held for 0.95s with no cap - nearly two full turns
 * about a pivot at the feet - so for most of the animation the body was upside down and through the road.
 *
 * These tests hold the two things that were wrong: the turn is one quarter and it stops, and nothing
 * ever goes below the ground.
 */
async function load(relPath) {
  const source = await readSource(relPath);
  const out = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const fall = await load('src/game/deathFall.ts');

test('a body falls a quarter turn and no further', () => {
  assert.equal(fall.DEATH_FALL_ANGLE, Math.PI / 2);
  for (const elapsed of [0, 0.1, 0.3, 0.55, 1.2, 4]) {
    for (const dir of [-1, 1]) {
      const pose = fall.deathFallPose(elapsed, dir);
      assert.ok(Math.abs(pose.pitch) <= Math.PI / 2 + 1e-9, `at ${elapsed}s the body had turned ${pose.pitch} rad, past lying down`);
    }
  }
});

test('it starts standing, moves one way, and holds when it has landed', () => {
  assert.equal(fall.deathFallPose(0, 1).pitch, 0);
  let previous = 0;
  for (const elapsed of [0.05, 0.1, 0.2, 0.3, 0.4, 0.55]) {
    const pitch = fall.deathFallPose(elapsed, 1).pitch;
    assert.ok(pitch >= previous, 'the fall must not reverse on the way down');
    previous = pitch;
  }
  const landed = fall.deathFallPose(fall.DEATH_FALL_SEC, 1).pitch;
  assert.equal(fall.deathFallPose(3, 1).pitch, landed, 'a body that outlives the animation lies still, it does not keep turning');
});

test('the two directions are opposite', () => {
  assert.ok(fall.deathFallPose(0.3, 1).pitch > 0);
  assert.ok(fall.deathFallPose(0.3, -1).pitch < 0);
});

test('nothing ever rests below the ground', () => {
  assert.equal(fall.deathGroundY(-3), fall.DEATH_GROUND_Y);
  assert.equal(fall.deathGroundY(0), fall.DEATH_GROUND_Y);
  assert.equal(fall.deathGroundY(0.4), 0.4);
});

test('the engine falls the body instead of spinning it', async () => {
  const source = await readSource('src/game/GameEngine.ts');
  const rig = codeOnly(source);
  assert.match(rig, /deathFallPose\(/, 'the engine does not use the fall');
  assert.match(rig, /deathGroundY\(/, 'the engine does not hold the body on the ground');
  assert.doesNotMatch(rig, /rotation\.x \+= z\.deathSpin\.x/, 'the uncapped spin is still there');
  assert.doesNotMatch(rig, /rotation\.z \+= z\.deathSpin\.z/, 'the uncapped roll is still there');
});
