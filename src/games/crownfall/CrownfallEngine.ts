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
import {
  animateMedievalHero,
  createMedievalAllyRig,
  createMedievalEnemyRig,
  createMedievalHeroRig,
  type MedievalAllyRig,
  type MedievalEnemyRig,
  type MedievalHeroRig,
} from './medievalMesh';
import { sound } from '../../game/sound';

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
  padHint: string | null;
}

export interface CrownfallJoystickState {
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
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

type PadKind = 'tower' | 'barracks' | 'wall' | 'mill';
type EnemyKind = 'raider' | 'shield' | 'ram' | 'boss';

interface BuildPad {
  id: string;
  kind: PadKind;
  x: number;
  z: number;
  level: number;
  maxLevel: number;
  costs: number[];
  progress: number;
  group: THREE.Group;
  labelMesh: THREE.Mesh;
  ringFill: THREE.Mesh;
  structureGroup: THREE.Group;
  fireCd: number;
  spawnCd: number;
  millCd: number;
  wallHp: number;
  wallMaxHp: number;
}

interface CfEnemy {
  id: number;
  kind: EnemyKind;
  rig: MedievalEnemyRig;
  hp: number;
  maxHp: number;
  speed: number;
  dmg: number;
  rewardCoins: number;
  attackCd: number;
  hitFlash: number;
  dying: boolean;
  deathTimer: number;
  phase: number;
}

interface CfAlly {
  rig: MedievalAllyRig;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  attackCd: number;
  homeX: number;
  homeZ: number;
  phase: number;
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

function makeGrassTexture(baseHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 4 + Math.random() * 14;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 8);
  return tex;
}

function makeCobbleTexture(baseHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(baseHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    for (let colIdx = 0; colIdx < 6; colIdx++) {
      const x = colIdx * 44 + (row % 2 === 0 ? 4 : -14);
      const y = row * 32 + 3;
      ctx.fillStyle = (row + colIdx) % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 36, 24);
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, 36, 24);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 9);
  return tex;
}

function makePadLabelTexture(icon: string, title: string, costText: string, borderHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(11, 31, 60, 0.9)';
  ctx.fillRect(10, 10, 236, 236);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, 228, 228);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText(icon, 128, 84);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(title, 128, 150);

  ctx.fillStyle = '#fde047';
  ctx.font = '900 44px sans-serif';
  ctx.fillText(costText, 128, 204);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class CrownfallEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rafId = 0;
  private destroyed = false;
  private lastTime = 0;

  private lobbyGroup = new THREE.Group();
  private combatGroup = new THREE.Group();
  private lobbyHeroRig: MedievalHeroRig | null = null;
  private lobbyRotation = 0; // MedievalHeroRig naturally faces +Z (toward camera)!
  private lobbyDragging = false;
  private lobbyLastX = 0;

  private kingRig: MedievalHeroRig | null = null;
  private kingX = 0;
  private kingZ = 5.4;
  private kingFacing = Math.PI; // faces north (-Z) toward raiders
  private kingMoveDir = new THREE.Vector2(0, 0);
  private joyActive = false;
  private activePointerId: number | null = null;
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
  private groundRing: THREE.Mesh | null = null;

  private onHudUpdate: (hud: CrownfallHudSnapshot) => void;
  private onFloatingText: (evt: CrownfallFloatEvent) => void;
  private onRunEnd: (result: CrownfallRunResult) => void;
  private onPerkChoices?: (choices: PerkDef[]) => void;
  private onJoystickUpdate?: (joy: CrownfallJoystickState | null) => void;

  private boundResize: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundTouchStart: (e: TouchEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;
  private boundTouchEnd: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (hud: CrownfallHudSnapshot) => void;
      onFloatingText: (evt: CrownfallFloatEvent) => void;
      onRunEnd: (result: CrownfallRunResult) => void;
      onPerkChoices?: (choices: PerkDef[]) => void;
      onJoystickUpdate?: (joy: CrownfallJoystickState | null) => void;
    }
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onFloatingText = callbacks.onFloatingText;
    this.onRunEnd = callbacks.onRunEnd;
    this.onPerkChoices = callbacks.onPerkChoices;
    this.onJoystickUpdate = callbacks.onJoystickUpdate;

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 480);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x5cc4f5);
    this.scene.fog = new THREE.FogExp2(0x7cc8f0, 0.01);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.2, 140);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.style.userSelect = 'none';
    container.style.touchAction = 'none';
    container.appendChild(el);

    const hemi = new THREE.HemisphereLight(0xe0f5ff, 0x3f6212, 1.1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff4d6, 2.25);
    sun.position.set(12, 24, 15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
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
    this.boundTouchStart = this.handleTouchStart.bind(this);
    this.boundTouchMove = this.handleTouchMove.bind(this);
    this.boundTouchEnd = this.handleTouchEnd.bind(this);
    this.boundKeyDown = (e) => this.keys.add(e.code);
    this.boundKeyUp = (e) => this.keys.delete(e.code);

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    el.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    el.addEventListener('touchstart', this.boundTouchStart, { passive: false });
    el.addEventListener('touchmove', this.boundTouchMove, { passive: false });
    el.addEventListener('touchend', this.boundTouchEnd);
    el.addEventListener('touchcancel', this.boundTouchEnd);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private buildLobbyBackdrop(): void {
    // Sculpted royal cobblestone pedestal
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.78, 0.34, 28),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, metalness: 0.2 })
    );
    pedestal.position.set(0, -0.17, 0);
    pedestal.receiveShadow = true;
    this.lobbyGroup.add(pedestal);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.52, 0.065, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.45, metalness: 0.85, roughness: 0.2 })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.set(0, 0.01, 0);
    this.lobbyGroup.add(goldRing);

    const grass = new THREE.Mesh(
      new THREE.CircleGeometry(18, 28),
      new THREE.MeshStandardMaterial({ map: makeGrassTexture(0x4ca64c), roughness: 0.9 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.34;
    this.lobbyGroup.add(grass);

    // Sunlit medieval castle wall + twin blue-roofed towers + royal banners
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1e40af, emissiveIntensity: 0.2 });

    const wall = new THREE.Mesh(new THREE.BoxGeometry(14, 2.3, 1.2), stoneMat);
    wall.position.set(0, 0.8, -8.5);
    this.lobbyGroup.add(wall);

    // Crenellations along castle wall
    for (let x = -5.5; x <= 5.5; x += 1.35) {
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 1.25), stoneMat);
      merlon.position.set(x, 2.2, -8.5);
      this.lobbyGroup.add(merlon);
    }

    [-3.1, 3.1].forEach((tx) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 4.4, 10), stoneMat);
      tower.position.set(tx, 1.85, -8.2);
      this.lobbyGroup.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.38, 1.9, 10), roofMat);
      roof.position.set(tx, 4.9, -8.2);
      this.lobbyGroup.add(roof);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.7), bannerMat);
      banner.position.set(tx, 2.4, -7.02);
      this.lobbyGroup.add(banner);
    });

    // Fluffy daylight clouds
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
    [[-4.2, 6.2, -14], [3.8, 6.8, -16], [0.4, 7.6, -18]].forEach(([cx, cy, cz]) => {
      const cloud = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.95 - i * 0.14, 10, 8), cloudMat);
        puff.scale.set(1.5, 0.72, 0.8);
        puff.position.set((i - 1) * 0.95, i === 1 ? 0.2 : 0, 0);
        cloud.add(puff);
      }
      cloud.position.set(cx, cy, cz);
      this.lobbyGroup.add(cloud);
    });
  }

  public showLobbyHero(hero: CfHeroDef, weapon: CfWeaponDef): void {
    this.currentHero = hero;
    this.currentWeapon = weapon;
    this.mode = 'lobby';
    this.paused = false;
    this.combatGroup.visible = false;
    this.lobbyGroup.visible = true;
    this.onJoystickUpdate?.(null);
    sound.setMusicMode('lobby');

    if (this.lobbyHeroRig) {
      this.lobbyGroup.remove(this.lobbyHeroRig.root);
      this.lobbyHeroRig = null;
    }

    const rig = createMedievalHeroRig(hero, weapon);
    rig.root.position.set(0, 0.02, 0);
    rig.root.rotation.y = this.lobbyRotation;
    this.lobbyGroup.add(rig.root);
    this.lobbyHeroRig = rig;

    this.scene.background = new THREE.Color(0x63c7f7);
    this.scene.fog = new THREE.FogExp2(0x8bd8fa, 0.012);
    this.camera.position.set(0, 1.56, 5.4);
    this.camera.lookAt(0, 0.42, 0);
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
    this.scene.fog = new THREE.FogExp2(kingdom.skyHex, 0.008);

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
    this.bossKilledThisRun = false;
    this.bossEntity = null;
    this.activePerks.clear();

    this.buildBattlefield(kingdom);
    this.spawnKing(params.hero, params.weapon);
    this.beginWave(1);
    sound.setMusicMode('combat');

    this.camera.position.set(0, 15.6, 19.8);
    this.camera.lookAt(0, 0.5, -2.4);
    this.emitHud();
  }

  private clearCombat(): void {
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
    this.groundRing = null;
    this.onJoystickUpdate?.(null);
  }

  private buildBattlefield(kingdom: ReturnType<typeof getCfKingdomById>): void {
    // Rich textured meadow ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 66),
      new THREE.MeshStandardMaterial({ map: makeGrassTexture(kingdom.groundHex), roughness: 0.92 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.combatGroup.add(ground);

    // Textured cobblestone roads (3 converging attack lanes)
    const roadMat = new THREE.MeshStandardMaterial({ map: makeCobbleTexture(kingdom.roadHex), roughness: 0.85 });
    const centerRoad = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 34), roadMat);
    centerRoad.rotation.x = -Math.PI / 2;
    centerRoad.position.set(0, 0.02, -5);
    centerRoad.receiveShadow = true;
    this.combatGroup.add(centerRoad);

    [-4.8, 4.8].forEach((lx) => {
      const sideRoad = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 26), roadMat);
      sideRoad.rotation.x = -Math.PI / 2;
      sideRoad.position.set(lx, 0.018, -7);
      sideRoad.rotation.z = lx < 0 ? -0.14 : 0.14;
      sideRoad.receiveShadow = true;
      this.combatGroup.add(sideRoad);
    });

    // Stylized medieval pine trees & rocks framing the valley
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: kingdom.id === 2 ? 0xd97706 : kingdom.id === 3 ? 0x1e293b : 0x15803d, roughness: 0.8 });
    for (let i = 0; i < 16; i++) {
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
      tree.position.set(side * (9.2 + (i % 3) * 1.4), 0, -18 + i * 2.3);
      this.combatGroup.add(tree);
    }

    // 3D Castle Keep at South end (z = 12.2, clear of King & camera)
    const keep = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.0, 3.4), stoneMat);
    base.position.y = 1.5;
    base.castShadow = true;
    keep.add(base);

    const gateArch = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 2.1, 3.55),
      new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 })
    );
    gateArch.position.y = 1.05;
    keep.add(gateArch);

    [-3.7, 0, 3.7].forEach((tx, idx) => {
      const h = idx === 1 ? 3.4 : 4.0;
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

    // 6 Glowing Floor Build Pads (Kingshot signature walk-on pads)
    const padConfigs: Array<{ id: string; kind: PadKind; x: number; z: number; costs: number[] }> = [
      { id: 'tower_l', kind: 'tower', x: -3.5, z: -1.5, costs: [15, 30, 55] },
      { id: 'tower_r', kind: 'tower', x: 3.5, z: -1.5, costs: [15, 30, 55] },
      { id: 'barracks_l', kind: 'barracks', x: -4.1, z: 4.4, costs: [20, 40, 65] },
      { id: 'barracks_r', kind: 'barracks', x: 4.1, z: 4.4, costs: [20, 40, 65] },
      { id: 'wall_c', kind: 'wall', x: 0, z: 1.5, costs: [18, 35, 60] },
      { id: 'mill_c', kind: 'mill', x: -6.0, z: 1.2, costs: [12, 25, 45] },
    ];
    for (const cfg of padConfigs) this.createBuildPad(cfg);
  }

  private getPadVisuals(kind: PadKind): { icon: string; title: string; color: string } {
    if (kind === 'tower') return { icon: '🏹', title: 'TOWER', color: '#38bdf8' };
    if (kind === 'barracks') return { icon: '⚔️', title: 'KNIGHTS', color: '#f59e0b' };
    if (kind === 'wall') return { icon: '🧱', title: 'WALL', color: '#a855f7' };
    return { icon: '💰', title: 'GOLD MILL', color: '#34d399' };
  }

  private createBuildPad(cfg: { id: string; kind: PadKind; x: number; z: number; costs: number[] }): void {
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

    const ringFill = new THREE.Mesh(
      new THREE.RingGeometry(1.22, 1.48, 28),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    ringFill.rotation.x = -Math.PI / 2;
    ringFill.position.y = 0.02;
    ringFill.scale.set(0.01, 0.01, 1);
    group.add(ringFill);

    const structureGroup = new THREE.Group();
    group.add(structureGroup);
    this.combatGroup.add(group);

    this.pads.push({
      id: cfg.id,
      kind: cfg.kind,
      x: cfg.x,
      z: cfg.z,
      level: 0,
      maxLevel: cfg.costs.length,
      costs: cfg.costs,
      progress: 0,
      group,
      labelMesh,
      ringFill,
      structureGroup,
      fireCd: 0.2,
      spawnCd: 1.0,
      millCd: 4.5,
      wallHp: 0,
      wallMaxHp: 0,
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

    if (pad.kind === 'tower') {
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
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.15 + pad.level * 0.32, 0.75), stoneMat);
      wMesh.position.y = (1.15 + pad.level * 0.32) / 2;
      wMesh.castShadow = true;
      pad.structureGroup.add(wMesh);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.2, 0.85), accentMat);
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
    const rig = createMedievalHeroRig(hero, weapon);
    this.kingX = 0;
    this.kingZ = 5.4;
    this.kingFacing = Math.PI;
    rig.root.position.set(this.kingX, 0, this.kingZ);
    rig.root.rotation.y = this.kingFacing;
    this.combatGroup.add(rig.root);
    this.kingRig = rig;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.78, 1.0, 24),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.82, side: THREE.DoubleSide })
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
    const scale = stage.enemyHpScale * (1 + (this.wave - 1) * 0.22);
    const rig = createMedievalEnemyRig(kind);
    rig.root.position.set(x, 0, z);
    this.combatGroup.add(rig.root);

    const baseHp = kind === 'boss' ? 680 : kind === 'ram' ? 190 : kind === 'shield' ? 95 : 44;
    const hp = Math.round(baseHp * scale);
    const enemy: CfEnemy = {
      id: this.nextId++,
      kind,
      rig,
      hp,
      maxHp: hp,
      speed: (kind === 'boss' ? 1.85 : kind === 'ram' ? 2.15 : kind === 'shield' ? 2.55 : 3.35) * stage.enemySpeedScale,
      dmg: kind === 'boss' ? 24 : kind === 'ram' ? 18 : 8,
      rewardCoins: kind === 'boss' ? 45 : kind === 'ram' ? 14 : kind === 'shield' ? 8 : 5,
      attackCd: 0,
      hitFlash: 0,
      dying: false,
      deathTimer: 0,
      phase: Math.random() * 6,
    };
    this.enemies.push(enemy);
    if (kind === 'boss') this.bossEntity = enemy;
  }

  private spawnAllyKnight(x: number, z: number, bonusLevel = 1): void {
    const rig = createMedievalAllyRig();
    rig.root.position.set(x, 0, z);
    this.combatGroup.add(rig.root);
    const hp = 75 + bonusLevel * 38;
    this.allies.push({
      rig,
      hp,
      maxHp: hp,
      dmg: 14 + bonusLevel * 9,
      speed: 5.2,
      attackCd: 0,
      homeX: x,
      homeZ: Math.min(z - 2.4, 2.5),
      phase: Math.random() * 6,
    });
  }

  private fireArrow(originX: number, originZ: number, targetX: number, targetZ: number, dmg: number, crit: boolean, pierce: number, isFire: boolean, spreadOffset = 0): void {
    const angle = Math.atan2(targetX - originX, targetZ - originZ) + spreadOffset;
    const speed = 26;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6),
      new THREE.MeshBasicMaterial({ color: isFire ? 0xf97316 : crit ? 0xfef08a : 0x38bdf8 })
    );
    mesh.rotation.x = Math.PI / 2;
    const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial({ visible: false }));
    wrap.add(mesh);
    wrap.position.set(originX, 1.35, originZ);
    wrap.rotation.y = angle;
    this.combatGroup.add(wrap);

    this.arrows.push({
      mesh: wrap,
      vx: Math.sin(angle) * speed,
      vz: Math.cos(angle) * speed,
      dmg,
      crit,
      pierce,
      hitIds: new Set(),
      life: 1.2,
    });
  }

  private spawnCoins(x: number, z: number, totalValue: number): void {
    const mult = this.activePerks.has('ricochet') ? 1.45 : 1;
    const adjusted = Math.max(1, Math.round(totalValue * mult));
    const count = Math.min(5, Math.max(1, Math.ceil(adjusted / 6)));
    const each = Math.max(1, Math.round(adjusted / count));
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.2,
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 10), coinMat);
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

  private spawnBurst(x: number, y: number, z: number, color: number, count = 6): void {
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), mat);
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

  public triggerUltimate(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded || this.ultimateCharge < 100 || !this.currentHero) return;
    this.ultimateCharge = 0;
    this.ultimateActiveSec = 6.0;
    sound.unlock();
    sound.playUltimate();
    sound.haptic([35, 25, 55]);

    const h = this.currentHero;
    const baseDmg = getCfEffectiveWeaponDmg(this.currentWeapon!, this.currentWeaponLevel) * 5.2;

    if (h.id === 'arthur') {
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '🏹 GOLDEN ARROW STORM!', '#fbbf24', true);
      for (const e of this.enemies) if (!e.dying) this.damageEnemy(e, baseDmg, true);
      this.spawnBurst(0, 1.5, -6, 0xfbbf24, 16);
    } else if (h.id === 'lyra') {
      this.frostTimer = 6.0;
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '❄️ FROSTBITE VOLLEY!', '#38bdf8', true);
    } else if (h.id === 'magnus') {
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '⚔️ ROYAL VANGUARD!', '#ef4444', true);
      for (let i = 0; i < 4; i++) this.spawnAllyKnight(-3 + i * 2, 4.0, 2);
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + Math.round(this.keepMaxHp * 0.3));
    } else {
      this.towerOverdriveTimer = 7.0;
      this.emitFloating(new THREE.Vector3(this.kingX, 3.0, this.kingZ), '✨ SOLAR NOVA!', '#34d399', true);
      for (const e of this.enemies) if (!e.dying) this.damageEnemy(e, baseDmg * 1.15, true);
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
      for (const p of this.pads) if (p.kind === 'wall' && p.level > 0) p.wallHp = p.wallMaxHp;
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
    this.paused = true;
    this.onJoystickUpdate?.(null);
    this.onPerkChoices([...pool].sort(() => Math.random() - 0.5).slice(0, 3));
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.onJoystickUpdate?.(null);
  }

  private damageEnemy(e: CfEnemy, dmg: number, crit: boolean): void {
    if (e.dying) return;
    const fireBonus = this.activePerks.has('incendiary') ? 1.35 : 1.0;
    const finalDmg = Math.max(1, Math.round(dmg * fireBonus));
    e.hp -= finalDmg;
    e.hitFlash = 0.08;
    if (e.rig.hpBar) e.rig.hpBar.scale.x = Math.max(0.01, e.hp / e.maxHp);
    if (crit || e.kind === 'boss') {
      this.emitFloating(
        new THREE.Vector3(e.rig.root.position.x, e.kind === 'boss' ? 3.5 : 1.8, e.rig.root.position.z),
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
      this.spawnCoins(e.rig.root.position.x, e.rig.root.position.z, e.rewardCoins);
      this.spawnBurst(e.rig.root.position.x, 1.0, e.rig.root.position.z, e.kind === 'boss' ? 0xfbbf24 : 0xef4444, e.kind === 'boss' ? 14 : 5);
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
    this.onJoystickUpdate?.(null);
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
    const affordablePad = this.pads.find((p) => p.level < p.maxLevel && this.battleCoins >= p.costs[p.level]);
    const padHint = affordablePad
      ? `${this.getPadVisuals(affordablePad.kind).icon} Stand on pad (${affordablePad.costs[affordablePad.level]}🪙)`
      : null;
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
      padHint,
    });
  }

  private stepCombat(dt: number, nowSec: number): void {
    if (!this.currentHero || !this.currentWeapon || !this.kingRig) return;

    if (this.ultimateActiveSec > 0) this.ultimateActiveSec = Math.max(0, this.ultimateActiveSec - dt);
    if (this.frostTimer > 0) this.frostTimer = Math.max(0, this.frostTimer - dt);
    if (this.towerOverdriveTimer > 0) this.towerOverdriveTimer = Math.max(0, this.towerOverdriveTimer - dt);

    // 1. King 360° Movement (silky virtual thumbstick OR WASD/Arrow keys)
    let mx = this.kingMoveDir.x;
    let mz = this.kingMoveDir.y;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) mx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) mx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) mz -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) mz += 1;
    const mag = Math.hypot(mx, mz);
    if (mag > 0.06) {
      const nx = mx / Math.max(1, mag);
      const nz = mz / Math.max(1, mag);
      const spd = this.currentHero.moveSpeed;
      this.kingX = THREE.MathUtils.clamp(this.kingX + nx * spd * dt, -7.8, 7.8);
      this.kingZ = THREE.MathUtils.clamp(this.kingZ + nz * spd * dt, -11.5, 9.2);
      this.kingFacing = Math.atan2(nx, nz);
    }
    this.kingRig.root.position.set(this.kingX, 0, this.kingZ);
    this.kingRig.root.rotation.y = this.kingFacing;
    animateMedievalHero(this.kingRig, nowSec, mag > 0.06, dt);
    if (this.groundRing) this.groundRing.position.set(this.kingX, 0.05, this.kingZ);

    // 2. King Auto-Bow Shooting
    this.kingFireCd -= dt;
    const speedBonus = this.activePerks.has('overclock') ? 1.3 : 1.0;
    if (this.kingFireCd <= 0) {
      let nearest: CfEnemy | null = null;
      let bestD2 = this.currentWeapon.range * this.currentWeapon.range;
      for (const e of this.enemies) {
        if (e.dying) continue;
        const d2 = (e.rig.root.position.x - this.kingX) ** 2 + (e.rig.root.position.z - this.kingZ) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          nearest = e;
        }
      }
      if (nearest) {
        this.kingFireCd = 1 / (this.currentWeapon.fireRate * speedBonus);
        this.kingRig.drawTimer = 0.22;
        const dmgBase = getCfEffectiveWeaponDmg(this.currentWeapon, this.currentWeaponLevel) * getCfEffectiveHeroDmgMult(this.currentHero, this.currentHeroLevel);
        const critChance = this.frostTimer > 0 ? 1.0 : this.currentWeapon.critChance + this.currentHero.critBonus;
        const isCrit = Math.random() < critChance;
        const finalDmg = isCrit ? dmgBase * 1.75 : dmgBase;
        const arrowCount = this.currentWeapon.arrows + (this.activePerks.has('aegis') ? 1 : 0);
        for (let i = 0; i < arrowCount; i++) {
          const offset = arrowCount > 1 ? (i - (arrowCount - 1) / 2) * 0.18 : 0;
          this.fireArrow(
            this.kingX,
            this.kingZ,
            nearest.rig.root.position.x,
            nearest.rig.root.position.z,
            finalDmg,
            isCrit,
            this.currentWeapon.pierce,
            this.activePerks.has('incendiary'),
            offset
          );
        }
        if (mag <= 0.06) {
          this.kingFacing = Math.atan2(nearest.rig.root.position.x - this.kingX, nearest.rig.root.position.z - this.kingZ);
        }
        sound.playShot('ar');
      }
    }

    // 3. Walk-on Build Pads + Tower Firing + Barracks Spawning + Gold Mill
    for (const pad of this.pads) {
      const dist = Math.hypot(this.kingX - pad.x, this.kingZ - pad.z);
      const canUpgrade = pad.level < pad.maxLevel && this.battleCoins >= pad.costs[pad.level];
      if (dist < 1.9 && canUpgrade) {
        pad.progress += dt / 0.48;
        const s = Math.min(1, pad.progress);
        pad.ringFill.scale.set(s, s, 1);
        if (pad.progress >= 1) {
          pad.progress = 0;
          pad.ringFill.scale.set(0.01, 0.01, 1);
          this.battleCoins -= pad.costs[pad.level];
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
        }
      } else {
        pad.progress = Math.max(0, pad.progress - dt * 2.5);
        pad.ringFill.scale.set(Math.max(0.01, pad.progress), Math.max(0.01, pad.progress), 1);
      }

      if (pad.level === 0) continue;

      if (pad.kind === 'tower') {
        pad.fireCd -= dt * (this.towerOverdriveTimer > 0 ? 2.0 : 1.0) * speedBonus;
        if (pad.fireCd <= 0) {
          let target: CfEnemy | null = null;
          let bestD2 = 15 * 15;
          for (const e of this.enemies) {
            if (e.dying) continue;
            const d2 = (e.rig.root.position.x - pad.x) ** 2 + (e.rig.root.position.z - pad.z) ** 2;
            if (d2 < bestD2) {
              bestD2 = d2;
              target = e;
            }
          }
          if (target) {
            pad.fireCd = Math.max(0.32, 0.92 - pad.level * 0.16);
            const tDmg = 18 + pad.level * 14 + (this.currentStage?.stage || 1) * 3;
            for (let shot = 0; shot < Math.min(2, pad.level); shot++) {
              this.fireArrow(pad.x, pad.z, target.rig.root.position.x, target.rig.root.position.z, tDmg, pad.level >= 3, 1, pad.level >= 3, (shot - 0.5) * 0.08);
            }
          }
        }
      }

      if (pad.kind === 'barracks') {
        pad.spawnCd -= dt;
        const cap = 2 + pad.level;
        if (pad.spawnCd <= 0 && this.allies.length < cap * 2) {
          pad.spawnCd = Math.max(4.5, 9.5 - pad.level * 1.4);
          this.spawnAllyKnight(pad.x * 0.6, pad.z - 1.6, pad.level);
        }
      }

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
        this.spawnTimer = Math.max(0.45, 1.25 - this.wave * 0.07);
        this.waveEnemiesLeftToSpawn -= 1;
        const lanePick = Math.random();
        const sx = lanePick < 0.33 ? -5.0 + (Math.random() - 0.5) * 1.5 : lanePick < 0.66 ? 5.0 + (Math.random() - 0.5) * 1.5 : (Math.random() - 0.5) * 3.0;
        const r = Math.random();
        let kind: EnemyKind = 'raider';
        if (r > 0.85 && (this.wave >= 2 || (this.currentStage?.stage || 1) >= 2)) kind = 'ram';
        else if (r > 0.64) kind = 'shield';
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
        if (this.wave % 2 === 1) this.offerPerks();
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
      if (!remove) {
        for (const e of this.enemies) {
          if (e.dying || a.hitIds.has(e.id)) continue;
          const hitR = e.kind === 'boss' ? 1.55 : e.kind === 'ram' ? 1.2 : 0.85;
          const dx = a.mesh.position.x - e.rig.root.position.x;
          const dz = a.mesh.position.z - e.rig.root.position.z;
          if (dx * dx + dz * dz < hitR * hitR) {
            a.hitIds.add(e.id);
            this.damageEnemy(e, a.dmg, a.crit);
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

    // 6. Update Allied Knights with stride & sword animation
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const ally = this.allies[i];
      ally.attackCd = Math.max(0, ally.attackCd - dt);
      let target: CfEnemy | null = null;
      let bestD2 = 12 * 12;
      for (const e of this.enemies) {
        if (e.dying) continue;
        const d2 = (e.rig.root.position.x - ally.rig.root.position.x) ** 2 + (e.rig.root.position.z - ally.rig.root.position.z) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          target = e;
        }
      }
      let moving = false;
      if (target) {
        const dx = target.rig.root.position.x - ally.rig.root.position.x;
        const dz = target.rig.root.position.z - ally.rig.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1.25) {
          moving = true;
          ally.rig.root.position.x += (dx / dist) * ally.speed * dt;
          ally.rig.root.position.z += (dz / dist) * ally.speed * dt;
          ally.rig.root.rotation.y = Math.atan2(dx, dz);
        } else if (ally.attackCd <= 0) {
          ally.attackCd = 0.72;
          this.damageEnemy(target, ally.dmg, false);
        }
        ally.rig.swordArm.rotation.x = Math.sin(nowSec * 12 + ally.phase) * (dist <= 1.3 ? 0.75 : 0.15);
      } else {
        const dx = ally.homeX - ally.rig.root.position.x;
        const dz = ally.homeZ - ally.rig.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          moving = true;
          ally.rig.root.position.x += (dx / dist) * ally.speed * 0.7 * dt;
          ally.rig.root.position.z += (dz / dist) * ally.speed * 0.7 * dt;
        }
      }
      const stride = moving ? Math.sin(nowSec * 11 + ally.phase) * 0.6 : 0;
      ally.rig.leftLeg.rotation.x = stride;
      ally.rig.rightLeg.rotation.x = -stride;

      if (ally.hp <= 0) {
        this.combatGroup.remove(ally.rig.root);
        this.allies.splice(i, 1);
      }
    }

    // 7. Update Enemies with stride & weapon swing
    const wallPad = this.pads.find((p) => p.kind === 'wall');
    const frostMult = this.frostTimer > 0 ? 0.3 : 1.0;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dying) {
        e.deathTimer -= dt;
        e.rig.root.scale.multiplyScalar(0.9);
        if (e.deathTimer <= 0) {
          this.combatGroup.remove(e.rig.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      e.attackCd = Math.max(0, e.attackCd - dt);
      const ex = e.rig.root.position.x;
      const ez = e.rig.root.position.z;

      let blockedByAlly: CfAlly | null = null;
      for (const ally of this.allies) {
        if (Math.hypot(ally.rig.root.position.x - ex, ally.rig.root.position.z - ez) < 1.35) {
          blockedByAlly = ally;
          break;
        }
      }

      if (blockedByAlly) {
        if (e.rig.weaponArm) e.rig.weaponArm.rotation.x = Math.sin(nowSec * 10 + e.phase) * 0.7;
        if (e.attackCd <= 0) {
          e.attackCd = 0.9;
          blockedByAlly.hp -= e.dmg;
        }
        continue;
      }

      if (wallPad && wallPad.level > 0 && wallPad.wallHp > 0 && Math.abs(ex) < 3.1 && ez > 0.3 && ez < 1.9) {
        if (e.rig.ramLog) e.rig.ramLog.position.z = 0.2 + Math.sin(nowSec * 9) * 0.32;
        if (e.attackCd <= 0) {
          e.attackCd = 0.85;
          wallPad.wallHp -= e.dmg;
          this.spawnBurst(ex, 0.9, wallPad.z, 0xcbd5e1, 3);
          if (wallPad.wallHp <= 0) {
            wallPad.level = Math.max(0, wallPad.level - 1);
            wallPad.wallHp = wallPad.level > 0 ? 160 * wallPad.level : 0;
            this.refreshPadVisuals(wallPad);
            this.emitFloating(new THREE.Vector3(0, 2.2, wallPad.z), '🧱 WALL BREACHED!', '#f87171', true);
          }
        }
        continue;
      }

      const dx = 0 - ex;
      const dz = 9.4 - ez;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.2) {
        const step = e.speed * frostMult * dt;
        e.rig.root.position.x += (dx / dist) * step;
        e.rig.root.position.z += (dz / dist) * step;
        e.rig.root.rotation.y = Math.atan2(dx, dz);
        const sSwing = Math.sin(nowSec * 10 + e.phase) * 0.55;
        if (e.rig.leftLeg) e.rig.leftLeg.rotation.x = sSwing;
        if (e.rig.rightLeg) e.rig.rightLeg.rotation.x = -sSwing;
      } else if (e.attackCd <= 0) {
        e.attackCd = 0.95;
        this.keepHp -= e.dmg;
        sound.haptic(18);
        this.emitFloating(new THREE.Vector3(0, 3.2, 9.4), `-${e.dmg} 🏰`, '#f87171', false);
        if (this.keepHp <= 0) {
          this.keepHp = 0;
          this.finishRun(false);
          return;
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
      if (dist < 4.5) c.magnet = true;
      if (c.magnet) {
        const pull = 19 * dt;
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
      if (dist < 1.0 || c.life <= 0) {
        if (dist < 1.0) {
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
      pt.mesh.scale.setScalar(Math.max(0.01, pt.life / pt.maxLife));
      if (pt.life <= 0) {
        this.combatGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }

    const targetCamX = this.kingX * 0.88;
    const targetCamZ = 18.4 + this.kingZ * 0.32;
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, targetCamX, Math.min(1, dt * 7));
    this.camera.position.y = 16.2;
    this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, targetCamZ, Math.min(1, dt * 6));
    this.camera.lookAt(this.camera.position.x * 0.95, 0.4, this.kingZ * 0.38 - 3.6);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const nowSec = now / 1000;

    if (this.mode === 'lobby') {
      if (this.lobbyHeroRig) {
        if (!this.lobbyDragging) this.lobbyRotation += dt * 0.35;
        this.lobbyHeroRig.root.rotation.y = this.lobbyRotation;
        animateMedievalHero(this.lobbyHeroRig, nowSec, false, dt);
      }
    } else if (!this.paused && !this.runEnded) {
      this.stepCombat(dt, nowSec);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private beginDrag(clientX: number, clientY: number): void {
    sound.unlock();
    if (this.mode === 'lobby') {
      this.lobbyDragging = true;
      this.lobbyLastX = clientX;
      return;
    }
    this.joyActive = true;
    this.joyOrigin.set(clientX, clientY);
    this.kingMoveDir.set(0, 0);
    const rect = this.container.getBoundingClientRect();
    this.onJoystickUpdate?.({
      originX: clientX - rect.left,
      originY: clientY - rect.top,
      knobX: clientX - rect.left,
      knobY: clientY - rect.top,
    });
  }

  private updateDrag(clientX: number, clientY: number): void {
    if (this.mode === 'lobby') {
      if (!this.lobbyDragging) return;
      this.lobbyRotation += (clientX - this.lobbyLastX) * 0.012;
      this.lobbyLastX = clientX;
      return;
    }
    if (!this.joyActive) return;
    const dx = clientX - this.joyOrigin.x;
    const dy = clientY - this.joyOrigin.y;
    const maxR = 46;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxR);
    if (dist < 4) {
      this.kingMoveDir.set(0, 0);
    } else {
      const ratio = clampedDist / maxR;
      this.kingMoveDir.set((dx / dist) * ratio, (dy / dist) * ratio);
    }
    const rect = this.container.getBoundingClientRect();
    const ox = this.joyOrigin.x - rect.left;
    const oy = this.joyOrigin.y - rect.top;
    const kx = dist > 0.1 ? ox + (dx / dist) * clampedDist : ox;
    const ky = dist > 0.1 ? oy + (dy / dist) * clampedDist : oy;
    this.onJoystickUpdate?.({ originX: ox, originY: oy, knobX: kx, knobY: ky });
  }

  private endDrag(): void {
    this.lobbyDragging = false;
    this.joyActive = false;
    this.activePointerId = null;
    this.kingMoveDir.set(0, 0);
    this.onJoystickUpdate?.(null);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.pointerType === 'touch') return; // handled by non-passive touch listeners for rock-solid mobile drag
    this.activePointerId = e.pointerId;
    try { this.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    this.beginDrag(e.clientX, e.clientY);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.updateDrag(e.clientX, e.clientY);
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.endDrag();
  }

  private handleTouchStart(e: TouchEvent): void {
    if (e.touches.length === 0) return;
    e.preventDefault();
    const t = e.touches[0];
    this.beginDrag(t.clientX, t.clientY);
  }

  private handleTouchMove(e: TouchEvent): void {
    if (e.touches.length === 0) return;
    e.preventDefault();
    const t = e.touches[0];
    this.updateDrag(t.clientX, t.clientY);
  }

  private handleTouchEnd(): void {
    this.endDrag();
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
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.boundPointerDown);
    el.removeEventListener('touchstart', this.boundTouchStart);
    el.removeEventListener('touchmove', this.boundTouchMove);
    el.removeEventListener('touchend', this.boundTouchEnd);
    el.removeEventListener('touchcancel', this.boundTouchEnd);
    sound.setMusicMode('none');
    this.renderer.dispose();
    if (el.parentNode === this.container) this.container.removeChild(el);
  }
}
