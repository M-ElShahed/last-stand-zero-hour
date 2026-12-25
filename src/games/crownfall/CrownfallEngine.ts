import * as THREE from 'three';
import {
  CF_PERKS,
  getCfEffectiveHeroDmgMult,
  getCfEffectiveHeroHp,
  getCfEffectiveWeaponDmg,
  getCfKingdomById,
  type CfHeroDef,
  type CfStageDef,
  type CfWeaponDef,
} from './data';
import type { PerkDef, PerkId } from '../../game/data';
import { animateHeroRig, createHeroRig, type HumanoidRig } from '../../game/characterMesh';
import { modelStore } from '../../game/modelLoader';
import { sound } from '../../game/sound';
import {
  CF_ENEMY_ROUTES,
  getEnemyKindForWave,
  getNearestForwardWaypointIndex,
  getRouteEndIndex,
  getRouteLane,
  getRouteProgress,
  getRouteWaypoint,
  getWaveTuning,
  isRangedTowerKind,
  type CfEnemyKind,
  type CfRangedTowerKind,
  type CfRouteLane,
} from './CrownfallTactics';

export interface CrownfallHudSnapshot {
  keepHp: number;
  keepMaxHp: number;
  battleCoins: number;
  kills: number;
  wave: number;
  totalWaves: number;
  towersBuilt: number;
  alliesAlive: number;
  ultimateCharge: number;
  ultimateActiveSec: number;
  bossName: string | null;
  bossHp: number;
  bossMaxHp: number;
  hardcore: boolean;
  affordableBuildsCount: number;
  buildPads: Array<{
    id: string;
    slotEn: string;
    slotAr: string;
    kind: PadKind | 'empty';
    level: number;
    maxLevel: number;
    nextCost: number | null;
    wallHp: number;
    wallMaxHp: number;
    targetMode: CfTowerTargetMode;
    upgradePath: CfTowerUpgradePath;
  }>;
  rallyCooldown: number;
  repairCooldown: number;
}

export interface CrownfallFloatEvent {
  id: number;
  xPct: number;
  yPct: number;
  text: string;
  color: string;
  big?: boolean;
}

export interface CrownfallRunResult {
  victory: boolean;
  stageNumber: number;
  mode: 'campaign' | 'endless';
  hardcore: boolean;
  kills: number;
  towersBuilt: number;
  starsEarned: number;
  goldEarned: number;
  bpXpEarned: number;
  waveReached: number;
  bossKilled: boolean;
}

export type CfBuildKind = CfRangedTowerKind;
type PadKind = CfBuildKind | 'barracks' | 'wall' | 'mill';
export type CfTowerTargetMode = 'first' | 'strongest' | 'closest';
export type CfTowerUpgradePath = 'power' | 'range' | 'rapid';
type EnemyKind = CfEnemyKind;

interface BuildPad {
  id: string;
  slotEn: string;
  slotAr: string;
  kind: PadKind;
  x: number;
  z: number;
  level: number;
  maxLevel: number;
  costs: number[];
  group: THREE.Group;
  labelMesh: THREE.Mesh;
  structureGroup: THREE.Group;
  fireCd: number;
  spawnCd: number;
  millCd: number;
  wallHp: number;
  wallMaxHp: number;
  targetMode: CfTowerTargetMode;
  upgradePath: CfTowerUpgradePath;
}

interface CfEnemy {
  id: number;
  kind: EnemyKind;
  routeLane: CfRouteLane;
  routeIndex: number;
  mesh: THREE.Group;
  hpBar?: THREE.Mesh;
  aura?: THREE.Mesh;
  telegraph?: THREE.Mesh;
  telegraphTimer: number;
  hp: number;
  maxHp: number;
  speed: number;
  dmg: number;
  rewardCoins: number;
  attackCd: number;
  hitFlash: number;
  dying: boolean;
  deathTimer: number;
  slowTimer: number;
  healCd: number;
}

interface CfAlly {
  mesh: THREE.Group;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  attackCd: number;
  homeX: number;
  homeZ: number;
}

interface CfArrow {
  mesh: THREE.Mesh;
  vx: number;
  vz: number;
  dmg: number;
  crit: boolean;
  pierce: number;
  hitIds: Set<number>;
  life: number;
  isFire: boolean;
  slowDuration: number;
  splashRadius: number;
  trailTimer: number;
}

interface CfCoin {
  mesh: THREE.Mesh;
  value: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  magnet: boolean;
}

interface CfParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

function makePadLabelTexture(icon: string, title: string, costText: string, borderHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(11, 31, 60, 0.88)';
  ctx.fillRect(10, 10, 236, 236);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 228, 228);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText(icon, 128, 86);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(title, 128, 152);

  ctx.fillStyle = '#fde047';
  ctx.font = '900 44px sans-serif';
  ctx.fillText(costText, 128, 206);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function addRoyalGear(rig: HumanoidRig, hero: CfHeroDef): void {
  // Golden Crown on head
  const crown = new THREE.Group();
  const crownMat = new THREE.MeshStandardMaterial({
    color: hero.crownColor,
    emissive: hero.crownColor,
    emissiveIntensity: 0.35,
    metalness: 0.85,
    roughness: 0.2,
  });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.11, 8), crownMat);
  crown.add(band);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 4), crownMat);
    spike.position.set(Math.cos(a) * 0.15, 0.1, Math.sin(a) * 0.15);
    crown.add(spike);
  }
  crown.position.set(0, 1.72, 0.0);
  rig.root.add(crown);

  // Flowing Royal Cape on back
  const cape = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.92, 0.06),
    new THREE.MeshStandardMaterial({
      color: hero.capeColor,
      roughness: 0.65,
      metalness: 0.1,
    })
  );
  cape.position.set(0, 0.98, 0.26);
  cape.rotation.x = -0.18;
  rig.root.add(cape);
}

export class CrownfallEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rafId = 0;
  private destroyed = false;
  private lastTime = 0;
  private maxPixelRatio = 1.75;
  private minPixelRatio = 0.85;
  private averageFrameMs = 16.7;
  private qualityCheckTimer = 0;

  private lobbyGroup = new THREE.Group();
  private combatGroup = new THREE.Group();
  private lobbyHeroRig: HumanoidRig | null = null;
  private lobbyRotation = Math.PI;
  private lobbyDragging = false;
  private lobbyLastX = 0;

  private kingRig: HumanoidRig | null = null;
  private kingX = 0;
  private kingZ = 4.2;
  private kingFacing = Math.PI; // faces north (-z)
  private kingMoveDir = new THREE.Vector2(0, 0);
  private joyActive = false;
  private joyOrigin = new THREE.Vector2(0, 0);
  private keys = new Set<string>();

  private mode: 'lobby' | 'combat' = 'lobby';
  private paused = false;
  private runEnded = false;
  private runMode: 'campaign' | 'endless' = 'campaign';
  private hardcore = false;
  private alreadyCleared = false;

  private currentStage: CfStageDef | null = null;
  private currentHero: CfHeroDef | null = null;
  private currentHeroLevel = 1;
  private currentWeapon: CfWeaponDef | null = null;
  private currentWeaponLevel = 1;

  private keepHp = 300;
  private keepMaxHp = 300;
  private battleCoins = 30;
  private kills = 0;
  private wave = 1;
  private totalWaves = 3;
  private waveEnemiesLeftToSpawn = 0;
  private spawnTimer = 0;
  private wavePauseTimer = 0;
  private kingFireCd = 0;
  private ultimateCharge = 0;
  private ultimateActiveSec = 0;
  private frostTimer = 0;
  private towerOverdriveTimer = 0;
  private rallyCooldown = 0;
  private repairCooldown = 0;
  private bossKilledThisRun = false;
  private bossEntity: CfEnemy | null = null;
  private activePerks = new Set<PerkId>();
  private hudTimer = 0;
  private nextId = 1;

  private pads: BuildPad[] = [];
  private enemies: CfEnemy[] = [];
  private allies: CfAlly[] = [];
  private arrows: CfArrow[] = [];
  private coins: CfCoin[] = [];
  private particles: CfParticle[] = [];
  private readonly particleGeometry = new THREE.IcosahedronGeometry(0.12, 0);
  private readonly arrowGeometry = new THREE.BoxGeometry(0.11, 0.11, 0.95);
  private readonly coinGeometry = new THREE.CylinderGeometry(0.28, 0.28, 0.1, 10);
  private readonly coinMaterial = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.5, metalness: 0.85, roughness: 0.2 });
  private readonly vfxMaterials = new Map<number, THREE.MeshBasicMaterial>();
  private readonly arrowMaterials = new Map<number, THREE.MeshBasicMaterial>();
  private keepMesh: THREE.Group | null = null;
  private groundRing: THREE.Mesh | null = null;

  private onHudUpdate: (hud: CrownfallHudSnapshot) => void;
  private onFloatingText: (evt: CrownfallFloatEvent) => void;
  private onRunEnd: (result: CrownfallRunResult) => void;
  private onPerkChoices?: (choices: PerkDef[]) => void;

  private boundResize: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (hud: CrownfallHudSnapshot) => void;
      onFloatingText: (evt: CrownfallFloatEvent) => void;
      onRunEnd: (result: CrownfallRunResult) => void;
      onPerkChoices?: (choices: PerkDef[]) => void;
    }
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onFloatingText = callbacks.onFloatingText;
    this.onRunEnd = callbacks.onRunEnd;
    this.onPerkChoices = callbacks.onPerkChoices;

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 480);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x5cc4f5);
    this.scene.fog = new THREE.FogExp2(0x7cc8f0, 0.011);

    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.2, 140);

    // Keep the battlefield responsive on phones without flattening desktop visuals.
    const isLowPowerDevice =
      window.matchMedia('(max-width: 768px)').matches ||
      (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
    const pixelRatioCap = isLowPowerDevice ? 1.25 : 1.75;
    const shadowMapSize = isLowPowerDevice ? 512 : 1024;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !isLowPowerDevice,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, pixelRatioCap);
    this.minPixelRatio = Math.min(0.85, this.maxPixelRatio);
    this.renderer.setPixelRatio(this.maxPixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = isLowPowerDevice ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xdff4ff, 0x3f6212, 1.05);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff3d1, 2.2);
    sun.position.set(14, 24, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    sun.shadow.camera.left = -20;
    sun.shadow.camera.right = 20;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    this.scene.add(sun);

    this.buildLobbyBackdrop();
    this.scene.add(this.lobbyGroup);
    this.combatGroup.visible = false;
    this.scene.add(this.combatGroup);

    this.boundResize = this.handleResize.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundKeyDown = (e) => this.keys.add(e.code);
    this.boundKeyUp = (e) => this.keys.delete(e.code);

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);

    void modelStore.loadAll().then(() => {
      if (!this.destroyed && this.mode === 'lobby' && this.currentHero && this.currentWeapon) {
        this.showLobbyHero(this.currentHero, this.currentWeapon);
      }
    });

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private buildLobbyBackdrop(): void {
    // Sunlit stone pedestal + royal castle battlements behind hero
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.8, 0.36, 28),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.25 })
    );
    pedestal.position.set(0, -0.18, 0);
    pedestal.receiveShadow = true;
    this.lobbyGroup.add(pedestal);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.56, 0.06, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.45, metalness: 0.85, roughness: 0.2 })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.set(0, 0.01, 0);
    this.lobbyGroup.add(goldRing);

    const grass = new THREE.Mesh(
      new THREE.CircleGeometry(14, 24),
      new THREE.MeshStandardMaterial({ color: 0x4ca64c, roughness: 0.9 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.36;
    this.lobbyGroup.add(grass);

    // Castle wall & twin towers in background
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.75 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(14, 2.2, 1.2), stoneMat);
    wall.position.set(0, 0.7, -8.5);
    this.lobbyGroup.add(wall);

    [-3.6, 3.6].forEach((tx) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 4.2, 10), stoneMat);
      tower.position.set(tx, 1.7, -8.2);
      this.lobbyGroup.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.8, 10), roofMat);
      roof.position.set(tx, 4.6, -8.2);
      this.lobbyGroup.add(roof);
    });
  }

  public showLobbyHero(hero: CfHeroDef, weapon: CfWeaponDef): void {
    this.currentHero = hero;
    this.currentWeapon = weapon;
    this.mode = 'lobby';
    this.paused = false;
    this.combatGroup.visible = false;
    this.lobbyGroup.visible = true;
    sound.setMusicMode('lobby');

    if (this.lobbyHeroRig) {
      this.disposeCombatTree(this.lobbyHeroRig.root);
      this.lobbyGroup.remove(this.lobbyHeroRig.root);
      this.lobbyHeroRig = null;
    }

    const fakeHero = {
      id: hero.modelKey,
      nameAr: hero.nameAr,
      nameEn: hero.nameEn,
      roleAr: hero.roleAr,
      roleEn: hero.roleEn,
      ultimateAr: hero.ultimateAr,
      ultimateEn: hero.ultimateEn,
      ultimateDescAr: hero.ultimateDescAr,
      ultimateDescEn: hero.ultimateDescEn,
      baseHp: hero.baseHp,
      damageBonus: hero.damageBonus,
      critBonus: hero.critBonus,
      moveSpeed: hero.moveSpeed,
      unlockCost: hero.unlockCost,
      unlockStage: hero.unlockStage,
      accentColor: hero.accentColor,
      suitColor: hero.capeColor,
      armorColor: 0x1e293b,
      skinTone: 0xd9a682,
      visorColor: hero.crownColor,
    };
    const fakeWeapon = {
      id: 'ar_m4' as const,
      nameAr: weapon.nameAr,
      nameEn: weapon.nameEn,
      classAr: weapon.classAr,
      classEn: weapon.classEn,
      rarity: 'legendary' as const,
      baseDamage: weapon.baseDamage,
      fireRate: weapon.fireRate,
      pellets: 1,
      spread: weapon.spread,
      pierce: weapon.pierce,
      knockback: 0,
      critChance: weapon.critChance,
      critMult: 1.8,
      range: weapon.range,
      unlockCost: weapon.unlockCost,
      color: weapon.color,
      accentHex: weapon.accentHex,
      soundType: 'ar' as const,
    };

    const rig = createHeroRig(fakeHero, fakeWeapon);
    // createHeroRig reuses shared modelStore GLB geometries/textures and module shadow discs.
    rig.root.children.forEach((child) => {
      child.userData.skipDispose = true;
    });
    addRoyalGear(rig, hero);
    rig.root.position.set(0, 0.02, 0);
    rig.root.rotation.y = this.lobbyRotation;
    this.lobbyGroup.add(rig.root);
    this.lobbyHeroRig = rig;

    this.scene.background = new THREE.Color(0x63c7f7);
    this.scene.fog = new THREE.FogExp2(0x8bd8fa, 0.015);
    this.camera.position.set(0, 1.56, 5.6);
    this.camera.lookAt(0, 0.36, 0);
  }

  public startRun(params: {
    stage: CfStageDef;
    mode: 'campaign' | 'endless';
    hardcore: boolean;
    hero: CfHeroDef;
    heroLevel: number;
    weapon: CfWeaponDef;
    weaponLevel: number;
    alreadyCleared?: boolean;
  }): void {
    sound.unlock();
    this.clearCombat();
    this.mode = 'combat';
    this.paused = false;
    this.runEnded = false;
    this.lobbyGroup.visible = false;
    this.combatGroup.visible = true;

    this.currentStage = params.stage;
    this.runMode = params.mode;
    this.hardcore = params.hardcore;
    this.alreadyCleared = Boolean(params.alreadyCleared);
    this.currentHero = params.hero;
    this.currentHeroLevel = params.heroLevel;
    this.currentWeapon = params.weapon;
    this.currentWeaponLevel = params.weaponLevel;

    const kingdom = getCfKingdomById(params.stage.chapterId);
    this.scene.background = new THREE.Color(kingdom.skyHex);
    this.scene.fog = new THREE.FogExp2(kingdom.skyHex, 0.0085);

    const baseKeep = Math.round((260 + getCfEffectiveHeroHp(params.hero, params.heroLevel) * 1.4) * (params.hardcore ? 0.55 : 1));
    this.keepMaxHp = baseKeep;
    this.keepHp = baseKeep;
    this.battleCoins = params.stage.startingCoins;
    this.kills = 0;
    this.wave = 1;
    this.totalWaves = params.mode === 'endless' ? 99 : params.stage.waves;
    this.ultimateCharge = 0;
    this.ultimateActiveSec = 0;
    this.frostTimer = 0;
    this.towerOverdriveTimer = 0;
    this.rallyCooldown = 0;
    this.repairCooldown = 0;
    this.bossKilledThisRun = false;
    this.bossEntity = null;
    this.activePerks.clear();

    this.buildBattlefield(kingdom);
    this.spawnKing(params.hero, params.weapon);
    this.beginWave(1);
    sound.setMusicMode('combat');

    this.camera.position.set(0, 15.6, 19.6);
    this.camera.lookAt(0, 0.5, -2.6);
    this.emitHud();
  }

  private disposeCombatTree(root: THREE.Object3D): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const sharedMaterials = new Set<THREE.Material>([
      ...this.vfxMaterials.values(),
      ...this.arrowMaterials.values(),
      this.coinMaterial,
    ]);
    const visit = (node: THREE.Object3D): void => {
      if (node.userData?.skipDispose) return;
      const drawable = node as THREE.Object3D & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (drawable.geometry) {
        if (
          drawable.geometry !== this.particleGeometry &&
          drawable.geometry !== this.arrowGeometry &&
          drawable.geometry !== this.coinGeometry
        ) {
          geometries.add(drawable.geometry);
        }
        const list = Array.isArray(drawable.material)
          ? drawable.material
          : drawable.material
            ? [drawable.material]
            : [];
        for (const material of list) {
          if (sharedMaterials.has(material)) continue;
          materials.add(material);
          for (const value of Object.values(material)) {
            if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
              textures.add(value as THREE.Texture);
            }
          }
        }
      }
      for (const child of node.children) {
        visit(child);
      }
    };
    visit(root);
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
  }

  private clearCombat(): void {
    this.disposeCombatTree(this.combatGroup);
    while (this.combatGroup.children.length > 0) {
      this.combatGroup.remove(this.combatGroup.children[0]);
    }
    this.pads = [];
    this.enemies = [];
    this.allies = [];
    this.arrows = [];
    this.coins = [];
    this.particles = [];
    this.kingRig = null;
    this.keepMesh = null;
    this.groundRing = null;
  }

  private buildBattlefield(kingdom: ReturnType<typeof getCfKingdomById>): void {
    // Lush meadow / kingdom ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(52, 64),
      new THREE.MeshStandardMaterial({ color: kingdom.groundHex, roughness: 0.92 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.combatGroup.add(ground);

    // 3 converging cobblestone attack roads (Kingshot signature lanes!)
    const roadMat = new THREE.MeshStandardMaterial({ color: kingdom.roadHex, roughness: 0.85 });
    const centerRoad = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 34), roadMat);
    centerRoad.rotation.x = -Math.PI / 2;
    centerRoad.position.set(0, 0.02, -5);
    centerRoad.receiveShadow = true;
    this.combatGroup.add(centerRoad);

    const laneVisuals: Array<{ lane: CfRouteLane; color: number }> = [
      { lane: 'left', color: 0x60a5fa },
      { lane: 'center', color: 0xfbbf24 },
      { lane: 'right', color: 0xf472b6 },
    ];
    for (const item of laneVisuals) {
      const routePoints = CF_ENEMY_ROUTES[item.lane].map(([x, z]) => new THREE.Vector3(x, 0.055, z));
      const routeLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(routePoints), new THREE.LineBasicMaterial({ color: item.color, transparent: true, opacity: 0.5 }));
      this.combatGroup.add(routeLine);
      for (const [mx, mz] of CF_ENEMY_ROUTES[item.lane].slice(1, 4)) {
        const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.35, 6), new THREE.MeshStandardMaterial({ color: item.color, emissive: item.color, emissiveIntensity: 0.8 }));
        marker.position.set(mx, 0.68, mz);
        this.combatGroup.add(marker);
      }
    }

    [-4.8, 4.8].forEach((lx) => {
      const sideRoad = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 26), roadMat);
      sideRoad.rotation.x = -Math.PI / 2;
      sideRoad.position.set(lx, 0.018, -7);
      sideRoad.rotation.z = lx < 0 ? -0.14 : 0.14;
      sideRoad.receiveShadow = true;
      this.combatGroup.add(sideRoad);
    });

    // Stylized medieval pine trees along the borders
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: kingdom.id === 2 ? 0xd97706 : kingdom.id === 3 ? 0x1e293b : 0x15803d, roughness: 0.8 });
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.1, 6), trunkMat);
      trunk.position.y = 0.55;
      tree.add(trunk);
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.0, 7), leafMat);
      cone1.position.y = 1.9;
      tree.add(cone1);
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.4, 7), leafMat);
      cone2.position.y = 2.9;
      tree.add(cone2);
      tree.position.set(side * (9.5 + (i % 3) * 1.6), 0, -18 + i * 2.5);
      this.combatGroup.add(tree);
    }

    // Environmental dressing: shared low-poly props keep the battlefield readable
    // while adding depth beyond the road/tree silhouettes.
    const rockMat = new THREE.MeshStandardMaterial({ color: kingdom.id === 3 ? 0x475569 : 0x78716c, roughness: 0.96 });
    const shrubMat = new THREE.MeshStandardMaterial({ color: kingdom.id === 2 ? 0x9a3412 : 0x3f7d3b, roughness: 1 });
    const stoneGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const shrubGeo = new THREE.IcosahedronGeometry(0.58, 1);
    const borderStonePositions: Array<[number, number, number, number]> = [
      [-8.0, -17, 0.45, 0.8], [8.0, -16, 0.55, 1.1], [-8.7, -10, 0.35, 0.7],
      [8.6, -8.5, 0.5, 0.9], [-9.0, -2.5, 0.42, 1.2], [9.0, -1.5, 0.38, 0.75],
      [-8.2, 5.5, 0.5, 1.0], [8.1, 6.0, 0.48, 0.85], [-6.8, 9.0, 0.32, 0.7],
      [6.9, 9.2, 0.36, 0.9],
    ];
    for (const [x, z, scale, yaw] of borderStonePositions) {
      const stone = new THREE.Mesh(stoneGeo, rockMat);
      stone.position.set(x, scale * 0.48, z);
      stone.scale.set(scale * 1.25, scale, scale * 0.82);
      stone.rotation.set(yaw * 0.18, yaw, yaw * 0.12);
      stone.castShadow = true;
      stone.receiveShadow = true;
      this.combatGroup.add(stone);
    }

    const shrubPositions: Array<[number, number, number]> = [
      [-10.2, -14, 0.85], [10.1, -12.5, 0.95], [-10.5, -5.5, 0.72],
      [10.4, -4.2, 0.8], [-9.8, 3.2, 0.92], [9.9, 3.8, 0.78],
      [-7.8, 8.6, 0.65], [7.7, 8.8, 0.72],
    ];
    for (const [x, z, scale] of shrubPositions) {
      const shrub = new THREE.Mesh(shrubGeo, shrubMat);
      shrub.position.set(x, scale * 0.48, z);
      shrub.scale.set(scale * 1.25, scale * 0.8, scale);
      shrub.rotation.y = (x * z) % Math.PI;
      shrub.castShadow = true;
      this.combatGroup.add(shrub);
    }

    // Small kingdom pennants make the keep approach feel inhabited.
    const bannerPoleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.65, roughness: 0.35 });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: kingdom.id === 2 ? 0xf59e0b : kingdom.id === 3 ? 0x64748b : 0x2563eb,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    for (const x of [-8.7, 8.7]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 3.2, 6), bannerPoleMat);
      pole.position.set(x, 1.6, 7.2);
      pole.castShadow = true;
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.25), bannerMat);
      flag.position.set(x + (x < 0 ? 0.42 : -0.42), 2.55, 7.2);
      flag.rotation.y = x < 0 ? -0.12 : Math.PI + 0.12;
      this.combatGroup.add(pole, flag);
    }

    // Subtle broken-stone edging separates the playable roads from grass.
    const edgingMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.92 });
    const edgingGeo = new THREE.BoxGeometry(0.22, 0.16, 1.35);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const edge = new THREE.Mesh(edgingGeo, edgingMat);
        edge.position.set(side * (2.35 + i * 0.025), 0.09, -19 + i * 2.45);
        edge.rotation.y = (i % 3 - 1) * 0.045;
        edge.castShadow = true;
        this.combatGroup.add(edge);
      }
    }

    // 3D Castle Keep at South end (z = 10.2)
    const keep = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.2, 3.4), stoneMat);
    base.position.y = 1.6;
    base.castShadow = true;
    keep.add(base);

    const gateDoor = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.25, 0.28), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.82 }));
    gateDoor.position.set(0, 1.12, -1.72);
    keep.add(gateDoor);
    const gateFrameMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0x92400e, emissiveIntensity: 0.5, metalness: 0.72, roughness: 0.28 });
    const gatePostL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.55, 0.38), gateFrameMat);
    gatePostL.position.set(-1.18, 1.28, -1.82);
    const gatePostR = gatePostL.clone();
    gatePostR.position.x = 1.18;
    const gateHeader = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.32, 0.42), gateFrameMat);
    gateHeader.position.set(0, 2.55, -1.82);
    keep.add(gatePostL, gatePostR, gateHeader);
    const gateGlow = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.9, 0.06), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.2 }));
    gateGlow.position.set(0, 1.12, -2.02);
    keep.add(gateGlow);

    [-3.6, 0, 3.6].forEach((tx, idx) => {
      const h = idx === 1 ? 3.5 : 4.0;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, h, 8), stoneMat);
      t.position.set(tx, h / 2, 0.3);
      t.castShadow = true;
      keep.add(t);
      const r = new THREE.Mesh(new THREE.ConeGeometry(1.18, 1.4, 8), roofMat);
      r.position.set(tx, h + 0.7, 0.3);
      keep.add(r);
    });
    keep.position.set(0, 0, 12.2);
    this.combatGroup.add(keep);
    this.keepMesh = keep;

    // 10 Tactical Build Pads positioned cleanly outside enemy lane routes.
    const padConfigs: Array<{ id: string; slotEn: string; slotAr: string; kind: PadKind; x: number; z: number; costs: number[] }> = [
      { id: 'tower_l3', slotEn: 'L-FRONT', slotAr: 'يسار أمام', kind: 'tower', x: -6.8, z: -10.5, costs: [24, 44, 72] },
      { id: 'tower_r3', slotEn: 'R-FRONT', slotAr: 'يمين أمام', kind: 'tower', x: 6.8, z: -10.5, costs: [24, 44, 72] },
      { id: 'tower_l2', slotEn: 'L-MID', slotAr: 'يسار وسط', kind: 'tower', x: -6.5, z: -5.6, costs: [20, 38, 65] },
      { id: 'tower_r2', slotEn: 'R-MID', slotAr: 'يمين وسط', kind: 'tower', x: 6.5, z: -5.6, costs: [20, 38, 65] },
      { id: 'tower_l', slotEn: 'L-REAR', slotAr: 'يسار خلف', kind: 'tower', x: -5.9, z: -1.2, costs: [15, 30, 55] },
      { id: 'tower_r', slotEn: 'R-REAR', slotAr: 'يمين خلف', kind: 'tower', x: 5.9, z: -1.2, costs: [15, 30, 55] },
      { id: 'wall_c', slotEn: 'CENTER', slotAr: 'الوسط', kind: 'wall', x: 0, z: 1.5, costs: [18, 35, 60] },
      { id: 'mill_c', slotEn: 'L-FLANK', slotAr: 'جناح يسار', kind: 'mill', x: -6.2, z: 2.4, costs: [12, 25, 45] },
      { id: 'barracks_l', slotEn: 'L-GATE', slotAr: 'بوابة يسار', kind: 'barracks', x: -4.4, z: 5.2, costs: [20, 40, 65] },
      { id: 'barracks_r', slotEn: 'R-GATE', slotAr: 'بوابة يمين', kind: 'barracks', x: 4.4, z: 5.2, costs: [20, 40, 65] },
    ];

    for (const cfg of padConfigs) {
      this.createBuildPad(cfg);
    }
  }

  private getPadVisuals(kind: PadKind): { icon: string; title: string; color: string } {
    if (kind === 'tower') return { icon: '🏹', title: 'ARCHER', color: '#38bdf8' };
    if (kind === 'ballista') return { icon: '🎯', title: 'BALLISTA', color: '#f97316' };
    if (kind === 'mage') return { icon: '🔮', title: 'MAGE', color: '#c084fc' };
    if (kind === 'cannon') return { icon: '💣', title: 'CANNON', color: '#f87171' };
    if (kind === 'frost') return { icon: '❄️', title: 'FROST', color: '#67e8f9' };
    if (kind === 'watch') return { icon: '⚡', title: 'WATCH', color: '#fde047' };
    if (kind === 'barracks') return { icon: '⚔️', title: 'KNIGHTS', color: '#f59e0b' };
    if (kind === 'wall') return { icon: '🧱', title: 'WALL', color: '#a855f7' };
    return { icon: '💰', title: 'GOLD MILL', color: '#34d399' };
  }

  private createBuildPad(cfg: { id: string; slotEn: string; slotAr: string; kind: PadKind; x: number; z: number; costs: number[] }): void {
    const group = new THREE.Group();
    group.position.set(cfg.x, 0.04, cfg.z);

    const vis = this.getPadVisuals(cfg.kind);
    const labelTex = makePadLabelTexture(vis.icon, vis.title, `🪙 ${cfg.costs[0]}`, vis.color);
    const labelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 2.35),
      new THREE.MeshBasicMaterial({ map: labelTex, transparent: true })
    );
    labelMesh.rotation.x = -Math.PI / 2;
    group.add(labelMesh);

    const structureGroup = new THREE.Group();
    group.add(structureGroup);
    this.combatGroup.add(group);

    this.pads.push({
      id: cfg.id,
      slotEn: cfg.slotEn,
      slotAr: cfg.slotAr,
      kind: cfg.kind,
      x: cfg.x,
      z: cfg.z,
      level: 0,
      maxLevel: cfg.costs.length,
      costs: cfg.costs,
      group,
      labelMesh,
      structureGroup,
      fireCd: 0.2,
      spawnCd: 1.0,
      millCd: 4.5,
      wallHp: 0,
      wallMaxHp: 0,
      targetMode: 'first',
      upgradePath: 'power',
    });
  }

  private refreshPadVisuals(pad: BuildPad): void {
    const vis = this.getPadVisuals(pad.kind);
    const nextCost = pad.level < pad.maxLevel ? `🪙 ${pad.costs[pad.level]}` : 'MAX ★';
    const nextTitle = pad.level === 0 ? vis.title : `${vis.title} Lv.${pad.level}`;
    const mat = pad.labelMesh.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.map = makePadLabelTexture(vis.icon, nextTitle, nextCost, pad.level >= pad.maxLevel ? '#34d399' : vis.color);
    mat.needsUpdate = true;

    this.disposeCombatTree(pad.structureGroup);
    while (pad.structureGroup.children.length > 0) {
      pad.structureGroup.remove(pad.structureGroup.children[0]);
    }
    if (pad.level === 0) return;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: pad.level >= 3 ? 0xfbbf24 : pad.level === 2 ? 0x38bdf8 : 0x2563eb,
      emissive: pad.level >= 3 ? 0xd97706 : 0x000000,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });

    if (isRangedTowerKind(pad.kind)) {
      const h = 2.0 + pad.level * 0.65;
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, h, 1.35), stoneMat);
      body.position.y = h / 2;
      body.castShadow = true;
      pad.structureGroup.add(body);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.35, 1.75), woodMat);
      top.position.y = h + 0.15;
      pad.structureGroup.add(top);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.1, 4), accentMat);
      roof.position.y = h + 0.85;
      roof.rotation.y = Math.PI / 4;
      pad.structureGroup.add(roof);
      if (pad.kind === 'ballista') {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.14, 0.22), new THREE.MeshStandardMaterial({ color: 0x78350f, metalness: 0.35 }));
        beam.position.y = h + 0.65;
        pad.structureGroup.add(beam);
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.25, 6), accentMat);
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(0, h + 0.65, -0.28);
        pad.structureGroup.add(bolt);
      } else if (pad.kind === 'mage') {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 12), new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 1.25, roughness: 0.18, metalness: 0.35 }));
        orb.position.y = h + 0.95;
        pad.structureGroup.add(orb);
      } else if (pad.kind === 'cannon') {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 1.65, 10), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.25 }));
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, h + 0.55, -0.42);
        pad.structureGroup.add(barrel);
      } else if (pad.kind === 'frost') {
        const frostMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x0891b2, emissiveIntensity: 0.8, transparent: true, opacity: 0.9 });
        for (let i = 0; i < 3; i++) {
          const shard = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.85 + i * 0.16, 5), frostMat);
          shard.position.set((i - 1) * 0.42, h + 0.78, 0);
          pad.structureGroup.add(shard);
        }
      } else if (pad.kind === 'watch') {
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 1.15, 6), new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xca8a04, emissiveIntensity: 1.1 }));
        beacon.position.y = h + 0.85;
        pad.structureGroup.add(beacon);
      }
    } else if (pad.kind === 'barracks') {
      const hall = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3 + pad.level * 0.25, 1.5), woodMat);
      hall.position.y = (1.3 + pad.level * 0.25) / 2;
      hall.castShadow = true;
      pad.structureGroup.add(hall);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.9, 4), accentMat);
      roof.position.y = 1.7 + pad.level * 0.25;
      roof.rotation.y = Math.PI / 4;
      pad.structureGroup.add(roof);
    } else if (pad.kind === 'wall') {
      // Width 3.6 spans the center road cleanly without intersecting side flanking lanes.
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.15 + pad.level * 0.32, 0.75), stoneMat);
      wMesh.position.y = (1.15 + pad.level * 0.32) / 2;
      wMesh.castShadow = true;
      pad.structureGroup.add(wMesh);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(3.72, 0.2, 0.85), accentMat);
      crest.position.y = 1.2 + pad.level * 0.32;
      pad.structureGroup.add(crest);
    } else if (pad.kind === 'mill') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 1.8 + pad.level * 0.25, 8), stoneMat);
      base.position.y = (1.8 + pad.level * 0.25) / 2;
      pad.structureGroup.add(base);
      const coinTop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 0.16, 12),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.6, metalness: 0.85 })
      );
      coinTop.rotation.x = Math.PI / 2;
      coinTop.position.y = 2.4 + pad.level * 0.25;
      pad.structureGroup.add(coinTop);
    }
  }

  private spawnKing(hero: CfHeroDef, weapon: CfWeaponDef): void {
    const fakeHero = {
      id: hero.modelKey,
      nameAr: hero.nameAr, nameEn: hero.nameEn, roleAr: hero.roleAr, roleEn: hero.roleEn,
      ultimateAr: hero.ultimateAr, ultimateEn: hero.ultimateEn, ultimateDescAr: hero.ultimateDescAr, ultimateDescEn: hero.ultimateDescEn,
      baseHp: hero.baseHp, damageBonus: hero.damageBonus, critBonus: hero.critBonus, moveSpeed: hero.moveSpeed,
      unlockCost: hero.unlockCost, unlockStage: hero.unlockStage, accentColor: hero.accentColor,
      suitColor: hero.capeColor, armorColor: 0x1e293b, skinTone: 0xd9a682, visorColor: hero.crownColor,
    };
    const fakeWeapon = {
      id: 'ar_m4' as const, nameAr: weapon.nameAr, nameEn: weapon.nameEn, classAr: weapon.classAr, classEn: weapon.classEn,
      rarity: 'legendary' as const, baseDamage: weapon.baseDamage, fireRate: weapon.fireRate, pellets: 1,
      spread: weapon.spread, pierce: weapon.pierce, knockback: 0, critChance: weapon.critChance, critMult: 1.8,
      range: weapon.range, unlockCost: weapon.unlockCost, color: weapon.color, accentHex: weapon.accentHex, soundType: 'ar' as const,
    };
    const rig = createHeroRig(fakeHero, fakeWeapon);
    // Protect shared modelStore GLB meshes and shadow disc from combat teardown disposal.
    rig.root.children.forEach((child) => {
      child.userData.skipDispose = true;
    });
    addRoyalGear(rig, hero);
    this.kingX = 0;
    this.kingZ = 5.4;
    rig.root.position.set(this.kingX, 0, this.kingZ);
    rig.root.rotation.y = Math.PI;
    this.combatGroup.add(rig.root);
    this.kingRig = rig;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.96, 24),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(this.kingX, 0.05, this.kingZ);
    this.combatGroup.add(ring);
    this.groundRing = ring;
  }

  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    const stage = this.currentStage!;
    this.waveEnemiesLeftToSpawn = 7 + stage.stage * 2 + waveNum * 4;
    this.spawnTimer = 0.6;
    this.emitFloating(new THREE.Vector3(0, 3.2, -6), `⚔️ WAVE ${waveNum}`, '#fbbf24', true);

    const isFinalWave = this.runMode === 'campaign' && waveNum === this.totalWaves && stage.hasBoss;
    const isEndlessBoss = this.runMode === 'endless' && waveNum % 3 === 0;
    if (isFinalWave || isEndlessBoss) {
      this.spawnEnemy('boss', 0, -21);
      const kingdom = getCfKingdomById(stage.chapterId);
      this.emitFloating(new THREE.Vector3(0, 4.0, -14), `👑 ${kingdom.bossNameEn}`, '#ef4444', true);
      sound.setMusicMode('boss');
      sound.haptic([45, 30, 70]);
    }
  }

  private spawnEnemy(kind: EnemyKind, x: number, z: number): void {
    const stage = this.currentStage!;
    const tuning = getWaveTuning(stage.stage, this.wave, this.hardcore);
    const scale = tuning.hpMultiplier;
    const group = new THREE.Group();

    const s = kind === 'boss' ? 1.85 : kind === 'tank' ? 1.42 : kind === 'ram' ? 1.45 : kind === 'shield' ? 1.12 : kind === 'assassin' ? 0.92 : kind === 'runner' ? 0.82 : kind === 'healer' ? 1.0 : 0.96;
    const bodyColor = kind === 'boss' ? 0x991b1b : kind === 'ram' ? 0x78350f : kind === 'tank' ? 0x475569 : kind === 'assassin' ? 0x312e81 : kind === 'healer' ? 0x166534 : kind === 'runner' ? 0xea580c : kind === 'shield' ? 0x334155 : 0xdc2626;
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.55 });
    let auraMesh: THREE.Mesh | undefined;
    let telegraphMesh: THREE.Mesh | undefined;

    if (kind === 'ram') {
      // Wooden Siege Battering Ram on wheels!
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 2.2, 8), bodyMat);
      log.rotation.x = Math.PI / 2;
      log.position.y = 0.72;
      log.castShadow = true;
      group.add(log);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, 1.8), new THREE.MeshStandardMaterial({ color: 0x451a03 }));
      roof.position.y = 1.32;
      group.add(roof);
    } else {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.85 * s, 0.42 * s), bodyMat);
      torso.position.y = 0.88 * s;
      torso.castShadow = true;
      group.add(torso);
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.26 * s, 8, 8),
        new THREE.MeshStandardMaterial({ color: kind === 'boss' ? 0x450a0a : 0x65a30d, roughness: 0.65 })
      );
      head.position.y = 1.52 * s;
      group.add(head);

      if (kind === 'tank') {
        const armor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.05, 0.18), new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8, roughness: 0.28 }));
        armor.position.set(0, 0.92, 0.32);
        group.add(armor);
      }
      if (kind === 'assassin') {
        const bladeMat = new THREE.MeshStandardMaterial({ color: 0x818cf8, emissive: 0x4338ca, emissiveIntensity: 0.6, metalness: 0.8 });
        for (const side of [-1, 1]) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 0.12), bladeMat);
          blade.position.set(side * 0.42, 0.85, 0.08);
          blade.rotation.z = side * -0.22;
          group.add(blade);
        }
      }
      if (kind === 'healer') {
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.07, 8, 18), new THREE.MeshStandardMaterial({ color: 0x86efac, emissive: 0x22c55e, emissiveIntensity: 1.4 }));
        halo.position.y = 2.15;
        auraMesh = halo;
        group.add(halo);
      }
      if (kind === 'shield') {
        const sh = new THREE.Mesh(
          new THREE.BoxGeometry(0.72, 0.95, 0.12),
          new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.75, roughness: 0.25 })
        );
        sh.position.set(0, 0.9, 0.38);
        group.add(sh);
      }
      if (kind === 'boss') {
        const hornMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xef4444, emissiveIntensity: 1.8 });
        [-0.36, 0.36].forEach((hx) => {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 6), hornMat);
          horn.position.set(hx, 3.25, 0.06);
          horn.rotation.z = hx < 0 ? 0.35 : -0.35;
          group.add(horn);
        });
        const aura = new THREE.Mesh(
          new THREE.RingGeometry(1.4, 1.75, 24),
          new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
        );
        aura.rotation.x = -Math.PI / 2;
        aura.position.y = 0.05;
        auraMesh = aura;
        group.add(aura);
        const telegraph = new THREE.Mesh(
          new THREE.RingGeometry(2.0, 2.16, 32),
          new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0, side: THREE.DoubleSide })
        );
        telegraph.rotation.x = -Math.PI / 2;
        telegraph.position.y = 0.07;
        telegraph.visible = false;
        telegraphMesh = telegraph;
        group.add(telegraph);
      }
    }

    let hpBar: THREE.Mesh | undefined;
    if (kind !== 'raider') {
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.14), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
      bg.position.set(0, kind === 'boss' ? 3.8 : 2.15, 0);
      group.add(bg);
      hpBar = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.1), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      hpBar.position.set(0, kind === 'boss' ? 3.8 : 2.15, 0.01);
      group.add(hpBar);
    }

    group.position.set(x, 0, z);
    this.combatGroup.add(group);

    const baseHp = kind === 'boss' ? 760 : kind === 'tank' ? 310 : kind === 'ram' ? 210 : kind === 'shield' ? 105 : kind === 'healer' ? 92 : kind === 'assassin' ? 72 : kind === 'runner' ? 30 : 44;
    const hp = Math.round(baseHp * scale);
    const routeLane = getRouteLane(x);
    const routeIndex = z > -18 ? getNearestForwardWaypointIndex(routeLane, x, z) : 0;
    const enemy: CfEnemy = {
      id: this.nextId++,
      kind,
      routeLane,
      routeIndex,
      mesh: group,
      hpBar,
      aura: auraMesh,
      telegraph: telegraphMesh,
      telegraphTimer: 0,
      hp,
      maxHp: hp,
      speed: (kind === 'boss' ? 1.55 : kind === 'tank' ? 1.35 : kind === 'ram' ? 1.75 : kind === 'shield' ? 2.05 : kind === 'assassin' ? 3.65 : kind === 'runner' ? 4.25 : kind === 'healer' ? 2.0 : 2.8) * tuning.speedMultiplier * stage.enemySpeedScale,
      dmg: Math.round((kind === 'boss' ? 27 : kind === 'tank' ? 20 : kind === 'ram' ? 20 : kind === 'assassin' ? 12 : kind === 'runner' ? 6 : kind === 'healer' ? 5 : 8) * tuning.damageMultiplier),
      rewardCoins: kind === 'boss' ? 55 : kind === 'tank' ? 18 : kind === 'ram' ? 16 : kind === 'healer' ? 13 : kind === 'assassin' ? 12 : kind === 'shield' ? 8 : 5,
      attackCd: 0,
      hitFlash: 0,
      dying: false,
      deathTimer: 0,
      slowTimer: 0,
      healCd: 1.2,
    };
    this.enemies.push(enemy);
    if (kind === 'boss') this.bossEntity = enemy;
  }

  private spawnAllyKnight(x: number, z: number, bonusLevel = 1): void {
    const group = new THREE.Group();
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.7, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.78, 0.38), armorMat);
    body.position.y = 0.78;
    body.castShadow = true;
    group.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8 }));
    head.position.y = 1.34;
    group.add(head);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 5), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    plume.position.y = 1.62;
    group.add(plume);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.45), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.8 }));
    shield.position.set(0.34, 0.8, 0.14);
    group.add(shield);

    group.position.set(x, 0, z);
    this.combatGroup.add(group);
    const hp = 75 + bonusLevel * 38;
    this.allies.push({
      mesh: group,
      hp,
      maxHp: hp,
      dmg: 14 + bonusLevel * 9,
      speed: 5.2,
      attackCd: 0,
      homeX: x,
      homeZ: Math.min(z - 2.4, 2.5),
    });
  }

  private getTowerStats(
    kind: PadKind,
    level: number,
    stage: number,
    upgradePath: CfTowerUpgradePath
  ): { range: number; cooldown: number; damage: number; pierce: number; color: number } {
    const lv = Math.max(1, level);
    const stageNum = Math.max(1, stage);
    const profiles: Record<string, { range: number; cooldown: number; damage: number; stageBonus: number; pierce: number; color: number }> = {
      tower: { range: 15, cooldown: 0.9 - lv * 0.12, damage: 17 + lv * 10, stageBonus: 2.4, pierce: 1, color: 0x38bdf8 },
      ballista: { range: 22, cooldown: 2.05 - lv * 0.18, damage: 58 + lv * 24, stageBonus: 5.5, pierce: 3, color: 0xf97316 },
      mage: { range: 16, cooldown: 1.55 - lv * 0.13, damage: 25 + lv * 12, stageBonus: 3.2, pierce: 1, color: 0xc084fc },
      cannon: { range: 13, cooldown: 2.2 - lv * 0.18, damage: 52 + lv * 19, stageBonus: 4.8, pierce: 1, color: 0xf87171 },
      frost: { range: 14, cooldown: 1.25 - lv * 0.1, damage: 12 + lv * 7, stageBonus: 1.8, pierce: 1, color: 0x67e8f9 },
      watch: { range: 12, cooldown: 0.42 - lv * 0.035, damage: 8 + lv * 4, stageBonus: 1.2, pierce: 1, color: 0xfde047 },
    };
    const p = { ...(profiles[kind] || profiles.tower) };
    let damage = p.damage + stageNum * p.stageBonus;
    if (upgradePath === 'power') {
      damage *= 1.32;
      p.cooldown *= 1.12;
    } else if (upgradePath === 'range') {
      p.range *= 1.28;
      damage *= 0.94;
    } else if (upgradePath === 'rapid') {
      p.cooldown *= 0.72;
      damage *= 0.84;
    }
    return {
      range: p.range,
      cooldown: Math.max(0.22, p.cooldown),
      damage: Math.round(damage),
      pierce: p.pierce,
      color: p.color,
    };
  }

  private fireArrow(originX: number, originZ: number, targetX: number, targetZ: number, dmg: number, crit: boolean, pierce: number, isFire: boolean, spreadOffset = 0, effect: { slowDuration?: number; splashRadius?: number; color?: number } = {}): void {
    const angle = Math.atan2(targetX - originX, targetZ - originZ) + spreadOffset;
    const speed = 26;
    const arrowColor = effect.color ?? (isFire ? 0xf97316 : crit ? 0xfef08a : 0x38bdf8);
    let arrowMaterial = this.arrowMaterials.get(arrowColor);
    if (!arrowMaterial) {
      arrowMaterial = new THREE.MeshBasicMaterial({ color: arrowColor });
      this.arrowMaterials.set(arrowColor, arrowMaterial);
    }
    const mesh = new THREE.Mesh(this.arrowGeometry, arrowMaterial);
    mesh.position.set(originX, 1.35, originZ);
    mesh.rotation.y = angle;
    this.combatGroup.add(mesh);

    this.arrows.push({
      mesh,
      vx: Math.sin(angle) * speed,
      vz: Math.cos(angle) * speed,
      dmg,
      crit,
      pierce,
      hitIds: new Set(),
      life: 1.2,
      isFire,
      slowDuration: effect?.slowDuration || 0,
      splashRadius: effect?.splashRadius || 0,
      trailTimer: 0,
    });
  }

  private spawnCoins(x: number, z: number, totalValue: number): void {
    const mult = this.activePerks.has('ricochet') ? 1.45 : 1;
    const adjusted = Math.max(1, Math.round(totalValue * mult));
    const count = Math.min(5, Math.max(1, Math.ceil(adjusted / 6)));
    const each = Math.max(1, Math.round(adjusted / count));
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.coinGeometry, this.coinMaterial);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, 0.65, z);
      this.combatGroup.add(m);
      const a = Math.random() * Math.PI * 2;
      this.coins.push({
        mesh: m,
        value: each,
        vx: Math.cos(a) * (1.8 + Math.random() * 1.8),
        vy: 4.5 + Math.random() * 2.0,
        vz: Math.sin(a) * (1.8 + Math.random() * 1.8),
        life: 14,
        magnet: false,
      });
    }
  }

  private getVfxMaterial(color: number): THREE.MeshBasicMaterial {
    let material = this.vfxMaterials.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
      this.vfxMaterials.set(color, material);
    }
    return material;
  }

  private spawnBurst(x: number, y: number, z: number, color: number, count = 6): void {
    const mat = this.getVfxMaterial(color);
    const available = Math.max(0, 120 - this.particles.length);
    const particleCount = Math.min(count, available);
    for (let i = 0; i < particleCount; i++) {
      const m = new THREE.Mesh(this.particleGeometry, mat);
      m.position.set(x, y, z);
      this.combatGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 6,
        vy: 2.5 + Math.random() * 3.5,
        vz: (Math.random() - 0.5) * 6,
        life: 0.45,
        maxLife: 0.45,
      });
    }
  }

  public buildAtPad(padId: string, requestedKind: CfBuildKind = 'tower'): boolean {
    if (this.mode !== 'combat' || this.paused || this.runEnded) return false;
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || pad.level >= pad.maxLevel) return false;
    const cost = pad.costs[pad.level];
    if (this.battleCoins < cost) return false;
    if (pad.level === 0 && pad.kind === 'tower') pad.kind = requestedKind;
    this.battleCoins -= cost;
    pad.level += 1;
    if (pad.kind === 'wall') {
      pad.wallMaxHp = 160 * pad.level;
      pad.wallHp = pad.wallMaxHp;
    }
    if (pad.kind === 'barracks') this.spawnAllyKnight(pad.x * 0.6, pad.z - 1.5, pad.level);
    this.refreshPadVisuals(pad);
    this.spawnBurst(pad.x, 1.2, pad.z, 0xfbbf24, 12);
    this.emitFloating(new THREE.Vector3(pad.x, 2.5, pad.z), `${this.getPadVisuals(pad.kind).icon} Lv.${pad.level}!`, '#34d399', true);
    sound.playGateBuff(true);
    sound.haptic([20, 20, 25]);
    this.emitHud();
    return true;
  }

  public triggerRally(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded || this.rallyCooldown > 0) return;
    this.rallyCooldown = 22;
    this.towerOverdriveTimer = Math.max(this.towerOverdriveTimer, 5.5);
    this.spawnAllyKnight(this.kingX - 1.1, this.kingZ + 0.8, 2);
    this.spawnAllyKnight(this.kingX + 1.1, this.kingZ + 0.8, 2);
    this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '⚔️ ROYAL RALLY!', '#fbbf24', true);
    sound.playGateBuff(true);
    sound.haptic([25, 20, 45]);
    this.emitHud();
  }

  public triggerRepair(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded || this.repairCooldown > 0) return;
    this.repairCooldown = 30;
    const heal = Math.round(this.keepMaxHp * 0.18);
    this.keepHp = Math.min(this.keepMaxHp, this.keepHp + heal);
    for (const p of this.pads) {
      if (p.kind === 'wall' && p.level > 0) p.wallHp = Math.min(p.wallMaxHp, p.wallHp + Math.round(p.wallMaxHp * 0.35));
    }
    this.emitFloating(new THREE.Vector3(0, 3.0, 8.5), `🛠️ +${heal} KEEP HP`, '#34d399', true);
    sound.playGateBuff(true);
    sound.haptic([20, 20, 30]);
    this.emitHud();
  }

  public setTowerUpgradePath(padId: string, path: CfTowerUpgradePath): void {
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || pad.level === 0 || !isRangedTowerKind(pad.kind)) return;
    pad.upgradePath = path;
    this.emitHud();
  }

  public setTowerTargetMode(padId: string, mode: CfTowerTargetMode): void {
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || pad.level === 0 || !isRangedTowerKind(pad.kind)) return;
    pad.targetMode = mode;
    this.emitHud();
  }

  public triggerUltimate(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded || this.ultimateCharge < 100 || !this.currentHero) return;
    this.ultimateCharge = 0;
    this.ultimateActiveSec = 6.0;
    sound.unlock();
    sound.playUltimate();
    sound.haptic([35, 25, 55]);

    const h = this.currentHero;
    const baseDmg = getCfEffectiveWeaponDmg(this.currentWeapon!, this.currentWeaponLevel) * 4.4;

    if (h.id === 'arthur') {
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '🏹 GOLDEN ARROW STORM!', '#fbbf24', true);
      for (const e of this.enemies) {
        if (!e.dying) this.damageEnemy(e, baseDmg, true);
      }
      this.spawnBurst(0, 1.5, -6, 0xfbbf24, 16);
    } else if (h.id === 'lyra') {
      this.frostTimer = 6.0;
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '❄️ FROSTBITE VOLLEY!', '#38bdf8', true);
    } else if (h.id === 'magnus') {
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '⚔️ ROYAL VANGUARD!', '#ef4444', true);
      for (let i = 0; i < 4; i++) {
        this.spawnAllyKnight(-3 + i * 2, 4.0, 2);
      }
      const heal = Math.round(this.keepMaxHp * 0.3);
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + heal);
    } else {
      this.towerOverdriveTimer = 7.0;
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '✨ SOLAR NOVA!', '#34d399', true);
      for (const e of this.enemies) {
        if (!e.dying) this.damageEnemy(e, baseDmg * 1.15, true);
      }
    }
    this.emitHud();
  }

  public selectPerk(id: PerkId): void {
    this.activePerks.add(id);
    sound.unlock();
    sound.playGateBuff(true);
    sound.haptic([18, 25, 22]);
    if (id === 'vampiric') {
      const heal = Math.round(this.keepMaxHp * 0.3);
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + heal);
      for (const p of this.pads) {
        if (p.kind === 'wall' && p.level > 0) p.wallHp = p.wallMaxHp;
      }
      this.emitFloating(new THREE.Vector3(0, 3.2, 6), `🏰 +${heal} KEEP HP`, '#34d399', true);
    } else if (id === 'drone') {
      for (let i = 0; i < 3; i++) this.spawnAllyKnight(-2.2 + i * 2.2, 3.2, 2);
      this.emitFloating(new THREE.Vector3(this.kingX, 2.8, this.kingZ), '⚔️ +3 ROYAL KNIGHTS!', '#fbbf24', true);
    } else {
      this.emitFloating(new THREE.Vector3(this.kingX, 2.8, this.kingZ), '✨ PERK ACTIVE!', '#fbbf24', true);
    }
    this.paused = false;
    this.emitHud();
  }

  private offerPerks(): void {
    if (!this.onPerkChoices || this.runEnded) return;
    const pool = CF_PERKS.filter((pk) => !this.activePerks.has(pk.id));
    if (pool.length === 0) return;
    const picks = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
    this.paused = true;
    this.onPerkChoices(picks);
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  private damageEnemy(e: CfEnemy, dmg: number, crit: boolean): void {
    if (e.dying) return;
    const fireBonus = this.activePerks.has('incendiary') ? 1.35 : 1.0;
    const finalDmg = Math.max(1, Math.round(dmg * fireBonus));
    e.hp -= finalDmg;
    e.hitFlash = 0.08;
    this.spawnBurst(e.mesh.position.x, e.kind === 'boss' ? 1.8 : 1.0, e.mesh.position.z, crit ? 0xfde047 : 0xf8fafc, crit ? 7 : 3);
    if (e.hpBar) e.hpBar.scale.x = Math.max(0.01, e.hp / e.maxHp);
    if (crit || e.kind === 'boss') {
      this.emitFloating(
        new THREE.Vector3(e.mesh.position.x, e.kind === 'boss' ? 3.5 : 1.8, e.mesh.position.z),
        crit ? `${finalDmg}!` : `${finalDmg}`,
        crit ? '#fde047' : '#ffffff',
        crit
      );
    }
    sound.playHit(crit);
    if (crit) sound.haptic(8);

    if (e.hp <= 0) {
      e.dying = true;
      e.deathTimer = 0.35;
      this.kills += 1;
      this.ultimateCharge = Math.min(100, this.ultimateCharge + (e.kind === 'boss' ? 40 : 5));
      this.spawnCoins(e.mesh.position.x, e.mesh.position.z, e.rewardCoins);
      this.spawnBurst(e.mesh.position.x, 1.0, e.mesh.position.z, e.kind === 'boss' ? 0xfbbf24 : 0xef4444, e.kind === 'boss' ? 14 : 5);
      if (e.kind === 'boss') {
        this.bossKilledThisRun = true;
        this.bossEntity = null;
        sound.playExplosion();
        sound.haptic([50, 30, 80]);
      }
    }
  }

  private finishRun(victory: boolean): void {
    if (this.runEnded) return;
    this.runEnded = true;
    const stage = this.currentStage!;
    let starsEarned = 0;
    if (victory) {
      sound.playVictory();
      const pct = this.keepHp / this.keepMaxHp;
      starsEarned = pct >= 0.7 ? 3 : pct >= 0.35 ? 2 : 1;
    }
    const hcMult = this.hardcore ? 1.5 : 1;
    const replayMult = this.alreadyCleared ? 0.6 : 1;
    const towersBuilt = this.pads.filter((p) => p.level > 0).length;
    const baseGold =
      this.runMode === 'endless'
        ? Math.round(35 + this.kills * 1.6 + this.wave * 22)
        : victory
          ? Math.round((stage.rewardGold + starsEarned * 15) * replayMult)
          : Math.round(stage.rewardGold * 0.22 + this.kills * 0.8);
    const goldEarned = Math.round(baseGold * hcMult);
    const bpXpEarned = Math.round(
      (this.runMode === 'endless'
        ? Math.round(30 + this.kills * 1.4)
        : victory
          ? Math.round(stage.rewardBpXp * (this.alreadyCleared ? 0.75 : 1))
          : Math.round(stage.rewardBpXp * 0.28)) * hcMult
    );

    this.emitHud();
    sound.setMusicMode('lobby');
    this.onRunEnd({
      victory,
      stageNumber: this.runMode === 'endless' ? this.wave : stage.stage,
      mode: this.runMode,
      hardcore: this.hardcore,
      kills: this.kills,
      towersBuilt,
      starsEarned,
      goldEarned,
      bpXpEarned,
      waveReached: this.wave,
      bossKilled: this.bossKilledThisRun,
    });
  }

  private emitFloating(worldPos: THREE.Vector3, text: string, color: string, big = false): void {
    const projected = worldPos.clone().project(this.camera);
    if (projected.z > 1) return;
    const xPct = (projected.x * 0.5 + 0.5) * 100;
    const yPct = (-projected.y * 0.5 + 0.5) * 100;
    if (xPct < 5 || xPct > 95 || yPct < 5 || yPct > 92) return;
    this.onFloatingText({ id: this.nextId++, xPct, yPct, text, color, big });
  }

  private emitHud(): void {
    const affordableBuildsCount = this.pads.filter(
      (p) => p.level < p.maxLevel && this.battleCoins >= p.costs[p.level]
    ).length;
    this.onHudUpdate({
      keepHp: Math.max(0, Math.round(this.keepHp)),
      keepMaxHp: this.keepMaxHp,
      battleCoins: this.battleCoins,
      kills: this.kills,
      wave: this.wave,
      totalWaves: this.totalWaves,
      towersBuilt: this.pads.filter((p) => p.level > 0).length,
      alliesAlive: this.allies.length,
      ultimateCharge: Math.round(this.ultimateCharge),
      ultimateActiveSec: Number(this.ultimateActiveSec.toFixed(1)),
      bossName: this.bossEntity ? getCfKingdomById(this.currentStage!.chapterId).bossNameEn : null,
      bossHp: this.bossEntity ? Math.max(0, Math.round(this.bossEntity.hp)) : 0,
      bossMaxHp: this.bossEntity ? this.bossEntity.maxHp : 0,
      hardcore: this.hardcore,
      affordableBuildsCount,
      buildPads: this.pads.map((p) => ({
        id: p.id,
        slotEn: p.slotEn,
        slotAr: p.slotAr,
        kind: p.level === 0 && p.kind === 'tower' ? 'empty' : p.kind,
        level: p.level,
        maxLevel: p.maxLevel,
        nextCost: p.level < p.maxLevel ? p.costs[p.level] : null,
        wallHp: p.wallHp,
        wallMaxHp: p.wallMaxHp,
        targetMode: p.targetMode,
        upgradePath: p.upgradePath,
      })),
      rallyCooldown: Number(this.rallyCooldown.toFixed(1)),
      repairCooldown: Number(this.repairCooldown.toFixed(1)),
    });
  }

  private stepCombat(dt: number): void {
    if (!this.currentHero || !this.currentWeapon || !this.kingRig) return;

    if (this.ultimateActiveSec > 0) this.ultimateActiveSec = Math.max(0, this.ultimateActiveSec - dt);
    if (this.frostTimer > 0) this.frostTimer = Math.max(0, this.frostTimer - dt);
    if (this.towerOverdriveTimer > 0) this.towerOverdriveTimer = Math.max(0, this.towerOverdriveTimer - dt);
    this.rallyCooldown = Math.max(0, this.rallyCooldown - dt);
    this.repairCooldown = Math.max(0, this.repairCooldown - dt);

    // 1. King 360° Movement (one-thumb drag OR WASD/Arrow keys)
    let mx = this.kingMoveDir.x;
    let mz = this.kingMoveDir.y;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) mx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) mx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) mz -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) mz += 1;
    const mag = Math.hypot(mx, mz);
    if (mag > 0.08) {
      const nx = mx / Math.max(1, mag);
      const nz = mz / Math.max(1, mag);
      const spd = this.currentHero.moveSpeed;
      this.kingX = THREE.MathUtils.clamp(this.kingX + nx * spd * dt, -7.8, 7.8);
      this.kingZ = THREE.MathUtils.clamp(this.kingZ + nz * spd * dt, -11.5, 8.6);
      this.kingFacing = Math.atan2(nx, nz);
    }
    this.kingRig.root.position.set(this.kingX, 0, this.kingZ);
    this.kingRig.root.rotation.y = this.kingFacing;
    animateHeroRig(this.kingRig, performance.now() / 1000, mx * 4, 0, mag > 0.08, dt);
    if (this.groundRing) {
      this.groundRing.position.set(this.kingX, 0.05, this.kingZ);
    }

    // 2. King Auto-Bow Shooting
    this.kingFireCd -= dt;
    const speedBonus = this.activePerks.has('overclock') ? 1.3 : 1.0;
    if (this.kingFireCd <= 0) {
      let nearest: CfEnemy | null = null;
      let bestD2 = this.currentWeapon.range * this.currentWeapon.range;
      for (const e of this.enemies) {
        if (e.dying) continue;
        const d2 = (e.mesh.position.x - this.kingX) ** 2 + (e.mesh.position.z - this.kingZ) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          nearest = e;
        }
      }
      if (nearest) {
        this.kingFireCd = 1 / (this.currentWeapon.fireRate * speedBonus);
        const dmgBase = getCfEffectiveWeaponDmg(this.currentWeapon, this.currentWeaponLevel) * getCfEffectiveHeroDmgMult(this.currentHero, this.currentHeroLevel) * 0.78;
        const critChance = this.frostTimer > 0 ? 1.0 : this.currentWeapon.critChance + this.currentHero.critBonus;
        const isCrit = Math.random() < critChance;
        const finalDmg = isCrit ? dmgBase * 1.75 : dmgBase;
        const arrowCount = this.currentWeapon.arrows + (this.activePerks.has('aegis') ? 1 : 0);
        for (let i = 0; i < arrowCount; i++) {
          const offset = arrowCount > 1 ? (i - (arrowCount - 1) / 2) * 0.18 : 0;
          this.fireArrow(
            this.kingX,
            this.kingZ,
            nearest.mesh.position.x,
            nearest.mesh.position.z,
            finalDmg,
            isCrit,
            this.currentWeapon.pierce,
            this.activePerks.has('incendiary'),
            offset
          );
        }
        if (mag <= 0.08) {
          this.kingFacing = Math.atan2(nearest.mesh.position.x - this.kingX, nearest.mesh.position.z - this.kingZ);
        }
        sound.playShot('ar');
      }
    }

    // 3. Explicit build/upgrade commands + Tower Firing + Barracks Spawning + Gold Mill
    for (const pad of this.pads) {
      if (pad.level === 0) continue;

      // Specialized defense towers share targeting but have distinct combat profiles.
      if (isRangedTowerKind(pad.kind)) {
        pad.fireCd -= dt * (this.towerOverdriveTimer > 0 ? 2.0 : 1.0) * speedBonus;
        if (pad.fireCd <= 0) {
          const stats = this.getTowerStats(pad.kind, pad.level, this.currentStage?.stage || 1, pad.upgradePath);
          const maxR2 = stats.range * stats.range;
          let target: CfEnemy | null = null;
          let bestMetric = pad.targetMode === 'closest' ? Infinity : -1;
          for (const e of this.enemies) {
            if (e.dying) continue;
            const d2 = (e.mesh.position.x - pad.x) ** 2 + (e.mesh.position.z - pad.z) ** 2;
            if (d2 >= maxR2) continue;
            if (pad.targetMode === 'strongest') {
              if (!target || e.hp > bestMetric) {
                bestMetric = e.hp;
                target = e;
              }
            } else if (pad.targetMode === 'closest') {
              if (!target || d2 < bestMetric) {
                bestMetric = d2;
                target = e;
              }
            } else {
              const progress = getRouteProgress(e.routeLane, e.routeIndex, e.mesh.position.x, e.mesh.position.z);
              if (!target || progress > bestMetric) {
                bestMetric = progress;
                target = e;
              }
            }
          }
          if (target) {
            pad.fireCd = stats.cooldown;
            this.fireArrow(
              pad.x,
              pad.z,
              target.mesh.position.x,
              target.mesh.position.z,
              stats.damage,
              pad.level >= 3,
              stats.pierce,
              pad.kind === 'cannon',
              0,
              {
                slowDuration: pad.kind === 'frost' ? 2.4 : 0,
                splashRadius: pad.kind === 'mage' ? 2.2 : pad.kind === 'cannon' ? 2.8 : 0,
                color: stats.color,
              }
            );
          }
        }
      }

      // Barracks respawn knights up to cap
      if (pad.kind === 'barracks') {
        pad.spawnCd -= dt;
        const cap = 2 + pad.level;
        if (pad.spawnCd <= 0 && this.allies.length < cap * 2) {
          pad.spawnCd = Math.max(4.5, 9.5 - pad.level * 1.4);
          this.spawnAllyKnight(pad.x * 0.6, pad.z - 1.6, pad.level);
        }
      }

      // Gold Mill generates passive battle coins
      if (pad.kind === 'mill') {
        pad.millCd -= dt;
        if (pad.millCd <= 0) {
          pad.millCd = 4.8;
          const gen = pad.level === 3 ? 20 : pad.level === 2 ? 12 : 6;
          this.battleCoins += gen;
          this.emitFloating(new THREE.Vector3(pad.x, 2.6, pad.z), `+${gen} 🪙`, '#fde047', false);
        }
      }
    }

    // 4. Spawn Wave Raiders
    if (this.waveEnemiesLeftToSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = getWaveTuning(this.currentStage?.stage || 1, this.wave, this.hardcore).spawnInterval;
        this.waveEnemiesLeftToSpawn -= 1;
        const lanePick = Math.random();
        const sx = lanePick < 0.33 ? -5.0 + (Math.random() - 0.5) * 1.5 : lanePick < 0.66 ? 5.0 + (Math.random() - 0.5) * 1.5 : (Math.random() - 0.5) * 3.0;
        const stageNum = this.currentStage?.stage || 1;
        const kind = getEnemyKindForWave(stageNum, this.wave, Math.random(), this.runMode === 'endless');
        this.spawnEnemy(kind, sx, -20 - Math.random() * 2);
      }
    } else if (this.enemies.length === 0 && !this.runEnded) {
      if (this.runMode === 'campaign' && this.wave >= this.totalWaves) {
        this.finishRun(true);
        return;
      }
      this.wavePauseTimer += dt;
      if (this.wavePauseTimer >= 1.6) {
        this.wavePauseTimer = 0;
        if (this.wave % 2 === 1) {
          this.offerPerks();
        }
        this.beginWave(this.wave + 1);
      }
    }

    // 5. Update Arrows
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life -= dt;
      a.mesh.position.x += a.vx * dt;
      a.mesh.position.z += a.vz * dt;
      let remove = a.life <= 0;
      a.trailTimer -= dt;
      // Reserve headroom below the 120-particle cap so impact/crit bursts remain visible.
      if (a.trailTimer <= 0 && a.life > 0.08 && this.particles.length < 72) {
        const trailColor = (a.mesh.material as THREE.MeshBasicMaterial).color.getHex();
        this.spawnBurst(a.mesh.position.x, 1.25, a.mesh.position.z, trailColor, 1);
        a.trailTimer = 0.065;
      }
      if (!remove) {
        for (const e of this.enemies) {
          if (e.dying || a.hitIds.has(e.id)) continue;
          const hitR = e.kind === 'boss' ? 1.55 : e.kind === 'ram' ? 1.2 : 0.82;
          const dx = a.mesh.position.x - e.mesh.position.x;
          const dz = a.mesh.position.z - e.mesh.position.z;
          if (dx * dx + dz * dz < hitR * hitR) {
            a.hitIds.add(e.id);
            this.damageEnemy(e, a.dmg, a.crit);
            if (a.slowDuration > 0) e.slowTimer = Math.max(e.slowTimer, a.slowDuration);
            if (a.splashRadius > 0) {
              for (const nearby of this.enemies) {
                if (nearby.dying || nearby.id === e.id || a.hitIds.has(nearby.id)) continue;
                const sx = nearby.mesh.position.x - e.mesh.position.x;
                const sz = nearby.mesh.position.z - e.mesh.position.z;
                if (sx * sx + sz * sz <= a.splashRadius * a.splashRadius) {
                  a.hitIds.add(nearby.id);
                  this.damageEnemy(nearby, Math.round(a.dmg * 0.62), a.crit);
                }
              }
            }
            a.pierce -= 1;
            if (a.pierce <= 0) {
              remove = true;
              break;
            }
          }
        }
      }
      if (remove) {
        this.combatGroup.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
    }

    // 6. Update Allied Knights
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const ally = this.allies[i];
      ally.attackCd = Math.max(0, ally.attackCd - dt);
      let target: CfEnemy | null = null;
      let bestD2 = 12 * 12;
      for (const e of this.enemies) {
        if (e.dying) continue;
        const d2 = (e.mesh.position.x - ally.mesh.position.x) ** 2 + (e.mesh.position.z - ally.mesh.position.z) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          target = e;
        }
      }
      if (target) {
        const dx = target.mesh.position.x - ally.mesh.position.x;
        const dz = target.mesh.position.z - ally.mesh.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1.25) {
          ally.mesh.position.x += (dx / dist) * ally.speed * dt;
          ally.mesh.position.z += (dz / dist) * ally.speed * dt;
          ally.mesh.rotation.y = Math.atan2(dx, dz);
        } else if (ally.attackCd <= 0) {
          ally.attackCd = 0.72;
          this.damageEnemy(target, ally.dmg, false);
        }
      } else {
        const dx = ally.homeX - ally.mesh.position.x;
        const dz = ally.homeZ - ally.mesh.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          ally.mesh.position.x += (dx / dist) * ally.speed * 0.7 * dt;
          ally.mesh.position.z += (dz / dist) * ally.speed * 0.7 * dt;
        }
      }
      if (ally.hp <= 0) {
        this.disposeCombatTree(ally.mesh);
        this.combatGroup.remove(ally.mesh);
        this.allies.splice(i, 1);
      }
    }

    // 7. Update Enemies (attack Wall -> Allies -> Castle Keep)
    const wallPad = this.pads.find((p) => p.kind === 'wall');
    const frostMult = this.frostTimer > 0 ? 0.3 : 1.0;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dying) {
        e.deathTimer -= dt;
        e.mesh.scale.multiplyScalar(0.9);
        if (e.deathTimer <= 0) {
          this.disposeCombatTree(e.mesh);
          this.combatGroup.remove(e.mesh);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      e.attackCd = Math.max(0, e.attackCd - dt);
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      const enemyFrostMult = e.slowTimer > 0 ? 0.48 : 1;
      const hitPulse = e.hitFlash > 0 ? Math.sin((e.hitFlash / 0.08) * Math.PI) : 0;
      e.mesh.scale.setScalar(1 + hitPulse * 0.085);
      const ex = e.mesh.position.x;
      const ez = e.mesh.position.z;
      const bossEnraged = e.kind === 'boss' && e.hp / e.maxHp < 0.5;
      if (e.aura) {
        e.aura.rotation.z += dt * (bossEnraged ? 2.8 : 0.9);
        const pulse = 1 + Math.sin(performance.now() * 0.0045) * (bossEnraged ? 0.16 : 0.07);
        e.aura.scale.setScalar(pulse);
        const auraMaterial = e.aura.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
        if (e.kind === 'boss') {
          (auraMaterial as THREE.MeshBasicMaterial).color.setHex(bossEnraged ? 0xff3b30 : 0xef4444);
          (auraMaterial as THREE.MeshBasicMaterial).opacity = bossEnraged ? 0.95 : 0.58;
        }
      }
      const currentEnemyDamage = bossEnraged ? Math.round(e.dmg * 1.35) : e.dmg;
      if (bossEnraged) {
        if (e.telegraphTimer > 0) {
          e.telegraphTimer = Math.max(0, e.telegraphTimer - dt);
          if (e.telegraph) {
            const progress = 1 - e.telegraphTimer / 1.2;
            e.telegraph.scale.setScalar(0.65 + progress * 0.75);
            (e.telegraph.material as THREE.MeshBasicMaterial).opacity = 0.18 + Math.sin(progress * Math.PI * 5) * 0.22;
          }
          if (e.telegraphTimer <= 0) {
            e.healCd = 5.5;
            if (e.telegraph) {
              e.telegraph.visible = false;
              e.telegraph.scale.setScalar(1);
              (e.telegraph.material as THREE.MeshBasicMaterial).opacity = 0;
            }
            this.spawnEnemy('runner', ex - 0.9, ez - 0.8);
            this.spawnEnemy('shield', ex + 0.9, ez - 0.8);
            this.spawnBurst(ex, 2.2, ez, 0xef4444, 8);
            this.emitFloating(new THREE.Vector3(ex, 3.5, ez), '☠️ WARLORD ENRAGED', '#f87171', true);
          }
        } else {
          e.healCd -= dt;
          if (e.healCd <= 0) {
            e.telegraphTimer = 1.2;
            if (e.telegraph) {
              e.telegraph.visible = true;
              e.telegraph.scale.setScalar(0.65);
            }
          }
        }
      } else if (e.kind === 'boss' && (e.telegraphTimer > 0 || e.telegraph?.visible)) {
        e.telegraphTimer = 0;
        if (e.telegraph) {
          e.telegraph.visible = false;
          e.telegraph.scale.setScalar(1);
          (e.telegraph.material as THREE.MeshBasicMaterial).opacity = 0;
        }
      }

      // Healers sustain nearby raiders; reduced rate on bosses prevents unkillable stalls.
      if (e.kind === 'healer') {
        e.healCd -= dt;
        if (e.healCd <= 0) {
          e.healCd = 1.35;
          let healed = false;
          for (const allyEnemy of this.enemies) {
            if (allyEnemy.dying || allyEnemy.id === e.id || allyEnemy.hp >= allyEnemy.maxHp) continue;
            const hd = Math.hypot(allyEnemy.mesh.position.x - ex, allyEnemy.mesh.position.z - ez);
            if (hd <= 4.2) {
              const healPct = allyEnemy.kind === 'boss' ? 0.025 : 0.075;
              allyEnemy.hp = Math.min(allyEnemy.maxHp, allyEnemy.hp + Math.max(1, Math.round(allyEnemy.maxHp * healPct)));
              if (allyEnemy.hpBar) allyEnemy.hpBar.scale.x = Math.max(0.01, allyEnemy.hp / allyEnemy.maxHp);
              healed = true;
            }
          }
          if (healed) this.spawnBurst(ex, 1.7, ez, 0x4ade80, 3);
        }
      }

      // Assassins deliberately hunt the nearest built ranged defense instead of the keep.
      if (e.kind === 'assassin') {
        let targetPad: BuildPad | null = null;
        let bestPadD2 = Infinity;
        for (const p of this.pads) {
          if (p.level <= 0 || !isRangedTowerKind(p.kind)) continue;
          const pd2 = (p.x - ex) ** 2 + (p.z - ez) ** 2;
          if (pd2 < bestPadD2) {
            bestPadD2 = pd2;
            targetPad = p;
          }
        }
        if (targetPad) {
          const tx = targetPad.x - ex;
          const tz = targetPad.z - ez;
          const td = Math.hypot(tx, tz);
          if (td > 1.35) {
            const step = e.speed * frostMult * enemyFrostMult * dt;
            e.mesh.position.x += (tx / td) * step;
            e.mesh.position.z += (tz / td) * step;
            e.mesh.rotation.y = Math.atan2(tx, tz);
          } else if (e.attackCd <= 0) {
            e.attackCd = 1.55;
            targetPad.level = Math.max(0, targetPad.level - 1);
            if (targetPad.level === 0) {
              targetPad.kind = 'tower';
              targetPad.targetMode = 'first';
              targetPad.upgradePath = 'power';
            }
            this.refreshPadVisuals(targetPad);
            this.emitFloating(new THREE.Vector3(targetPad.x, 2.2, targetPad.z), '⚔️ DEFENSE SABOTAGED!', '#c4b5fd', true);
            this.emitHud();
          }
          continue;
        } else if (e.routeIndex === 0 && ez > -18) {
          // Snap onto the nearest forward lane waypoint once no ranged towers remain.
          e.routeLane = getRouteLane(ex);
          e.routeIndex = getNearestForwardWaypointIndex(e.routeLane, ex, ez);
        }
      }

      // Check close allied knight first; assassins bypass the front line.
      let blockedByAlly: CfAlly | null = null;
      for (const ally of this.allies) {
        const d = Math.hypot(ally.mesh.position.x - ex, ally.mesh.position.z - ez);
        if (e.kind !== 'assassin' && d < 1.35) {
          blockedByAlly = ally;
          break;
        }
      }

      if (blockedByAlly) {
        if (e.attackCd <= 0) {
          e.attackCd = 0.9;
          blockedByAlly.hp -= currentEnemyDamage;
        }
        continue;
      }

      // Check central Barricade Wall (collision span matches 3.6-wide wall mesh).
      if (e.routeLane === 'center' && wallPad && wallPad.level > 0 && wallPad.wallHp > 0 && Math.abs(ex) < 1.85 && ez > 0.3 && ez < 1.9) {
        if (e.attackCd <= 0) {
          e.attackCd = 0.85;
          wallPad.wallHp -= currentEnemyDamage;
          this.spawnBurst(ex, 0.9, wallPad.z, 0xcbd5e1, 3);
          if (wallPad.wallHp <= 0) {
            wallPad.level = Math.max(0, wallPad.level - 1);
            wallPad.wallHp = wallPad.level > 0 ? 160 * wallPad.level : 0;
            this.refreshPadVisuals(wallPad);
            this.emitFloating(new THREE.Vector3(0, 2.2, wallPad.z), '🧱 WALL BREACHED!', '#f87171', true);
            this.emitHud();
          }
        }
        continue;
      }

      // Follow an explicit lane route. Side lanes flank the central wall instead of
      // being funnelled into the same collision zone.
      const [tx, tz] = getRouteWaypoint(e.routeLane, e.routeIndex);
      const dx = tx - ex;
      const dz = tz - ez;
      const dist = Math.hypot(dx, dz);
      const routeEnd = e.routeIndex >= getRouteEndIndex(e.routeLane);
      if (!routeEnd && dist < 0.72) {
        e.routeIndex += 1;
        continue;
      }
      if (routeEnd && dist > 1.2) {
        const bossPhase = bossEnraged ? 1.22 : 1;
        const step = e.speed * frostMult * enemyFrostMult * bossPhase * dt;
        e.mesh.position.x += (dx / dist) * step;
        e.mesh.position.z += (dz / dist) * step;
        e.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (routeEnd && e.attackCd <= 0) {
        e.attackCd = 0.95;
        this.keepHp -= currentEnemyDamage;
        sound.haptic(18);
        this.emitFloating(new THREE.Vector3(0, 3.2, 8.8), `-${currentEnemyDamage} 🏰`, '#f87171', false);
        if (this.keepHp <= 0) {
          this.keepHp = 0;
          this.finishRun(false);
          return;
        }
      } else if (!routeEnd && dist > 0.001) {
        const bossPhase = bossEnraged ? 1.22 : 1;
        const step = Math.min(dist, e.speed * frostMult * enemyFrostMult * bossPhase * dt);
        e.mesh.position.x += (dx / dist) * step;
        e.mesh.position.z += (dz / dist) * step;
        e.mesh.rotation.y = Math.atan2(dx, dz);
      }
    }

    // Keep enemy silhouettes readable with frame-rate-independent separation.
    const sepStrength = Math.min(1, dt * 14);
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (a.dying) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (b.dying) continue;
        const dx = b.mesh.position.x - a.mesh.position.x;
        const dz = b.mesh.position.z - a.mesh.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < 0.78) {
          const push = (0.78 - dist) * sepStrength;
          const nx = dx / dist;
          const nz = dz / dist;
          a.mesh.position.x -= nx * push;
          a.mesh.position.z -= nz * push;
          b.mesh.position.x += nx * push;
          b.mesh.position.z += nz * push;
        }
      }
    }

    // 8. Spinning Magnetic 3D Gold Coins
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life -= dt;
      c.mesh.rotation.z += dt * 5;
      const dx = this.kingX - c.mesh.position.x;
      const dz = this.kingZ - c.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.2) c.magnet = true;

      if (c.magnet) {
        const pull = 18 * dt;
        c.mesh.position.x += (dx / Math.max(0.05, dist)) * pull;
        c.mesh.position.z += (dz / Math.max(0.05, dist)) * pull;
        c.mesh.position.y = THREE.MathUtils.lerp(c.mesh.position.y, 1.1, dt * 8);
      } else {
        c.vy -= 14 * dt;
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.z += c.vz * dt;
        c.mesh.position.y = Math.max(0.32, c.mesh.position.y + c.vy * dt);
        if (c.mesh.position.y <= 0.33) {
          c.vx *= 0.8;
          c.vz *= 0.8;
        }
      }

      if (dist < 0.95 || c.life <= 0) {
        if (dist < 0.95) {
          this.battleCoins += c.value;
          this.emitFloating(new THREE.Vector3(this.kingX, 2.3, this.kingZ), `+${c.value}🪙`, '#fde047', false);
        }
        this.combatGroup.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }

    // 9. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.vy -= 12 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      const sc = Math.max(0.01, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(sc);
      if (pt.life <= 0) {
        this.combatGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }

    // Subtle camera follow
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, this.kingX * 0.25, dt * 4);
    this.camera.position.y = 15.6;
    this.camera.position.z = 19.6;
    this.camera.lookAt(this.kingX * 0.15, 0.5, -2.2);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.loop);
    const rawFrameMs = this.lastTime === 0 ? 16.7 : now - this.lastTime;
    const dt = Math.min(0.05, rawFrameMs / 1000);
    this.lastTime = now;

    if (this.mode === 'lobby') {
      if (this.lobbyHeroRig) {
        if (!this.lobbyDragging) this.lobbyRotation += dt * 0.35;
        this.lobbyHeroRig.root.rotation.y = this.lobbyRotation;
        animateHeroRig(this.lobbyHeroRig, now / 1000, 0, 0, false, dt);
      }
    } else if (!this.paused && !this.runEnded) {
      // Smooth short spikes and adjust resolution gradually during active combat.
      this.averageFrameMs += (Math.min(50, Math.max(5, rawFrameMs)) - this.averageFrameMs) * 0.06;
      this.qualityCheckTimer += dt;
      if (this.qualityCheckTimer >= 2.5) {
        this.qualityCheckTimer = 0;
        const currentRatio = this.renderer.getPixelRatio();
        let nextRatio = currentRatio;
        if (this.averageFrameMs > 22 && currentRatio > this.minPixelRatio) {
          nextRatio = Math.max(this.minPixelRatio, currentRatio - 0.1);
        } else if (this.averageFrameMs < 15 && currentRatio < this.maxPixelRatio) {
          nextRatio = Math.min(this.maxPixelRatio, currentRatio + 0.05);
        }
        if (Math.abs(nextRatio - currentRatio) >= 0.01) {
          const w = Math.max(this.container.clientWidth, 320);
          const h = Math.max(this.container.clientHeight, 480);
          this.renderer.setPixelRatio(nextRatio);
          this.renderer.setSize(w, h);
        }
      }
      this.stepCombat(dt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private handlePointerDown(e: PointerEvent): void {
    sound.unlock();
    if (this.mode === 'lobby') {
      this.lobbyDragging = true;
      this.lobbyLastX = e.clientX;
      return;
    }
    this.joyActive = true;
    this.joyOrigin.set(e.clientX, e.clientY);
    this.kingMoveDir.set(0, 0);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.mode === 'lobby') {
      if (!this.lobbyDragging) return;
      this.lobbyRotation += (e.clientX - this.lobbyLastX) * 0.012;
      this.lobbyLastX = e.clientX;
      return;
    }
    if (!this.joyActive) return;
    const dx = e.clientX - this.joyOrigin.x;
    const dy = e.clientY - this.joyOrigin.y;
    const maxR = 54;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) {
      this.kingMoveDir.set(0, 0);
    } else {
      const clamped = Math.min(dist, maxR) / maxR;
      this.kingMoveDir.set((dx / dist) * clamped, (dy / dist) * clamped);
    }
  }

  private handlePointerUp(): void {
    this.lobbyDragging = false;
    this.joyActive = false;
    this.kingMoveDir.set(0, 0);
  }

  private handleResize(): void {
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 480);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    sound.setMusicMode('none');
    this.disposeCombatTree(this.combatGroup);
    this.disposeCombatTree(this.lobbyGroup);
    this.renderer.dispose();
    this.particleGeometry.dispose();
    this.arrowGeometry.dispose();
    this.coinGeometry.dispose();
    this.coinMaterial.dispose();
    for (const material of this.vfxMaterials.values()) material.dispose();
    for (const material of this.arrowMaterials.values()) material.dispose();
    this.vfxMaterials.clear();
    this.arrowMaterials.clear();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
