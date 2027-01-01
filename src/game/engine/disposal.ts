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

/**
 * Releases one humanoid rig: its skeletons, its own geometries and its own materials.
 *
 * Textures are deliberately left alone. Every texture a rig draws with is shared with the cached
 * model template or with a sibling rig, so disposing one here does not free anything - it forces
 * the next rig to re-upload the same image, which is why an earlier version of this cleanup
 * disposed the rig's textures and measured the texture count going up instead of down.
 *
 * The skeleton is the part that is not shared. `THREE.Skeleton` allocates a bone texture on first
 * draw, one per skinned mesh, and nothing else owns it; without `skeleton.dispose()` each rebuilt
 * lobby rig leaves two of them behind, which is the two-textures-per-rebuild the lobby leak
 * measured after the geometry half was already closed.
 */
export function disposeHumanoidRig(
  root: THREE.Object3D,
  protectedGeometries: Set<THREE.BufferGeometry>,
  protectedMaterials: Set<THREE.Material>
): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  root.traverse((object) => {
    const skinned = object as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      skinned.skeleton.dispose();
    }
    const drawable = object as THREE.Mesh;
    if (!drawable.isMesh) return;
    if (drawable.geometry && !protectedGeometries.has(drawable.geometry) && !disposedGeometries.has(drawable.geometry)) {
      drawable.geometry.dispose();
      disposedGeometries.add(drawable.geometry);
    }
    const materials = Array.isArray(drawable.material) ? drawable.material : [drawable.material];
    for (const material of materials) {
      if (!material || protectedMaterials.has(material) || disposedMaterials.has(material)) continue;
      material.dispose();
      disposedMaterials.add(material);
    }
  });
}
