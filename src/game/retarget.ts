import * as THREE from 'three';

/**
 * Moves a rotation clip from the skeleton it was authored on to another one.
 *
 * The zombie bodies come out of `FBX2glTF` with different bind poses from the Mixamo hero the
 * locomotion clips were authored on: the thighs sit 180 degrees apart between the two rigs, and
 * twelve of sixty-three bones differ by more than ten degrees. Copying a clip's quaternions across
 * that gap is not a retarget, it is a fold - the bodies play the clip, report it as running, and
 * appear on screen with their legs above their heads.
 *
 * The correction is per bone and uses the world frames of both skeletons in their rest pose:
 *
 *   A = inverse(dstParentWorld) * srcParentWorld
 *   B = inverse(srcBoneWorld) * dstBoneWorld
 *   q' = A * q * B, normalised, for every keyframe
 *
 * which re-expresses the source pose in the destination's parent frame and then puts it back into
 * the destination bone's own frame. `srcScene` and `dstScene` must both be in their rest pose when
 * this runs.
 */
export function retargetRotationClip(
  srcScene: THREE.Object3D,
  dstScene: THREE.Object3D,
  clip: THREE.AnimationClip
): THREE.AnimationClip {
  srcScene.updateMatrixWorld(true);
  dstScene.updateMatrixWorld(true);

  const collect = (root: THREE.Object3D) => {
    const bones = new Map<string, THREE.Object3D>();
    root.traverse((o) => {
      if (o.name) bones.set(o.name, o);
    });
    return bones;
  };
  const srcBones = collect(srcScene);
  const dstBones = collect(dstScene);

  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.quaternion')) continue;
    const boneName = track.name.slice(0, -'.quaternion'.length);
    const srcBone = srcBones.get(boneName);
    const dstBone = dstBones.get(boneName);
    if (!srcBone || !dstBone) continue;

    const srcParent = srcBone.parent ?? srcScene;
    const dstParent = dstBone.parent ?? dstScene;
    // World *rotations*, not world matrices. `hero_tarek` carries a 0.01 scale on its armature and
    // the zombie bodies do not, so `inv(dstParentWorld) * srcParentWorld` is a matrix with 0.01 of
    // scale baked in - and `setFromRotationMatrix` does not remove scale, it reads the trace as if
    // the basis were orthonormal. On the shielder that turned a 138 degree correction into 179.5
    // and left its borrowed walk with the arms above horizontal in every phase. Decomposing to the
    // rotation first makes the scale irrelevant.
    const a = dstParent.getWorldQuaternion(new THREE.Quaternion()).invert();
    a.multiply(srcParent.getWorldQuaternion(new THREE.Quaternion()));
    const b = srcBone.getWorldQuaternion(new THREE.Quaternion()).invert();
    b.multiply(dstBone.getWorldQuaternion(new THREE.Quaternion()));

    const src = track.values;
    const out = new Float32Array(src.length);
    const q = new THREE.Quaternion();
    for (let i = 0; i < src.length; i += 4) {
      q.set(src[i], src[i + 1], src[i + 2], src[i + 3]);
      q.premultiply(a).multiply(b).normalize();
      out[i] = q.x;
      out[i + 1] = q.y;
      out[i + 2] = q.z;
      out[i + 3] = q.w;
    }
    tracks.push(
      new THREE.QuaternionKeyframeTrack(track.name, Array.from(track.times), Array.from(out))
    );
  }

  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}
