/**
 * Meadow dressing for a Crownfall battlefield: grass tufts that fringe the road and dot the field,
 * and small flowers. Two instanced draws in all, and the grass sways in the vertex shader, so a
 * thousand tufts cost about what one prop does.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cfGroundIsFree, type CfMapLayout } from './mapLayouts';

const MAX_TUFTS = 1400;
const MAX_FLOWERS = 160;

/** Three crossed blades, dark at the root and sunlit at the tip. */
function buildTuftGeometry(leafHex: number): THREE.BufferGeometry {
  const base = new THREE.Color(leafHex).multiplyScalar(0.55);
  const tip = new THREE.Color(leafHex).lerp(new THREE.Color(0xf2f7a1), 0.35);
  const blades = [
    [0, 0.42, 0, 0.12],
    [0.08, 0.34, 0.05, -0.28],
    [-0.08, 0.3, -0.04, 0.3],
  ].map(([x, h, z, lean]) => {
    const g = new THREE.ConeGeometry(0.05, h, 3, 1, true).toNonIndexed();
    g.translate(0, h / 2, 0);
    g.rotateZ(lean);
    g.translate(x, 0, z);
    return g;
  });
  const geo = mergeGeometries(blades)!;
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(base).lerp(tip, Math.min(1, Math.max(0, pos.getY(i) / 0.4)));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  return geo;
}

/** Bends each instance's blades with the wind; the root stays planted. */
function addSway(material: THREE.Material, uTime: { value: number }): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMeadowTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uMeadowTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float meadowSeed = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.45;
        transformed.x += sin(uMeadowTime * 1.8 + meadowSeed) * 0.07 * transformed.y;
        transformed.z += cos(uMeadowTime * 1.3 + meadowSeed) * 0.04 * transformed.y;`
      );
  };
  material.customProgramCacheKey = () => 'crownfall-meadow-sway';
}

export interface CfMeadow {
  group: THREE.Group;
  update(timeSec: number): void;
}

export function buildMeadow(layout: CfMapLayout, leafHex: number, seed = layout.stage): CfMeadow {
  let s = 1 + seed * 7919;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const spots: Array<[number, number]> = [];

  // A dense fringe along both road edges: the road reads as worn into the grass, not painted on it.
  for (const lane of layout.lanes) {
    const curve = new THREE.CatmullRomCurve3(lane.route.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const steps = Math.ceil(curve.getLength() / 0.45);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = curve.getPointAt(t);
      const d = curve.getTangentAt(t);
      for (const side of [-1, 1]) {
        const off = lane.width / 2 + 0.2 + rnd() * 0.45;
        const x = p.x - d.z * off * side + (rnd() - 0.5) * 0.25;
        const z = p.z + d.x * off * side + (rnd() - 0.5) * 0.25;
        if (cfGroundIsFree(layout, x, z, 0.05)) spots.push([x, z]);
      }
    }
  }
  // Loose clumps across the rest of the meadow.
  for (let i = 0; i < 900 && spots.length < MAX_TUFTS; i++) {
    const x = (rnd() - 0.5) * 24;
    const z = -25 + rnd() * 37;
    if (cfGroundIsFree(layout, x, z, 0.3)) spots.push([x, z]);
  }

  const uTime = { value: 0 };
  const tuftMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  addSway(tuftMat, uTime);
  const count = Math.min(MAX_TUFTS, spots.length);
  const tufts = new THREE.InstancedMesh(buildTuftGeometry(leafHex), tuftMat, count);
  const m = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    m.position.set(spots[i][0], 0, spots[i][1]);
    m.rotation.set(0, rnd() * Math.PI * 2, 0);
    m.scale.setScalar(0.75 + rnd() * 0.6);
    m.updateMatrix();
    tufts.setMatrixAt(i, m.matrix);
  }
  tufts.receiveShadow = true;
  tufts.frustumCulled = false;

  const flowerColors = [0xffffff, 0xfde047, 0xf9a8d4, 0xfb923c].map((h) => new THREE.Color(h));
  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.08, 0), new THREE.MeshLambertMaterial(), MAX_FLOWERS);
  let f = 0;
  for (let i = 0; i < 600 && f < MAX_FLOWERS; i++) {
    const x = (rnd() - 0.5) * 24;
    const z = -25 + rnd() * 37;
    if (!cfGroundIsFree(layout, x, z, 0.4)) continue;
    m.position.set(x, 0.14, z);
    m.rotation.set(0, 0, 0);
    m.scale.setScalar(0.8 + rnd() * 0.6);
    m.updateMatrix();
    flowers.setMatrixAt(f, m.matrix);
    flowers.setColorAt(f, flowerColors[f % flowerColors.length]);
    f += 1;
  }
  flowers.count = f;
  flowers.frustumCulled = false;

  const group = new THREE.Group();
  group.add(tufts, flowers);
  return {
    group,
    update(timeSec: number) {
      uTime.value = timeSec;
    },
  };
}
