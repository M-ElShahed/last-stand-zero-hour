import * as THREE from 'three';

/**
 * Disposal helpers for transient scene objects.
 *
 * Moved out of GameEngine.ts by PR 1B unchanged: the tree walk, the protected sets and the
 * double-dispose guards are the same code, now shared with the enemy module that releases pooled
 * rigs.
 */

export function disposeTransientTree(
  root: THREE.Object3D,
  protectedGeometries: Set<THREE.BufferGeometry>,
  protectedMaterials: Set<THREE.Material>,
  disposedGeometries: Set<THREE.BufferGeometry>,
  disposedMaterials: Set<THREE.Material>,
  disposedTextures: Set<THREE.Texture>
): void {
  root.traverse((object) => {
    const drawable = object as THREE.Mesh;
    if (!drawable.isMesh) return;
    (object as THREE.SkinnedMesh).skeleton?.dispose();
    if (drawable.geometry && !protectedGeometries.has(drawable.geometry) && !disposedGeometries.has(drawable.geometry)) {
      drawable.geometry.dispose();
      disposedGeometries.add(drawable.geometry);
    }
    const materials = Array.isArray(drawable.material) ? drawable.material : [drawable.material];
    for (const material of materials) {
      if (protectedMaterials.has(material) || disposedMaterials.has(material)) continue;
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
          const texture = value as THREE.Texture;
          if (!disposedTextures.has(texture)) {
            texture.dispose();
            disposedTextures.add(texture);
          }
        }
      }
      material.dispose();
      disposedMaterials.add(material);
    }
  });
}

export function disposeTransientRoot(
  root: THREE.Object3D,
  protectedGeometries: THREE.BufferGeometry[] = [],
  protectedMaterials: THREE.Material[] = []
): void {
  disposeTransientTree(
    root,
    new Set(protectedGeometries),
    new Set(protectedMaterials),
    new Set(),
    new Set(),
    new Set()
  );
}


