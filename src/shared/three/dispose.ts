import * as THREE from 'three';

export interface DisposeOptions {
  protectedGeometries?: Iterable<THREE.BufferGeometry>;
  protectedMaterials?: Iterable<THREE.Material>;
  protectedTextures?: Iterable<THREE.Texture>;
  disposeChildrenOnly?: boolean;
}

/**
 * Safely disposes geometries, materials, and owned textures in a Three.js object subtree.
 * Any object marked `userData.skipDispose = true` or `userData.sharedGeometry = true`
 * keeps its GPU resources intact so pooled/shared GLB caches are never corrupted.
 */
export function disposeObjectTree(root: THREE.Object3D, options: DisposeOptions = {}): void {
  const protectedGeo = new Set(options.protectedGeometries || []);
  const protectedMat = new Set(options.protectedMaterials || []);
  const protectedTex = new Set(options.protectedTextures || []);

  const disposedGeo = new Set<THREE.BufferGeometry>();
  const disposedMat = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  const targets = options.disposeChildrenOnly ? [...root.children] : [root];

  for (const target of targets) {
    target.traverse((node) => {
      if (node.userData?.skipDispose) return;
      const drawable = node as THREE.Mesh;
      const shared = Boolean(node.userData?.sharedGeometry);

      if (drawable.geometry && !shared && !protectedGeo.has(drawable.geometry) && !disposedGeo.has(drawable.geometry)) {
        drawable.geometry.dispose();
        disposedGeo.add(drawable.geometry);
      }

      if (!drawable.material) return;
      const materials = Array.isArray(drawable.material) ? drawable.material : [drawable.material];
      for (const mat of materials) {
        if (protectedMat.has(mat) || disposedMat.has(mat)) continue;
        if (!shared) {
          for (const value of Object.values(mat)) {
            if (value instanceof THREE.Texture && !protectedTex.has(value) && !disposedTex.has(value)) {
              value.dispose();
              disposedTex.add(value);
            }
          }
        }
        mat.dispose();
        disposedMat.add(mat);
      }
    });
  }
}

export function markSkipDispose(root: THREE.Object3D, castShadow = true, receiveShadow = true): void {
  root.traverse((obj) => {
    obj.userData.skipDispose = true;
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
    }
  });
}
