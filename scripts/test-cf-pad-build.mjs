import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readSource } from './lib-repo-source.mjs';

/**
 * Wave 1: building is a deliberate stop on a pad with enough gold, and the battle camera is a
 * steady high view that keeps the keep on screen.
 */

async function loadTs(path) {
  const out = ts.transpileModule(await readSource(path), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(out).toString('base64')}`);
}

const build = await loadTs('src/games/crownfall/build.ts');
const camera = await loadTs('src/games/crownfall/camera.ts');
const engine = await readSource('src/games/crownfall/CrownfallEngine.ts');

const DT = 1 / 60;
function hold(pad, seconds, { onPad = true, moving = false, canAfford = true } = {}) {
  let builds = 0;
  for (let t = 0; t < seconds; t += DT) if (build.stepPadStand(pad, onPad, moving, canAfford, DT)) builds += 1;
  return builds;
}

test('standing still on a pad with the gold builds once, after the hold time', () => {
  const pad = { progress: 0, cooldown: 0, armed: true };
  assert.equal(hold(pad, build.CF_BUILD_HOLD_SEC - 0.1), 0, 'too early');
  assert.equal(hold(pad, 0.15), 1, 'builds when the ring fills');
  assert.equal(hold(pad, build.CF_BUILD_COOLDOWN_SEC - 0.1), 0, 'one stop buys one level, not a burst');
});

test('a hero who starts the run on a pad does not build until they step off and come back', () => {
  const pad = { progress: 0, cooldown: 0, armed: false };
  assert.equal(hold(pad, 3), 0, 'spawning on it builds nothing');
  hold(pad, 0.1, { onPad: false });
  assert.equal(hold(pad, build.CF_BUILD_HOLD_SEC + 0.05), 1, 'a deliberate return builds');
});

test('no gold, no build, however long the hero stands there', () => {
  const pad = { progress: 0, cooldown: 0, armed: true };
  assert.equal(hold(pad, 5, { canAfford: false }), 0);
  assert.equal(pad.progress, 0);
});

test('walking across a pad never builds, even slowly', () => {
  const pad = { progress: 0, cooldown: 0, armed: true };
  assert.equal(hold(pad, 5, { moving: true }), 0);
  assert.equal(pad.progress, 0);
});

test('stepping off drains the ring, so a half stand does not carry over to the next visit', () => {
  const pad = { progress: 0, cooldown: 0, armed: true };
  hold(pad, build.CF_BUILD_HOLD_SEC * 0.8);
  assert.ok(pad.progress > 0.7);
  hold(pad, 0.3, { onPad: false });
  assert.equal(pad.progress, 0);
});

test('the engine builds through stepPadStand, with the hero standing still', () => {
  assert.match(engine, /stepPadStand\(pad\.stand, onPad, kingMoving, canAfford, dt\)/);
  assert.match(engine, /const kingMoving = mag > 0\.06;/);
  assert.doesNotMatch(engine, /pad\.standProgress/);
});

test('the camera looks down at its fixed pitch from a steady height and keeps the keep on screen', () => {
  const base = { heroX: 0, heroZ: 0, keepX: 0, keepZ: 8.6, fieldHalfWidth: 7.8 };
  for (const aspect of [390 / 844, 360 / 800, 16 / 9]) {
    for (const heroZ of [-17, -11.5, -4, 0, 7]) {
      for (const heroX of [-7.8, 0, 7.8]) {
        const pose = camera.cfCameraPose({ ...base, aspect, heroX, heroZ });
        const pitch = (Math.atan2(pose.y, pose.z - pose.lookZ) * 180) / Math.PI;
        assert.ok(Math.abs(pitch - camera.CF_CAMERA_PITCH_DEG) < 0.01, `pitch ${pitch}`);
        // The keep sits below the look point and inside the lower half of the vertical field of view.
        const toKeep = (Math.atan2(pose.y, pose.z - base.keepZ) * 180) / Math.PI;
        assert.ok(toKeep - pitch < camera.CF_CAMERA_FOV / 2 - 2, `keep off screen for hero at ${heroX},${heroZ} aspect ${aspect}`);
        assert.ok(toKeep > pitch, 'keep is in the near half');
      }
    }
  }
  // The height never depends on where the hero is, so the view does not bob.
  const a = camera.cfCameraPose({ ...base, aspect: 0.46, heroZ: -11 });
  const b = camera.cfCameraPose({ ...base, aspect: 0.46, heroZ: 7, heroX: 5 });
  assert.equal(a.y, b.y);
});

test('foot soldiers are drawn by the instanced horde, not one skinned model each', () => {
  assert.match(engine, /this\.hordes\.has\(kind\) \? \{ root: new THREE\.Group\(\), hitMeshes: \[\] \}/);
  for (const kind of ['raider', 'runner', 'shield']) assert.match(engine, new RegExp(`kind: '${kind}', model: '${kind}'`));
});
