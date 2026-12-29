import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { retargetRotationClip } = await import('../src/game/retarget.ts');

/** Two bones with the same name and different rest rotations, as the two rigs really are. */
const buildRig = (restQuat) => {
  const root = new THREE.Group();
  root.name = 'Armature';
  const hips = new THREE.Group();
  hips.name = 'mixamorig:Hips';
  const leg = new THREE.Group();
  leg.name = 'mixamorig:RightUpLeg';
  hips.add(leg);
  root.add(hips);
  leg.quaternion.copy(restQuat);
  return { root, hips, leg };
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
  const source = buildRig(rest.clone());
  const target = buildRig(rest.clone());
  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.7);
  const out = retargetRotationClip(source.root, target.root, clipWith('mixamorig:RightUpLeg', pose));
  const v = out.tracks[0].values;
  const got = new THREE.Quaternion(v[0], v[1], v[2], v[3]);
  assert.ok(Math.abs(got.dot(pose)) > 0.9999, `a matching rig was moved: dot ${got.dot(pose).toFixed(4)}`);
});

test('a 180 degree bind difference is corrected, and correcting back returns the original', () => {
  const source = buildRig(new THREE.Quaternion());
  const target = buildRig(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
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

test('the corrected pose stays a unit quaternion, or the rig stretches', () => {
  const source = buildRig(new THREE.Quaternion());
  const target = buildRig(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  const out = retargetRotationClip(source.root, target.root, clipWith('mixamorig:RightUpLeg', new THREE.Quaternion(0.1, 0.2, 0.3, 0.9).normalize()));
  const v = out.tracks[0].values;
  const q = new THREE.Quaternion(v[0], v[1], v[2], v[3]);
  assert.ok(Math.abs(q.length() - 1) < 1e-6, `the retargeted quaternion has length ${q.length()}`);
});

test('bones the destination does not have are dropped rather than animated into nothing', () => {
  const source = buildRig(new THREE.Quaternion());
  const target = buildRig(new THREE.Quaternion());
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
  const source = buildRig(new THREE.Quaternion());
  const target = buildRig(new THREE.Quaternion());
  const out = retargetRotationClip(source.root, target.root, clipWith('mixamorig:RightUpLeg', new THREE.Quaternion()));
  assert.equal(out.name, 'run');
  assert.equal(out.duration, 1);
});
