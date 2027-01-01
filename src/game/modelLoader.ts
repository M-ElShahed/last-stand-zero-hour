import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { retargetRotationClip } from './retarget';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HeroId } from './data';
import { dressHero } from './heroGear';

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
    // The soldier's body, in his own colours, helmet and heavy plates. `hero_tarek.glb` is an
    // untextured mannequin: it stays only as the source of the zombies' walk and run clips.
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
 * The bodies the roster can draw from. One model per silhouette that has to read at a glance:
 * a runner must not look like a walker at 360px, and a boss must not look like either.
 */
export type ZombieVariantKey = 'walker' | 'runner' | 'shielder' | 'charger' | 'boss';

const ZOMBIE_VARIANT_URLS: Record<ZombieVariantKey, string> = {
  walker: '/models/zombie.glb',
  runner: '/models/zombie_girl.glb',
  shielder: '/models/zombie_fuz.glb',
  charger: '/models/zombie_parasite.glb',
  boss: '/models/zombie_skeleton.glb',
};

/**
 * Which body an archetype wears. The kinds with no model of their own fall back to the walker
 * rather than to nothing: a missing model is a procedural rig, and the run should not depend on
 * how many assets shipped.
 */
export function zombieVariantFor(type: string): ZombieVariantKey {
  switch (type) {
    case 'runner':
      return 'runner';
    case 'shielder':
      return 'shielder';
    case 'charger':
      return 'charger';
    case 'boss':
      return 'boss';
    default:
      return 'walker';
  }
}

/**
 * The clips the zombie bodies borrow until their own arrive.
 *
 * The four supplied bodies ship one clip each, and one of them ships none: the rig looks for
 * `run`, then `walk`, then falls back to the first clip, so a body with only `idle` walks standing
 * still and a body with nothing stands frozen in its T-pose.
 *
 * The source has to be a `mixamorig:*` skeleton, not a Ready Player Me one: `rpm_idle.glb` and
 * `rpm_run.glb` name their bones `Hips` and `Spine` with no prefix, while every zombie body names
 * them `mixamorig:Hips`, and a track that names a bone the body does not have animates nothing.
 * `sara_anims.glb` binds, but carries only `Idle` and `Walking` - and the rig asks a runner for a
 * `run` clip, so a runner given that set stands still on its idle. `hero_tarek.glb` is Mixamo and
 * carries `idle`, `walk` and `run`.
 */
const ZOMBIE_LOCOMOTION_URLS = ['/models/hero_tarek.glb'];

/** Only the locomotion clips are borrowed; a hero's gestures are not a zombie's business. */
const isLocomotionClip = (clip: THREE.AnimationClip) => {
  const name = (clip.name || '').toLowerCase();
  return name.includes('idle') || name.includes('walk') || name.includes('run');
};

/**
 * Mixamo exports name their single clip after the service, `mixamo.com`. The rig looks clips up by
 * name - `idle`, then anything containing it - so an unrenamed clip leaves the body frozen on its
 * first frame. Renaming here keeps the fix in one place instead of in every downloaded asset.
 */
export function normalizeClipNames(animations: THREE.AnimationClip[]): THREE.AnimationClip[] {
  return animations.map((clip) => {
    const name = clip.name.trim().toLowerCase();
    if (name === 'mixamo.com' || name === 'mixamo' || name === '' || name === 'take 001') {
      return new THREE.AnimationClip('idle', clip.duration, clip.tracks);
    }
    return clip;
  });
}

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
  public zombies: Partial<Record<ZombieVariantKey, LoadedModelAsset>> = {};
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
    const zombieOrder: ZombieVariantKey[] = ['walker', 'runner', 'shielder', 'charger', 'boss'];
    // Loaded once and shared: the source scene and its clips, retargeted per body below.
    const locomotion = Promise.all(
      ZOMBIE_LOCOMOTION_URLS.map((url) =>
        this.loadRawGltf(url)
          .then((g) => ({ scene: g.scene, clips: (g.animations || []).filter(isLocomotionClip) }))
          .catch(() => null)
      )
    ).then((list) => list.filter((x) => x !== null) as Array<{ scene: THREE.Object3D; clips: THREE.AnimationClip[] }>);
    const zombieStep = (key: ZombieVariantKey) => () =>
        Promise.all([this.loadNormalized(ZOMBIE_VARIANT_URLS[key], 1.86, 0), locomotion]).then(([asset, sources]) => {
          const own = normalizeClipNames(asset.animations);
          // The walker ships its own locomotion and keeps it; the four new bodies borrow what they
          // are missing, which for the runner is everything. Borrowed clips are retargeted onto
          // this body's bind pose - copying quaternions straight across folds the legs, because
          // the two rigs' thighs sit 180 degrees apart.
          const borrowed =
            key === 'walker'
              ? []
              : sources.flatMap((src) =>
                  src.clips
                    .map((clip) => retargetRotationClip(src.scene, asset.scene, makeRotationOnlyClip(clip)))
                    .filter((clip) => clip.tracks.length > 0)
                );
          const merged = [...own, ...borrowed.filter((c) => !own.some((o) => o.name === c.name))];
          this.zombies[key] = { ...asset, animations: merged };
          if (key === 'walker') this.zombie = this.zombies[key] ?? null;
        });
    // The two bodies every opening wave is made of, then the squad, then the bodies that come later.
    const steps: Array<() => Promise<void>> = [
      ...zombieOrder.slice(0, 2).map(zombieStep),
      ...heroes.map((h) => () => this.ensureHeroLoaded(h)),
      ...zombieOrder.slice(2).map(zombieStep),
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

  /** Returns our cohesive straight-walking Mixamo zombie template for archetype differentiation. */
  public cloneZombie(
    archetype = 'walker'
  ): { model: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    const asset = this.zombies[zombieVariantFor(archetype)] || this.zombies.walker || this.zombie;
    if (!asset) return null;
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
