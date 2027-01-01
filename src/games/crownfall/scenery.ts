/**
 * Crownfall's scenery: KayKit trees, rocks, mountains, houses and the enemy camp, from the same pack
 * as the keep and the towers. Every model shares one palette texture, so one material draws them all
 * and each kind of model is one instanced draw however many stand on the map.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FILES = {
  treeA: 'tree_single_A',
  treeB: 'tree_single_B',
  grovePine: 'trees_A_medium',
  groveRound: 'trees_B_medium',
  rockA: 'rock_single_A',
  rockC: 'rock_single_C',
  rockE: 'rock_single_E',
  mountainA: 'mountain_A',
  mountainB: 'mountain_B',
  mountainC: 'mountain_C',
  homeA: 'building_home_A_blue',
  homeB: 'building_home_B_blue',
  well: 'building_well_blue',
  barracksRed: 'building_barracks_red',
  towerRed: 'building_tower_A_red',
  wall: 'wall_straight',
  gate: 'wall_straight_gate',
  tent: 'tent',
  flagRed: 'flag_red',
  flagBlue: 'flag_blue',
  barrel: 'barrel',
  crate: 'crate_A_big',
} as const;

export type CfSceneryKey = keyof typeof FILES;

export interface CfSceneryItem {
  key: CfSceneryKey;
  x: number;
  z: number;
  y?: number;
  scale: number;
  /** Height and width relative to `scale`, for a low broad mountain or a wall section cut to length. */
  stretch?: readonly [x: number, y: number, z: number];
  rot?: number;
  tint?: THREE.Color;
}

const geometries = new Map<CfSceneryKey, THREE.BufferGeometry>();
let material: THREE.MeshStandardMaterial | null = null;
let loading: Promise<void> | null = null;

/** Loads the whole set once. The map waits for it rather than showing stand-ins. */
export function loadScenery(): Promise<void> {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all(
      (Object.keys(FILES) as CfSceneryKey[]).map(async (key) => {
        const { scene } = await loader.loadAsync(`/models/crownfall/${FILES[key]}.gltf`);
        scene.updateMatrixWorld(true);
        const parts: THREE.BufferGeometry[] = [];
        scene.traverse((node) => {
          const mesh = node as THREE.Mesh;
          // The gate stands open: the horde marches through it.
          if (!mesh.isMesh || mesh.name.includes('door')) return;
          parts.push(mesh.geometry.applyMatrix4(mesh.matrixWorld));
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (!material) {
            material = mat;
            material.roughness = 0.85;
          } else if (mat !== material) {
            mat.map?.dispose();
            mat.dispose();
          }
        });
        geometries.set(key, parts.length === 1 ? parts[0] : mergeGeometries(parts));
      })
    );
  })().catch((e) => {
    // A dropped connection must not leave the map bare for the whole session.
    loading = null;
    throw e;
  });
  return loading;
}

let contactTexture: THREE.CanvasTexture | null = null;
/** The soft dark patch where something meets the ground. Cheaper than a screen-space pass on a phone. */
export function contactShadowMaterial(): THREE.MeshBasicMaterial {
  if (!contactTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    contactTexture = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({ color: 0x0d1f2b, map: contactTexture, transparent: true, opacity: 0.36, depthWrite: false });
}

const leafMaterials = new Map<number, THREE.MeshStandardMaterial>();
/** The same palette with its greens turned to `hex`, so an autumn tree keeps its brown trunk. */
function leafMaterial(hex: number): THREE.MeshStandardMaterial {
  let mat = leafMaterials.get(hex);
  if (mat) return mat;
  const source = material!.map!;
  const image = source.image as CanvasImageSource & { width: number; height: number };
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  const d = pixels.data;
  const [r, g, b] = [hex >> 16, (hex >> 8) & 255, hex & 255];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 1] <= d[i] || d[i + 1] <= d[i + 2]) continue;
    const light = d[i + 1] / 165;
    d[i] = Math.min(255, r * light);
    d[i + 1] = Math.min(255, g * light);
    d[i + 2] = Math.min(255, b * light);
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.flipY = source.flipY;
  map.colorSpace = source.colorSpace;
  mat = material!.clone();
  mat.map = map;
  leafMaterials.set(hex, mat);
  return mat;
}

/** Builds the group, or null while the models are still on their way. `leaves` recolours the trees. */
export function buildScenery(items: readonly CfSceneryItem[], leaves?: number): THREE.Group | null {
  if (!material || geometries.size < Object.keys(FILES).length) return null;
  const group = new THREE.Group();
  // The shared models outlive the map; disposeScenery frees what belongs to this one.
  group.userData.skipDispose = true;
  const dummy = new THREE.Object3D();
  const white = new THREE.Color(1, 1, 1);

  const byKey = new Map<CfSceneryKey, CfSceneryItem[]>();
  for (const item of items) byKey.set(item.key, [...(byKey.get(item.key) ?? []), item]);

  for (const [key, list] of byKey) {
    const mesh = new THREE.InstancedMesh(geometries.get(key)!, leaves !== undefined && /^(tree|grove)/.test(key) ? leafMaterial(leaves) : material, list.length);
    list.forEach((item, i) => {
      const [sx, sy, sz] = item.stretch ?? [1, 1, 1];
      dummy.position.set(item.x, item.y ?? 0, item.z);
      dummy.rotation.set(0, item.rot ?? 0, 0);
      dummy.scale.set(item.scale * sx, item.scale * sy, item.scale * sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, item.tint ?? white);
    });
    // Mountains and the camp's buildings throw theirs outside the field: not worth a second draw.
    mesh.castShadow = !/^(mountain|barracks|rockA)/.test(key);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const grounded = items.filter((i) => !i.y && !i.key.startsWith('flag') && !i.key.startsWith('mountain'));
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const contact = new THREE.InstancedMesh(flat, contactShadowMaterial(), grounded.length);
  const size = new THREE.Vector3();
  grounded.forEach((item, i) => {
    const geometry = geometries.get(item.key)!;
    geometry.boundingBox ?? geometry.computeBoundingBox();
    geometry.boundingBox!.getSize(size);
    dummy.position.set(item.x, 0.05, item.z);
    dummy.rotation.set(0, item.rot ?? 0, 0);
    dummy.scale.set(size.x * item.scale * (item.stretch?.[0] ?? 1) * 1.5, 1, size.z * item.scale * (item.stretch?.[2] ?? 1) * 1.5);
    dummy.updateMatrix();
    contact.setMatrixAt(i, dummy.matrix);
  });
  contact.userData.ownGeometry = true;
  group.add(contact);
  return group;
}

export function disposeScenery(group: THREE.Group): void {
  for (const child of group.children as THREE.InstancedMesh[]) {
    if (child.userData.ownGeometry) {
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
    child.dispose();
  }
}
