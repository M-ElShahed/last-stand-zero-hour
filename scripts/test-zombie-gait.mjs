import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { ZOMBIE_GAITS, solvePose, bakeGaits, gaitRate, gaitSpeed } = await import('../src/game/zombieGait.ts');

/** A plain T-pose person, 1.8 m, with every bone's rest rotation turned so nothing relies on identity. */
const JOINTS = {
  Hips: [null, 0, 1, 0], Spine: ['Hips', 0, 1.1, 0], Spine1: ['Spine', 0, 1.22, 0], Spine2: ['Spine1', 0, 1.34, 0],
  Neck: ['Spine2', 0, 1.5, 0], Head: ['Neck', 0, 1.6, 0],
};
for (const [side, s] of [['Left', 1], ['Right', -1]]) {
  Object.assign(JOINTS, {
    [`${side}Shoulder`]: ['Spine2', s * 0.06, 1.45, 0], [`${side}Arm`]: [`${side}Shoulder`, s * 0.18, 1.45, 0],
    [`${side}ForeArm`]: [`${side}Arm`, s * 0.45, 1.45, 0], [`${side}Hand`]: [`${side}ForeArm`, s * 0.7, 1.45, 0],
    [`${side}UpLeg`]: ['Hips', s * 0.09, 0.95, 0], [`${side}Leg`]: [`${side}UpLeg`, s * 0.09, 0.52, 0.01],
    [`${side}Foot`]: [`${side}Leg`, s * 0.09, 0.09, 0],
  });
}
const makeRig = () => {
  const root = new THREE.Group();
  root.rotation.x = 0.4;
  const bones = new Map();
  let i = 0;
  for (const [name, [parent, x, y, z]] of Object.entries(JOINTS)) {
    const bone = new THREE.Bone();
    bone.name = name;
    const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3 * i, 0.7 * i, 0.2 * i++));
    const world = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), rest, new THREE.Vector3(1, 1, 1));
    const holder = parent ? bones.get(parent).bone : root;
    holder.add(bone);
    root.updateMatrixWorld(true);
    holder.matrixWorld.clone().invert().multiply(world).decompose(bone.position, bone.quaternion, bone.scale);
    root.updateMatrixWorld(true);
    bones.set(name, { bone, parent, rest, at: new THREE.Vector3(x, y, z) });
  }
  return { root, rig: { bones, units: 1 } };
};
const KINDS = ['walker', 'runner', 'charger', 'spitter', 'bloater', 'shielder', 'brute', 'boss'];
const gaits = KINDS.flatMap((k) => ZOMBIE_GAITS[k].map((g, i) => [`${k} ${i}`, g]));

test('every kind has a walk of its own, and walkers have several', () => {
  assert.ok(ZOMBIE_GAITS.walker.length >= 3);
  const seen = new Set(gaits.map(([, g]) => JSON.stringify(g)));
  assert.equal(seen.size, gaits.length, 'two kinds share the same walk');
});

test('no foot goes through the road or floats off it, and every walk loops', () => {
  const { rig } = makeRig();
  for (const [name, g] of gaits) {
    let grounded = 0;
    for (let k = 0; k < 40; k++) {
      const pose = solvePose(rig, g, k / 20);
      const heights = ['LeftFoot', 'RightFoot'].map((f) => pose.get(f).at.y);
      assert.ok(Math.min(...heights) > 0.06, `${name}: an ankle sinks to ${Math.min(...heights).toFixed(3)} m`);
      if (Math.min(...heights) < 0.16) grounded++;
    }
    assert.ok(grounded > (g.duty > 0.5 ? 38 : 18), `${name}: a foot is on the road in only ${grounded} of 40 moments`);
    const [a, b] = [solvePose(rig, g, 0), solvePose(rig, g, 2)];
    for (const [bone, { turn }] of a) assert.ok(turn.angleTo(b.get(bone).turn) < 1e-6, `${name}: ${bone} jumps at the loop`);
  }
});

test('the baked clip puts the real bones where the solver put them, whatever their bind pose', () => {
  const { root, rig } = makeRig();
  const g = ZOMBIE_GAITS.walker[0];
  const [clip] = bakeGaits(rig, [g]);
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  for (const k of [0, 7, 23]) {
    mixer.setTime((k / 20) * g.cycle);
    root.updateMatrixWorld(true);
    const pose = solvePose(rig, g, k / 20);
    for (const name of ['LeftFoot', 'RightFoot', 'LeftHand', 'RightHand', 'Head']) {
      const off = rig.bones.get(name).bone.getWorldPosition(new THREE.Vector3()).distanceTo(pose.get(name).at);
      assert.ok(off < 1e-3, `${name} is ${off.toFixed(4)} m away from its pose at key ${k}`);
    }
  }
});

test('the last clip is the death, and the body ends lying out straight', () => {
  const { rig } = makeRig();
  const clips = bakeGaits(rig, ZOMBIE_GAITS.walker);
  assert.equal(clips.length, ZOMBIE_GAITS.walker.length + 1);
  assert.equal(clips.at(-1).name, 'death');
  const dead = solvePose(rig, ZOMBIE_GAITS.walker[0], 0.2, 1);
  const reach = dead.get('LeftUpLeg').at.distanceTo(dead.get('LeftFoot').at);
  assert.ok(reach > 0.8, `the leg is still folded: hip to ankle is ${reach.toFixed(2)} m`);
});

test('feet keep pace with the ground, within limits', () => {
  const natural = gaitSpeed(ZOMBIE_GAITS.walker[0]);
  assert.ok(gaitRate(5, natural) > gaitRate(2, natural));
  assert.ok(gaitRate(-4, natural) > 0, 'a body that stands still must not walk backwards');
  assert.ok(gaitRate(100, natural) <= 2);
});
