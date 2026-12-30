/**
 * One mesh per material, per road segment.
 *
 * The combat environment measured at 163 draw calls for 2,616 triangles: the scene is boxes, and a
 * box is twelve triangles, so the cost was never geometry. It was 163 separate submissions sharing
 * 26 materials, before a zombie was drawn. A phone at 390 pays for submissions and shader state, not
 * for the polygons a cornice would add.
 *
 * So each segment's static pieces are baked into one geometry per material. Nothing moves inside a
 * segment - the whole group slides down the road and wraps - so baking is exact, and a segment goes
 * from ~40 submissions to one per material it uses.
 *
 * Two things are deliberately left alone:
 * - anything with a name, because the engine looks pieces up by name (`overhead` is hidden as the
 *   segment passes the player) and a merged mesh cannot answer for its parts;
 * - instanced meshes, which are already one submission each.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface SegmentMergeResult {
  group: THREE.Group;
  /** Draw calls before and after, so a caller can report what the merge bought. */
  before: number;
  after: number;
}

/** Every mesh under the group that may be baked: no name, not instanced, no children of its own. */
function bakeable(group: THREE.Group): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) return;
    if (mesh.name) return;
    if (mesh.children.length > 0) return;
    meshes.push(mesh);
  });
  return meshes;
}

export function mergeStaticByMaterial(group: THREE.Group): SegmentMergeResult {
  const meshes = bakeable(group);
  const before = countDrawCalls(group);
  if (meshes.length < 2) return { group, before, after: before };

  // Bucket by material identity *and* by shadow participation. A shared material is a shared shader
  // state, which is the point; but a merged mesh can carry only one pair of shadow flags, and taking
  // them with `some()` lets a piece that never cast a shadow start casting one because it happened
  // to share a material with something that did - a dark patch under a small prop, blamed later on
  // the lighting pass. The merge is allowed to change how a mesh is submitted, never what it does.
  const buckets = new Map<string, { material: THREE.Material; meshes: THREE.Mesh[] }>();
  for (const mesh of meshes) {
    const material = mesh.material as THREE.Material;
    const key = `${material.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.meshes.push(mesh);
    else buckets.set(key, { material, meshes: [mesh] });
  }

  group.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert();

  for (const { material, meshes: bucket } of buckets.values()) {
    if (bucket.length < 2) continue;
    const geometries = bucket.map((mesh) => {
      const geometry = mesh.geometry.clone();
      // The merged mesh lives in the group's space, so each piece is baked with its transform
      // relative to the group - not its world matrix, which would double the group's own position.
      const local = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
      geometry.applyMatrix4(local);
      return geometry;
    });
    const merged = mergeGeometries(geometries, false);
    for (const geometry of geometries) geometry.dispose();
    if (!merged) continue;

    const mergedMesh = new THREE.Mesh(merged, material);
    // Every piece in this bucket agreed on both flags, which is why they were bucketed together.
    mergedMesh.castShadow = bucket[0].castShadow;
    mergedMesh.receiveShadow = bucket[0].receiveShadow;
    for (const mesh of bucket) group.remove(mesh);
    group.add(mergedMesh);
  }

  return { group, before, after: countDrawCalls(group) };
}

/** One submission per visible mesh, which is what the renderer does with it. */
export function countDrawCalls(root: THREE.Object3D): number {
  let calls = 0;
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.visible === false) return;
    calls += 1;
  });
  return calls;
}
