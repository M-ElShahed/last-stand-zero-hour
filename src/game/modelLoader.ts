import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HeroId } from './data';
import { dressHero } from './heroGear';
import { prepareZombie } from './zombieBody';
import type { ZombieArchetype } from './characterMesh';

export interface LoadedModelAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  normScale: number;
  yOffset: number;
  facingRotY: number;
  /** The height the model is normalised to, so props can be sized against the body they sit on. */
  height: number;
}

interface HeroAssetConfig {
  url: string;
  targetHeight: number;
  facingRotY: number;
  externalAnimUrls?: string[];
}

export type PropAssetId = 'barrel' | 'crate' | 'armoredPickup';

interface PropAssetConfig {
  url: string;
  targetHeight: number;
  facingRotY: number;
}

const PROP_ASSET_CONFIGS: Record<PropAssetId, PropAssetConfig> = {
  barrel: {
    url: '/assets/3d/last-stand/quaternius-zombie-apocalypse/environment/Barrel.glb',
    targetHeight: 1.25,
    facingRotY: 0,
  },
  crate: {
    url: '/assets/3d/last-stand/quaternius-zombie-apocalypse/environment/Chest.glb',
    targetHeight: 1.25,
    facingRotY: 0,
  },
  armoredPickup: {
    url: '/assets/3d/last-stand/quaternius-zombie-apocalypse/vehicles/Vehicle_Pickup_Armored.glb',
    targetHeight: 1.78,
    facingRotY: 0,
  },
};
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
    // The soldier's body, in his own colours, helmet and heavy plates.
    url: '/models/soldier.glb',
    targetHeight: 1.92,
    facingRotY: 0,
  },
  sara: {
    url: '/models/hero_sara.glb',
    targetHeight: 1.82,
    facingRotY: Math.PI, // Michelle natively faces +Z -> rotate to -Z
    externalAnimUrls: ['/models/sara_anims.glb'],
  },
  nour: {
    url: '/models/hero_nour.glb',
    targetHeight: 1.83,
    facingRotY: Math.PI, // ReadyPlayerMe feminine GLB natively faces +Z -> rotate to -Z
    externalAnimUrls: ['/models/rpm_idle.glb', '/models/rpm_run.glb'],
  },
};

/**
 * The body each kind of infected is built on; the walkers a wave is mostly made of have four.
 * `zombieBody.ts` changes the build, the clothes and the walk, so kinds that share a file do not
 * look or move alike.
 */
const ZOMBIE_BODY_URLS: Record<Exclude<ZombieArchetype, 'walker'>, string> = {
  runner: '/models/zombie_girl.glb',
  shielder: '/models/zombie_fuz.glb',
  spitter: '/models/zombie_girl.glb',
  bloater: '/models/zombie_fuz.glb',
  charger: '/models/zombie_parasite.glb',
  brute: '/models/zombie_fuz.glb',
  boss: '/models/zombie_skeleton.glb',
};

const WALKER_BODY_URLS = [
  '/models/zombie_shirt.glb',
  '/models/zombie_doctor.glb',
  '/models/zombie_worker.glb',
  '/models/zombie_plaid.glb',
];

const ZOMBIE_HEIGHT = 1.86;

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
  public zombies: Partial<Record<ZombieArchetype, LoadedModelAsset[]>> = {};
  /** How many zombie bodies are ready. Rigs built before it changed may wear a stand-in. */
  public zombieLooks = 0;
  private zombieBodies = new Map<string, Promise<LoadedModelAsset>>();
  public props: Partial<Record<PropAssetId, LoadedModelAsset>> = {};
  public ready = false;
  private heroPromises: Partial<Record<HeroId, Promise<void>>> = {};
  private loadingPromise: Promise<void> | null = null;

  /** Which hero the pedestal is showing. Set before loading so the player never waits for a hero
   *  they did not pick. */
  private primaryHeroId: HeroId = 'marcus';

  public setPrimaryHero(heroId: HeroId): void {
    this.primaryHeroId = heroId;
    if (this.loadingPromise && !this.heroes[heroId]) {
      void this.ensureHeroLoaded(heroId);
    }
  }

  /**
   * Loads the selected hero first and resolves as soon as it is ready, then stages everything else
   * one model per idle slot. Two rules came out of the lobby report: a player must never wait for a
   * hero he did not pick, and two GLTF parses must never land in the same frame, because each one
   * blocks the main thread long enough to drop a frame on a phone.
   */
  public loadAll(onPrimaryHeroLoaded?: () => void): Promise<void> {
    if (this.heroes[this.primaryHeroId] && onPrimaryHeroLoaded) {
      onPrimaryHeroLoaded();
    }
    if (this.loadingPromise) return this.loadingPromise;

    const primary = this.primaryHeroId;
    const others = (Object.keys(HERO_ASSET_CONFIGS) as HeroId[]).filter((h) => h !== primary);

    this.loadingPromise = (async () => {
      await this.ensureHeroLoaded(primary);
      this.ready = true;
      if (onPrimaryHeroLoaded) onPrimaryHeroLoaded();
      void this.stageRemaining(others);
    })();

    return this.loadingPromise;
  }

  /** One model per idle slot, with a frame between each, so the parse cost is spread out. */
  private async stageRemaining(heroes: HeroId[]): Promise<void> {
    const propIds = Object.keys(PROP_ASSET_CONFIGS) as PropAssetId[];
    const zombieStep = (type: ZombieArchetype, url: string) => async () => {
      let loading = this.zombieBodies.get(url);
      if (!loading) this.zombieBodies.set(url, (loading = this.loadNormalized(url, ZOMBIE_HEIGHT, 0)));
      const asset = await loading;
      const prepared = prepareZombie(type, cloneSkinned(asset.scene), asset.height, asset.normScale);
      if (!prepared) return;
      (this.zombies[type] ??= []).push({ ...asset, ...prepared });
      this.zombieLooks += 1;
    };
    // The two kinds every opening wave is made of, then the squad, then the kinds that come later.
    const steps: Array<() => Promise<void>> = [
      zombieStep('walker', WALKER_BODY_URLS[0]),
      zombieStep('runner', ZOMBIE_BODY_URLS.runner),
      zombieStep('walker', WALKER_BODY_URLS[1]),
      ...heroes.map((h) => () => this.ensureHeroLoaded(h)),
      ...(['shielder', 'charger', 'spitter', 'bloater', 'brute', 'boss'] as const).map((type) => zombieStep(type, ZOMBIE_BODY_URLS[type])),
      ...WALKER_BODY_URLS.slice(2).map((url) => zombieStep('walker', url)),
      ...propIds.map((id) => () => {
        const cfg = PROP_ASSET_CONFIGS[id];
        return this.loadNormalized(cfg.url, cfg.targetHeight, cfg.facingRotY).then((a) => {
          this.props[id] = a;
        });
      }),
    ];
    for (const step of steps) {
      await this.nextIdle();
      try {
        await step();
      } catch (err) {
        console.warn('Model skipped, keeping the procedural rig for it:', err);
      }
      await this.nextFrame();
    }
  }

  private nextIdle(): Promise<void> {
    return new Promise((resolve) => {
      const w = window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (w.requestIdleCallback) w.requestIdleCallback(() => resolve(), { timeout: 900 });
      else window.setTimeout(resolve, 120);
    });
  }

  private nextFrame(): Promise<void> {
    return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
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
        try {
          dressHero(heroId, asset.scene, asset.height);
        } catch (err) {
          console.warn(`Hero kit skipped for ${heroId}:`, err);
        }
        this.heroes[heroId] = asset;
      })
      .catch((err) => {
        delete this.heroPromises[heroId];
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
      height: targetHeight,
    };
  }

  /**
   * The hero's own rig, or null when that hero's GLB has not arrived yet.
   *
   * It used to fall back to marcus's model here, which is how a run could open with the wrong
   * character on screen and correct itself once the real one finished parsing. A caller with no
   * model yet renders the procedural rig for the hero it asked for, never another hero's body.
   */
  public cloneHero(
    heroId: HeroId
  ): { model: THREE.Object3D; animations: THREE.AnimationClip[]; animTarget: THREE.Object3D } | null {
    const asset = this.heroes[heroId];
    if (!asset) return null;

    const wrapper = new THREE.Group();
    const inner = cloneSkinned(asset.scene);
    inner.scale.setScalar(asset.normScale);
    inner.position.y = asset.yOffset;
    wrapper.rotation.y = asset.facingRotY;
    wrapper.add(inner);

    return { model: wrapper, animations: asset.animations, animTarget: inner };
  }

  /** A private copy of a kind, or of a walker until that kind has been built. `nth` picks among its bodies. */
  public cloneZombie(
    archetype: ZombieArchetype,
    nth: number
  ): { model: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    const looks = this.zombies[archetype] || this.zombies.walker;
    if (!looks) return null;
    const asset = looks[nth % looks.length];
    const model = cloneSkinned(asset.scene);
    model.scale.setScalar(asset.normScale);
    model.position.y = asset.yOffset;
    return { model, animations: asset.animations };
  }

  public cloneProp(id: PropAssetId): THREE.Group | null {
    const asset = this.props[id];
    if (!asset) return null;
    const wrapper = new THREE.Group();
    const inner = asset.scene.clone(true);
    inner.scale.setScalar(asset.normScale);
    inner.position.y = asset.yOffset;
    wrapper.rotation.y = asset.facingRotY;
    wrapper.add(inner);
    return wrapper;
  }

  /**
   * Registers shared hero GLB geometries and materials so rig cleanup keeps cached templates intact.
   *
   * A rig is built from `SkeletonUtils.clone`, which shares geometry and material references with
   * the cached scene; disposing them from a rig would pull the template out from under every later
   * rig for that hero.
   */
  public collectProtectedHeroAssets(
    geometries: Set<THREE.BufferGeometry>,
    materials: Set<THREE.Material>
  ): void {
    for (const asset of Object.values(this.heroes)) {
      if (!asset) continue;
      asset.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry) geometries.add(mesh.geometry);
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m) materials.add(m);
        }
      });
    }
  }

  /** Registers shared prop GLB geometries and materials so scene cleanup keeps cached templates intact. */
  public collectProtectedPropAssets(
    geometries: Set<THREE.BufferGeometry>,
    materials: Set<THREE.Material>
  ): void {
    for (const asset of Object.values(this.props)) {
      if (!asset) continue;
      asset.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry) geometries.add(mesh.geometry);
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m) materials.add(m);
        }
      });
    }
  }
}

export const modelStore = new ModelAssetStore();
