import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { markSkipDispose } from './dispose';

export interface NormalizedGltfAsset {
  url: string;
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  normScale: number;
  yOffset: number;
  facingRotY: number;
}

export interface LoadAssetOptions {
  targetHeight?: number;
  facingRotY?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface ClonedGltfInstance {
  root: THREE.Group;
  model: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

/**
 * Shared URL-keyed GLB/GLTF loader & cache for all AdGames titles.
 * Always clones safely with SkeletonUtils and protects cached GPU buffers via skipDispose.
 */
class SharedGltfAssetStore {
  private readonly loader = (() => {
    const gltfLoader = new GLTFLoader();
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    return gltfLoader;
  })();
  private readonly cache = new Map<string, NormalizedGltfAsset>();
  private readonly inflight = new Map<string, Promise<NormalizedGltfAsset | null>>();

  public get(url: string): NormalizedGltfAsset | null {
    return this.cache.get(url) || null;
  }

  public load(url: string, options: LoadAssetOptions = {}): Promise<NormalizedGltfAsset | null> {
    const cached = this.cache.get(url);
    if (cached) return Promise.resolve(cached);
    const pending = this.inflight.get(url);
    if (pending) return pending;

    const promise = new Promise<NormalizedGltfAsset | null>((resolve) => {
      this.loader.load(
        url,
        (gltf: GLTF) => {
          const scene = gltf.scene;
          const box = new THREE.Box3().setFromObject(scene);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.y, 0.001);
          const normScale = options.targetHeight ? options.targetHeight / maxDim : 1;
          const yOffset = -box.min.y * normScale;
          markSkipDispose(scene, options.castShadow ?? true, options.receiveShadow ?? true);

          const asset: NormalizedGltfAsset = {
            url,
            scene,
            animations: gltf.animations || [],
            normScale,
            yOffset,
            facingRotY: options.facingRotY ?? 0,
          };
          this.cache.set(url, asset);
          resolve(asset);
        },
        undefined,
        () => {
          resolve(null);
        }
      );
    }).finally(() => {
      this.inflight.delete(url);
    });

    this.inflight.set(url, promise);
    return promise;
  }

  public clone(url: string): ClonedGltfInstance | null {
    const asset = this.cache.get(url);
    if (!asset) return null;
    const model = cloneSkinned(asset.scene);
    markSkipDispose(model);
    model.scale.setScalar(asset.normScale);
    model.position.y = asset.yOffset;
    model.rotation.y = asset.facingRotY;
    const root = new THREE.Group();
    root.add(model);
    return { root, model, animations: asset.animations };
  }

  public async loadAndClone(url: string, options: LoadAssetOptions = {}): Promise<ClonedGltfInstance | null> {
    const asset = await this.load(url, options);
    if (!asset) return null;
    return this.clone(url);
  }
}

export const sharedAssets = new SharedGltfAssetStore();
