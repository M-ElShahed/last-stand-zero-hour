import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { retargetRotationClip } = await import('../src/game/retarget.ts');

/**
 * A three-bone chain - Hips > RightUpLeg > RightLeg - so the bone under test sits below a parent
 * whose world frame is not the identity. The two rigs are given different rest rotations at Hips
 * and RightUpLeg, which is what the real bodies do: `hero_tarek` and the converted zombies do not
 * share a hips orientation, and the thighs sit 180 degrees apart, so every bone below a thigh has
 * a different parent world frame in the two rigs.
 *
 * The earlier fixture had both parents at identity in both rigs, which made the parent-frame
 * correction (A) the identity and left the whole A term untested - deleting it kept the suite green.
 */
const buildRig = ({ hipsQuat, legQuat }) => {
  const root = new THREE.Group();
  root.name = 'Armature';
  const hips = new THREE.Group();
  hips.name = 'mixamorig:Hips';
  hips.position.set(0, 1.05, 0);
  const leg = new THREE.Group();
  leg.name = 'mixamorig:RightUpLeg';
  const shin = new THREE.Group();
  shin.name = 'mixamorig:RightLeg';
  shin.position.set(0, -0.42, 0);
  leg.add(shin);
  hips.add(leg);
  root.add(hips);
  hips.quaternion.copy(hipsQuat);
  leg.quaternion.copy(legQuat);
  return { root, hips, leg, shin };
};

const worldQuat = (obj) => {
  obj.updateMatrixWorld(true);
  const q = new THREE.Quaternion();
  obj.getWorldQuaternion(q);
  return q;
};

const clipWith = (boneName, quat) =>
  new THREE.AnimationClip('run', 1, [
    new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, [0, 1], [
      quat.x, quat.y, quat.z, quat.w,
      quat.x, quat.y, quat.z, quat.w,
    ]),
  ]);

/**
 * The bug this replaces: the thighs of the two rigs are 180 degrees apart, so copying the source
 * quaternion onto the destination bone left the leg pointing backwards - the fold review saw on
 * screen while the clip played and reported a run.
 *
 * These assertions check the correction's own properties rather than a rendered pose, because the
 * rendered pose depends on the skinned mesh's bind matrices, which this harness does not build.
 * The visual check was done on the real assets with screenshots; what is guarded here is that the
 * function actually moves the pose, moves it back, and leaves a matching rig alone.
 */
test('a matching rig is left alone', () => {
  const rest = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3);
  const source = buildRig({ hipsQuat: rest.clone(), legQuat: new THREE.Quaternion() });
  const target = buildRig({ hipsQuat: rest.clone(), legQuat: new THREE.Quaternion() });
  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.7);
  const out = retargetRotationClip(source.root, target.root, clipWith('mixamorig:RightUpLeg', pose));
  const v = out.tracks[0].values;
  const got = new THREE.Quaternion(v[0], v[1], v[2], v[3]);
  assert.ok(Math.abs(got.dot(pose)) > 0.9999, `a matching rig was moved: dot ${got.dot(pose).toFixed(4)}`);
});

test('a 180 degree bind difference is corrected, and correcting back returns the original', () => {
  const source = buildRig({ hipsQuat: new THREE.Quaternion(), legQuat: new THREE.Quaternion() });
  const target = buildRig({ hipsQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), legQuat: new THREE.Quaternion() });
  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.7);

  const there = retargetRotationClip(source.root, target.root, clipWith('mixamorig:RightUpLeg', pose));
  const moved = there.tracks[0].values;
  const corrected = new THREE.Quaternion(moved[0], moved[1], moved[2], moved[3]);
  assert.ok(
    Math.abs(corrected.dot(pose)) < 0.999,
    'the corrected pose must differ from the raw source pose, or nothing was corrected'
  );

  const back = retargetRotationClip(target.root, source.root, there);
  const b = back.tracks[0].values;
  const returned = new THREE.Quaternion(b[0], b[1], b[2], b[3]);
  assert.ok(
    Math.abs(returned.dot(pose)) > 0.999,
    `retargeting back did not return the original pose: dot ${returned.dot(pose).toFixed(4)}`
  );
});

const angleBetween = (a, b) => THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))));

/**
 * The parent-frame correction (A) is what re-expresses the source pose in the destination's parent
 * frame. It is the identity whenever both rigs hold the same parent world frame, which is exactly
 * the case the earlier fixture built - so a reviewer could delete the whole A term and the suite
 * stayed green. This fixture gives the two rigs different rest rotations at Hips and at the thigh,
 * so the bone under test (RightLeg) hangs below a parent frame that genuinely differs, and the
 * assertion is the invariant A exists for: the destination bone's world rotation must equal the
 * source bone's world-space delta from its own rest, applied to the destination's rest world.
 */
test('the world-space delta survives a parent frame that differs between the rigs', () => {
  const src = buildRig({ hipsQuat: new THREE.Quaternion(), legQuat: new THREE.Quaternion() });
  const dst = buildRig({
    hipsQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.9),
    legQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
  });
  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.7);

  const srcShinRest = worldQuat(src.shin);
  const dstShinRest = worldQuat(dst.shin);
  assert.ok(
    angleBetween(srcShinRest, dstShinRest) > 10,
    'the fixture is useless unless the two rigs really do have different world frames at the bone'
  );

  const srcPosed = srcShinRest.clone().multiply(pose);
  const expected = srcPosed
    .clone()
    .multiply(srcShinRest.clone().invert())
    .multiply(dstShinRest);

  const out = retargetRotationClip(src.root, dst.root, clipWith('mixamorig:RightLeg', pose));
  const v = out.tracks[0].values;
  const qOut = new THREE.Quaternion(v[0], v[1], v[2], v[3]);
  const actual = dstShinRest.clone().multiply(qOut);

  const drift = angleBetween(expected, actual);
  assert.ok(drift < 0.5, `the corrected pose drifted ${drift.toFixed(2)} deg from the source's world delta`);
});

/**
 * `hero_tarek` carries a 0.01 scale on its armature and the zombie bodies carry 1. Computing the
 * correction from world *matrices* bakes that scale into the product, and `setFromRotationMatrix`
 * reads the trace as though the basis were orthonormal - so on the shielder a 138 degree parent
 * correction came out as 179.5, and its borrowed walk kept its arms above horizontal in every
 * phase while the bodies playing the run clip looked fine. The correction has to be built from the
 * world rotations, and this fixture fails if anyone goes back to matrices.
 */
test('a scale difference between the two rigs does not leak into the correction', () => {
  const src = buildRig({
    hipsQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4),
    legQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
  });
  const dst = buildRig({
    hipsQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.9),
    legQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
  });
  src.root.scale.setScalar(0.01);

  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.7);
  const srcShinRest = worldQuat(src.shin);
  const dstShinRest = worldQuat(dst.shin);
  const expected = srcShinRest.clone().multiply(pose)
    .multiply(srcShinRest.clone().invert())
    .multiply(dstShinRest);

  const out = retargetRotationClip(src.root, dst.root, clipWith('mixamorig:RightLeg', pose));
  const v = out.tracks[0].values;
  const qOut = new THREE.Quaternion(v[0], v[1], v[2], v[3]);
  const actual = dstShinRest.clone().multiply(qOut);

  const drift = angleBetween(expected, actual);
  assert.ok(drift < 0.5, `the source's 0.01 scale leaked into the correction: drifted ${drift.toFixed(2)} deg`);
});

test('the corrected pose stays a unit quaternion, or the rig stretches', () => {
  const source = buildRig({ hipsQuat: new THREE.Quaternion(), legQuat: new THREE.Quaternion() });
  const target = buildRig({ hipsQuat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), legQuat: new THREE.Quaternion() });
  const out = retargetRotationClip(source.root, target.root, clipWith('mixamorig:RightUpLeg', new THREE.Quaternion(0.1, 0.2, 0.3, 0.9).normalize()));
  const v = out.tracks[0].values;
  const q = new THREE.Quaternion(v[0], v[1], v[2], v[3]);
  assert.ok(Math.abs(q.length() - 1) < 1e-6, `the retargeted quaternion has length ${q.length()}`);
});

test('bones the destination does not have are dropped rather than animated into nothing', () => {
  const source = buildRig({ hipsQuat: new THREE.Quaternion(), legQuat: new THREE.Quaternion() });
  const target = buildRig({ hipsQuat: new THREE.Quaternion(), legQuat: new THREE.Quaternion() });
  const clip = new THREE.AnimationClip('run', 1, [
    new THREE.QuaternionKeyframeTrack('mixamorig:RightUpLeg.quaternion', [0], [0, 0, 0, 1]),
    new THREE.QuaternionKeyframeTrack('mixamorig:MissingBone.quaternion', [0], [0, 0, 0, 1]),
    new THREE.VectorKeyframeTrack('mixamorig:RightUpLeg.position', [0], [0, 0, 0]),
  ]);
  const out = retargetRotationClip(source.root, target.root, clip);
  assert.equal(out.tracks.length, 1);
  assert.equal(out.tracks[0].name, 'mixamorig:RightUpLeg.quaternion');
});

test('the clip keeps its name and duration, so the rig still finds it by name', () => {
  const source = buildRig({ hipsQuat: new THREE.Quaternion(), legQuat: new THREE.Quaternion() });
  const target = buildRig({ hipsQuat: new THREE.Quaternion(), legQuat: new THREE.Quaternion() });
  const out = retargetRotationClip(source.root, target.root, clipWith('mixamorig:RightUpLeg', new THREE.Quaternion()));
  assert.equal(out.name, 'run');
  assert.equal(out.duration, 1);
});
