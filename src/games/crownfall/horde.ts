/**
 * Crownfall crowd renderer.
 *
 * Draws real KayKit characters by the hundred: one InstancedMesh per character, so a whole column
 * is one draw call however long it is. The character's skeletal clip was sampled offline into a few
 * poses (scripts/bake-cf-crowd.mjs); they sit in a float texture, and the vertex shader blends
 * between two of them. No per-enemy skeleton, mixer or material.
 *
 * CrownfallEngine draws the foot soldiers and the tower crews with it. `bench/crownfall-horde.html`
 * measures it.
 */

import * as THREE from 'three';

export type CfCrowdKey = 'raider' | 'shield' | 'runner' | 'archer' | 'wizard' | 'bat';

export interface CfCrowdModel {
  /** Frame 0 pose, with baked vertex colours. */
  geometry: THREE.BufferGeometry;
  /** One column per vertex; rows 0..frames-1 are positions, the next `frames` rows are normals. */
  poses: THREE.DataTexture;
  frames: number;
}

/** Reads a file written by scripts/bake-cf-crowd.mjs; the layout is described there. */
export function parseCrowd(buffer: ArrayBuffer): CfCrowdModel {
  const [vertices, indexCount, frames] = new Uint32Array(buffer, 0, 3);
  const range = new Float32Array(buffer, 12, 1)[0];
  const n = vertices * frames;
  let at = 16;
  const pos = new Int16Array(buffer, at, n * 3);
  const index = new Uint16Array(buffer, (at += n * 6), indexCount);
  const nor = new Int8Array(buffer, (at += indexCount * 2), n * 3);
  const col = new Uint8Array(buffer, at + n * 3, vertices * 3);

  const data = new Float32Array(n * 2 * 4);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) {
      data[i * 4 + a] = (pos[i * 3 + a] / 32767) * range;
      data[(n + i) * 4 + a] = nor[i * 3 + a] / 127;
    }
  }
  const poses = new THREE.DataTexture(data, vertices, frames * 2, THREE.RGBAFormat, THREE.FloatType);
  poses.needsUpdate = true;

  const geometry = new THREE.BufferGeometry();
  const first = (from: number) => Float32Array.from({ length: vertices * 3 }, (_, i) => data[(from + Math.floor(i / 3)) * 4 + (i % 3)]);
  geometry.setAttribute('position', new THREE.BufferAttribute(first(0), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(first(n), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(col, (c) => (c / 255) ** 2), 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return { geometry, poses, frames };
}

interface CrowdUniforms {
  uTime: { value: number };
  uStride: { value: number };
  uPoses: { value: THREE.DataTexture };
  uFrames: { value: number };
}

/** Plays the baked poses in a material's vertex shader. The clip loops once per 2 PI of phase. */
export function applyCrowdPoses(material: THREE.Material, uniforms: CrowdUniforms): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aPhase;
uniform float uTime;
uniform float uStride;
uniform int uFrames;
uniform highp sampler2D uPoses;
vec3 crowdPose(int firstRow) {
  float f = fract((uTime * uStride + aPhase) / PI2) * float(uFrames);
  int a = int(f) % uFrames;
  return mix(
    texelFetch(uPoses, ivec2(gl_VertexID, firstRow + a), 0).xyz,
    texelFetch(uPoses, ivec2(gl_VertexID, firstRow + (a + 1) % uFrames), 0).xyz,
    fract(f));
}`
      )
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(crowdPose(uFrames));')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = crowdPose(0);');
  };
  material.customProgramCacheKey = () => 'crownfall-crowd';
}

export class HordeRenderer {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  private readonly phase: THREE.InstancedBufferAttribute;
  private readonly uniforms: CrowdUniforms;
  private readonly dummy = new THREE.Object3D();

  constructor(model: CfCrowdModel, capacity: number) {
    this.capacity = capacity;
    this.uniforms = { uTime: { value: 0 }, uStride: { value: 9 }, uPoses: { value: model.poses }, uFrames: { value: model.frames } };
    const geo = model.geometry.clone();
    this.phase = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.phase.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPhase', this.phase);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    applyCrowdPoses(mat, this.uniforms);
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    applyCrowdPoses(depth, this.uniforms);
    this.mesh.customDepthMaterial = depth;
    // Instances roam the whole field; culling by the template's bounds would drop them.
    this.mesh.frustumCulled = false;
  }

  set count(n: number) {
    this.mesh.count = Math.max(0, Math.min(this.capacity, n));
  }

  get count(): number {
    return this.mesh.count;
  }

  /** Places instance i. Call flush() once after the frame's writes. */
  setInstance(i: number, x: number, z: number, facing: number, scale = 1, phase = 0, y = 0): void {
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, facing, 0);
    this.dummy.scale.setScalar(scale);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.phase.setX(i, phase);
  }

  flush(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.phase.needsUpdate = true;
  }

  /** `stride` is radians of phase per second; 0 leaves each instance's own phase in charge. */
  update(timeSec: number, stride = 9): void {
    this.uniforms.uTime.value = timeSec;
    this.uniforms.uStride.value = stride;
  }

  /** Frees everything but the shared baked model. */
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.mesh.dispose();
  }
}
