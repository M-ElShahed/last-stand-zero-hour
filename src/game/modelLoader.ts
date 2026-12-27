import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HeroId } from './data';

export interface LoadedModelAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  normScale: number;
  yOffset: number;
  facingRotY: number;
}

interface HeroAssetConfig {
  url: string;
  targetHeight: number;
  facingRotY: number;
  externalAnimUrls?: string[];
}

const HERO_ASSET_CONFIGS: Record<HeroId, HeroAssetConfig> = {
  marcus: {
    url: '/models/soldier.glb',
    targetHeight: 1.88,
    facingRotY: 0, // Soldier.glb natively faces -Z
  },
  elena: {
    url: '/models/hero_elena_hd.glb',
    targetHeight: 1.84,
    facingRotY: Math.PI, // HD ReadyPlayerMe female natively faces +Z -> rotate to -Z
    externalAnimUrls: ['/models/rpm_idle.glb', '/models/rpm_run.glb'],
  },
  tarek: {
    url: '/models/hero_tarek.glb',
    targetHeight: 1.92,
    facingRotY: Math.PI, // Xbot natively faces +Z -> rotate to -Z
  },
  sara: {
    url: '/models/hero_sara.glb',
    targetHeight: 1.82,
    facingRotY: Math.PI, // Michelle natively faces +Z -> rotate to -Z
    externalAnimUrls: ['/models/sara_anims.glb'],
  },
};

function makeRotationOnlyClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  const rotTracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion'));
  return new THREE.AnimationClip(clip.name, clip.duration, rotTracks);
}

class ModelAssetStore {
  // Models ship meshopt-compressed geometry with webp textures: 3.8 MB for the set instead of
  // 10.8 MB, and a third of the parse work on the main thread.
  private loader = (() => {
    const l = new GLTFLoader();
    l.setMeshoptDecoder(MeshoptDecoder);
    return l;
  })();
  public heroes: Partial<Record<HeroId, LoadedModelAsset>> = {};
  public zombie: LoadedModelAsset | null = null;
  /** Quaternius zombie variants (CC0), one per archetype family: see public/models/QUATERNIUS-LICENSE.txt. */
  public zombies: Partial<Record<'basic' | 'runner' | 'bloater', LoadedModelAsset>> = {};
  public ready = false;
  private heroPromises: Partial<Record<HeroId, Promise<void>>> = {};
  private loadingPromise: Promise<void> | null = null;

  public loadAll(onPrimaryHeroLoaded?: () => void): Promise<void> {
    if (this.heroes.marcus && onPrimaryHeroLoaded) {
      onPrimaryHeroLoaded();
    }
    if (this.loadingPromise) return this.loadingPromise;

    // Load every model the first screen can show in one wave. The roster used to fill in
    // behind the lobby on a 250ms stagger, so each hero parsed while the player was already
    // swiping: that is the "models appear one at a time, with a stutter between them" report.
    this.loadingPromise = Promise.all([
      this.ensureHeroLoaded('marcus'),
      this.loadNormalized('/models/zombie.glb', 1.86, 0).then((a) => {
        this.zombie = a;
      }),
      this.loadNormalized('/models/zombie_basic.glb', 1.86, 0).then((a) => {
        this.zombies.basic = a;
      }),
      this.loadNormalized('/models/zombie_runner.glb', 1.86, 0).then((a) => {
        this.zombies.runner = a;
      }),
      this.loadNormalized('/models/zombie_bloater.glb', 1.86, 0).then((a) => {
        this.zombies.bloater = a;
      }),
      this.ensureHeroLoaded('elena'),
      this.ensureHeroLoaded('tarek'),
      this.ensureHeroLoaded('sara'),
    ])
      .then(() => {
        this.ready = true;
        if (onPrimaryHeroLoaded) onPrimaryHeroLoaded();
      })
      .catch((err) => {
        console.warn('3D GLB preload failed, falling back to procedural rigs:', err);
      });

    return this.loadingPromise;
  }

  public ensureHeroLoaded(heroId: HeroId): Promise<void> {
    if (this.heroes[heroId]) return Promise.resolve();
    if (this.heroPromises[heroId]) return this.heroPromises[heroId]!;

    const cfg = HERO_ASSET_CONFIGS[heroId];
    const animPromise: Promise<THREE.AnimationClip[]> = cfg.externalAnimUrls
      ? Promise.all(
          cfg.externalAnimUrls.map((u) =>
            this.loadRawGltf(u).then((g) => (g.animations || []).map(makeRotationOnlyClip))
          )
        ).then((lists) => lists.flat())
      : Promise.resolve([]);

    const p = Promise.all([
      this.loadNormalized(cfg.url, cfg.targetHeight, cfg.facingRotY),
      animPromise,
    ])
      .then(([asset, extAnims]) => {
        if (extAnims.length > 0) {
          asset.animations = extAnims;
        }
        this.heroes[heroId] = asset;
      })
      .catch((err) => {
        console.warn(`Failed loading hero GLB for ${heroId}:`, err);
      });

    this.heroPromises[heroId] = p;
    return p;
  }

  private loadRawGltf(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject);
    });
  }

  private async loadNormalized(
    url: string,
    targetHeight: number,
    facingRotY: number
  ): Promise<LoadedModelAsset> {
    const gltf = await this.loadRawGltf(url);

    gltf.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const rawHeight = size.y > 0.001 ? size.y : 1.8;
    const normScale = targetHeight / rawHeight;
    const yOffset = -box.min.y * normScale;

    return {
      scene: gltf.scene,
      animations: gltf.animations || [],
      normScale,
      yOffset,
      facingRotY,
    };
  }

  public cloneHero(
    heroId: HeroId
  ): { model: THREE.Object3D; animations: THREE.AnimationClip[]; animTarget: THREE.Object3D } | null {
    const asset = this.heroes[heroId] || this.heroes.marcus;
    if (!asset) return null;

    const wrapper = new THREE.Group();
    const inner = cloneSkinned(asset.scene);
    inner.scale.setScalar(asset.normScale);
    inner.position.y = asset.yOffset;
    wrapper.rotation.y = asset.facingRotY;
    wrapper.add(inner);

    return { model: wrapper, animations: asset.animations, animTarget: inner };
  }

  public cloneZombie(
    variant: 'basic' | 'runner' | 'bloater' = 'basic'
  ): { model: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    const asset = this.zombies[variant] || this.zombie;
    if (!asset) return null;
    const model = cloneSkinned(asset.scene);
    model.scale.setScalar(asset.normScale);
    model.position.y = asset.yOffset;
    return { model, animations: asset.animations };
  }
}

export const modelStore = new ModelAssetStore();
