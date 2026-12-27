import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CfHeroId } from '../../firebase';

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

  private inflight = new Map<string, Promise<void>>();
  private listeners = new Set<() => void>();

  constructor() {
    this.loader.setMeshoptDecoder(MeshoptDecoder);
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

  public ensureHero(id: CfHeroId): Promise<void> {
    if (this.heroes[id]) return Promise.resolve();
    const key = `hero:${id}`;
    if (this.inflight.has(key)) return this.inflight.get(key)!;
    const p = this.loadNormalized(HERO_URLS[id], 1.95)
      .then((asset) => {
        this.heroes[id] = asset;
        this.notify();
      })
      .catch((err) => {
        console.warn(`[Crownfall] Failed to load hero model ${id}:`, err);
      });
    this.inflight.set(key, p);
    return p;
  }

  public ensureAllyKnight(): Promise<void> {
    if (this.allyKnight) return Promise.resolve();
    const key = 'ally:knight';
    if (this.inflight.has(key)) return this.inflight.get(key)!;
    const p = this.loadNormalized(ALLY_KNIGHT_URL, 1.95)
      .then((asset) => {
        this.allyKnight = asset;
        this.notify();
      })
      .catch((err) => {
        console.warn('[Crownfall] Failed to load ally knight model:', err);
      });
    this.inflight.set(key, p);
    return p;
  }

  public ensureEnemy(keyName: CfEnemyModelKey): Promise<void> {
    if (this.enemies[keyName]) return Promise.resolve();
    const key = `enemy:${keyName}`;
    if (this.inflight.has(key)) return this.inflight.get(key)!;
    const p = this.loadNormalized(ENEMY_URLS[keyName], 1.82)
      .then((asset) => {
        this.enemies[keyName] = asset;
        this.notify();
      })
      .catch((err) => {
        console.warn(`[Crownfall] Failed to load enemy model ${keyName}:`, err);
      });
    this.inflight.set(key, p);
    return p;
  }

  public ensureWeapon(keyName: CfWeaponModelKey): Promise<void> {
    if (this.weapons[keyName]) return Promise.resolve();
    const key = `weapon:${keyName}`;
    if (this.inflight.has(key)) return this.inflight.get(key)!;
    const p = this.loadNormalized(WEAPON_URLS[keyName], 1.0)
      .then((asset) => {
        this.weapons[keyName] = asset;
        this.notify();
      })
      .catch((err) => {
        console.warn(`[Crownfall] Failed to load weapon model ${keyName}:`, err);
      });
    this.inflight.set(key, p);
    return p;
  }

  public ensureBuilding(keyName: CfBuildingModelKey): Promise<void> {
    if (this.buildings[keyName]) return Promise.resolve();
    const key = `building:${keyName}`;
    if (this.inflight.has(key)) return this.inflight.get(key)!;
    const p = this.loadNormalized(BUILDING_URLS[keyName], 2.5)
      .then((asset) => {
        this.buildings[keyName] = asset;
        this.notify();
      })
      .catch((err) => {
        console.warn(`[Crownfall] Failed to load building model ${keyName}:`, err);
      });
    this.inflight.set(key, p);
    return p;
  }

  public preloadCore(initialHero: CfHeroId = 'arthur'): void {
    // Prioritize active hero + castle HQ + core enemy + weapons immediately
    void this.ensureHero(initialHero);
    void this.ensureBuilding('castle');
    void this.ensureWeapon('crossbow_1h');
    void this.ensureWeapon('crossbow_2h');
    void this.ensureWeapon('sword_1h');
    void this.ensureWeapon('shield');
    void this.ensureWeapon('axe_1h');
    void this.ensureWeapon('staff');

    // Load remaining heroes, skeletons, and defense buildings right behind
    setTimeout(() => {
      (['arthur', 'lyra', 'magnus', 'selene'] as CfHeroId[]).forEach((h) => void this.ensureHero(h));
      void this.ensureAllyKnight();
      (['minion', 'warrior', 'rogue', 'mage'] as CfEnemyModelKey[]).forEach((e) => void this.ensureEnemy(e));
      (['tower_a', 'tower_b', 'tower_catapult', 'barracks', 'windmill', 'wall'] as CfBuildingModelKey[]).forEach(
        (b) => void this.ensureBuilding(b)
      );
    }, 120);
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
