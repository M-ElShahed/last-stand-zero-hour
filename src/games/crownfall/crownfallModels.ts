import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CfHeroId, CfWeaponId } from '../../firebase';

import { parseCrowd, type CfCrowdKey, type CfCrowdModel } from './horde';

export type CfEnemyModelKey = 'minion' | 'warrior' | 'rogue' | 'mage';
export type CfWeaponModelKey = 'crossbow_1h' | 'crossbow_2h' | 'sword_1h' | 'shield' | 'axe_1h' | 'staff';
export type CfBuildingModelKey = 'castle' | 'tower_a' | 'tower_b' | 'tower_catapult' | 'barracks' | 'windmill' | 'wall';

export interface CfLoadedAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  normScale: number;
  yOffset: number;
}

const HERO_URLS: Record<CfHeroId, string> = {
  arthur: '/models/crownfall/Rogue_Hooded.glb',
  lyra: '/models/crownfall/Rogue_Hooded.glb',
  magnus: '/models/crownfall/Barbarian.glb',
  selene: '/models/crownfall/Mage.glb',
};

const ALLY_KNIGHT_URL = '/models/crownfall/Knight.glb';

const ENEMY_URLS: Record<CfEnemyModelKey, string> = {
  minion: '/models/crownfall/Skeleton_Minion.glb',
  warrior: '/models/crownfall/Skeleton_Warrior.glb',
  rogue: '/models/crownfall/Skeleton_Rogue.glb',
  mage: '/models/crownfall/Skeleton_Mage.glb',
};

const WEAPON_URLS: Record<CfWeaponModelKey, string> = {
  crossbow_1h: '/models/crownfall/crossbow_1handed.gltf',
  crossbow_2h: '/models/crownfall/crossbow_2handed.gltf',
  sword_1h: '/models/crownfall/sword_1handed.gltf',
  shield: '/models/crownfall/shield_badge.gltf',
  axe_1h: '/models/crownfall/axe_1handed.gltf',
  staff: '/models/crownfall/staff.gltf',
};

const BUILDING_URLS: Record<CfBuildingModelKey, string> = {
  castle: '/models/crownfall/building_castle_blue.gltf',
  tower_a: '/models/crownfall/building_tower_A_blue.gltf',
  tower_b: '/models/crownfall/building_tower_B_blue.gltf',
  tower_catapult: '/models/crownfall/building_tower_catapult_blue.gltf',
  barracks: '/models/crownfall/building_barracks_blue.gltf',
  windmill: '/models/crownfall/building_windmill_blue.gltf',
  wall: '/models/crownfall/wall_straight.gltf',
};

function markSkipDispose(root: THREE.Object3D): void {
  root.traverse((obj) => {
    obj.userData.skipDispose = true;
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

class CrownfallModelStore {
  private loader = new GLTFLoader();
  public heroes: Partial<Record<CfHeroId, CfLoadedAsset>> = {};
  public allyKnight: CfLoadedAsset | null = null;
  public enemies: Partial<Record<CfEnemyModelKey, CfLoadedAsset>> = {};
  public weapons: Partial<Record<CfWeaponModelKey, CfLoadedAsset>> = {};
  public buildings: Partial<Record<CfBuildingModelKey, CfLoadedAsset>> = {};

  public crowds: Partial<Record<CfCrowdKey, CfCrowdModel>> = {};

  public ready = false;
  private inflight = new Map<string, Promise<void>>();
  private listeners = new Set<() => void>();
  private loadingPromise: Promise<void> | null = null;
  private primaryHeroId: CfHeroId = 'arthur';
  private primaryWeaponId: CfWeaponId = 'bow_royal';

  constructor() {
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  public weaponKeyFor(weaponId: CfWeaponId): CfWeaponModelKey {
    return weaponId === 'ballista_dragon' || weaponId === 'warbow_tri' ? 'crossbow_2h' : 'crossbow_1h';
  }

  public isHeroVisualReady(heroId: CfHeroId, weaponId: CfWeaponId): boolean {
    if (!this.heroes[heroId]) return false;
    if (heroId === 'arthur' || heroId === 'lyra') return true;
    return Boolean(this.weapons[this.weaponKeyFor(weaponId)]);
  }

  public setPrimaryLoadout(heroId: CfHeroId, weaponId: CfWeaponId): void {
    this.primaryHeroId = heroId;
    this.primaryWeaponId = weaponId;
    if (this.loadingPromise && !this.isHeroVisualReady(heroId, weaponId)) {
      void this.ensureHero(heroId);
      if (heroId !== 'arthur' && heroId !== 'lyra') {
        void this.ensureWeapon(this.weaponKeyFor(weaponId));
      }
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  }

  private loadRaw(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject);
    });
  }

  private async loadNormalized(url: string, targetHeight: number): Promise<CfLoadedAsset> {
    const gltf = await this.loadRaw(url);
    gltf.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const rawHeight = size.y > 0.001 ? size.y : 2.0;
    const normScale = targetHeight / rawHeight;
    const yOffset = -box.min.y * normScale;
    return {
      scene: gltf.scene,
      animations: gltf.animations || [],
      normScale,
      yOffset,
    };
  }

  private loadCachedAsset(
    key: string,
    hasValue: () => boolean,
    url: string,
    targetHeight: number,
    onLoaded: (asset: CfLoadedAsset) => void,
    errLabel: string
  ): Promise<void> {
    if (hasValue()) return Promise.resolve();
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const p = this.loadNormalized(url, targetHeight)
      .then((asset) => {
        onLoaded(asset);
        this.notify();
      })
      .catch((err) => {
        console.warn(`[Crownfall] Failed to load ${errLabel}:`, err);
      })
      .finally(() => {
        this.inflight.delete(key);
      });
    this.inflight.set(key, p);
    return p;
  }

  public ensureHero(id: CfHeroId): Promise<void> {
    return this.loadCachedAsset(
      `hero:${id}`,
      () => Boolean(this.heroes[id]),
      HERO_URLS[id],
      1.95,
      (asset) => { this.heroes[id] = asset; },
      `hero model ${id}`
    );
  }

  public ensureAllyKnight(): Promise<void> {
    return this.loadCachedAsset(
      'ally:knight',
      () => Boolean(this.allyKnight),
      ALLY_KNIGHT_URL,
      1.95,
      (asset) => { this.allyKnight = asset; },
      'ally knight model'
    );
  }

  public ensureEnemy(keyName: CfEnemyModelKey): Promise<void> {
    return this.loadCachedAsset(
      `enemy:${keyName}`,
      () => Boolean(this.enemies[keyName]),
      ENEMY_URLS[keyName],
      1.82,
      (asset) => { this.enemies[keyName] = asset; },
      `enemy model ${keyName}`
    );
  }

  public ensureWeapon(keyName: CfWeaponModelKey): Promise<void> {
    return this.loadCachedAsset(
      `weapon:${keyName}`,
      () => Boolean(this.weapons[keyName]),
      WEAPON_URLS[keyName],
      1.0,
      (asset) => { this.weapons[keyName] = asset; },
      `weapon model ${keyName}`
    );
  }

  public ensureBuilding(keyName: CfBuildingModelKey): Promise<void> {
    return this.loadCachedAsset(
      `building:${keyName}`,
      () => Boolean(this.buildings[keyName]),
      BUILDING_URLS[keyName],
      2.5,
      (asset) => { this.buildings[keyName] = asset; },
      `building model ${keyName}`
    );
  }

  /** The baked characters of the horde and the tower crews (scripts/bake-cf-crowd.mjs). */
  public ensureCrowd(keyName: CfCrowdKey): Promise<void> {
    if (this.crowds[keyName]) return Promise.resolve();
    const key = `crowd:${keyName}`;
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const p = fetch(`/models/crownfall/crowd/${keyName}.bin`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buffer) => {
        this.crowds[keyName] = parseCrowd(buffer);
        this.notify();
      })
      .catch((err) => {
        console.warn(`[Crownfall] Failed to load crowd ${keyName}:`, err);
      })
      .finally(() => {
        this.inflight.delete(key);
      });
    this.inflight.set(key, p);
    return p;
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

  /**
   * Loads the player's selected hero + weapon + castle + base raider first so the lobby and
   * opening combat wave never render procedural stand-ins, then stages remaining models one per
   * idle slot to avoid frame drops.
   */
  public loadPriority(
    heroId: CfHeroId,
    weaponId: CfWeaponId,
    onPrimaryReady?: () => void
  ): Promise<void> {
    this.setPrimaryLoadout(heroId, weaponId);
    if (this.ready && this.isHeroVisualReady(heroId, weaponId)) {
      onPrimaryReady?.();
    }
    if (this.loadingPromise) return this.loadingPromise;

    const primaryWep = this.weaponKeyFor(this.primaryWeaponId);
    const heroesToStage = (['arthur', 'lyra', 'magnus', 'selene'] as CfHeroId[]).filter(
      (h) => h !== this.primaryHeroId
    );
    const weaponsToStage = (['crossbow_1h', 'crossbow_2h', 'sword_1h', 'shield', 'axe_1h', 'staff'] as CfWeaponModelKey[]).filter(
      (w) => w !== primaryWep
    );
    const enemiesToStage = (['minion', 'warrior', 'rogue', 'mage'] as CfEnemyModelKey[]).filter(
      (e) => e !== 'minion'
    );
    const buildingsToStage = (['windmill', 'wall'] as CfBuildingModelKey[]);

    this.loadingPromise = (async () => {
      await Promise.all([
        this.ensureHero(this.primaryHeroId),
        this.ensureWeapon(primaryWep),
        this.ensureBuilding('castle'),
        this.ensureEnemy('minion'),
        ...(['raider', 'runner', 'shield', 'archer', 'wizard', 'bat'] as CfCrowdKey[]).map((c) => this.ensureCrowd(c)),
        this.ensureBuilding('tower_catapult'),
      ]);
      this.ready = true;
      onPrimaryReady?.();
      this.notify();

      const steps: Array<() => Promise<void>> = [
        ...heroesToStage.map((h) => () => this.ensureHero(h)),
        ...weaponsToStage.map((w) => () => this.ensureWeapon(w)),
        ...enemiesToStage.map((e) => () => this.ensureEnemy(e)),
        ...buildingsToStage.map((b) => () => this.ensureBuilding(b)),
      ];
      for (const step of steps) {
        await this.nextIdle();
        await step();
        await this.nextFrame();
      }
    })();

    return this.loadingPromise;
  }

  public preloadCore(initialHero: CfHeroId = 'arthur'): void {
    void this.loadPriority(initialHero, 'bow_royal');
  }

  public cloneHero(id: CfHeroId): { model: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    const asset = this.heroes[id] || this.heroes.arthur;
    if (!asset) return null;
    const clone = cloneSkinned(asset.scene);
    clone.scale.setScalar(asset.normScale);
    clone.position.y = asset.yOffset;
    markSkipDispose(clone);
    return { model: clone, animations: asset.animations };
  }

  public cloneAllyKnight(): { model: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    const asset = this.allyKnight;
    if (!asset) return null;
    const clone = cloneSkinned(asset.scene);
    clone.scale.setScalar(asset.normScale);
    clone.position.y = asset.yOffset;
    markSkipDispose(clone);
    return { model: clone, animations: asset.animations };
  }

  public cloneEnemy(keyName: CfEnemyModelKey, scaleMult = 1): { model: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    const asset = this.enemies[keyName] || this.enemies.minion;
    if (!asset) return null;
    const clone = cloneSkinned(asset.scene);
    clone.scale.setScalar(asset.normScale * scaleMult);
    clone.position.y = asset.yOffset * scaleMult;
    markSkipDispose(clone);
    return { model: clone, animations: asset.animations };
  }

  public cloneWeapon(keyName: CfWeaponModelKey, scale = 1): THREE.Object3D | null {
    const asset = this.weapons[keyName];
    if (!asset) return null;
    const clone = asset.scene.clone(true);
    clone.scale.setScalar(scale);
    markSkipDispose(clone);
    return clone;
  }

  public cloneBuilding(keyName: CfBuildingModelKey, targetHeight: number): THREE.Object3D | null {
    const asset = this.buildings[keyName];
    if (!asset) return null;
    const clone = asset.scene.clone(true);
    const ratio = targetHeight / 2.5;
    clone.scale.setScalar(asset.normScale * ratio);
    clone.position.y = asset.yOffset * ratio;
    markSkipDispose(clone);
    return clone;
  }
}

export const crownfallModels = new CrownfallModelStore();
