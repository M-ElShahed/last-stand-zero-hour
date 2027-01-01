/**
 * Crownfall horde renderer (Wave 0A spike).
 *
 * One InstancedMesh per enemy kind: the whole column of a kind is one draw call however
 * long it is. The walk is done in the vertex shader: every vertex carries `aSwing`
 * (0 body, +1 / -1 the two legs, +2 / -2 the two arms), every instance carries `aPhase`,
 * and the shader swings legs and arms around the hip and shoulder and bobs the body.
 * So a column of hundreds walks with no per-enemy skeleton, mixer or material.
 *
 * CrownfallEngine draws raiders, runners and shield bearers with it. `bench/crownfall-horde.html`
 * measures it.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const HORDE_HIP_Y = 0.42;
export const HORDE_SHOULDER_Y = 0.92;

interface PartSpec {
  geo: THREE.BufferGeometry;
  color: number;
  swing: number;
  at: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

function bakePart({ geo, color, swing, at, rot, scale }: PartSpec): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (scale) g.scale(scale[0], scale[1], scale[2]);
  if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
  g.translate(at[0], at[1], at[2]);
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new THREE.Color(color);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aSwing', new THREE.BufferAttribute(new Float32Array(n).fill(swing), 1));
  return g;
}

/**
 * A small goblin, about 1.3 units tall, facing +Z, in the flat bright palette of the
 * reference picture. Legs hang from HORDE_HIP_Y and arms from HORDE_SHOULDER_Y so the
 * shader can swing them. Colours are baked per kind: an instance colour would multiply
 * the skin too and turn a green goblin brown.
 */
export function buildGoblinGeometry(palette: { skin?: number; cloth?: number; dark?: number } = {}): THREE.BufferGeometry {
  const skin = palette.skin ?? 0x7bc043;
  const cloth = palette.cloth ?? 0xd63a2f;
  const dark = palette.dark ?? 0x4a3426;
  // Rounded parts (a squat body, a round head, tapered limbs): built from boxes the goblin
  // read as a Minecraft figure from the high camera.
  // Open-ended: the limb caps sit inside the body or face the ground, never seen from the camera.
  const limb = (top: number, bottom: number, h: number) => new THREE.CylinderGeometry(top, bottom, h, 6, 1, true);
  // Chibi proportions as in the reference: a big head under a helmet in the kind's colour,
  // so a column reads as a mass of coloured helmets from the high camera.
  const helmet = new THREE.Color(cloth).multiplyScalar(0.82).getHex();
  const parts: PartSpec[] = [
    { geo: new THREE.SphereGeometry(0.25, 7, 5), color: cloth, swing: 0, at: [0, 0.6, 0], scale: [1, 1, 0.85] },
    { geo: new THREE.IcosahedronGeometry(0.34, 1), color: skin, swing: 0, at: [0, 1.06, 0.02] },
    { geo: new THREE.SphereGeometry(0.37, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), color: helmet, swing: 0, at: [0, 1.1, 0], scale: [1, 0.9, 1] },
    { geo: new THREE.ConeGeometry(0.07, 0.28, 4), color: skin, swing: 0, at: [-0.38, 1.04, 0], rot: [0, 0, Math.PI / 2.2] },
    { geo: new THREE.ConeGeometry(0.07, 0.28, 4), color: skin, swing: 0, at: [0.38, 1.04, 0], rot: [0, 0, -Math.PI / 2.2] },
    { geo: new THREE.BoxGeometry(0.08, 0.09, 0.05), color: 0x111111, swing: 0, at: [-0.12, 1.0, 0.31] },
    { geo: new THREE.BoxGeometry(0.08, 0.09, 0.05), color: 0x111111, swing: 0, at: [0.12, 1.0, 0.31] },
    { geo: limb(0.085, 0.07, 0.36), color: dark, swing: 1, at: [-0.12, 0.18, 0] },
    { geo: limb(0.085, 0.07, 0.36), color: dark, swing: -1, at: [0.12, 0.18, 0] },
    { geo: limb(0.07, 0.06, 0.34), color: cloth, swing: 2, at: [-0.29, 0.72, 0] },
    { geo: limb(0.07, 0.06, 0.34), color: cloth, swing: -2, at: [0.29, 0.72, 0] },
    { geo: new THREE.CylinderGeometry(0.03, 0.03, 0.6, 4, 1), color: 0x9ca3af, swing: -2, at: [0.29, 0.58, 0.22], rot: [Math.PI / 2, 0, 0] },
  ];


  const merged = mergeGeometries(parts.map(bakePart));
  if (!merged) throw new Error('horde: goblin parts did not merge');
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/** Adds the walk to a material; `uTime` is advanced by HordeRenderer.update. */
export function applyHordeWalk(material: THREE.Material, uniforms: { uTime: { value: number }; uStride: { value: number } }): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uStride = uniforms.uStride;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aSwing;
attribute float aPhase;
uniform float uTime;
uniform float uStride;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float hordeCycle = uTime * uStride + aPhase;
float hordeSide = sign(aSwing);
float hordeArm = step(1.5, abs(aSwing));
float hordeLimb = step(0.5, abs(aSwing));
float hordeAngle = sin(hordeCycle) * hordeSide * mix(0.55, -0.45, hordeArm) * hordeLimb;
float hordePivot = mix(${HORDE_HIP_Y.toFixed(2)}, ${HORDE_SHOULDER_Y.toFixed(2)}, hordeArm);
vec2 hordeYZ = vec2(transformed.y - hordePivot, transformed.z);
float hc = cos(hordeAngle);
float hs = sin(hordeAngle);
transformed.y = hordeYZ.x * hc - hordeYZ.y * hs + hordePivot;
transformed.z = hordeYZ.x * hs + hordeYZ.y * hc;
transformed.y += abs(sin(hordeCycle)) * 0.06;`
      );
  };
  material.customProgramCacheKey = () => 'crownfall-horde-walk';
}

export class HordeRenderer {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  private readonly phase: THREE.InstancedBufferAttribute;
  private readonly uniforms = { uTime: { value: 0 }, uStride: { value: 9 } };
  private readonly dummy = new THREE.Object3D();

  constructor(geometry: THREE.BufferGeometry, capacity: number, material?: THREE.Material) {
    this.capacity = capacity;
    const geo = geometry.clone();
    this.phase = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.phase.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPhase', this.phase);
    const mat = material ?? new THREE.MeshLambertMaterial({ vertexColors: true });
    applyHordeWalk(mat, this.uniforms);
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    // shortcut: the shadow pass uses the stock depth shader, so shadows do not swing their legs; add a customDepthMaterial if that ever shows.
    this.mesh.castShadow = true;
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

  setColor(i: number, color: THREE.Color): void {
    this.mesh.setColorAt(i, color);
  }

  flush(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.phase.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(timeSec: number, stride = 9): void {
    this.uniforms.uTime.value = timeSec;
    this.uniforms.uStride.value = stride;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
