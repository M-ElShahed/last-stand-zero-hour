import * as THREE from 'three';
import { findCityForCampaignStage, type CityId } from './cities';
import { pickTriggeredGate } from './gateCollision';
import { getHeroUltimateSpec } from './ultimates';
import { ULTIMATE_VFX, ultimateBurstPlan, type GraphicsTier, type UltimateBurstPlan } from './ultimateVfx';
import { damageElementFor, damageNumberStyle } from './damageNumbers';
import { FpsSampler, reportFpsSummary, trackBossPhase } from '../telemetry';
import { advanceBossPhaseTransition, applyBossDamageWithPhaseFloor, resolveBossPhase, type BossKind, BossPhaseSpec } from './bossPhases';
import { bossArrival, bossDeath, bossRigScaleMult } from './bossPresentation';
import {
  advanceEscortStation,
  bossClosingSpeed,
  BOSS_CLEAR_ROAD_SEC,
  BOSS_STANDOFF_DIST_Z,
  isEscortStationActive,
} from './engine/bossEscort';
import {
  CameraShakeController,
  GroundDecalPool,
  HitStopController,
  ParticleBurstPool,
} from '../shared/three/vfx';
import {
  AMBUSH_LANES,
  allowedFiringHalfWidth,
  AMBUSH_FRONTAL_ARMOR_FACTOR,
  BLOATER_TRIGGER_DIST_Z,
  CAIRO_CHARGER_AMBUSH_INTERVAL_SEC,
  CHARGER_HIT_HALF_WIDTH,
  CAIRO_CHARGER_INITIAL_DELAY_SEC,
  computeZombieLaneStepX,
  isAmbushFrontalBlocked,
  isBloaterBlastHit,
  isChargerHit,
  isLaneBreachHit,
  pickNearestAmbushLane,
} from './laneCombat';
import { disposeHumanoidRig, disposeTransientRoot, disposeTransientTree } from './engine/disposal';
import { spawnExplosion, spawnHitParticles, type CombatWorld } from './engine/CombatSystem';
import {
  acquireZombieRig,
  buildZombieEntity,
  releaseZombie,
  type EnemyPoolWorld,
} from './engine/EnemySystem';
import { COMBAT_CAMERA, frameCombatCamera, placeCombatCamera } from './engine/CameraRig';
import { LOBBY_CAMERA } from './lobbyFrame';
import { daylightSkyHex } from './daylight';
import { applyCityLook, cityLookFor, type TorchSpec, type CityLook } from './cityLook';
import { createCityEnvMap } from './cityStreet';
import { createCityWeather, type CityWeather } from './cityWeather';
import { buildHudSnapshot } from './engine/HudBridge';
import { offerHand, perkOfferDue, perksExhausted } from './perkOffer';
import {
  AMBIENT_LIGHT,
  FILL_LIGHT,
  HEMI_LIGHT,
  KEY_LIGHT,
  RIM_LIGHT,
  applyRimTo,
  TONE,
} from './renderLook';
import {
  spawnAcidPool,
  spawnCircleHazard,
  spawnLaneHazard,
  type HazardWorld,
} from './engine/GateHazardSystem';
import { placeSquadRigs } from './engine/SquadFormation';
import type {
  AcidPoolEntity,
  BarrelEntity,
  BulletEntity,
  CrateEntity,
  GateEntity,
  GrenadeEntity,
  HazardEntity,
  ParticleEntity,
  ZombieEntity,
} from './engine/entityTypes';
import { ROAD_SPEED } from './zombieGait';
import {
  animateHeroRig,
  animateZombieRig,
  createHeroRig,
  createZombieRig,
  resetZombieRig,
  type HumanoidRig,
  type ZombieArchetype,
  type ZombieRig,
  setVisorGlow as setVisorGlowValue,
} from './characterMesh';
import {
  getChapterById,
  getEffectiveHeroDamageMult,
  getEffectiveHeroHp,
  getEffectiveWeaponDamage,
  type ChapterTheme,
  getHeroById,
  HEROES,
  PERKS,
  type HeroDef,
  type PerkDef,
  type PerkId,
  type StageDef,
  type WeaponDef,
} from './data';
import {
  buildDetailedHighwaySegments,
  createProceduralEnvMap,
  createSkyBackdrop,
} from './environment';
import { assembleRoadInto } from './combatEnvironment';
import { modelStore } from './modelLoader';
import { sound } from './sound';
import { getGraphicsProfile, type GraphicsProfile } from '../platform/graphicsSettings';
import { contactShadowVisible, SHADOW_FOCUS_Z, SHADOW_FRUSTUM_HALF, shadowFilterFor } from './lighting';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { INITIAL_POST_FX_GUARD, POST_FX_GUARD, postFxFor, stepPostFxGuard, VIGNETTE_FRAGMENT, type PostFxGuard } from './postFx';
import { getPostFxChoice, onPostFxPreferenceChange } from '../platform/graphicsSettings';
import { explosionHits } from './combatMath';
import { ENDLESS_EVENT_EVERY_SEC, pickEndlessEvent, planRunEvents, type PlannedEvent, type RunEventDef, type RunEventId } from './runEvents';
import { heroCardImage, heroShortName } from './heroCards';
import { buildGateCard, GATE_CARD_TEXT_LEFT } from './engine/GateCard';
import { LobbyStreet } from './engine/LobbyStreet';
import { RunEventSystem } from './engine/RunEventSystem';
import { BlastEffects } from './engine/BlastEffects';
import { createLaneWarning, updateRoadMark } from './engine/RoadWarnings';
import { buildGateModel, paintSignFace, paintSignGrid } from './engine/GateModel';
import { ambushKindsFor, calculateTacticalProfile, planFormation, planSurge, separateCrowd } from './tacticalDirector';
import { CRYO_ENEMY_SCALE, REPAIR_HEAL_SHARE, rollPickup } from './pickups';
import { aggregateSquadPerks, isSpecialTarget, squadGuardCooldownSec, type SquadPerks } from './squadRoles';
import { advanceRunClock, bossEventsBetween, endlessClockAt, isIdle, simulationDt } from './endlessClock';
import { redGateStartValue } from './redGate';
import { applyBulletToGate, deliveredFireRate, gateAppliedValue, gateChargeCeiling, nextShotInterval } from './gateBalance';
import { gateChargeEase, gateChargeFill, gateAtFlipPoint, gatePullsRemaining } from './gateCharge';
import { heroGateTrait, squadGateLabel } from './heroPassive';
import { DEATH_FALL_SEC, deathFallPose, deathGroundY } from './deathFall';
import { gateText } from './gateCopy';
import { squadAimOffsets } from './squadFire';
import { openingCalmSec } from './opening';
import { calculateStageStars, computeKillRatePct, REQUIRED_UNLOCK_STARS } from './starRating';
import { applyLockDamage, heroGateOffer } from './heroGates';
import { leakLabel, resolveEscape } from './leaks';
import {
  endlessWaveGold,
  mutatorForWave,
  MUTATORS,
  type MutatorId,
  type MutatorDef,
} from './mutators';
import {
  canDodge,
  createDodgeState,
  detectEdgeDoubleTap,
  dodgeReadiness,
  dodgeVelocityX,
  DOUBLE_TAP_MAX_DRAG_PX,
  isDodgeInvulnerable,
  startDodge,
  tickDodge,
  type EdgeTap,
} from './dodge';
import { SPOTLIGHT_HINT_SEC, spotlightFor } from './spotlight';
import { computeRunGold } from './economy';
import { FULL_RETRY_HELP_LOSSES, retryDamageMult, stageEase, GOLD_TOAST_INTERVAL_SEC, HARDCORE_GOLD_MULTIPLIER, KILL_GOLD, KILL_GOLD_MAX } from '../shared/data/balanceConfig';
import { calculateObjectiveGoldBonus, calculateObjectiveProgress, getStageObjective } from './stageObjectives';
import { chooseStageEncounter, getStageEncounterProfile } from './stageEncounterDirector';
import { ammoConfigFor, canFire, consumeRound, createAmmoState, startReload, tickAmmo, type AmmoConfig, type AmmoState } from './weaponAmmo';
import { getAmmoConfigWithAttachments, getWeaponDamageWithAttachments, type AttachmentLevels } from './attachments';
import { applyPlating, createPlating, platingPoolFor, type Plating } from './armorPlating';

export interface FloatingTextEvent {
  id: number;
  xPct: number;
  yPct: number;
  text: string;
  color: string;
  big?: boolean;
}

import type { CombatHudSnapshot } from './engine/HudBridge';
export type { CombatHudSnapshot } from './engine/HudBridge';

export interface RunResult {
  victory: boolean;
  stageNumber: number;
  mode: 'campaign' | 'endless';
  hardcore: boolean;
  kills: number;
  enemiesSpawned: number;
  killRatePct: number;
  maxCombo: number;
  bestSquad: number;
  starsEarned: number;
  /** The run earned more stars than the help it was played with allows. */
  starsCapped: boolean;
  goldEarned: number;
  bpXpEarned: number;
  waveReached: number;
  bossKilled: boolean;
  objectiveCompleted: boolean;
  elapsedSec: number;
  progressPct: number;
  remainingHpPct: number;
  causeOfDeath: string;
}

const LANE_HALF_WIDTH = 3.45;
const PLAYER_Z = 5.2;

/** How long the ambush lane is marked red before the charge lands. */
const AMBUSH_TELEGRAPH_SEC = 1.6;


export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  /** Separation, not illumination: the only light behind the hero. */
  private rimLight: THREE.DirectionalLight;

  private mode: 'lobby' | 'combat' = 'lobby';
  private paused = false;
  private destroyed = false;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private pixelRatioCeiling = 1.5;
  private graphics: GraphicsProfile = getGraphicsProfile();
  private qualitySampleTimer = 0;
  private averageFrameMs = 16.7;

  private lobbyGroup = new THREE.Group();
  private lobbyHeroRig: HumanoidRig | null = null;
  private lobbyHeroDef: HeroDef | null = null;
  private lobbyWeaponDef: WeaponDef | null = null;
  private lobbyStreet = new LobbyStreet(this.lobbyGroup);
  private lobbyCity: CityId = 'cairo';
  /** The lobby's portrait light. It hangs in the lobby's group, so a run never pays for it. */
  private lobbyKey = new THREE.SpotLight(0xffe2bd, 22, 9, 0.24, 0.9, 1.4);
  private lobbySpinOffset = 0;

  private combatGroup = new THREE.Group();
  private roadSegments: THREE.Group[] = [];
  private skyBackdrop: THREE.Mesh | null = null;
  /** The city light this run is fought under, or null in the lobby and on the endless road. */
  private cityLook: CityLook | null = null;
  private torch: THREE.SpotLight | null = null;
  private weather: CityWeather | null = null;
  private dayEnvMap: THREE.Texture;
  /** The reflections of the last city played, kept so a retry does not build them again. */
  private cityEnv: { id: CityId; target: THREE.WebGLRenderTarget } | null = null;
  private heroRig: HumanoidRig | null = null;
  private squadRigs: HumanoidRig[] = [];
  /** Hero rigs the squad deploys, in the order they are handed out. */
  private squadHeroDefs: HeroDef[] = [];
  private squadHeroCursor = 0;
  /** Which hero a pooled squad rig was built for, so reuse keeps the right silhouette. */
  private squadRigHero = new WeakMap<HumanoidRig, string>();
  private squadPool: HumanoidRig[] = [];
  private zombiePool: Map<ZombieArchetype, ZombieRig[]> = new Map();

  private bulletGeo = new THREE.BoxGeometry(0.045, 0.045, 1.7);
  private bulletMatNormal = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  private bulletMatCrit = new THREE.MeshBasicMaterial({ color: 0xffa066, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  private bulletMatExplosive = new THREE.MeshBasicMaterial({ color: 0xff6b8a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  private particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  private shockwaveGeo = new THREE.RingGeometry(0.4, 0.9, 24);

  private zombies: ZombieEntity[] = [];
  private bullets: BulletEntity[] = [];
  private gates: GateEntity[] = [];
  private nextGatePairId = 1;
  private barrels: BarrelEntity[] = [];
  private crates: CrateEntity[] = [];
  private particles: ParticleEntity[] = [];
  private hazards: HazardEntity[] = [];
  private acidPools: AcidPoolEntity[] = [];
  private grenadesInFlight: GrenadeEntity[] = [];

  private currentStage: StageDef | null = null;
  private currentChapter: ChapterTheme = getChapterById(1);
  private currentHero!: HeroDef;
  private currentWeapon!: WeaponDef;
  private currentHeroLevel = 1;
  private currentWeaponLevel = 1;
  private attachmentLevels: AttachmentLevels = {};
  private runMode: 'campaign' | 'endless' = 'campaign';
  /**
   * The language the gate panels are drawn in. The panels are canvas textures, so they do not follow
   * React's `isAr` - they have to be told, and told again when it changes, or a player who switches
   * to Arabic mid-run keeps English boards until the next run.
   */
  private language: 'ar' | 'en' = 'en';
  private hardcore = false;
  private alreadyCleared = false;
  private activePerks = new Set<PerkId>();
  /** Drops the player has taken this run; the perk ladder counts from here, not from kills. */
  private perkOffersTaken = 0;
  /** A drop is owed and the HUD is showing the chip. One at a time, however many kills go by. */
  private perkOfferPending = false;
  /**
   * The cards already dealt for this drop. Held so opening the chip twice shows the same three: a
   * hand that re-rolls on every open is a reroll machine, and the choice stops being a choice.
   */
  private perkOfferHand: PerkDef[] | null = null;
  private perkCritBonus = 0;
  private perkDroneCooldown = 0;
  private bossKilledThisRun = false;

  private playerX = 0;
  private targetPlayerX = 0;
  private playerVelX = 0;
  private hp = 120;
  private maxHp = 120;
  private normalMaxHp = 120;
  private damageGraceTimer = 0;
  private weaponJammedSec = 0;
  private kills = 0;
  private enemiesSpawned = 0;
  private combo = 0;
  private comboTimer = 0;
  private maxCombo = 0;
  private bestSquad = 1;
  private runTime = 0;
  /** Run time of the player's last input, so Endless can tell an idle player from a busy one. */
  private lastInputAt = 0;
  /**
   * True while the Endless clock is stopped for a player who has gone quiet.
   *
   * One field rather than a fresh `isIdle()` call at each site: the bug this replaces was one system
   * freezing and the rest not, and two places deciding "are we idle" is how they drift apart again.
   */
  private idleNow = false;
  /** Run time at the start of the current frame, so boss windows never re-fire on a frozen clock. */
  private prevRunTime = 0;
  private wave = 1;
  private nextSpawnTimer = 0.6;
  private nextEventTimer = 1.6;
  private nextChargerAmbushTimer = CAIRO_CHARGER_INITIAL_DELAY_SEC;
  private firstGateSpawned = false;
  /** The teammate who has just joined, and until when their card is shown. */
  private recruit: { heroId: string; until: number } | null = null;
  /** Share of each hit the player actually takes on this stage. */
  /** The stage was lost so often in a row that damage is down as far as it goes. */
  private fullRetryHelp = false;
  private damageEase = 1;
  private runEvents = this.createRunEvents();
  private eventPlan: PlannedEvent[] = [];
  private lastEventId: RunEventId | undefined;
  /** The event the last run opened with, so the next one opens with another. */
  private lastOpener: RunEventId | undefined;
  private nextEndlessEventAt = ENDLESS_EVENT_EVERY_SEC;
  private bossSpawned = false;
  private bossEntity: ZombieEntity | null = null;
  private bossBannerText: string | null = null;
  /** Seconds the boss's name on the health bar keeps its arrival highlight. Adds no height. */
  private bossArrivalSec = 0;
  private bossBannerSec = 0;
  private runEnded = false;

  private fireRateMult = 1.0;
  private damageMult = 1.0;
  private explosiveAmmo = false;
  private overdriveSec = 0;
  private ultimateCharge = 0;
  private ultimateActiveSec = 0;
  private grenades = 1;
  /** Gold earned by kills during the run, paid out with the summary. */
  /** The mutator in force for the current endless wave. */
  private mutator: MutatorDef = mutatorForWave(1);
  private runTwist: MutatorDef | null = null;
  /** The city whose street the run is fought on. */
  private streetCity: CityId | undefined;
  /** Seconds until the squad can intercept another breach. */
  private squadGuardSec = 0;
  /** Sara's heal pulse timer. */
  private squadHealPulseSec = 0;
  /** Perks folded from the heroes currently deployed as squadmates. */
  private squadPerks: SquadPerks = aggregateSquadPerks([]);
  /** Lateral dodge dash: dash window, i-frames and cooldown. */
  private dodge = createDodgeState();
  /** Remaining seconds of the cryo pickup: enemies move and animate slower. */
  private cryoRoundsSec = 0;
  /** Remaining seconds of the sentry-drone pickup: the perk drone flies and fires for that long. */
  private sentrySec = 0;
  /** Kinds already announced this run, so a spotlight intro plays once. */
  private spotlightsShown = new Set<string>();
  /** Kinds already faced this run, so the field guide is told once per run, not per spawn. */
  private seenKinds = new Set<string>();
  /** The current intro line, and how long it has left on the HUD. */
  private spotlightHint: { en: string; ar: string } | null = null;
  private spotlightHintSec = 0;
  private killGoldEarned = 0;
  /** Escape damage paid on this stage, so the per-stage cap is enforced across leaks. In endless
   *  there is no stage end, so this resets on each wave instead of once per run. */
  private leakDamageThisStage = 0;
  /** True once an endless run has used its one non-lethal escape. Campaign never sets it. */
  private escapeProtectionUsed = false;
  /** Kill gold waiting to be shown, coalesced so kills never spam the screen. */
  private pendingKillGold = 0;
  private lastKillGoldToastAt = -99;
  private fireCooldown = 0;
  /**
   * The rate the gun is actually delivering, measured from the shots themselves.
   *
   * `rof` above is what the buffs ask for, and it is not what the engine can give: the fire loop
   * takes at most one shot per frame and resets its cooldown without carrying the remainder, so a
   * 42.9/s request on a 60fps frame delivers about 30/s. A gate charged from the requested rate
   * then charges slower than the model says (review measured 3.08s for a -15 gate). This is an
   * exponential moving average of the interval between shots, which is what the gun actually does;
   * it is reset on a reload so a magazine gap does not inflate the charge that follows it.
   */
  private shotIntervalSec = 0;
  private shotClockSec = 0;
  private lastShotAtSec = -1;
  private ammoConfig: AmmoConfig = ammoConfigFor('ar_m4');
  private ammo: AmmoState = createAmmoState(ammoConfigFor('ar_m4'));
  private droneFireCooldown = 0;
  private airstrikeStrikesLeft = 0;
  private airstrikeTimer = 0;
  private thermobaricChargesLeft = 0;
  private thermobaricTimer = 0;
  private muzzleFlashTimer = 0;
  private shakeIntensity = 0;
  /**
   * The post-processing chain, or null when the tier cannot afford it (and on the low tier it is null
   * by design - see postFxFor). Rebuilt on a tier change and on resize.
   */
  /** Frame-time evidence that the post chain is too expensive on this device. */
  private postFxGuard: PostFxGuard = INITIAL_POST_FX_GUARD;
  /** What the player asked for. The guard may drop the pass; it may not overrule this. */
  private postFxWanted = getPostFxChoice() !== false;
  /** True only when the player asked for the pass on a tier that does not build one by itself. */
  private postFxForced = getPostFxChoice() === true;
  private unsubscribePostFx: (() => void) | null = null;
  /** Runtime overrides for a sweep, kept across a resize so a rebuild does not silently undo one. */
  private bloomRadiusOverride: number | null = null;
  private bloomStrengthOverride: number | null = null;
  private postFx: {
    composer: EffectComposer;
    bloom: UnrealBloomPass;
    vignette: ShaderPass;
    width: number;
    height: number;
    /** False renders the plain frame through the renderer, the same path the guard drops to. */
    enabled: boolean;
  } | null = null;
  private slowMoTimer = 0;
  private vfxHitStop = new HitStopController();
  private vfxShake = new CameraShakeController({ decayPerSec: 3.0, maxOffset: 0.34, maxRoll: 0.028 });
  private particlePool = new ParticleBurstPool(96);
  private decalPool = new GroundDecalPool(24);
  private blasts = new BlastEffects();
  private fpsSampler = new FpsSampler(180);
  private fpsReportTimer = 0;
  private lastDamageSource = 'BREACH';

  /**
   * Every pointer currently down on the canvas, and which one of them is steering.
   *
   * One boolean was wrong. A second finger arriving and then leaving disarmed a drag that was still
   * being held, and since the Endless idle gate now reads `dragging`, that froze the whole run under a
   * player who was still touching the screen. Any pointer down means the player is playing; only the
   * pointer that started the drag steers, so a second finger cannot yank the aim.
   */
  private readonly pointersDown = new Map<number, number>();
  /**
   * Pointers that were down when a blur or a hidden tab cleared the set.
   *
   * Only these may re-register from movement. Without the restriction, a finger that started on a HUD
   * button and slid would be adopted as a drag and steer the player.
   */
  private readonly droppedPointers = new Set<number>();
  private dragPointerId: number | null = null;
  /** Set while the input listeners are bound; a new run starts from a clean pointer state. */
  private forgetPointers: (() => void) | null = null;
  private lastPointerX = 0;

  /** True while any pointer is down. Derived, so it cannot disagree with the set. */
  private get dragging(): boolean {
    return this.pointersDown.size > 0;
  }
  private keysPressed = new Set<string>();

  private onHudUpdate: (hud: CombatHudSnapshot) => void;
  private onFloatingText: (evt: FloatingTextEvent) => void;
  private onRunEnd: (result: RunResult) => void;
  private onInfectedDiscovered?: (kind: string) => void;
  private hudEmitTimer = 0;
  private nextEntityId = 1;

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (hud: CombatHudSnapshot) => void;
      onFloatingText: (evt: FloatingTextEvent) => void;
      onRunEnd: (result: RunResult) => void;
      /** First time a kind is faced this run, so the field guide can light its entry. */
      onInfectedDiscovered?: (kind: string) => void;
    }
  ) {
    this.container = container;
    // The balance harness resolves the live engine through this, not through a closure captured
    // at run start: a React remount would leave a closure pointing at a disposed instance.
    if (typeof window !== 'undefined') {
      (window as unknown as { __lsEngine?: unknown }).__lsEngine = this;
    }
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onFloatingText = callbacks.onFloatingText;
    this.onRunEnd = callbacks.onRunEnd;
    this.onInfectedDiscovered = callbacks.onInfectedDiscovered;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x11151d);
    this.scene.fog = new THREE.FogExp2(0x11151d, 0.015);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(COMBAT_CAMERA.fov, w / h, 0.2, 135);

    const initialGraphics = getGraphicsProfile();
    this.renderer = new THREE.WebGLRenderer({
      antialias: initialGraphics.antialias,
      powerPreference: 'high-performance',
      alpha: false,
    });
    // The graphics tier decides how much GPU this device is asked for; the render loop still trims
    // pixel ratio below the ceiling when frames run long.
    this.graphics = getGraphicsProfile();
    this.postFxWanted = getPostFxChoice() !== false;
    this.postFxForced = getPostFxChoice() === true;
    this.unsubscribePostFx = onPostFxPreferenceChange((on) => this.setPostFxEnabled(on));
    this.pixelRatioCeiling = this.graphics.dprCap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelRatioCeiling));
    this.renderer.setSize(w, h);
    this.syncPostFx();
    this.renderer.shadowMap.enabled = this.graphics.shadows;
    this.renderer.shadowMap.type =
      shadowFilterFor(this.graphics.shadows) === 'soft' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = TONE.exposure;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Procedural IBL reflections for metallic armor, visors, vehicles & wet road
    this.dayEnvMap = createProceduralEnvMap(this.renderer);
    this.scene.environment = this.dayEnvMap;

    this.ambientLight = new THREE.AmbientLight(AMBIENT_LIGHT.color, AMBIENT_LIGHT.intensity);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(HEMI_LIGHT.sky, HEMI_LIGHT.ground, HEMI_LIGHT.intensity);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(KEY_LIGHT.color, KEY_LIGHT.intensity);
    this.sunLight.position.set(...KEY_LIGHT.position);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.graphics.shadowMapSize, this.graphics.shadowMapSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 65;
    // Aimed at the fight, not at the origin: half a frustum centred on 0 was spent behind the hero
    // and the far edge clipped the squad and the zombies walking in.
    this.sunLight.target.position.set(0, 0, SHADOW_FOCUS_Z);
    this.scene.add(this.sunLight.target);
    const d = SHADOW_FRUSTUM_HALF;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(FILL_LIGHT.color, FILL_LIGHT.intensity);
    this.fillLight.position.set(...FILL_LIGHT.position);
    this.scene.add(this.fillLight);

    // Behind the hero, and the only light there: with the key from the front-right and the fill from
    // the front-left, both sides of him are lit and neither edge is, so against a dark road he has no
    // line where he ends. At 29x104 CSS px in combat the silhouette is most of what the player sees.
    this.rimLight = new THREE.DirectionalLight(RIM_LIGHT.color, RIM_LIGHT.intensity);
    this.rimLight.position.set(...RIM_LIGHT.position);
    this.scene.add(this.rimLight);

    this.scene.add(this.lobbyGroup);
    this.scene.add(this.combatGroup);

    this.setupLobbyEnvironment();
    this.bindInputs();


    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  /**
   * The rim is the one light that has to differ between the two cameras: the lobby frames the hero
   * from two or three metres, combat draws him 29x104 CSS px. One intensity cannot serve both, and a
   * rim that is right in one place is invisible or blown out in the other.
   */
  private applyRimForMode(mode: 'lobby' | 'combat'): void {
    applyRimTo(this.rimLight, mode);
  }

  /** Puts the light rig, the sky colour and the reflections into a city, or back to the default day. */
  private applyCity(cityId: CityId | null): void {
    const look = cityLookFor(cityId);
    this.cityLook = look;
    applyCityLook(
      {
        ambient: this.ambientLight,
        hemi: this.hemiLight,
        sun: this.sunLight,
        fill: this.fillLight,
        rim: this.rimLight,
        scene: this.scene,
        renderer: this.renderer,
      },
      look,
      KEY_LIGHT
    );
    if (!look || !cityId) {
      this.scene.environment = this.dayEnvMap;
      return;
    }
    let env = this.cityEnv;
    if (!env || env.id !== cityId) {
      env?.target.dispose();
      env = { id: cityId, target: createCityEnvMap(this.renderer, cityId) };
      this.cityEnv = env;
    }
    this.scene.environment = env.target.texture;
    this.scene.background = new THREE.Color(look.skyHex);
    this.scene.fog = new THREE.FogExp2(look.fogHex, look.fogDensity * this.graphics.fogScale);
  }

  /**
   * The torch at the hero's shoulder. It hangs off the lane rather than the weapon: on the weapon it
   * swings with every step of the run cycle, and the one lit part of the road shakes with it.
   */
  private addTorch(torch: TorchSpec): void {
    const light = new THREE.SpotLight(
      torch.color, torch.intensity, torch.distance, torch.angle, torch.penumbra, torch.decay
    );
    this.torch = light;
    this.combatGroup.add(light, light.target);
    this.aimTorch();
  }

  private aimTorch(): void {
    if (!this.torch) return;
    this.torch.position.set(this.playerX + 0.4, 3.2, PLAYER_Z + 0.4);
    this.torch.target.position.set(this.playerX, 0, PLAYER_Z - 13);
  }

  private setupLobbyEnvironment(): void {
    // Low and narrow, so it lands on the hero and passes over the road in front of them.
    this.lobbyKey.position.set(-2.2, 2.3, 4.6);
    this.lobbyKey.target.position.set(0, 1.25, 0);
    this.lobbyGroup.add(this.lobbyKey, this.lobbyKey.target);
  }

  /** The stage picked in the lobby: its city becomes the lobby's street. */
  public setLobbyStage(stage: number): void {
    const city = findCityForCampaignStage(stage)?.id;
    if (!city || city === this.lobbyCity) return;
    this.lobbyCity = city;
    if (this.mode === 'lobby') this.enterLobby();
  }

  /** Re-draws the pedestal hero. Called when the selected hero's model finishes loading. */
  public refreshLobbyHero(): void {
    if (!this.destroyed && this.mode === 'lobby' && this.lobbyHeroDef && this.lobbyWeaponDef) {
      this.showLobbyHero(this.lobbyHeroDef, this.lobbyWeaponDef, true);
    }
  }

  /** Re-applies the current graphics tier to a live renderer, so the lobby selector takes effect
   *  without a reload: pixel ratio, shadows, shadow map size, fog and particle budget. */
  public applyGraphicsTier(): void {
    this.graphics = getGraphicsProfile();
    this.pixelRatioCeiling = this.graphics.dprCap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelRatioCeiling));
    this.renderer.shadowMap.enabled = this.graphics.shadows;
    this.renderer.shadowMap.type =
      shadowFilterFor(this.graphics.shadows) === 'soft' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.needsUpdate = true;
    this.sunLight.shadow.mapSize.set(this.graphics.shadowMapSize, this.graphics.shadowMapSize);
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    if (this.scene.fog instanceof THREE.FogExp2 && this.currentChapter) {
      this.scene.fog.density = (this.cityLook ?? this.currentChapter).fogDensity * this.graphics.fogScale;
    }
    this.renderer.compile(this.scene, this.camera);
    this.syncPostFx();
  }

  /**
   * Build, resize or drop the post chain to match the current tier and the current canvas size.
   *
   * A tier that cannot afford the pass gets no composer at all, so it renders exactly the frame it
   * rendered before this existed - not a cheaper grade of the new one.
   */
  /**
   * Turn the post pass on or off inside a running session, without rebuilding anything.
   *
   * Off is not a cheaper grade of the effect: it renders the frame through the renderer exactly as it
   * rendered before the chain existed, which is the same path a tier that cannot afford the pass takes.
   * That makes it the only honest way to compare: the same frame, the same run, the same lighting, with
   * the pass on and then off. The guard drops through this flag, and a player who turns it back on sets
   * it true again - a setting that silently re-drops is a setting nobody can trust.
   */
  /**
   * The bloom's two shape controls, adjustable inside a running session.
   *
   * Radius is the one that decides whether a bloom touches the lights or the whole frame, and it is the
   * one this pass spent an evening never changing: threshold selects what is allowed to glow, strength
   * decides how hard, and radius decides how far the glow reaches. A sweep of radius on one frozen frame
   * answers in five captures what tuning the other two could not answer at all.
   */
  setBloomRadius(radius: number): void {
    this.bloomRadiusOverride = radius;
    if (this.postFx) this.postFx.bloom.radius = radius;
  }

  setBloomStrength(strength: number): void {
    this.bloomStrengthOverride = strength;
    if (this.postFx) this.postFx.bloom.strength = strength;
  }

  setPostFxEnabled(on: boolean): void {
    this.postFxWanted = on;
    // An explicit yes is what gives a low-tier device a chain at all; an explicit no never builds one.
    this.postFxForced = on;
    // Turning it back on is a fresh start, not a loop: a drop the guard made is forgiven, or the pass
    // would fall off again on the same history the moment the player asked for it.
    if (on) this.postFxGuard = { bad: 0, dropped: false };
    this.syncPostFxAfterChoice();
  }

  /**
   * The one place a frame is drawn.
   *
   * Two paths used to call the renderer directly - the lobby and the paused frame - and both bypassed
   * the composer entirely. That is why the pass measured as nothing: the verifier pauses the engine to
   * freeze a frame, and a paused frame went straight to the renderer, so no pass ever ran and every
   * pass in the chain still reported renderToScreen: false.
   */
  private renderScene(): void {
    if (this.postFx && this.postFx.enabled) this.postFx.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private applyPostFxState(): void {
    if (this.postFx) this.postFx.enabled = this.postFxWanted && !this.postFxGuard.dropped;
  }

  /** Turning the switch on a tier that has no chain has to build one; turning it off does not. */
  private syncPostFxAfterChoice(): void {
    const wanted = this.postFxWanted && !this.postFxGuard.dropped;
    if (wanted && !this.postFx) this.syncPostFx();
    else this.applyPostFxState();
  }

  /**
   * Forget the frame history that a load, a tab switch or a window focus left behind.
   *
   * The average is an exponential moving average with no memory of why a frame was long, so one stalled
   * frame - a stage load, a tab coming back - sits in it for seconds and reads as a device that cannot
   * afford the pass. Resetting the average and the bad-sample count on those events is what stops a load
   * stall from being mistaken for a slow phone. The drop itself is kept: a real trend stays dropped.
   */
  private resetFrameHistory(): void {
    this.averageFrameMs = 16.7;
    this.postFxGuard = { bad: 0, dropped: this.postFxGuard.dropped };
  }

  /**
   * The other arm of the visor comparison, for a capture: 0.45 is what ships until the owner has seen
   * both, and 2.5 is the alternative. Nothing in play calls this.
   */
  setVisorGlow(intensity: number): void {
    setVisorGlowValue(intensity);
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      const list = Array.isArray(material) ? material : material ? [material] : [];
      for (const m of list) {
        if ((m as THREE.MeshStandardMaterial).userData?.visorGlow) {
          (m as THREE.MeshStandardMaterial).emissiveIntensity = intensity;
        }
      }
    });
  }

  private syncPostFx(): void {
    // A dropped pass keeps its chain built and simply does not draw through it: disposing here would
    // make the player's own switch unable to bring it back without a full rebuild.
    const settings = postFxFor(this.graphics.tier, this.postFxForced);
    const width = this.renderer.domElement.width;
    const height = this.renderer.domElement.height;
    if (!settings.enabled) {
      this.postFx?.composer.dispose();
      this.postFx = null;
      return;
    }
    if (this.postFx && this.postFx.width === width && this.postFx.height === height) {
      this.postFx.bloom.strength = this.bloomStrengthOverride ?? settings.bloomStrength;
      this.postFx.bloom.radius = this.bloomRadiusOverride ?? settings.bloomRadius;
      this.postFx.bloom.threshold = settings.bloomThreshold;
      (this.postFx.vignette.uniforms.strength as { value: number }).value = settings.vignette;
      (this.postFx.vignette.uniforms.inner as { value: number }).value = settings.vignetteInner;
      return;
    }
    this.postFx?.composer.dispose();
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.bloomStrengthOverride ?? settings.bloomStrength,
      this.bloomRadiusOverride ?? settings.bloomRadius,
      settings.bloomThreshold
    );
    composer.addPass(bloom);
    const vignette = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        strength: { value: settings.vignette },
        inner: { value: settings.vignetteInner },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: VIGNETTE_FRAGMENT,
    });
    composer.addPass(vignette);
    // Tone mapping and colour space are applied by this pass when a composer is in the chain; without
    // it the frame comes out flat and the whole comparison would be against a different tone curve.
    composer.addPass(new OutputPass());
    composer.setSize(width, height);
    this.postFx = { composer, bloom, vignette, width, height, enabled: this.postFx?.enabled ?? true };
  }

  /**
   * The lobby itself - mode, backdrop, lights, camera - with nothing on the pedestal.
   *
   * Mount calls this instead of showLobbyHero. Naming a hero there is what put a character on the
   * pedestal before the player's profile had arrived, and swapped the real one in behind it.
   */
  /**
   * Switch the language of the canvas-drawn panels, and repaint the boards already on the road.
   * Without the repaint a player who changes language mid-run keeps the old boards until the next
   * run, which is the same "the value changed and nothing used it" shape as everything else today.
   */
  public setLanguage(lang: 'ar' | 'en'): void {
    if (lang !== 'ar' && lang !== 'en') return;
    if (this.language === lang) return;
    this.language = lang;
    for (const gate of this.gates) {
      if (!gate.triggered) this.redrawGateCanvas(gate);
    }
  }

  public enterLobby(): void {
    this.mode = 'lobby';
    this.applyRimForMode('lobby');
    this.paused = false;
    this.lobbyGroup.visible = true;
    sound.setMusicMode('lobby');
    this.combatGroup.visible = false;
    this.clearCombatWorld();

    this.applyCity(this.lobbyCity);
    this.lobbyStreet.show(this.lobbyCity);
    this.lobbyKey.intensity = this.cityLook?.dark ? 22 : 8;

    // Frame full body (boots on pedestal -> top of helmet) cleanly in the UPPER 55% with clear headroom below title
    this.camera.position.set(0, LOBBY_CAMERA.height, LOBBY_CAMERA.distance);
    this.camera.lookAt(0, LOBBY_CAMERA.lookAtY, 0);
  }

  /**
   * The attachment tiers the player owns. They change what the weapon looks like, so a change has to
   * rebuild the lobby showcase - an upgrade bought in the Armory should be visible before a run.
   */
  public setAttachments(levels: AttachmentLevels): void {
    const before = JSON.stringify(this.attachmentLevels);
    this.attachmentLevels = levels || {};
    if (before !== JSON.stringify(this.attachmentLevels) && this.lobbyHeroDef && this.lobbyWeaponDef) {
      this.showLobbyHero(this.lobbyHeroDef, this.lobbyWeaponDef, true);
    }
  }

  /**
   * Releases the lobby rig that a rebuild is replacing.
   *
   * The swap used to detach the old rig from the group and drop the reference, which is enough to
   * stop drawing it and not enough to free it: twenty forced rebuilds left +210 geometries and +20
   * textures behind. This closes both halves - the rig's own geometry and materials, and the bone
   * texture each skinned mesh allocates on its first draw.
   */
  private disposeLobbyRig(root: THREE.Object3D): void {
    const protectedGeometries = new Set<THREE.BufferGeometry>();
    const protectedMaterials = new Set<THREE.Material>();
    modelStore.collectProtectedHeroAssets(protectedGeometries, protectedMaterials);
    disposeHumanoidRig(root, protectedGeometries, protectedMaterials);
  }

  public showLobbyHero(hero: HeroDef, weapon: WeaponDef, forceRebuild = false): void {
    const heroLoaded = Boolean(modelStore.heroes[hero.id]);
    const sameShowcase =
      !forceRebuild &&
      this.lobbyHeroDef?.id === hero.id &&
      this.lobbyWeaponDef?.id === weapon.id &&
      this.lobbyHeroRig !== null &&
      this.lobbyHeroRig.root.visible === heroLoaded;

    const heroChanged = this.lobbyHeroDef?.id !== hero.id;
    this.lobbyHeroDef = hero;
    this.lobbyWeaponDef = weapon;
    if (heroChanged) {
      this.lobbySpinOffset = 0;
    }

    this.enterLobby();

    if (sameShowcase) {
      return;
    }

    if (this.lobbyHeroRig) {
      this.lobbyGroup.remove(this.lobbyHeroRig.root);
      this.disposeLobbyRig(this.lobbyHeroRig.root);
    }
    this.lobbyHeroRig = createHeroRig(hero, weapon, false, false, this.attachmentLevels);
    this.lobbyHeroRig.root.rotation.y = Math.PI + this.lobbySpinOffset + 0.18;
    // Nothing is shown for a hero until its own model is ready. No stand-in, no silhouette: a
    // placeholder that snaps into the real model is the pop the lobby report was about.
    if (!heroLoaded) {
      this.lobbyHeroRig.root.visible = false;
    }
    this.lobbyGroup.add(this.lobbyHeroRig.root);

    // If this hero's unique 3D GLB is still downloading, hot-swap it onto the pedestal the instant it arrives!
    if (!heroLoaded) {
      modelStore.ensureHeroLoaded(hero.id).then(() => {
        if (
          !this.destroyed &&
          this.mode === 'lobby' &&
          this.lobbyHeroDef?.id === hero.id &&
          this.lobbyWeaponDef
        ) {
          this.showLobbyHero(this.lobbyHeroDef, this.lobbyWeaponDef, true);
        }
      });
    }
  }

  public startRun(params: {
    stage: StageDef;
    mode: 'campaign' | 'endless';
    hardcore: boolean;
    hero: HeroDef;
    heroLevel: number;
    weapon: WeaponDef;
    weaponLevel: number;
    attachmentLevels?: AttachmentLevels;
    alreadyCleared?: boolean;
    /** How many times in a row this stage has been lost. */
    lossesInARow?: number;
    /** Unlocked heroes, excluding the one the player is controlling. */
    squadHeroes?: HeroDef[];
    /** The language the canvas-drawn panels should use. */
    lang?: 'ar' | 'en';
    /** Endless has no city of its own, so it borrows a street. Campaign ignores this. */
    place?: CityId;
    /** A twist that holds for the whole Endless run, in place of the one that changes with the waves. */
    twist?: MutatorId;
  }): void {
    sound.unlock();
    this.clearCombatWorld();
    // A stage load is the longest frame the game ever produces, and it must not be read as a slow phone.
    this.resetFrameHistory();
    this.mode = 'combat';
    this.applyRimForMode('combat');
    this.language = params.lang ?? this.language;
    this.paused = false;
    this.runEnded = false;
    this.forgetPointers?.();
    this.lobbyGroup.visible = false;
    this.lobbyStreet.clear();
    this.combatGroup.visible = true;

    this.currentStage = params.stage;
    this.runMode = params.mode;
    this.hardcore = params.hardcore;
    this.alreadyCleared = Boolean(params.alreadyCleared);
    this.damageEase = params.mode === 'campaign' && !params.hardcore
      ? stageEase(params.stage.stage).damage * retryDamageMult(params.lossesInARow ?? 0)
      : 1;
    this.fullRetryHelp = params.mode === 'campaign' && !params.hardcore && (params.lossesInARow ?? 0) >= FULL_RETRY_HELP_LOSSES;
    this.activePerks.clear();
    this.perkOffersTaken = 0;
    this.perkOfferPending = false;
    this.perkOfferHand = null;
    this.perkCritBonus = 0;
    this.perkDroneCooldown = 0;
    this.bossKilledThisRun = false;
    this.enemiesSpawned = 0;
    sound.setMusicMode('combat');
    this.currentHero = params.hero;
    this.currentHeroLevel = params.heroLevel;
    this.currentWeapon = params.weapon;
    this.currentWeaponLevel = params.weaponLevel;
    this.attachmentLevels = params.attachmentLevels || {};
    this.squadHeroDefs = params.squadHeroes && params.squadHeroes.length > 0 ? params.squadHeroes : [params.hero];
    this.squadHeroCursor = 0;
    this.runTwist = params.mode === 'endless' && params.twist ? MUTATORS[params.twist] : null;
    this.mutator = this.runTwist ?? mutatorForWave(1);
    this.squadGuardSec = 0;
    this.squadHealPulseSec = 0;
    this.squadPerks = aggregateSquadPerks([]);
    this.currentChapter = getChapterById(params.stage.actId);
    const activeCity =
      params.mode === 'campaign' ? findCityForCampaignStage(params.stage.stage) : null;

    this.scene.background = new THREE.Color(
      daylightSkyHex(activeCity ? activeCity.skyHex : this.currentChapter.skyHex)
    );
    this.scene.fog = new THREE.FogExp2(
      activeCity ? activeCity.fogHex : this.currentChapter.fogHex,
      this.currentChapter.fogDensity * this.graphics.fogScale
    );
    this.ambientLight.color.setHex(this.currentChapter.ambientHex);
    this.ambientLight.intensity = this.currentChapter.ambientIntensity;
    this.sunLight.color.setHex(this.currentChapter.sunHex);
    this.sunLight.intensity = this.currentChapter.sunIntensity;

    if (this.currentChapter.id === 1) {
      this.hemiLight.color.setHex(0xffe7cc);
      this.hemiLight.groundColor.setHex(0x4b3f3c);
      this.hemiLight.intensity = 1.05;
    } else if (this.currentChapter.id === 2) {
      this.hemiLight.color.setHex(0x93c5fd);
      this.hemiLight.groundColor.setHex(0x1f2937);
      this.hemiLight.intensity = 0.92;
    } else {
      this.hemiLight.color.setHex(0x94a3b8);
      this.hemiLight.groundColor.setHex(0x1f1922);
      this.hemiLight.intensity = 0.78;
    }
    this.streetCity = activeCity?.id ?? params.place;
    this.applyCity(this.streetCity ?? null);

    // Hardcore mode = 50% HP for extreme stakes & 2x rewards!
    this.normalMaxHp = getEffectiveHeroHp(params.hero, params.heroLevel);
    this.maxHp = params.hardcore ? Math.round(this.normalMaxHp * 0.5) : this.normalMaxHp;
    this.hp = this.maxHp;
    this.damageGraceTimer = 0;
    this.weaponJammedSec = 0;
    this.playerX = 0;
    this.targetPlayerX = 0;
    this.playerVelX = 0;
    this.kills = 0;
    this.leakDamageThisStage = 0;
    this.escapeProtectionUsed = false;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.bestSquad = 1;
    this.runTime = 0;
    this.prevRunTime = 0;
    this.lastInputAt = 0;
    this.wave = 1;
    this.firstGateSpawned = false;
    this.eventPlan = params.mode === 'campaign'
      ? planRunEvents(params.stage.stage, params.stage.durationSec, Math.random, this.lastOpener)
      : [];
    this.lastOpener = this.eventPlan[0]?.id ?? this.lastOpener;
    this.lastEventId = undefined;
    this.recruit = null;
    // Their pictures are on the recruit gates, so they are fetched before the first gate is.
    for (const hero of params.squadHeroes ?? []) heroCardImage(hero.id);
    this.nextEndlessEventAt = ENDLESS_EVENT_EVERY_SEC;
    this.bossSpawned = false;
    this.bossEntity = null;
    this.bossBannerText = null;
    this.bossArrivalSec = 0;
    this.bossBannerSec = 0;
    this.fireRateMult = 1.0;
    this.damageMult = 1.0;
    this.explosiveAmmo = false;
    this.overdriveSec = 0;
    // Tighter skill economy: start with 0% Ultimate and 1 Grenade!
    this.ultimateCharge = 0;
    this.ultimateActiveSec = 0;
    this.grenades = 1;
    this.dodge = createDodgeState();
    this.cryoRoundsSec = 0;
    this.sentrySec = 0;
    this.spotlightsShown.clear();
    this.seenKinds.clear();
    this.spotlightHint = null;
    this.spotlightHintSec = 0;
    this.killGoldEarned = 0;
    this.pendingKillGold = 0;
    this.lastKillGoldToastAt = -99;
    this.fireCooldown = 0.18;
    this.ammoConfig = getAmmoConfigWithAttachments(params.weapon.id, this.attachmentLevels);
    this.ammo = createAmmoState(this.ammoConfig);
    // The road stays empty long enough to read the lane and pick a gate: 2.5s on stage 1, easing
    // to 1.5s by stage 5, and half a second less on hardcore.
    this.nextSpawnTimer = openingCalmSec(this.currentStage?.stage ?? 1, this.hardcore);
    this.nextEventTimer = 1.5;
    this.nextChargerAmbushTimer = activeCity
      ? activeCity.ambushInitialDelaySec
      : CAIRO_CHARGER_INITIAL_DELAY_SEC;
    this.airstrikeStrikesLeft = 0;
    this.thermobaricChargesLeft = 0;
    this.shakeIntensity = 0;
    this.slowMoTimer = 0;
    this.vfxHitStop.reset();
    this.vfxShake.reset();
    this.particlePool.clear();
    this.decalPool.clear();
    this.blasts.clear();
    this.fpsSampler.reset();
    this.fpsReportTimer = 0;
    this.lastDamageSource = 'BREACH';
    this.combatGroup.add(this.particlePool.group);
    this.combatGroup.add(this.decalPool.group);
    this.combatGroup.add(this.blasts.mesh);

    this.buildRoadSegments();
    if (this.cityLook?.torch) this.addTorch(this.cityLook.torch);
    if (this.cityLook?.weather) {
      this.weather = createCityWeather(this.cityLook.weather, this.graphics.tier === 'low' ? 0.5 : 1);
      this.combatGroup.add(this.weather.object);
    }
    this.heroRig = createHeroRig(
      params.hero,
      params.weapon,
      false,
      this.currentChapter.hasFlashlight,
      this.attachmentLevels
    );
    this.heroRig.root.position.set(0, 0, PLAYER_Z);
    // A painted contact shadow under a body exists to stand in for a real one. With real shadows on
    // the two stack into a black smear, so the painted one hides.
    if (this.heroRig.contactShadow) {
      this.heroRig.contactShadow.visible = contactShadowVisible(this.renderer.shadowMap.enabled);
    }
    this.combatGroup.add(this.heroRig.root);

    // Every rig carries its own muzzle light, and the renderer does not count a light that sits
    // under a hidden rig. Activating a squadmate therefore changed the scene's light count, and
    // every lit material in the scene had to recompile - a stall of about a second, on the frame
    // the player took a +SQUAD gate. Hoist the lights out of the rigs so the count never changes.
    this.hoistMuzzleLight(this.heroRig);

    // Pre-allocate all 4 Squadmate slots & common Zombie rigs ONCE at run start
    // and pre-compile WebGL shaders so +SQUAD gates have ZERO mid-combat stutter!
    const roster = this.squadHeroDefs.length > 0 ? this.squadHeroDefs : [params.hero];
    for (let s = 0; s < 4; s++) {
      const sqHero = roster[s % roster.length];
      const sq = createHeroRig(sqHero, params.weapon, true, false, this.attachmentLevels);
      this.squadRigHero.set(sq, sqHero.id);
      sq.root.position.set(0, 0, PLAYER_Z + 1.4);
      sq.root.visible = true;
      this.combatGroup.add(sq.root);
      this.hoistMuzzleLight(sq);
      this.squadPool.push(sq);
    }

    const prewarmTypes: Array<[ZombieArchetype, number]> = [
      ['walker', 6],
      ['runner', 4],
    ];
    for (const [zType, count] of prewarmTypes) {
      const bucket: ZombieRig[] = [];
      for (let k = 0; k < count; k++) {
        const zRig = createZombieRig(zType);
        zRig.root.position.set(0, 0, -28);
        zRig.root.visible = true;
        this.combatGroup.add(zRig.root);
        bucket.push(zRig);
      }
      this.zombiePool.set(zType, bucket);
    }

    placeCombatCamera(this.camera, PLAYER_Z);

    // Compile all skinned & PBR shaders up front before first combat frame
    this.renderer.compile(this.scene, this.camera);
    // Compiling sends no textures or meshes to the GPU; only drawing does. Without this, each squadmate
    // stopped the game on the frame they joined. The scissor keeps the draw to one pixel.
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(0, 0, 1, 1);
    try {
      this.renderer.render(this.scene, this.camera);
    } finally {
      this.renderer.setScissorTest(false);
    }

    // Hide pooled squadmates & zombies immediately so they pop in at 0ms cost
    for (const sq of this.squadPool) {
      sq.root.visible = false;
    }
    for (const bucket of this.zombiePool.values()) {
      for (const zRig of bucket) {
        resetZombieRig(zRig);
      }
    }

    this.emitHud();
    // Balance harness (opt-in, zero cost in play): a read-only snapshot the headless bot reads
    // when the page is loaded with __LS_BALANCE__ set. It exists so difficulty can be measured as
    // a distribution across stage runs instead of guessed at from a hand-played session.
    if (typeof window !== 'undefined' && (window as unknown as { __LS_BALANCE__?: boolean }).__LS_BALANCE__) {
      const snapshot = (engine: GameEngine) => ({
        hp: engine.hp,
        maxHp: engine.maxHp,
        kills: engine.kills,
        x: engine.playerX,
        runTime: engine.runTime,
        runEnded: engine.runEnded,
        destroyed: engine.destroyed,
        paused: engine.paused,
        // The weapon and the rate actually being fired, so a measured gate flip can be attributed to
        // the profile that produced it instead of assumed to be the default one.
        weapon: engine.currentWeapon.id,
        weaponPellets: engine.currentWeapon.pellets,
        weaponFireRate: engine.currentWeapon.fireRate,
        fireRateMult: engine.fireRateMult,
        squad: engine.squadRigs.length,
        gates: engine.gates.map((g) => ({ x: g.x, z: g.z, kind: g.kind, value: g.value })),
        zombies: engine.zombies.filter((z) => !z.dying).map((z) => ({
          x: z.rig.root.position.x,
          z: z.rig.root.position.z,
          type: z.type,
        })),
      });
      (window as unknown as { __lsState?: () => unknown }).__lsState = () => {
        const live = (window as unknown as { __lsEngine?: GameEngine }).__lsEngine;
        return live ? snapshot(live) : null;
      };
    }
  }

  /**
   * Move a rig's muzzle light up to the combat group, so hiding the rig does not change the
   * number of lights in the scene. A hidden rig's light is not counted by the renderer, so
   * activating a squadmate used to change the light count and force every lit material in the
   * scene to recompile - the stall the player felt on the frame a +SQUAD gate was collected.
   * fireFromRig() keeps the light's position in sync while it is lit.
   */
  private hoistMuzzleLight(rig: HumanoidRig): void {
    const light = rig.muzzleLight;
    light.removeFromParent();
    light.intensity = 0;
    light.position.set(0, 1.5, PLAYER_Z);
    this.combatGroup.add(light);
  }

  public selectPerk(id: PerkId): void {
    this.activePerks.add(id);
    this.perkOfferPending = false;
    this.perkOffersTaken += 1;
    this.perkOfferHand = null;
    sound.unlock();
    sound.playGateBuff(true);
    sound.haptic([18, 25, 22]);
    if (id === 'overclock') {
      this.fireRateMult *= 1.28;
      this.perkCritBonus += 0.12;
      this.emitFloating(new THREE.Vector3(this.playerX, 2.7, PLAYER_Z - 1), '⚙️ OVERCLOCK!', '#fbbf24', true);
    } else if (id === 'aegis') {
      this.maxHp = Math.round(this.maxHp * 1.25);
      const heal = Math.round(this.maxHp * 0.35);
      this.hp = Math.min(this.maxHp, this.hp + heal);
      this.emitFloating(new THREE.Vector3(this.playerX, 2.7, PLAYER_Z - 1), `🛡️ +${heal} HP`, '#a855f7', true);
    } else if (id === 'drone') {
      if (this.heroRig?.droneGroup) this.heroRig.droneGroup.visible = true;
      this.emitFloating(new THREE.Vector3(this.playerX, 2.7, PLAYER_Z - 1), '🤖 DRONE ONLINE', '#10b981', true);
    } else if (id === 'incendiary') {
      this.emitFloating(new THREE.Vector3(this.playerX, 2.7, PLAYER_Z - 1), '🔥 INCENDIARY!', '#f97316', true);
    } else if (id === 'ricochet') {
      this.emitFloating(new THREE.Vector3(this.playerX, 2.7, PLAYER_Z - 1), '⚡ RICOCHET!', '#38bdf8', true);
    } else if (id === 'vampiric') {
      this.emitFloating(new THREE.Vector3(this.playerX, 2.7, PLAYER_Z - 1), '❤️‍🔥 SIPHON!', '#ef4444', true);
    }
    this.paused = false;
    this.emitHud();
  }

  /**
   * Opens a drop: the cards for the player to choose from, or null when none is owed.
   *
   * Public and driven from the HUD chip rather than from the simulation loop on purpose. The old
   * wiring called it from mid-combat (the horde surge and the boss spawn), which froze the game on a
   * modal nobody asked for - which is why those two call sites were deleted. The player opens it
   * when they choose, so the pause is theirs.
   */
  public offerPerkChoices(): PerkDef[] | null {
    if (this.runEnded) return null;
    if (!this.perkOfferPending) return null;
    const choices = offerHand(this.perkOfferHand, PERKS, this.activePerks);
    if (choices.length === 0) {
      // Nothing left to deal: drop the flag and leave it down, so the chip cannot come back empty.
      this.perkOfferPending = false;
      this.perkOfferHand = null;
      this.emitHud();
      return null;
    }
    this.perkOfferHand = choices;
    this.paused = true;
    return choices;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  /** Manual reload. The player can reload early; the magazine is not the only way to make the hole. */
  public reloadWeapon(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded) return;
    this.lastInputAt = this.runTime;
    this.beginReload();
    this.emitHud();
  }

  public triggerUltimate(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded) return;
    this.lastInputAt = this.runTime;
    if (this.ultimateCharge < 100) return;

    sound.unlock();
    sound.playUltimate();
    sound.haptic(35);
    this.ultimateCharge = 0;
    this.weaponJammedSec = 0; // Ultimate clears weapon jam!
    // The cast's own shake, from its spec, rather than one number for all five.
    const castShake = ULTIMATE_VFX[this.currentHero.id]?.shake ?? 0.2;
    this.vfxShake.addTrauma(castShake);
    this.shakeIntensity = castShake;

    const id = this.currentHero.id;
    const spec = getHeroUltimateSpec(id);
    if (id === 'marcus') {
      this.ultimateActiveSec = spec.durationSec;
      this.airstrikeStrikesLeft = 6;
      this.airstrikeTimer = 0.05;
      this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), 'AIRSTRIKE!', ULTIMATE_VFX[id].labelColor, true);
    } else if (id === 'elena') {
      this.ultimateActiveSec = spec.durationSec;
      this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), 'BULLET TIME!', ULTIMATE_VFX[id].labelColor, true);
    } else if (id === 'tarek') {
      this.ultimateActiveSec = spec.durationSec;
      if (this.heroRig?.shieldMesh) this.heroRig.shieldMesh.visible = true;
      this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), 'OVERDRIVE SHIELD!', ULTIMATE_VFX[id].labelColor, true);
    } else if (id === 'sara') {
      this.ultimateActiveSec = spec.durationSec;
      const healAmt = Math.round(this.maxHp * 0.45);
      this.hp = Math.min(this.maxHp, this.hp + healAmt);
      this.addSquadmate();
      if (this.heroRig?.droneGroup) this.heroRig.droneGroup.visible = true;
      this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), `+${healAmt} HP & DRONE!`, ULTIMATE_VFX[id].labelColor, true);
    } else if (id === 'nour') {
      this.ultimateActiveSec = spec.durationSec;
      this.thermobaricChargesLeft = 3;
      this.thermobaricTimer = 0.05;
      this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), 'THERMOBARIC!', ULTIMATE_VFX[id].labelColor, true);
    }
    // The visual half of the cast: an element-coloured ring and a burst, clamped to the particle
    // room this frame actually has. The ring always plays - it is one mesh, not particles - so a
    // cast on a phone at low quality still reads as something happening.
    // The room is what the burst pool can still take, and what the graphics budget allows on top of
    // the meshes already alive. Both, because the pool has its own fixed capacity.
    const room = Math.min(
      this.particlePool.room(),
      Math.max(0, this.graphics.particleBudget - this.particles.length)
    );
    const plan = ultimateBurstPlan(id, room, this.graphics.tier as GraphicsTier);
    for (let i = 0; i < plan.bursts.length; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(1, plan.bursts.length);
      const radius = 1.15;
      this.particlePool.spawnBurst({
        x: this.playerX + Math.cos(angle) * radius,
        y: 0.7,
        z: PLAYER_Z + Math.sin(angle) * radius,
        kind: plan.bursts[i].kind,
        count: plan.bursts[i].count,
        speed: 5.4,
      });
    }
    this.spawnUltimateRing(plan);
    this.emitHud();
  }

  public throwGrenade(): void {
    if (this.mode !== 'combat' || this.paused || this.runEnded) return;
    this.lastInputAt = this.runTime;
    if (this.grenades <= 0) return;

    sound.unlock();
    this.grenades -= 1;

    let target = new THREE.Vector3(this.playerX, 0.3, PLAYER_Z - 14);
    const living = this.zombies.filter((z) => !z.dying);
    if (living.length > 0) {
      living.sort((a, b) => b.rig.root.position.z - a.rig.root.position.z);
      const front = living[0].rig.root.position;
      target = new THREE.Vector3(front.x, 0.3, Math.min(PLAYER_Z - 4, front.z));
    }

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0x3f6212,
        emissive: 0xef4444,
        emissiveIntensity: 1.4,
      })
    );
    const startPos = new THREE.Vector3(this.playerX, 1.6, PLAYER_Z - 0.3);
    mesh.position.copy(startPos);
    this.combatGroup.add(mesh);

    this.grenadesInFlight.push({
      mesh,
      startPos,
      targetPos: target,
      t: 0,
      duration: 0.45,
    });
    this.emitHud();
  }

  private buildRoadSegments(): void {
    // The assembly lives in `combatEnvironment.ts` so the budget test measures the same call the engine
    // makes, on a group it can hold. What this method keeps is the engine's own bookkeeping: the sky
    // reference, the segment list, and hiding the overhead piece as a segment passes the player.
    const built = assembleRoadInto(this.combatGroup, {
      actId: this.currentChapter.id,
      cityId: this.streetCity,
    });
    this.skyBackdrop = built.skyBackdrop as THREE.Mesh;
    for (const seg of built.segments) {
      const oh = seg.getObjectByName('overhead');
      if (oh) oh.visible = seg.position.z < PLAYER_Z - 4;
      this.roadSegments.push(seg);
    }
  }

  private clearCombatWorld(): void {
    this.runEvents.clear();
    const protectedGeometries = new Set([this.bulletGeo, this.particleGeo, this.shockwaveGeo]);
    const protectedMaterials = new Set<THREE.Material>([
      this.bulletMatNormal, this.bulletMatCrit, this.bulletMatExplosive,
    ]);
    modelStore.collectProtectedPropAssets(protectedGeometries, protectedMaterials);
    const disposedGeometries = new Set<THREE.BufferGeometry>();
    const disposedMaterials = new Set<THREE.Material>();
    const disposedTextures = new Set<THREE.Texture>();
    const transientRoots: THREE.Object3D[] = [
      ...this.roadSegments,
      ...(this.skyBackdrop ? [this.skyBackdrop] : []),
      ...this.gates.map((gate) => gate.group),
      ...this.barrels.map((barrel) => barrel.mesh),
      ...this.crates.map((crate) => crate.group),
      ...this.bullets.map((bullet) => bullet.mesh),
      ...this.particles.map((particle) => particle.mesh),
      ...this.hazards.map((hazard) => hazard.mesh),
      ...this.acidPools.map((pool) => pool.mesh),
      ...this.grenadesInFlight.map((grenade) => grenade.mesh),
      ...this.zombies.flatMap((zombie) => zombie.chargeBeam ? [zombie.chargeBeam] : []),
    ];
    for (const root of transientRoots) {
      disposeTransientTree(root, protectedGeometries, protectedMaterials, disposedGeometries, disposedMaterials, disposedTextures);
    }
    for (const gate of this.gates) {
      if (!disposedTextures.has(gate.texture)) gate.texture.dispose();
    }
    // Every body still standing in the road drew with a bone texture of its own. Their geometry and
    // materials are shared with the loaded models, so the skeletons are all there is to free.
    this.combatGroup.traverse((o) => (o as THREE.SkinnedMesh).skeleton?.dispose());
    while (this.combatGroup.children.length > 0) {
      this.combatGroup.remove(this.combatGroup.children[0]);
    }
    this.particlePool.clear();
    this.decalPool.clear();
    this.blasts.clear();
    this.roadSegments = [];
    this.skyBackdrop = null;
    this.torch?.dispose();
    this.torch = null;
    this.weather?.dispose();
    this.weather = null;
    this.zombies = [];
    this.bullets = [];
    this.gates = [];
    this.barrels = [];
    this.crates = [];
    this.particles = [];
    this.hazards = [];
    this.acidPools = [];
    this.grenadesInFlight = [];
    this.squadRigs = [];
    this.squadPool = [];
    this.zombiePool.clear();
    if (this.heroRig) {
      this.disposeLobbyRig(this.heroRig.root);
      this.heroRig = null;
    }
    this.bossEntity = null;
  }

  /** Who joins next when no hero was asked for by name. */
  private nextSquadmate(): HeroDef {
    const roster = this.squadHeroDefs.length > 0 ? this.squadHeroDefs : [this.currentHero];
    const active = new Set(this.squadRigs.map((r) => this.squadRigHero.get(r)));
    return roster.find((h) => !active.has(h.id)) ?? roster[this.squadHeroCursor % roster.length];
  }

  /**
   * Zero-stutter pooled squadmate activation (0ms frame cost — no cloning or shader compile!)
   */
  private addSquadmate(preferredHeroId?: string): void {
    if (this.squadRigs.length >= 4) return;
    const asked = this.squadHeroDefs.find((h) => h.id === preferredHeroId);
    const standing = asked && this.squadRigs.some((r) => this.squadRigHero.get(r) === asked.id);
    const hero = asked && !standing ? asked : this.nextSquadmate();
    this.squadHeroCursor += 1;
    // Reuse only a rig built for this same hero, so a squadmate keeps its silhouette
    // across deaths instead of turning into whoever was pooled first.
    let rig = this.squadPool.find((r) => !r.root.visible && this.squadRigHero.get(r) === hero.id);
    // A run started before this hero's model arrived pooled a block figure for them. Once the model is
    // here, that stand-in is dropped instead of being worn for the rest of the run.
    if (rig && !rig.isGlb && modelStore.heroes[hero.id]) {
      this.squadPool.splice(this.squadPool.indexOf(rig), 1);
      this.combatGroup.remove(rig.root);
      rig = undefined;
    }
    if (!rig) {
      rig = createHeroRig(hero, this.currentWeapon, true, false, this.attachmentLevels);
      this.squadRigHero.set(rig, hero.id);
      this.combatGroup.add(rig.root);
      this.hoistMuzzleLight(rig);
      this.squadPool.push(rig);
    }
    rig.root.position.set(this.playerX, 0, PLAYER_Z + 1.3);
    rig.root.visible = true;
    this.squadRigs.push(rig);
    this.recruit = { heroId: hero.id, until: this.runTime + 2 };
    this.refreshSquadPerks();
    this.bestSquad = Math.max(this.bestSquad, 1 + this.squadRigs.length);
  }

  /**
   * Perks follow who is actually standing in the squad right now, so a teammate
   * lost to a breach takes its perk with it.
   */
  private refreshSquadPerks(): void {
    const deployed = this.squadRigs
      .map((rig) => this.squadRigHero.get(rig))
      .filter((id): id is string => typeof id === 'string');
    this.squadPerks = aggregateSquadPerks(deployed);
  }

  private removeSquadmate(spawnBurst = true): boolean {
    if (this.squadRigs.length === 0) return false;
    const lost = this.squadRigs.pop()!;
    if (spawnBurst) {
      this.spawnHitParticles(lost.root.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xef4444, 8);
    }
    lost.muzzleFlash.visible = false;
    lost.muzzleLight.intensity = 0;
    lost.root.visible = false;
    this.refreshSquadPerks();
    return true;
  }

  /** The scene group and the rig pool, in the shape the enemy module wants them. */
  private enemyPool(): EnemyPoolWorld {
    return { combatGroup: this.combatGroup, zombiePool: this.zombiePool };
  }

  /**
   * Rigs built before their body finished loading are procedural, and the pool keeps them for the
   * whole run - so a wave spawned early wears the placeholder forever while a wave spawned later
   * wears the model. Dropping the pool when the set of loaded bodies changes means the first spawn
   * after the load gets the real body.
   */
  private knownZombieVariants = 0;

  /**
   * Which phase table a boss reads from. Campaign keeps its two. An Endless run uses the kind the
   * clock stamped on the body when it spawned, so a main boss brings a heavier escort than a mini
   * instead of both of them reading the campaign's sector table and spawning no escort at all.
   */
  /**
   * Spawns the escort a boss phase calls for, strictly off the player's current lane so it never
   * lands on top of them. Called both when a phase begins (the transition branch) and when phase 1
   * is first set up, because an endless main boss brings runners from the start.
   */
  private spawnBossEscort(spec: BossPhaseSpec, zPos: number, boss: ZombieEntity): void {
    if (spec.escort === 'none') return;
    const playerLane = pickNearestAmbushLane(this.playerX);
    if (spec.escort === 'runners') {
      for (const lx of AMBUSH_LANES) {
        if (lx === playerLane) continue;
        const unit = this.spawnZombie('runner', lx, zPos);
        unit.escortOf = boss.id;
        unit.escortLane = lx;
      }
      return;
    }
    const shieldLane = playerLane >= 0 ? -2.0 : 2.0;
    const unit = this.spawnZombie('shielder', shieldLane, zPos);
    unit.escortOf = boss.id;
    unit.escortLane = shieldLane;
  }

  private bossKindFor(z: ZombieEntity): BossKind {
    if (this.runMode === 'endless') {
      return z.bossEndlessKind === 'main' ? 'main' : 'mini';
    }
    return this.currentStage?.isChapterBoss ? 'liberation' : 'sector';
  }

  /**
   * Makes a boss that has just walked on read as what it is, at the moment it arrives.
   *
   * Not world-positioned text, and not a banner either. World text at the horizon cannot be read on
   * a phone and runs off both edges of the screen - the archetype spotlight already had to move to a
   * chip for that reason. A banner is worse in a different way: it is a panel that grows upward into
   * the road, and at the arrival frame it covers the boss it is announcing. Measured on a 390-wide
   * screen, a banner put 88 of the mini-boss's 93 pixels behind the panel.
   *
   * So the announcement is the health bar's own name, which already has to be on screen, plus a
   * highlight on it for a couple of seconds. No height, no road covered.
   */
  private presentBossArrival(boss: ZombieEntity, kind: BossKind, mark: number): void {
    const mult = bossRigScaleMult(kind);
    if (mult !== 1) boss.rig.root.scale.multiplyScalar(mult);
    const arrival = bossArrival(kind, mark);
    if (!arrival.flashSec) return;
    this.bossArrivalSec = arrival.flashSec;
  }

  private acquireZombieRig(type: ZombieArchetype): ZombieRig {
    const loaded = modelStore.zombieLooks;
    if (loaded !== this.knownZombieVariants) {
      this.knownZombieVariants = loaded;
      this.clearZombiePool();
    }
    const rig = acquireZombieRig(this.enemyPool(), type);
    if (rig.contactShadow) {
      rig.contactShadow.visible = contactShadowVisible(this.renderer.shadowMap.enabled);
    }
    return rig;
  }

  private clearZombiePool(): void {
    for (const bucket of this.zombiePool.values()) {
      for (const rig of bucket) {
        this.combatGroup.remove(rig.root);
        disposeTransientRoot(rig.root);
      }
      bucket.length = 0;
    }
  }

  private releaseZombie(z: ZombieEntity): void {
    releaseZombie(this.enemyPool(), z);
  }

  /**
   * Announces an archetype the first time it spawns on the stage that introduces it.
   * One line, once per run: the player gets the counter without a tutorial loop.
   *
   * The line is carried by the HUD chip alone. It used to also be thrown into the world as
   * floating text, which shipped the English string to Arabic players and ran off both edges of
   * a 390-wide screen at that camera distance. A world-positioned line cannot be made to fit a
   * phone viewport or be read at the horizon, and the chip already reads correctly in both
   * languages without covering the fight.
   */
  private maybeSpotlight(type: ZombieArchetype): void {
    const intro = spotlightFor(type, this.currentStage?.stage ?? null);
    if (!intro || this.spotlightsShown.has(intro.kind)) return;
    this.spotlightsShown.add(intro.kind);
    this.spotlightHint = { en: intro.hintEn, ar: intro.hintAr };
    this.spotlightHintSec = SPOTLIGHT_HINT_SEC;
  }

  /**
   * Tells the field guide the first time a kind is faced in a run.
   *
   * This is deliberately separate from the spotlight intro: the spotlight only fires on the
   * stage that debuts a kind, so a player who meets a bloater in endless or replays stage 5
   * would never light its entry. Discovery is "you have fought this", whatever the mode.
   * Once per run per kind, so a crowd of twenty does not queue twenty saves.
   */
  private noteInfectedSeen(type: ZombieArchetype): void {
    if (this.seenKinds.has(type)) return;
    this.seenKinds.add(type);
    this.onInfectedDiscovered?.(type);
  }

  /**
   * `bossKind` is Endless only, and it has to be given at spawn rather than stamped afterwards: the
   * boss's max HP is decided here, and a mini-boss and a main boss no longer share a curve.
   */
  private spawnZombie(type: ZombieArchetype, xPos?: number, zPos = -40, bossKind?: 'mini' | 'main'): ZombieEntity {
    this.enemiesSpawned += 1;
    this.maybeSpotlight(type);
    this.noteInfectedSeen(type);
    const rig = this.acquireZombieRig(type);
    const x = xPos ?? (Math.random() * 2 - 1) * (LANE_HALF_WIDTH - 0.35);
    rig.root.position.set(x, 0, zPos);
    const entity = buildZombieEntity({
      id: this.nextEntityId++,
      type,
      rig,
      stage: this.currentStage,
      runMode: this.runMode,
      wave: this.wave,
      normalMaxHp: this.normalMaxHp,
      roadSpeed: ROAD_SPEED,
      bossKind,
    });
    this.zombies.push(entity);
    if (type === 'boss') {
      this.bossEntity = entity;
    }
    return entity;
  }

  /** Starts the event that is due, in either mode. One that cannot run now gives way to a horde. */
  private startDueEvent(durationSec: number): void {
    if (this.runEvents.active) return;
    let id: RunEventId | undefined;
    if (this.runMode === 'campaign') {
      if (this.eventPlan.length === 0 || this.runTime < this.eventPlan[0].at || this.runTime > durationSec) return;
      id = this.eventPlan.shift()!.id;
    } else {
      if (this.runTime < this.nextEndlessEventAt) return;
      this.nextEndlessEventAt = this.runTime + ENDLESS_EVENT_EVERY_SEC;
      if (this.bossEntity) return;
      id = pickEndlessEvent(this.wave, Math.random(), this.lastEventId);
    }
    this.lastEventId = this.runEvents.start(id) ? id : 'rush';
    if (this.lastEventId !== id) this.runEvents.start('rush');
  }

  private createRunEvents(): RunEventSystem {
    return new RunEventSystem({
      group: this.combatGroup,
      playerZ: PLAYER_Z,
      roadSpeed: ROAD_SPEED,
      playerX: () => this.playerX,
      dps: () => this.playerDps(),
      kills: () => this.kills,
      spawnZombie: (type, x, z) => this.spawnZombie(type, THREE.MathUtils.clamp(x, -LANE_HALF_WIDTH + 0.4, LANE_HALF_WIDTH - 0.4), z),
      spawnSurge: () => {
        const stage = { stage: this.runMode === 'endless' ? Math.min(15, this.wave) : this.currentStage?.stage ?? 1 };
        this.createBarrel((Math.random() - 0.5) * 2.2, -32);
        // The surge is on the same ladder as the formations and the ambush: walkers only in
        // stage 1, runners from 2, shielders from 3, the charger from 4.
        const surge = planSurge(stage.stage);
        for (let i = 0; i < surge.count; i++) {
          this.spawnZombie(
            surge.kinds[i],
            (Math.random() * 2 - 1) * (LANE_HALF_WIDTH - 0.35),
            -32 - Math.random() * 8
          );
        }
        return surge.count;
      },
      laneWarning: (x, halfWidth, seconds) => this.spawnLaneHazard(x, halfWidth, 0, seconds),
      explode: (x, z, radius, hurtsZombies) =>
        this.spawnExplosion(new THREE.Vector3(x, 0.4, z), radius, hurtsZombies ? this.playerDps() * 1.5 : 0, 0xff7a2e),
      hurtPlayer: (share, label) => this.damagePlayer(Math.round(this.normalMaxHp * share), { bypassGrace: true, directHp: true, label }),
      sparks: (x, y, z, color) => this.spawnHitParticles(new THREE.Vector3(x, y, z), color, 3),
      say: (x, y, z, en, ar, color) =>
        this.emitFloating(new THREE.Vector3(x, y, z), this.language === 'ar' ? ar : en, color, true),
      borrowSurvivor: () => {
        if (this.squadRigs.length >= 4) return null;
        const rig = this.squadPool.find((r) => !r.root.visible);
        const heroId = rig && this.squadRigHero.get(rig);
        if (!rig || !heroId) return null;
        return {
          rig,
          join: () => {
            rig.root.visible = false;
            rig.root.rotation.set(0, 0, 0);
            this.addSquadmate(heroId);
          },
        };
      },
      reward: (def) => this.rewardEvent(def),
      cue: (good) => {
        sound.playGateBuff(good);
        sound.haptic(good ? 12 : 26);
      },
    });
  }

  private rewardEvent(def: RunEventDef): void {
    this.killGoldEarned += def.gold;
    if (def.id === 'rush') this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.12));
    else if (def.id === 'airdrop') this.grenades = Math.min(3, this.grenades + 1);
    else if (def.id === 'artillery') this.ultimateCharge = Math.min(100, this.ultimateCharge + 35);
    else if (def.id === 'truck') this.overdriveSec = Math.max(this.overdriveSec, 7.5);
    sound.playClaimReward();
  }

  /** What a second of the player's own fire is worth right now, before the squad. */
  private playerDps(): number {
    return getWeaponDamageWithAttachments(this.currentWeapon, this.currentWeaponLevel, this.attachmentLevels) *
      this.currentWeapon.fireRate * this.currentWeapon.pellets * this.damageMult;
  }

  private bossDueWithin(sec: number): boolean {
    if (this.runMode === 'endless') return bossEventsBetween(this.runTime, this.runTime + sec).length > 0;
    const stage = this.currentStage;
    return stage !== null && stage.hasBoss && this.runTime > stage.durationSec - 3 - sec;
  }

  private spawnTacticalEvent(): void {
    // Safe vs. Greed Split Gates!
    if (!this.firstGateSpawned) {
      this.firstGateSpawned = true;
      this.nextSpawnTimer = Math.max(this.nextSpawnTimer, 0.95);
      const pairId = this.nextGatePairId++;
      // Left = Safe +10% DMG, Right = Greed deep-red SQUAD (-2 -> +2)
      const swap = Math.random() > 0.5;
      this.createGate(swap ? 1.75 : -1.75, -34, 'damage', 10, pairId);
      this.createGate(swap ? -1.75 : 1.75, -34, 'squad', -2, pairId);
      return;
    }

    const encounterStage = this.runMode === 'endless'
      ? Math.min(15, this.wave)
      : this.currentStage?.stage || 1;
    const profile = getStageEncounterProfile(encounterStage);
    const chosen = chooseStageEncounter(profile, Math.random());
    const eventKind = chosen === 'gate' && this.bossDueWithin(BOSS_CLEAR_ROAD_SEC) ? 'crate' : chosen;
    if (eventKind === 'gate') {
      this.nextSpawnTimer = Math.max(this.nextSpawnTimer, 1.0);
      const safeKinds: GateEntity['kind'][] = ['damage', 'firerate', 'heal'];
      const greedKinds: GateEntity['kind'][] = ['squad', 'explosive', 'trap', 'firerate'];
      const leftKind = safeKinds[Math.floor(Math.random() * safeKinds.length)];
      const rightKind = greedKinds[Math.floor(Math.random() * greedKinds.length)];
      const swap = Math.random() > 0.5;
      // From Stage 2 onward, 45% of gate pairs start red on BOTH lanes so passive players
      // face real red-gate penalties unless they actively shoot one lane open first.
      const dualChallenge = encounterStage >= 2 && Math.random() < 0.45;

      // A red gate starts further from zero as the stage climbs, so the same decision costs more
      // fire late in a run than it did on stage 2. See redGate.ts for the ramp and the seconds.
      const redStart = redGateStartValue(encounterStage);
      // On a challenge pair the safe lane starts red too, at the stage's value. A heal lane is
      // turned into a damage lane below, so it never actually carries this number.
      const leftInit = dualChallenge
        ? redStart
        : leftKind === 'heal'
          ? 18
          : encounterStage >= 3
            ? 5
            : 10;
      const rightInit =
        rightKind === 'squad'
          ? -2
          : rightKind === 'explosive'
            ? -5
            : rightKind === 'trap'
              ? -5
              : -20;

      const pairId = this.nextGatePairId++;
      this.createGate(swap ? 1.75 : -1.75, -41, dualChallenge && leftKind === 'heal' ? 'damage' : leftKind, leftInit, pairId);
      this.createGate(swap ? -1.75 : 1.75, -41, rightKind, rightInit, pairId);
    } else if (eventKind === 'barrel') {
      const bx = (Math.random() * 2 - 1) * 2.4;
      this.createBarrel(bx, -39);
      if (Math.random() > 0.4) {
        this.createBarrel(THREE.MathUtils.clamp(bx + 1.35, -2.9, 2.9), -40.5);
      }
    } else {
      const cx = (Math.random() * 2 - 1) * 2.2;
      this.createCrate(cx, -40);
    }
  }

  private createGate(
    x: number,
    z: number,
    kind: GateEntity['kind'],
    initialOverride?: number,
    pairId?: number
  ): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const width = 3.25;
    const { panelMesh, topGlowMat, texture, canvas, ctx } = buildGateModel(group, width);

    const initVal =
      initialOverride !== undefined
        ? initialOverride
        : kind === 'squad'
          ? -2
          : kind === 'explosive' || kind === 'trap'
            ? -5
            : kind === 'heal'
              ? 18
              : -15;
    const step = kind === 'squad' || kind === 'explosive' || kind === 'trap' ? 1 : 5;

    // A squad gate becomes a hero recruit gate when there is a teammate left to
    // offer; the lock makes taking them cost ammunition rather than nothing.
    let heroOffer: ReturnType<typeof heroGateOffer> = null;
    if (kind === 'squad') {
      const deployed = this.squadRigs
        .map((rig) => this.squadRigHero.get(rig))
        .filter((id): id is string => typeof id === 'string');
      heroOffer = heroGateOffer(
        this.squadHeroDefs.map((hero) => hero.id),
        deployed,
        this.currentHero.id,
        this.currentStage ? this.currentStage.stage : 1,
        getWeaponDamageWithAttachments(this.currentWeapon, this.currentWeaponLevel, this.attachmentLevels) *
          this.currentWeapon.fireRate *
          this.currentWeapon.pellets
      );
    }
    // Whoever is on the card is who joins. A full squad gets damage instead, so there is nobody to show.
    const cardHeroId = heroOffer?.heroId ?? (kind === 'squad' && this.squadRigs.length < 4 ? this.nextSquadmate().id : undefined);
    const gate: GateEntity = {
      id: this.nextEntityId++,
      pairId,
      group,
      panelMesh,
      topGlowMat,
      texture,
      canvas,
      ctx,
      kind,
      value: initVal,
      chargeStart: initVal,
      heroId: heroOffer ? heroOffer.heroId : undefined,
      cardHeroId,
      card: cardHeroId ? buildGateCard(group) : undefined,
      lockHp: heroOffer ? heroOffer.lockHp : undefined,
      lockMaxHp: heroOffer ? heroOffer.lockHp : undefined,
      step,
      z,
      x,
      width,
      triggered: false,
      pulse: 0,
    };
    this.redrawGateCanvas(gate);
    this.combatGroup.add(group);
    // The bar starts where the gate starts, so the first hit eases from a known value instead of
    // snapping to it.
    gate.displayCharge = 0;
    this.gates.push(gate);
  }

  private redrawGateCanvas(gate: GateEntity): void {
    const { ctx, canvas, kind } = gate;
    // Charge is fractional now (a pull can add 1.29), so the label rounds: a gate reading
    // "-14.799999999999999%" is a floating-point artefact, not a number a player can use. The same
    // function resolves the gate when the player walks into it, so the label and the effect agree.
    const value = gateAppliedValue(gate.value);
    const positive = value >= 0;
    const lit = positive ? '#34d399' : '#f87171';
    gate.topGlowMat.color.set(lit);
    paintSignFace(ctx, lit);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    // A squad gate carries the card of who joins, and its lettering keeps to the right of it.
    const card = gate.card;
    const textLeft = card ? GATE_CARD_TEXT_LEFT : 0;
    const textX = (textLeft + canvas.width - (card ? 12 : 0)) / 2;

    const isAr = this.language === 'ar';
    let bigText = `${value >= 0 ? '+' : ''}${value}%`;
    const lockMax = gate.lockMaxHp ?? 0;
    let subText = gateText('fireRate', isAr);
    /** The lock state, drawn small between the name and the perk. Empty for every other gate. */
    let stateText = '';
    if (kind === 'squad') {
      const locked = (gate.lockHp ?? 0) > 0;
      if (gate.heroId) {
        // The name of the teammate, then the reason to spend a magazine opening the lock: their
        // squad perk. The panel used to print the old `+2` for a named hero too, which told a player
        // nothing about what they were choosing between.
        const hero = getHeroById(gate.heroId as never);
        bigText = (hero ? hero.nameEn.split(' ').pop() ?? hero.nameEn : gate.heroId).toUpperCase();
        subText = heroGateTrait(gate.heroId, hero?.ultimateEn ?? '', hero?.ultimateAr ?? '', isAr);
        stateText = locked ? gateText('lockedShoot', isAr) : gateText('ready', isAr);
      } else {
        const label = squadGateLabel(value, isAr);
        bigText = label.big;
        subText = label.sub;
      }
    } else if (kind === 'damage') {
      subText = gateText('damage', isAr);
    } else if (kind === 'heal') {
      bigText = `+${Math.max(15, value)}%`;
      subText = gateText('medkit', isAr);
    } else if (kind === 'explosive') {
      bigText = value >= 0 ? gateText('active', isAr) : `${value}`;
      subText = gateText('blastAmmo', isAr);
    } else if (kind === 'trap') {
      bigText = value >= 0 ? gateText('trapDamage', isAr) : `${gateText('trap', isAr)} ${value}`;
      subText = value >= 0 ? gateText('jackpot', isAr) : gateText('jam', isAr);
    }

    if (card && gate.cardHeroId) {
      card.set(gate.cardHeroId, heroShortName(gate.cardHeroId as HeroDef['id'], isAr), (gate.lockHp ?? 0) > 0);
    }

    // The sign is a fixed width but the labels are not: "TRAP -5" / "JAM + -35HP" run past the
    // edge at a fixed size. Measure each line and step its own font size down until it fits, so a
    // short label keeps its full weight instead of everything shrinking to the longest one.
    const maxTextWidth = canvas.width - textLeft - (card ? 22 : 28);
    const fittedFont = (text: string, startSize: number, minSize: number): string => {
      let size = startSize;
      for (;;) {
        const font = `bold ${size}px Rajdhani, sans-serif`;
        ctx.font = font;
        if (ctx.measureText(text).width <= maxTextWidth || size <= minSize) return font;
        size -= 1;
      }
    };

    // Lit lettering on a dark sign: the big line carries the colour the gate leans to.
    // A named hero's name is on the card, so the sign gives its big line to what to do about the lock.
    const headline = stateText || bigText;
    ctx.font = fittedFont(headline, card ? 46 : 78, card ? 20 : 34);
    ctx.fillStyle = stateText ? '#fbbf24' : positive ? '#a7f3d0' : '#fecaca';
    ctx.fillText(headline, textX, card ? 50 : 76);
    ctx.fillStyle = '#f8fafc';
    if (card) {
      // Two short lines beside the card stay readable where one long line would shrink to nothing.
      const words = subText.split(' ');
      const half = Math.ceil(words.length / 2);
      const lines = words.length > 2 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [subText];
      lines.forEach((line, i) => {
        ctx.font = fittedFont(line, 30, 16);
        ctx.fillText(line, textX, 88 + i * 30);
      });
    } else {
      ctx.font = fittedFont(subText, 38, 23);
      ctx.fillText(subText, textX, 122);
    }

    // A lock that only says "LOCKED" gives no sense of how much ammo it costs. The bar under the
    // label drains with every hit, so a player can decide to commit or walk away before the break.
    if (lockMax > 0 && (gate.lockHp ?? 0) > 0) {
      const barX = textLeft || 28;
      const barW = canvas.width - barX - (card ? 18 : 28);
      const barY = 157;
      const frac = Math.max(0, Math.min(1, (gate.lockHp ?? 0) / lockMax));
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.fillRect(barX, barY, barW, 9);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(barX, barY, barW * frac, 9);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(barX, barY, barW, 9);
    }

    // How much charge is left before this gate flips, as one continuous bar.
    //
    // It used to be pips, one per pull - and the pull count was wrong: the charge a shot delivers
    // depends on the weapon's fire rate (`gateChargePerPull`), so a gate took eleven pulls with an M4
    // and three with an M24 while the bar drew three pips either way. The bar sat still for four shots
    // and then jumped, which told the player something untrue about the gate he had just shot.
    // The fill cannot disagree with the charge, because it is the charge: see gateCharge.ts.
    const ceiling = gateChargeCeiling(gate.kind);
    const target = gateChargeFill(gate.chargeStart, gate.value, ceiling);
    const shown = Number.isFinite(gate.displayCharge) ? (gate.displayCharge as number) : target;
    const flipped = gateAtFlipPoint(gate.chargeStart, gate.value);
    const lockBarVisible = lockMax > 0 && (gate.lockHp ?? 0) > 0;
    const barTop = lockBarVisible ? 131 : 139;
    const barHeight = lockBarVisible ? 20 : 26;
    const barLeft = textLeft || 28;
    const barWidth = canvas.width - barLeft - (card ? 18 : 28);

    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.fillRect(barLeft, barTop, barWidth, barHeight);

    const filledWidth = Math.max(0, Math.min(barWidth, barWidth * shown));
    if (filledWidth > 0) {
      ctx.fillStyle = flipped ? '#fde047' : '#fbbf24';
      ctx.fillRect(barLeft, barTop, filledWidth, barHeight);
    }

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(barLeft, barTop, barWidth, barHeight);

    // How many pulls are left, beside the bar. The fill says how far; this says how many, which is
    // what he asked for, and it uses the weapon's own pull charge so it cannot drift from the fill.
    const pullsLeft = gatePullsRemaining(gate.value, gate.pullCharge ?? 0, gate.chargeStart < 0 ? 0 : ceiling);
    if (pullsLeft > 0) {
      // Inside the bar's right end, where nothing else is written.
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.strokeText(String(pullsLeft), barLeft + barWidth - 8, barTop + barHeight / 2 + 1);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(String(pullsLeft), barLeft + barWidth - 8, barTop + barHeight / 2 + 1);
      ctx.textAlign = 'left';
    }

    paintSignGrid(ctx);
    gate.texture.needsUpdate = true;
  }

  private createBarrel(x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const glbBarrel = modelStore.cloneProp('barrel');
    if (glbBarrel) {
      glbBarrel.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).castShadow = true;
        }
      });
      group.add(glbBarrel);
    } else {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 1.35, 12),
        new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          roughness: 0.45,
          metalness: 0.5,
          emissive: 0x7f1d1d,
          emissiveIntensity: 0.9,
        })
      );
      body.position.y = 0.68;
      body.castShadow = true;
      group.add(body);
    }

    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.49, 0.2, 14),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    stripe.position.y = 0.68;
    group.add(stripe);

    this.combatGroup.add(group);
    this.barrels.push({
      mesh: group,
      hp: 36,
      maxHp: 36,
      x,
      z,
      exploded: false,
    });
  }

  private createCrate(x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const glbCrate = modelStore.cloneProp('crate');
    if (glbCrate) {
      glbCrate.scale.setScalar(1.12);
      glbCrate.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).castShadow = true;
        }
      });
      group.add(glbCrate);
    } else {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 1.3, 1.45),
        new THREE.MeshStandardMaterial({
          color: 0xb45309,
          roughness: 0.55,
          metalness: 0.35,
          emissive: 0x92400e,
          emissiveIntensity: 0.62,
        })
      );
      box.position.y = 0.65;
      box.castShadow = true;
      group.add(box);
    }

    const glowBand = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.16, 1.52),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    glowBand.position.y = 0.68;
    group.add(glowBand);

    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x0f172a })
    );
    barBg.position.set(0, 1.65, 0);
    group.add(barBg);

    const hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    hpBarFill.position.set(0, 1.65, 0.01);
    group.add(hpBarFill);

    const hp = Math.round(145 * (this.currentStage?.zombieHpScale || 1));
    this.combatGroup.add(group);
    this.crates.push({
      group,
      hpBarFill,
      hp,
      maxHp: hp,
      x,
      z,
      broken: false,
    });
  }

  /** True when the tier's particle budget has room, so a weak device never fills the scene. */
  private particleRoom(): boolean {
    return this.particles.length < this.graphics.particleBudget;
  }

  /** The scene group, particle pool and damage entry point, in the shape the combat module wants. */
  private combatWorld(): CombatWorld {
    return {
      combatGroup: this.combatGroup,
      particles: this.particles,
      particleGeo: this.particleGeo,
      zombies: this.zombies,
      particleRoom: () => this.particleRoom(),
      blast: (x, z, radius, color) => this.blasts.blast(x, z, radius, color, this.graphics.tier !== 'low'),
      addShake: (amount: number) => {
        this.vfxShake.addTrauma(amount);
        this.shakeIntensity = Math.max(this.shakeIntensity, amount);
      },
      damageZombie: (z, dmg, crit, knockback, ignoreShield, fromBarrel) =>
        this.damageZombie(z, dmg, crit, knockback, ignoreShield, fromBarrel, undefined, 'explosive'),
    };
  }

  private spawnExplosion(
    pos: THREE.Vector3,
    radius: number,
    damage: number,
    color = 0xff6b2b,
    fromBarrel = false
  ): void {
    spawnExplosion(this.combatWorld(), pos, radius, damage, color, fromBarrel);
    if (color === 0x84cc16) {
      this.spawnAcidPool(pos.x, pos.z, 1.45);
    } else {
      this.decalPool.spawnDecal(pos.x, pos.z, 'scorch', Math.min(1.9, radius * 0.32), 4.5);
    }
    this.particlePool.spawnBurst({
      x: pos.x,
      y: 0.45,
      z: pos.z,
      kind: color === 0x84cc16 ? 'acid' : 'spark',
      count: 10,
      speed: 6.8,
    });
  }

  /**
   * The cast's ring. Under a tight particle budget this is the whole of what the player sees, so the
   * five shapes have to be readable on their own: a flat shockwave, a pair that contracts, a pillar
   * that rises, a heavy rim that drops, and a two-beat spread.
   */
  private spawnUltimateRing(plan: UltimateBurstPlan): void {
    const ring = plan.ring;
    const flat = ring.shape !== 'pillar';
    for (let i = 0; i < ring.rings; i++) {
      const mesh = new THREE.Mesh(
        this.shockwaveGeo,
        new THREE.MeshBasicMaterial({
          color: plan.ringColor,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
        })
      );
      // A pillar stands up; everything else lies on the ground.
      mesh.rotation.x = flat ? -Math.PI / 2 : 0;
      const lift = ring.lift + (ring.shape === 'pillar' ? ring.height * 0.25 * (i + 1) : i * 0.12);
      mesh.position.set(this.playerX, 0.14 + lift, PLAYER_Z);
      this.combatGroup.add(mesh);
      const contracting = ring.shape === 'contract_pair' && i === 1;
      const delayed = ring.shape === 'two_step' && i === 1;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(0, ring.shape === 'drop_heavy' ? -3.4 : 0, 0),
        life: ring.durationSec * (delayed ? 0.72 : 1),
        maxLife: ring.durationSec * (delayed ? 0.72 : 1),
        scaleRate: contracting ? -plan.ringRadius * ring.growth : plan.ringRadius * ring.growth,
        gravity: ring.shape === 'drop_heavy' ? 9.5 : 0,
      });
    }
  }

  private createShockwave(x: number, z: number, radius: number, color: number): void {
    this.blasts.stomp(x, z, radius, color);
  }

  private spawnHitParticles(pos: THREE.Vector3, color: number, count = 5): void {
    spawnHitParticles(this.combatWorld(), pos, color, count);
  }

  private damageZombie(
    z: ZombieEntity,
    dmg: number,
    crit: boolean,
    knockback: number,
    ignoreShield = false,
    fromBarrel = false,
    shotOriginX?: number,
    element?: 'burn' | 'acid' | 'explosive'
  ): void {
    if (z.dying) return;

    // Riot Shielders and armored Ambush waves block frontal bursts unless flanked, pierced, or blown up!
    let effectiveDmg = dmg;
    // Nour strips armour; Elena hits the specialists harder. Both are squad
    // composition rewards, so who the player brings changes the answer.
    if ((z.type === 'shielder' || z.plating) && this.squadPerks.armorShredMult !== 1) {
      effectiveDmg *= this.squadPerks.armorShredMult;
    }
    if (isSpecialTarget(z.type) && this.squadPerks.specialDamageMult !== 1) {
      effectiveDmg *= this.squadPerks.specialDamageMult;
    }
    // Marcus: the commander raises the squad's damage on everything, not on a kind of target. Applied
    // here with the other composition rewards so a single number decides what a hit is worth.
    if (this.squadPerks.squadDamageMult !== 1) {
      effectiveDmg *= this.squadPerks.squadDamageMult;
    }
    let blocked = false;
    if (z.type === 'shielder' && !ignoreShield) {
      const isFlank = shotOriginX !== undefined && Math.abs(shotOriginX - z.rig.root.position.x) > 1.35;
      if (!isFlank) {
        effectiveDmg = dmg * 0.25;
        blocked = true;
      }
    } else if (
      z.ambushArmored &&
      isAmbushFrontalBlocked(
        z.chargeState,
        shotOriginX,
        z.rig.root.position.x,
        ignoreShield,
        PLAYER_Z - z.rig.root.position.z
      )
    ) {
      effectiveDmg = dmg * AMBUSH_FRONTAL_ARMOR_FACTOR;
      blocked = true;
    }

    // Armour plating eats most of a hit until it is broken. Explosions bypass it, as they already
    // bypass a riot shield, so a bloater chain is the way through a plate without spending rounds.
    let armorAbsorbed = 0;
    if (z.plating && !ignoreShield) {
      const plate = applyPlating(z.plating, effectiveDmg);
      effectiveDmg = plate.through;
      armorAbsorbed = plate.absorbed;
      if (plate.broke) {
        this.emitFloating(
          new THREE.Vector3(z.rig.root.position.x, 2.1, z.rig.root.position.z),
          'ARMOUR BROKEN',
          '#94a3b8',
          false
        );
        sound.haptic(14);
      } else if (armorAbsorbed >= 1) {
        this.emitFloating(
          new THREE.Vector3(z.rig.root.position.x, 2.05, z.rig.root.position.z),
          `ARMOUR ${Math.round(armorAbsorbed)}`,
          '#94a3b8',
          false
        );
      }
    }

    if (z.type === 'boss' && PLAYER_Z - z.rig.root.position.z > 13.5) {
      // Approach armor preserves Boss HP while it walks on, so it never melts before arrival. The walk
      // takes about three times as long as the old run did, so this lets through a third of what it did.
      effectiveDmg *= 0.07;
      blocked = true;
    }

    const finalDmg = Math.max(1, Math.round(effectiveDmg));
    let phaseCapped = false;
    let phaseAppliedDmg = finalDmg;
    if (z.type === 'boss') {
      const bossKind: BossKind = this.bossKindFor(z);
      const floored = applyBossDamageWithPhaseFloor({
        kind: bossKind,
        phase: z.bossPhase ?? 1,
        currentHp: z.hp,
        maxHp: z.maxHp,
        rawDamage: finalDmg,
        phaseElapsedSec: z.bossPhaseElapsed ?? 0,
      });
      z.hp = floored.nextHp;
      phaseCapped = floored.capped;
      phaseAppliedDmg = floored.appliedDamage;
      if (floored.capped) {
        z.bossPhaseShielded = true;
        if (!z.bossPhaseAnnouncementShown) {
          z.bossPhaseAnnouncementShown = true;
          // Trigger next smash promptly once clear, without overlapping an active hazard.
          z.specialTimer = this.hazards.length === 0 ? 0.65 : 1.6;
          const nextPhaseNum = floored.floorInfo.nextPhase;
          const msg = nextPhaseNum
            ? `⚠ BOSS PHASE ${nextPhaseNum} · DODGE SMASH!`
            : `⚠ BOSS PHASE ${z.bossPhase ?? 3} · FINAL SMASH!`;
          this.bossBannerText = msg;
          this.bossBannerSec = 2.6;
          this.emitFloating(
            new THREE.Vector3(0, 3.8, z.rig.root.position.z),
            msg,
            nextPhaseNum ? '#fbbf24' : '#ef4444',
            true
          );
          sound.playUltimate();
        }
      }
    } else {
      z.hp -= finalDmg;
    }
    const shieldBlockedFull = phaseCapped && phaseAppliedDmg === 0;
    z.hitFlashTimer = 0.085;
    z.flinch = blocked || shieldBlockedFull ? 0.25 : 1.0;

    z.rig.hitMeshes.forEach((m) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.emissive) {
        mat.emissive.setHex(
          shieldBlockedFull ? 0xfbbf24 : blocked ? 0x38bdf8 : armorAbsorbed >= 1 ? 0x94a3b8 : crit ? 0xffaa00 : 0xffffff
        );
      }
    });

    if (z.rig.hpBarFill) {
      z.rig.hpBarFill.scale.x = Math.max(0.01, z.hp / z.maxHp);
    }

    if (knockback > 0 && z.type !== 'boss' && z.type !== 'charger' && z.knockbackCd <= 0) {
      const clampedPush = Math.min(1.15, knockback) * (z.type === 'brute' || z.type === 'shielder' ? 0.3 : 1.0);
      z.rig.root.position.z = Math.max(-44, z.rig.root.position.z - clampedPush);
      z.knockbackCd = 0.7;
    }

    this.particlePool.spawnBurst({
      x: z.rig.root.position.x,
      y: 1.15,
      z: z.rig.root.position.z,
      kind: shieldBlockedFull || blocked || armorAbsorbed >= 1 ? 'armor' : z.type === 'spitter' || z.type === 'bloater' ? 'acid' : crit ? 'spark' : 'blood',
      count: crit ? 7 : 4,
    });

    // One decision for every branch below, so a shield hit, a phase hit and a body hit cannot end up
    // with three different ideas of what this damage was. An incendiary hit IS a fire hit: the perk
    // is what sets the burn, so the number says fire even though the bullet is lead.
    const burning = element === 'burn' || (this.activePerks.has('incendiary') && !fromBarrel && z.hp > 0);
    const damageElement = damageElementFor({
      blocked: blocked || shieldBlockedFull,
      phased: shieldBlockedFull,
      burning,
      acid: element === 'acid',
      explosive: element === 'explosive',
    });
    if (shieldBlockedFull) {
      if (Math.random() < 0.35) {
        const shieldStyle = damageNumberStyle(damageElement);
        this.emitFloating(
          new THREE.Vector3(z.rig.root.position.x, 3.2, z.rig.root.position.z),
          '🛡 PHASE SHIELD',
          shieldStyle.color,
          false
        );
      }
    } else if (blocked && Math.random() < 0.45) {
      const shieldStyle = damageNumberStyle(damageElement);
      this.emitFloating(
        new THREE.Vector3(z.rig.root.position.x, 2.0, z.rig.root.position.z),
        `SHIELD ${phaseAppliedDmg}`,
        shieldStyle.color,
        false
      );
    } else {
      // The reference this pass is aimed at prints a number on every landed shot, not one in
      // three: the number is the feedback. Cost is one DOM element per hit, which the floating
      // text pool already handles.
      // The number carries what caused it, so a burning hit, an acid splash and a plain shot do not
      // print the same white text.
      const numberStyle = damageNumberStyle(damageElement, crit);
      this.emitFloating(
        new THREE.Vector3(z.rig.root.position.x, z.type === 'boss' ? 3.5 : 1.9, z.rig.root.position.z),
        `${phaseAppliedDmg}${numberStyle.suffix}`,
        numberStyle.color,
        numberStyle.big
      );
    }

    sound.playHit(crit && !blocked && !shieldBlockedFull, armorAbsorbed >= 1 || blocked || shieldBlockedFull);
    if (crit && !blocked) sound.haptic(8);
    if (this.activePerks.has('incendiary') && !fromBarrel && z.hp > 0) {
      z.burnTimer = 2.0;
      z.burnDps = Math.max(z.burnDps || 0, finalDmg * 0.18);
    }
    if (this.activePerks.has('ricochet') && !fromBarrel && !ignoreShield && shotOriginX !== undefined) {
      let best: ZombieEntity | null = null;
      let bestD2 = 30;
      for (const other of this.zombies) {
        if (other === z || other.dying) continue;
        const dx = other.rig.root.position.x - z.rig.root.position.x;
        const dz = other.rig.root.position.z - z.rig.root.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = other;
        }
      }
      if (best) {
        this.damageZombie(best, Math.max(1, Math.round(finalDmg * 0.65)), false, 0, true, true);
      }
    }

    if (z.hp <= 0) {
      if (z.chargeBeam) {
        this.combatGroup.remove(z.chargeBeam);
        z.chargeBeam = undefined;
      }
      z.dying = true;
      z.deathTimer = 0.95;
      if (z.rig.contactShadow) {
        z.rig.contactShadow.visible = false;
      }
      sound.playZombieDeath();
      // A kill gets a beat of stillness before the body moves: the hit lands, then the fall.
      this.vfxHitStop.trigger(z.type === 'boss' ? 0.085 : 0.042, 0.08);
      if (z.type !== 'bloater' && z.type !== 'spitter') {
        this.decalPool.spawnDecal(
          z.rig.root.position.x,
          z.rig.root.position.z,
          'blood',
          z.type === 'boss' ? 1.5 : 0.78,
          1.8
        );
      }
      // The body is driven backwards off its feet rather than tossed into the air, so the fall
      // reads as a body going down and not as debris. It lies flat, then fades where it fell.
      z.rig.hitMeshes.forEach((m) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && 'transparent' in mat) mat.transparent = true;
      });
      // Dust on the ground where it drops, plus a small camera punch, so a kill is felt rather
      // than just noticed. Grey, like the reference's impact dust, not a coloured burst.
      this.spawnHitParticles(
        new THREE.Vector3(z.rig.root.position.x, 0.55, z.rig.root.position.z),
        0x9ca3af,
        z.type === 'boss' ? 14 : 6
      );
      this.vfxShake.addTrauma(z.type === 'boss' ? 0.52 : 0.16);
      this.shakeIntensity = Math.max(this.shakeIntensity, z.type === 'boss' ? 0.55 : 0.16);
      // The limbs give out; the rig adds the shove off its feet.
      z.rig.walkAction?.fadeOut(0.1);
      z.rig.deathAction?.reset().fadeIn(0.1).play();
      // A dead unit puts its health bar away with it: the bar was two meshes on the root, so a brute
      // kept an empty black frame hanging over the corpse for the whole fall and fade.
      if (z.rig.hpBar) z.rig.hpBar.visible = false;
      z.deathVel.set(
        (Math.random() - 0.5) * 1.0,
        0.4 + Math.random() * 0.3,
        -(1.1 + Math.min(1.0, knockback * 1.0))
      );
      // Only the direction matters now: the fall itself is in deathFall.ts, capped at a quarter turn.
      z.deathSpin.set(Math.random() < 0.5 ? -1 : 1, 0, 0);
      this.kills += 1;
      // A drop is owed at 15 kills, then every 20, counted from the drops taken rather than from a
      // milestone list, so an ignored chip keeps one waiting instead of stacking several. The engine
      // only raises the flag here; the player opens the picker from the HUD chip.
      // A drop is owed only while there is something to deal. Without the second half, a player who
      // owns every perk keeps getting a chip that opens onto nothing: the flag is raised on every kill
      // because `perkOffersTaken` never advances for a hand that was never taken.
      if (!this.perkOfferPending && perkOfferDue(this.kills, this.perkOffersTaken) && !perksExhausted(PERKS, this.activePerks)) {
        this.perkOfferPending = true;
        this.perkOfferHand = null;
        this.emitFloating(
          new THREE.Vector3(this.playerX, 2.9, PLAYER_Z - 1),
          '🎁 SUPPLY DROP',
          '#fbbf24',
          true
        );
        sound.haptic([14, 26, 14]);
        this.emitHud();
      }
      this.awardKillGold(z.type);
      if (this.activePerks.has('vampiric') && this.kills % 5 === 0 && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + 4);
        this.emitFloating(new THREE.Vector3(this.playerX, 2.3, PLAYER_Z), '+4 HP', '#34d399', false);
      }
      this.combo += 1;
      this.comboTimer = 3.2;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      if (this.combo === 10 || this.combo === 25 || this.combo === 50) {
        const badge =
          this.combo === 50 ? '⚡ 50× GODLIKE!' : this.combo === 25 ? '🔥 25× RAMPAGE!' : '🔥 10× STREAK!';
        this.emitFloating(new THREE.Vector3(this.playerX, 2.9, PLAYER_Z - 2), badge, '#fbbf24', true);
      }

      // Skill-rewarded Ultimate charging: Crits & Barrel kills charge 2x faster!
      const ultGain = z.type === 'boss' ? 40 : fromBarrel ? 8 : crit ? 6.5 : 3.2;
      this.ultimateCharge = Math.min(100, this.ultimateCharge + ultGain);

      if (z.type === 'bloater') {
        this.spawnExplosion(z.rig.root.position, 4.4, finalDmg * 2.4, 0x84cc16);
      }
      if (z.type === 'boss') {
        // A mini-boss dies as a mini-boss: smaller blast, shorter slow-motion. The main boss and
        // every campaign boss keep the numbers they have always had.
        const death = bossDeath(this.bossKindFor(z));
        this.bossKilledThisRun = true;
        this.bossBannerText = null;
        this.bossBannerSec = 0;
        this.slowMoTimer = death.slowMoSec;
        sound.haptic(death.haptic);
        this.spawnExplosion(z.rig.root.position, death.radius, death.damage, death.color);
        // The bar moves to whichever boss is still standing, and goes only with the last of them.
        if (this.bossEntity === z) {
          this.bossEntity = this.zombies.find((other) => other !== z && other.type === 'boss' && !other.dying) ?? null;
        }
        if (this.runMode === 'campaign') {
          setTimeout(() => {
            if (!this.destroyed && !this.runEnded && this.mode === 'combat') {
              this.finishRun(true);
            }
          }, 850);
        } else {
          // Endless Wave 4 Bonus Trophy Gold Chest on every 5th-wave boss kill.
          const chestGold = 150 + this.wave * 20;
          this.killGoldEarned += chestGold;
          this.grenades += 1;
          this.emitFloating(
            new THREE.Vector3(this.playerX, 2.8, PLAYER_Z - 1),
            `🏆 CHEST +${chestGold}g · +1💣`,
            '#fbbf24',
            true
          );
        }
      }
    }
  }

  /**
   * Per-kill gold. A regular kill pays 1-2, a special 4-8, a boss 120-250. The
   * running total is paid with the run summary, and the on-screen counter is
   * coalesced to one toast per GOLD_TOAST_INTERVAL_SEC so a horde does not turn
   * the screen into floating numbers.
   */
  private awardKillGold(type: string): void {
    const isBoss = type === 'boss';
    const isSpecial =
      type === 'charger' || type === 'spitter' || type === 'bloater' || type === 'shielder' || type === 'brute';
    const min = isBoss ? KILL_GOLD.boss : isSpecial ? KILL_GOLD.special : KILL_GOLD.regular;
    const max = isBoss ? KILL_GOLD_MAX.boss : isSpecial ? KILL_GOLD_MAX.special : KILL_GOLD_MAX.regular;
    const roll = min + Math.floor(Math.random() * Math.max(1, max - min + 1));
    this.killGoldEarned += roll;
    this.pendingKillGold += roll;
    if (this.elapsed - this.lastKillGoldToastAt >= GOLD_TOAST_INTERVAL_SEC) {
      this.lastKillGoldToastAt = this.elapsed;
      this.emitFloating(
        new THREE.Vector3(this.playerX, 2.0, PLAYER_Z),
        `+${this.pendingKillGold}g`,
        '#fbbf24',
        false
      );
      this.pendingKillGold = 0;
    }
  }

  /**
   * A barrel blast sets off the bloaters standing in it, which is the chain the
   * formation plan deliberately sets up (a bloater escort marching beside fuel).
   * Bounded: at most four per barrel, so a dense pack cannot cascade forever.
   */
  private chainDetonateBloaters(originX: number, originZ: number): void {
    const targets = this.zombies
      .filter((z) => {
        if (z.type !== 'bloater' || z.dying) return false;
        const dx = z.rig.root.position.x - originX;
        const dz = z.rig.root.position.z - originZ;
        return dx * dx + dz * dz <= 4.2 * 4.2;
      })
      .slice(0, 4);
    for (const z of targets) {
      // Finish surviving bloaters through damageZombie so kills, kill-gold, combo,
      // death collapse, and the bloater's own acid explosion trigger cleanly once.
      this.damageZombie(z, z.hp + 1, true, 0, true, true, undefined, 'acid');
    }
  }

  private emitFloating(worldPos: THREE.Vector3, text: string, color: string, big = false): void {
    const projected = worldPos.clone().project(this.camera);
    if (projected.z > 1) return;
    const xPct = (projected.x * 0.5 + 0.5) * 100;
    const yPct = (-projected.y * 0.5 + 0.5) * 100;
    if (xPct < 4 || xPct > 96 || yPct < 4 || yPct > 92) return;
    this.onFloatingText({
      id: this.nextEntityId++,
      xPct,
      yPct,
      text,
      color,
      big,
    });
  }

  private beginReload(): void {
    // A magazine gap is not the gun's firing rate; the measurement restarts after it.
    this.shotIntervalSec = 0;
    this.lastShotAtSec = -1;
    // Overclock mutator: the magazine refills instead of costing a reload window.
    if (this.mutator.noReload) {
      this.ammo = createAmmoState(this.ammoConfig);
      this.emitHud();
      return;
    }
    if (!startReload(this.ammo, this.ammoConfig)) return;
    sound.playReload(false);
    sound.haptic(10);
    this.emitHud();
  }

  private tickWeaponAmmo(dt: number): void {
    if (this.runEnded) return;
    const finished = tickAmmo(this.ammo, this.ammoConfig, dt);
    if (!finished) return;
    sound.playReload(true);
    this.emitFloating(
      new THREE.Vector3(this.playerX, 1.9, PLAYER_Z + 0.4),
      'RELOADED',
      '#a3e635',
      false
    );
    this.emitHud();
  }

  private fireFromRig(rig: HumanoidRig, aimAngleY: number, isSquad: boolean, shotsPerSecond?: number): void {
    const weapon = this.currentWeapon;
    const heroMult = getEffectiveHeroDamageMult(this.currentHero, this.currentHeroLevel);
    const baseDmg = getWeaponDamageWithAttachments(weapon, this.currentWeaponLevel, this.attachmentLevels);
    const isBulletTime = this.currentHero.id === 'elena' && this.ultimateActiveSec > 0;
    const isOverdrive = this.overdriveSec > 0;

    const pellets = isOverdrive ? Math.max(weapon.pellets, 2) : weapon.pellets;
    const muzzleWorld = new THREE.Vector3();
    rig.muzzlePoint.getWorldPosition(muzzleWorld);

    rig.recoilOffset = 1.0;
    rig.muzzleFlash.visible = true;
    rig.muzzleLight.position.copy(muzzleWorld);
    rig.muzzleFlash.rotation.z = Math.random() * Math.PI;
    // A shot should light the frame for a moment. The flash was a thin sliver at 0.045s.
    const flashScale = 1.25 + Math.random() * 0.45;
    // Narrow and long: a spike of light out of the barrel instead of a disc across it.
    rig.muzzleFlash.scale.set(flashScale * 0.42, flashScale * 0.42, 3.6);
    // The flash light sits inside the shooter's own model, so at 3.6 it turned the survivor into
    // a flat yellow silhouette on every shot. It is here to kiss the muzzle and the road, not to
    // light the man holding the gun.
    rig.muzzleLight.intensity = isSquad ? 0.55 : 1.15;
    this.muzzleFlashTimer = 0.05;

    if (!isSquad) {
      sound.playShot(weapon.soundType);
      this.particlePool.spawnBurst({
        x: muzzleWorld.x,
        y: muzzleWorld.y,
        z: muzzleWorld.z,
        kind: 'muzzle',
        count: 3,
        speed: 4.8,
        lifeSec: 0.09,
      });
      this.vfxShake.addTrauma(weapon.soundType === 'shotgun' || weapon.soundType === 'sniper' ? 0.12 : 0.04);
      this.shakeIntensity = Math.max(
        this.shakeIntensity,
        weapon.soundType === 'shotgun' || weapon.soundType === 'sniper' ? 0.09 : 0.03
      );
    }

    for (let i = 0; i < pellets; i++) {
      const spreadOffset = (Math.random() - 0.5) * weapon.spread;
      const angle = aimAngleY + spreadOffset;
      const critChance = isBulletTime ? 1.0 : weapon.critChance + this.currentHero.critBonus + this.perkCritBonus;
      const isCrit = Math.random() < critChance;
      const dmg =
        baseDmg *
        heroMult *
        this.damageMult *
        (isSquad ? 0.35 : 1.0) *
        (isOverdrive ? 1.3 : 1.0) *
        (isCrit ? weapon.critMult : 1.0);

      const mat =
        this.explosiveAmmo || isOverdrive
          ? this.bulletMatExplosive
          : isCrit
            ? this.bulletMatCrit
            : this.bulletMatNormal;
      const mesh = new THREE.Mesh(this.bulletGeo, mat);
      mesh.position.copy(muzzleWorld);
      mesh.rotation.y = angle;
      this.combatGroup.add(mesh);

      const speed = weapon.id === 'sr_m24' ? 68 : 54;
      this.bullets.push({
        mesh,
        vel: new THREE.Vector3(-Math.sin(angle) * speed, 0, -Math.cos(angle) * speed),
        originX: muzzleWorld.x,
        damage: dmg,
        crit: isCrit,
        pierceLeft: weapon.pierce,
        isArmorPiercing: weapon.id === 'sr_m24',
        knockback: weapon.knockback,
        explosive: this.explosiveAmmo || isOverdrive,
        life: weapon.range / speed,
        hitIds: new Set<number>(),
        pellets,
        // The rate actually being fired, not the weapon's base rate: a fire-rate buff or Overdrive
        // makes each pull smaller, so a gate still charges the same amount per second.
        fireRate: shotsPerSecond ?? weapon.fireRate,
        isSquad,
      });
    }
  }

  /**
   * Starts a dodge dash toward dirX (-1 left, +1 right). Returns true when it
   * began, so the touch binding can give feedback only on a real dodge.
   */
  public requestDodge(dirX: number): boolean {
    const started = startDodge(this.dodge, dirX);
    if (started) {
      sound.haptic(18);
      this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), 'DODGE', '#a5f3fc', false);
    }
    return started;
  }

  private damagePlayer(
    amount: number,
    options?: {
      bypassGrace?: boolean;
      label?: string;
      drainUlt?: boolean;
      wipeSquad?: boolean;
      directHp?: boolean;
      /** Leave the player on 1 HP: an escape may bring a run to the edge, never end it. */
      nonLethal?: boolean;
    }
  ): void {
    if (this.runEnded) return;
    // Dodge i-frames beat every source, including the ones that bypass the grace timer:
    // that is what makes reading a telegraph worth more than strafing.
    if (isDodgeInvulnerable(this.dodge)) return;
    if (!options?.bypassGrace && this.damageGraceTimer > 0) return;
    this.damageGraceTimer = 0.22;

    const isShielded = this.currentHero.id === 'tarek' && this.ultimateActiveSec > 0;
    const breachMult = options?.directHp ? 1 : this.squadPerks.breachDamageMult;
    const actual = Math.round(amount * this.damageEase * (isShielded ? 0.25 : breachMult));

    if (options?.drainUlt) {
      this.ultimateCharge = Math.max(0, this.ultimateCharge - 12);
    }

    if (options?.wipeSquad && this.squadRigs.length > 0 && !isShielded) {
      this.removeSquadmate(true);
    } else if (
      !options?.directHp &&
      this.squadRigs.length > 0 &&
      !isShielded &&
      this.squadGuardSec <= 0
    ) {
      // The squad intercepts on a timer instead of a hidden 42% roll, so losing a
      // teammate is something the player can see coming and play around.
      this.squadGuardSec = squadGuardCooldownSec(this.squadRigs.length);
      this.emitFloating(new THREE.Vector3(this.playerX, 2.3, PLAYER_Z), 'SQUAD GUARD', '#38bdf8', true);
      sound.haptic(18);
      return;
    }

    this.hp = Math.max(options?.nonLethal ? 1 : 0, this.hp - actual);
    this.lastDamageSource = options?.label ? options.label.replace(/[!⚠]/g, '').trim() : 'BREACH';
    this.vfxShake.addTrauma(0.28);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
    sound.haptic(32);
    this.emitFloating(
      new THREE.Vector3(this.playerX, 2.2, PLAYER_Z),
      options?.label ? `${options.label} -${actual}` : `-${actual}`,
      '#ef4444',
      true
    );

    if (this.hp <= 0) {
      this.finishRun(false);
    }
  }

  private finishRun(victory: boolean): void {
    if (this.runEnded) return;
    this.runEnded = true;
    this.forgetPointers?.();
    const stage = this.currentStage!;

    if (victory) {
      sound.playVictory();
    }
    // Zombies still walking up the road when the clock runs out were never met, so they are not misses.
    // One that already got past the player was.
    const enemiesFaced = Math.max(this.kills, this.enemiesSpawned - this.zombies.filter((z) => !z.dying && !z.breached).length);
    const earned = calculateStageStars({
      victory,
      hpRatio: this.hp / Math.max(1, this.maxHp),
      kills: this.kills,
      enemiesSpawned: enemiesFaced,
    });
    // With the full help on, a clear opens the next stage but the last two stars wait for a normal run.
    const starsCapped = this.fullRetryHelp && earned > REQUIRED_UNLOCK_STARS;
    const starsEarned = starsCapped ? REQUIRED_UNLOCK_STARS : earned;

    const hcMult = this.hardcore ? HARDCORE_GOLD_MULTIPLIER : 1;

    const objective = getStageObjective(stage.stage);
    const objectiveComplete = this.runMode === 'campaign' && calculateObjectiveProgress(objective, {
      kills: this.kills,
      bestSquad: this.bestSquad,
      elapsedSec: this.runTime,
      bossKilled: this.bossKilledThisRun,
      maxCombo: this.maxCombo,
    }).complete;
    const objectiveBonus = calculateObjectiveGoldBonus(this.runMode, victory, objectiveComplete);
    const endlessWaveBonus =
      this.runMode === 'endless' ? endlessWaveGold(this.wave) : 0;
    const goldEarned = computeRunGold({
      mode: this.runMode,
      victory,
      kills: this.kills,
      wave: this.wave,
      maxCombo: this.maxCombo,
      hardcore: this.hardcore,
      alreadyCleared: this.alreadyCleared,
      stageRewardGold: stage.rewardGold,
      starsEarned,
      objectiveBonus,
    }) + this.killGoldEarned;
    const finalGold = Math.round((goldEarned + endlessWaveBonus) * this.mutator.goldMult);

    const bpXpEarned = Math.round(
      (this.runMode === 'endless'
        ? Math.round(30 + this.kills * 1.4)
        : victory
          ? Math.round(stage.rewardBpXp * (this.alreadyCleared ? 0.75 : 1))
          : Math.round(stage.rewardBpXp * 0.28)) * hcMult
    );

    reportFpsSummary(this.fpsSampler.getSummary());
    this.emitHud();
    const progressPct =
      this.runMode === 'campaign'
        ? Math.min(100, Math.round((this.runTime / Math.max(1, stage.durationSec)) * 100))
        : Math.min(100, this.wave * 10);
    const remainingHpPct = Math.max(0, Math.round((this.hp / Math.max(1, this.maxHp)) * 100));
    const killRatePct = computeKillRatePct(this.kills, enemiesFaced);
    this.onRunEnd({
      victory,
      stageNumber: this.runMode === 'endless' ? this.wave : stage.stage,
      mode: this.runMode,
      hardcore: this.hardcore,
      kills: this.kills,
      enemiesSpawned: enemiesFaced,
      killRatePct,
      maxCombo: this.maxCombo,
      bestSquad: this.bestSquad,
      starsEarned,
      starsCapped,
      goldEarned: finalGold,
      bpXpEarned,
      waveReached: this.wave,
      bossKilled: this.bossKilledThisRun,
      objectiveCompleted: objectiveComplete,
      elapsedSec: Math.max(1, Math.round(this.runTime)),
      progressPct,
      remainingHpPct,
      causeOfDeath: victory ? '' : this.lastDamageSource,
    });
    sound.setMusicMode('lobby');
  }

  private emitHud(): void {
    this.onHudUpdate(
      buildHudSnapshot({
        hp: this.hp,
        maxHp: this.maxHp,
        squadRigs: this.squadRigs,
        kills: this.kills,
        wave: this.wave,
        ultimateCharge: this.ultimateCharge,
        ultimateActiveSec: this.ultimateActiveSec,
        grenades: this.grenades,
        combo: this.combo,
        hardcore: this.hardcore,
        overdriveSec: this.overdriveSec,
        weaponJammedSec: this.weaponJammedSec,
        fireRateMult: this.fireRateMult,
        damageMult: this.damageMult,
        explosiveAmmo: this.explosiveAmmo,
        runMode: this.runMode,
        runTime: this.runTime,
        bestSquad: this.bestSquad,
        bossKilledThisRun: this.bossKilledThisRun,
        maxCombo: this.maxCombo,
        currentStage: this.currentStage,
        currentChapter: this.currentChapter,
        bossEntity: this.bossEntity,
        bossBanner: this.bossBannerSec > 0 ? this.bossBannerText : null,
        bossArrivalSec: this.bossArrivalSec,
        spotlightHintEn: this.spotlightHint?.en ?? null,
        spotlightHintAr: this.spotlightHint?.ar ?? null,
        playerX: this.playerX,
        playerZ: PLAYER_Z,
        camera: this.camera,
        ammo: this.ammo,
        ammoConfig: this.ammoConfig,
        dodgeReadiness: dodgeReadiness(this.dodge),
        mutator: this.mutator,
        perkReady: this.perkOfferPending,
        event: this.runEvents.hud(),
        recruitId: this.recruit && this.runTime < this.recruit.until ? this.recruit.heroId : null,
      })
    );
  }

  private tick = (now: number): void => {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.tick);

    const frameSec = (now - this.lastTs) / 1000;
    const rawDt = Math.min(0.05, frameSec);
    this.lastTs = now;
    // The real frame, not the capped step: a slow phone must read as slow or it never sheds resolution.
    const frameMs = Math.min(0.25, frameSec) * 1000;
    this.averageFrameMs += (frameMs - this.averageFrameMs) * 0.08;
    this.qualitySampleTimer += rawDt;
    if (this.qualitySampleTimer >= 2.5) {
      this.qualitySampleTimer = 0;
      if (this.postFx && this.postFxWanted && !this.postFxGuard.dropped) {
        const step = stepPostFxGuard(this.postFxGuard, this.averageFrameMs);
        this.postFxGuard = step.guard;
        if (step.drop) {
          this.applyPostFxState();
          // Visible in a capture on purpose: the drop has to be an observed event, not an inference.
          // The player can turn it back on in the settings; that is the difference between an adaptive
          // system and one that quietly takes something away.
          console.info(
            `[postfx] dropped for this session: ${this.averageFrameMs.toFixed(1)} ms average over ${POST_FX_GUARD.samplesToDrop} samples, budget ${POST_FX_GUARD.frameMsBudget} ms`
          );
        }
      }
      const currentRatio = this.renderer.getPixelRatio();
      let nextRatio = currentRatio;
      if (this.averageFrameMs > 22) nextRatio = Math.max(0.85, currentRatio - 0.1);
      else if (this.averageFrameMs < 15) nextRatio = Math.min(
        this.pixelRatioCeiling,
        window.devicePixelRatio || 1,
        currentRatio + 0.05
      );
      if (Math.abs(nextRatio - currentRatio) >= 0.04) {
        this.renderer.setPixelRatio(nextRatio);
        this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
        this.syncPostFx();
      }
    }

    if (this.paused) {
      this.renderScene();
      return;
    }

    let dt = rawDt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      dt = rawDt * 0.28;
    }
    if (this.vfxHitStop.isActive()) {
      dt = Math.min(dt, this.vfxHitStop.step(rawDt));
    }
    // Endless stops its clock for a player who has gone quiet, so idling cannot escalate them into a
    // boss they are not fighting. That rule only means anything if the whole simulation stops with it:
    // this used to gate `runTime` alone, which froze the wave while damage, kills, gold and the combo
    // kept running on the raw frame time - an idle player was paid for standing still, at wave one,
    // for as long as they stayed alive. The gate is here, before anything consumes `dt`, so a system
    // added later cannot quietly opt out of it.
    //
    // A finger resting on the screen is a player holding a lane, not a quiet one. A still finger sends
    // no pointermove, so without this the whole run would stop under somebody who is playing it.
    if (this.dragging) this.lastInputAt = this.runTime;
    this.idleNow =
      this.mode === 'combat' && this.runMode === 'endless' && isIdle(this.runTime - this.lastInputAt);
    const simDt = simulationDt(dt, { runMode: this.runMode, idle: this.idleNow });
    this.elapsed += simDt;

    if (this.mode === 'lobby') {
      // The kerb's props are downloads, and arrive some time after the lobby opens.
      this.lobbyStreet.show(this.lobbyCity);
      if (this.lobbyHeroRig) {
        animateHeroRig(this.lobbyHeroRig, this.elapsed, 0, 0, false, dt);
        this.lobbyHeroRig.root.rotation.y =
          Math.PI + this.lobbySpinOffset + Math.sin(this.elapsed * 0.45) * 0.22;
      }
      this.renderScene();
      return;
    }

    if (this.mode === 'combat' && !this.paused) {
      this.fpsSampler.recordFrameDt(rawDt);
      this.fpsReportTimer += rawDt;
      if (this.fpsReportTimer >= 2.0) {
        this.fpsReportTimer = 0;
        reportFpsSummary(this.fpsSampler.getSummary());
      }
    }

    this.updateCombat(simDt);
    // One step covers 50ms. A phone drawing 10 to 20 frames a second takes a second step for the rest,
    // or its run - clock, zombies and bosses together - plays in slow motion. Never a third: a phone
    // that is slow because of the step itself would only fall further behind.
    const lateSec = Math.min(0.05, frameSec - rawDt);
    if (lateSec > 0.001 && this.mode === 'combat' && !this.paused && !this.runEnded) {
      this.elapsed += simDt * (lateSec / rawDt);
      this.updateCombat(simDt * (lateSec / rawDt));
    }
    this.renderScene();
  };

  private updateCombat(dt: number): void {
    if (!this.heroRig || !this.currentStage) return;

    const isBulletTime = this.currentHero.id === 'elena' && this.ultimateActiveSec > 0;
    const enemyTimeScale =
      (isBulletTime ? 0.35 : 1.0) *
      (this.cryoRoundsSec > 0 ? CRYO_ENEMY_SCALE : 1) *
      this.mutator.enemySpeedMult;

    if (!this.runEnded) {
      // Campaign keeps its timer running: its stages end on it. Endless decides once, in the frame
      // loop, and hands the whole simulation the same answer.
      const idle = this.idleNow;
      // The window for boss events is the time actually elapsed this frame. While the clock is
      // stopped it is empty, so a frozen clock sitting on a 120s or 300s multiple cannot spawn a
      // boss on every frame.
      this.prevRunTime = this.runTime;
      this.runTime = advanceRunClock(this.runTime, dt, { paused: false, idle });
      if (this.cryoRoundsSec > 0) {
        this.cryoRoundsSec = Math.max(0, this.cryoRoundsSec - dt);
      }
      if (this.squadGuardSec > 0) {
        this.squadGuardSec = Math.max(0, this.squadGuardSec - dt);
      }
      if (this.squadPerks.healPulseShare > 0 && this.squadRigs.length > 0 && !this.runEnded) {
        this.squadHealPulseSec += dt;
        if (this.squadHealPulseSec >= this.squadPerks.healPulseIntervalSec) {
          this.squadHealPulseSec = 0;
          const pulse = Math.round(this.maxHp * this.squadPerks.healPulseShare);
          if (this.hp < this.maxHp) {
            this.hp = Math.min(this.maxHp, this.hp + pulse);
            this.emitFloating(new THREE.Vector3(this.playerX, 2.4, PLAYER_Z), `+${pulse} SQUAD`, '#34d399', false);
          }
        }
      }
      if (this.comboTimer > 0) {
        this.comboTimer = Math.max(0, this.comboTimer - dt);
        if (this.comboTimer === 0) this.combo = 0;
      }
      if (this.damageGraceTimer > 0) this.damageGraceTimer = Math.max(0, this.damageGraceTimer - dt);
      if (this.weaponJammedSec > 0) this.weaponJammedSec = Math.max(0, this.weaponJammedSec - dt);
      if (this.overdriveSec > 0) this.overdriveSec = Math.max(0, this.overdriveSec - dt);
      if (this.sentrySec > 0) {
        this.sentrySec = Math.max(0, this.sentrySec - dt);
        if (this.sentrySec === 0 && !this.activePerks.has('drone') && this.heroRig?.droneGroup) {
          this.heroRig.droneGroup.visible = false;
        }
      }
      if (this.spotlightHintSec > 0) {
        this.spotlightHintSec = Math.max(0, this.spotlightHintSec - dt);
        if (this.spotlightHintSec === 0) this.spotlightHint = null;
      }
      if (this.ultimateActiveSec > 0) {
        this.ultimateActiveSec = Math.max(0, this.ultimateActiveSec - dt);
        if (this.ultimateActiveSec === 0) {
          if (this.heroRig.shieldMesh) this.heroRig.shieldMesh.visible = false;
          if (this.heroRig.droneGroup && !this.activePerks.has('drone')) this.heroRig.droneGroup.visible = false;
        }
      }

      if (this.airstrikeStrikesLeft > 0) {
        this.airstrikeTimer -= dt;
        if (this.airstrikeTimer <= 0) {
          this.airstrikeStrikesLeft -= 1;
          this.airstrikeTimer = 0.35;
          const strikePos = new THREE.Vector3(
            (Math.random() - 0.5) * 5.6,
            0.2,
            PLAYER_Z - 7 - Math.random() * 20
          );
          this.spawnExplosion(strikePos, 2.0, 55, 0xf59e0b);
        }
      }

      if (this.thermobaricChargesLeft > 0) {
        this.thermobaricTimer -= dt;
        if (this.thermobaricTimer <= 0) {
          this.thermobaricChargesLeft -= 1;
          this.thermobaricTimer = 1.4;
          const living = this.zombies.filter((z) => !z.dying);
          const focusPos =
            living.length > 0
              ? living[Math.floor(Math.random() * Math.min(living.length, 3))].rig.root.position
              : new THREE.Vector3(this.playerX, 0.2, PLAYER_Z - 11);
          const strikePos = new THREE.Vector3(focusPos.x, 0.2, Math.min(PLAYER_Z - 3.5, focusPos.z));
          this.spawnExplosion(strikePos, 2.2, 90, 0xf97316);
          const radiusSq = 2.2 * 2.2;
          for (const z of this.zombies) {
            if (z.dying) continue;
            const dxB = z.rig.root.position.x - strikePos.x;
            const dzB = z.rig.root.position.z - strikePos.z;
            if (dxB * dxB + dzB * dzB <= radiusSq) {
              z.burnTimer = Math.max(z.burnTimer || 0, 2.0);
              z.burnDps = Math.max(z.burnDps || 0, (90 * 0.35) / 2);
            }
          }
        }
      }

      if (this.activePerks.has('drone') || this.sentrySec > 0) {
        this.perkDroneCooldown -= dt;
        if (this.perkDroneCooldown <= 0) {
          this.perkDroneCooldown = 0.65;
          const nearest = this.findNearestTarget(false);
          if (nearest) {
            const dDmg = getEffectiveWeaponDamage(this.currentWeapon, this.currentWeaponLevel) * 0.85;
            this.damageZombie(nearest, dDmg, false, 0, true, true);
          }
        }
      }

      if (this.currentHero.id === 'sara' && this.ultimateActiveSec > 0) {
        this.droneFireCooldown -= dt;
        if (this.droneFireCooldown <= 0) {
          this.droneFireCooldown = 0.25;
          const nearest = this.findNearestTarget(false);
          if (nearest) {
            this.damageZombie(nearest, 7.5, true, 0, true);
          }
        }
      }
    }

    const keySpeed = this.currentHero.moveSpeed;
    if (this.keysPressed.has('ArrowLeft') || this.keysPressed.has('KeyA')) {
      this.targetPlayerX = Math.max(-LANE_HALF_WIDTH, this.targetPlayerX - keySpeed * dt);
    }
    if (this.keysPressed.has('ArrowRight') || this.keysPressed.has('KeyD')) {
      this.targetPlayerX = Math.min(LANE_HALF_WIDTH, this.targetPlayerX + keySpeed * dt);
    }

    // Space / Shift fires a dodge; the direction follows the input, or the far side of the
    // road when the player is standing still.
    if (
      (this.keysPressed.has('Space') || this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight')) &&
      canDodge(this.dodge)
    ) {
      const leftHeld = this.keysPressed.has('ArrowLeft') || this.keysPressed.has('KeyA');
      const rightHeld = this.keysPressed.has('ArrowRight') || this.keysPressed.has('KeyD');
      this.requestDodge(leftHeld ? -1 : rightHeld ? 1 : this.playerX >= 0 ? -1 : 1);
    }
    tickDodge(this.dodge, dt);

    const prevX = this.playerX;
    this.playerX = THREE.MathUtils.lerp(
      this.playerX,
      THREE.MathUtils.clamp(this.targetPlayerX, -LANE_HALF_WIDTH, LANE_HALF_WIDTH),
      Math.min(1, dt * 16)
    );
    if (this.dodge.activeSec > 0) {
      // Applied after the smoothing so the dash is crisp instead of lerped away.
      this.playerX = THREE.MathUtils.clamp(
        this.playerX + dodgeVelocityX(this.dodge) * dt,
        -LANE_HALF_WIDTH,
        LANE_HALF_WIDTH
      );
      this.targetPlayerX = this.playerX;
    }
    this.playerVelX = (this.playerX - prevX) / Math.max(dt, 0.001);
    this.heroRig.root.position.x = this.playerX;
    this.aimTorch();
    this.weather?.update(dt);

    const segLen = 24;
    for (const seg of this.roadSegments) {
      seg.position.z += ROAD_SPEED * enemyTimeScale * dt;
      if (seg.position.z > 30) {
        seg.position.z -= segLen * this.roadSegments.length;
      }
      const oh = seg.getObjectByName('overhead');
      if (oh) oh.visible = seg.position.z < PLAYER_Z - 4;
    }

    // Spawn waves, scripted mid-stage Horde Surge, tactical events & Boss
    if (!this.runEnded) {
      const stage = this.currentStage;

      this.startDueEvent(stage.durationSec);
      this.runEvents.update(dt, enemyTimeScale);

      // Gates, barrels and crates wait for an event to finish: one thing to read at a time.
      if (!this.runEvents.active) this.nextEventTimer -= dt;
      if (this.nextEventTimer <= 0 && (this.runMode === 'endless' || this.runTime < stage.durationSec - 6)) {
        const encounterStage = this.runMode === 'endless' ? Math.min(15, this.wave) : stage.stage;
        const encounterProfile = getStageEncounterProfile(encounterStage);
        this.nextEventTimer = encounterProfile.eventIntervalMin +
          Math.random() * (encounterProfile.eventIntervalMax - encounterProfile.eventIntervalMin);
        this.spawnTacticalEvent();
      }

      if (!this.bossSpawned && (this.runMode === 'endless' || this.runTime < stage.durationSec - 4.5)) {
        this.nextChargerAmbushTimer -= dt * enemyTimeScale;
        if (this.nextChargerAmbushTimer <= 0) {
          const activeCity =
            this.runMode === 'campaign' ? findCityForCampaignStage(stage.stage) : null;
          this.nextChargerAmbushTimer = activeCity
            ? activeCity.ambushIntervalSec
            : CAIRO_CHARGER_AMBUSH_INTERVAL_SEC;
          // Target the nearest lane to the player so no stationary lane is an AFK blind spot, and
          // armor the full Ambush wave frontally so stationary shotgun bursts cannot erase
          // it head-on. Shifting one lane sideways dodges the telegraphed charge and opens a flank.
          const laneX = pickNearestAmbushLane(this.playerX);
          // The ambush carries its own ladder: walkers from stage 1, runners from 2, the charger
          // from 4. Without this the charge lands on the first second of stage 1 no matter what
          // the formations do, which is what made every kind look like it debuted at once.
          const ambushStage = this.runMode === 'endless' ? Math.min(15, this.wave) : stage.stage;
          const ambushKinds = ambushKindsFor(ambushStage);
          if (ambushKinds.includes('charger')) {
            this.spawnLaneHazard(laneX, CHARGER_HIT_HALF_WIDTH + 0.04, 0, AMBUSH_TELEGRAPH_SEC);
          }
          const ambushOffsets = [-0.45, 0.45, 0];
          ambushKinds.forEach((kind, index) => {
            const offset = ambushOffsets[index] ?? 0;
            const zPos = kind === 'charger' ? -23.5 : -20.5 - index * 0.6;
            const unit = this.spawnZombie(
              kind as ZombieArchetype,
              kind === 'charger'
                ? laneX
                : THREE.MathUtils.clamp(laneX + offset, -LANE_HALF_WIDTH + 0.4, LANE_HALF_WIDTH - 0.4),
              zPos
            );
            unit.ambushArmored = true;
          });
        }
      }

      this.nextSpawnTimer -= dt;
      const endlessWave = endlessClockAt(this.runTime).wave;
      if (this.runMode === 'endless' && endlessWave > this.wave) {
        this.wave = endlessWave;
        // A new wave re-arms the escape cap. Without this the cap is spent once and every later
        // escape in the run costs nothing, which is a free pass to leak for the rest of the run.
        this.leakDamageThisStage = 0;
        this.emitFloating(new THREE.Vector3(this.playerX, 2.7, PLAYER_Z), `WAVE ${this.wave}!`, '#38bdf8', true);
        const nextMutator = this.runTwist ?? mutatorForWave(this.wave);
        if (nextMutator.id !== this.mutator.id) {
          this.mutator = nextMutator;
          if (nextMutator.noReload) {
            this.ammo = createAmmoState(this.ammoConfig);
          }
          this.emitFloating(
            new THREE.Vector3(this.playerX, 3.1, PLAYER_Z),
            nextMutator.labelEn,
            nextMutator.colorHex,
            true
          );
          sound.haptic([20, 40, 20]);
        }
      }

      // Bosses come from the clock's cadence, not from the wave number, and not only when the wave
      // turns over: a boss due at 120s must appear at 120s, not at the next 20s wave boundary.
      if (!this.runEnded && this.runMode === 'endless') {
        for (const event of bossEventsBetween(this.prevRunTime, this.runTime)) {
          const boss = this.spawnZombie('boss', 0, -42, event.kind);
          // The clock says which boss this is; the phase table needs it to know what escort it
          // brings, and Endless used to throw that away here.
          boss.bossEndlessKind = event.kind;
          boss.bossEndlessMark = event.mark;
          this.presentBossArrival(boss, event.kind, event.mark);
          sound.setMusicMode('boss');
          sound.haptic(event.kind === 'main' ? [60, 40, 80] : [40, 30, 60]);
        }
      }

      if (this.nextSpawnTimer <= 0) {
        const shouldSpawnMore =
          this.runMode === 'endless' || this.runTime < stage.durationSec - 3;
        const tactical = calculateTacticalProfile({
          stage: stage.stage,
          wave: this.wave,
          elapsedSec: this.runTime,
          durationSec: stage.durationSec,
          hpRatio: this.hp / Math.max(1, this.maxHp),
          squadCount: 1 + this.squadRigs.length,
          weaponDps: this.playerDps(),
          killsPerMinute: this.runTime > 0 ? (this.kills / this.runTime) * 60 : 0,
          activeEnemies: this.zombies.filter((z) => !z.dying).length,
          hardcore: this.hardcore,
        });
        // An event brings its own trouble, so the ordinary stream thins while one is running.
        const spawnInterval = tactical.spawnInterval *
          (this.runMode === 'campaign' && !this.hardcore ? stageEase(stage.stage).pace : 1) *
          (this.runEvents.active ? 1.4 : 1);
        if (shouldSpawnMore && this.zombies.length < tactical.maxAlive) {
          // Spawn a designed group instead of one rolled enemy at a time: the shield wall in
          // front of casters, the two-lane charge, the armoured line. Formation beats cluster
          // size because it is what makes the archetypes readable.
          const plan = planFormation({
            stage: stage.stage,
            wave: this.wave,
            roll: Math.random(),
            maxUnits: Math.min(tactical.clusterSize, tactical.maxAlive - this.zombies.length),
            armoredBias: this.mutator.armoredBias,
            casterBias: this.mutator.casterBias,
          });
          const laneLimit = LANE_HALF_WIDTH - 0.55;
          for (const unit of plan.units) {
            // Closer than the old -39 to -45: at 3 units a second that was 15 seconds of walking
            // before an enemy could touch the player, which the auto-fire used to delete in full.
            this.spawnZombie(
              unit.type as ZombieArchetype,
              THREE.MathUtils.clamp(unit.laneOffset * laneLimit, -laneLimit, laneLimit),
              unit.zOffset
            );
          }
          // Charge the cadence per zombie, not per formation: a group of 5 every 0.92s fed the lane
          // ~5.4 enemies a second while the best weapons kill under 1, which is unwinnable by play.
          this.nextSpawnTimer = spawnInterval * Math.max(1, plan.units.length);
        } else if (shouldSpawnMore) {
          // Do not bank a negative timer while the alive-enemy ceiling is reached.
          this.nextSpawnTimer = spawnInterval;
        }
      }

      if (this.runMode === 'campaign' && this.runTime >= stage.durationSec - 3) {
        if (stage.hasBoss && !this.bossSpawned) {
          this.bossSpawned = true;
          this.spawnZombie('boss', 0, -30);
          sound.setMusicMode('boss');
          sound.haptic([40, 30, 60]);
          this.emitFloating(
            new THREE.Vector3(0, 3.4, -18),
            `⚠ ${this.currentChapter.bossNameEn}`,
            '#ef4444',
            true
          );
        } else if (!stage.hasBoss && this.runTime >= stage.durationSec) {
          const remaining = this.zombies.filter((z) => !z.dying);
          if (remaining.length === 0 || this.runTime >= stage.durationSec + 6) {
            this.finishRun(true);
          }
        }
      }
    }

    const targetObj = this.findBestAimPoint();
    let aimAngleY = 0;
    if (targetObj) {
      const dx = targetObj.x - this.playerX;
      const dz = targetObj.z - PLAYER_Z;
      aimAngleY = THREE.MathUtils.clamp(Math.atan2(-dx, -dz), -0.45, 0.45);
    }

    animateHeroRig(this.heroRig, this.elapsed, this.playerVelX, aimAngleY, !this.runEnded, dt);

    placeSquadRigs(this.squadRigs, {
      playerX: this.playerX,
      playerZ: PLAYER_Z,
      elapsed: this.elapsed,
      playerVelX: this.playerVelX,
      aimAngleY,
      running: !this.runEnded,
      dt,
      laneHalfWidth: LANE_HALF_WIDTH,
    });

    // Auto-fire blocked only if player walked into a RED TRAP gate (weapon jammed 2s)!
    this.tickWeaponAmmo(dt);

    // Auto-fire, gated on the magazine. Unlimited rounds gave the player a fixed kill rate, so the
    // lane either never filled or could never be recovered and where the fire went could not
    // matter. The squad fires on the same trigger pull, so a squad is not a way around the magazine.
    this.shotClockSec += dt;
    if (!this.runEnded && targetObj && this.weaponJammedSec <= 0) {
      this.fireCooldown -= dt;
      if (this.fireCooldown <= 0 && consumeRound(this.ammo)) {
        const tarekBoost = this.currentHero.id === 'tarek' && this.ultimateActiveSec > 0 ? 2.6 : 1.0;
        const overdriveBoost = this.overdriveSec > 0 ? 1.9 : 1.0;
        const rof = this.currentWeapon.fireRate * this.fireRateMult * tarekBoost * overdriveBoost;
        this.fireCooldown = 1 / Math.max(1, rof);
        // Measure what the gun delivers, not what the buffs asked for.
        if (this.lastShotAtSec >= 0) {
          // A jam, an empty lane or the run ending leaves a long gap; folding that into the average
          // would make the next bullet charge a whole step, so it restarts the measurement instead.
          this.shotIntervalSec = nextShotInterval(this.shotIntervalSec, this.shotClockSec - this.lastShotAtSec, rof);
        }
        this.lastShotAtSec = this.shotClockSec;
        const deliveredRof = deliveredFireRate(rof, this.shotIntervalSec);
        this.fireFromRig(this.heroRig, aimAngleY, false, deliveredRof);
        // Squadmates spread across the lane instead of stacking on the hero's line.
        const squadOffsets = squadAimOffsets(this.squadRigs.length);
        this.squadRigs.forEach((sq, i) => this.fireFromRig(sq, aimAngleY + squadOffsets[i], true, deliveredRof));
        if (this.ammo.inMagazine <= 0) this.beginReload();
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.heroRig.muzzleFlash.visible = false;
        this.heroRig.muzzleLight.intensity = 0;
        this.squadRigs.forEach((sq) => {
          sq.muzzleFlash.visible = false;
          sq.muzzleLight.intensity = 0;
        });
      }
    }

    // Update bullets: Zombies FIRST, then Barrels, Crates, and Gates ALWAYS PIERCE!
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.mesh.position.addScaledVector(b.vel, dt);
      b.life -= dt;
      let remove = b.life <= 0;

      if (!remove) {
        for (const z of this.zombies) {
          if (z.dying || b.hitIds.has(z.id)) continue;
          const dx = b.mesh.position.x - z.rig.root.position.x;
          const dz = b.mesh.position.z - z.rig.root.position.z;
          const r = z.radius + 0.36;
          if (dx * dx + dz * dz <= r * r) {
            b.hitIds.add(z.id);
            this.damageZombie(
              z,
              b.damage,
              b.crit,
              b.knockback,
              b.isArmorPiercing || b.explosive,
              false,
              b.originX
            );
            if (b.explosive) {
              this.spawnExplosion(b.mesh.position, 2.3, b.damage * 0.5, 0xff6b35);
            }
            b.pierceLeft -= 1;
            if (b.pierceLeft <= 0) {
              remove = true;
              break;
            }
          }
        }
      }

      if (!remove) {
        // Hero gates carry a lock in front of the reward: shots land on the lock
        // until it breaks, which is what makes taking the teammate cost ammo.
        if (!remove) {
          for (const gate of this.gates) {
            if (gate.triggered || gate.lockHp === undefined || gate.lockHp <= 0) continue;
            const gdx = b.mesh.position.x - gate.x;
            const gdz = b.mesh.position.z - gate.z;
            const reach = gate.width * 0.5;
            if (gdx * gdx + gdz * gdz > reach * reach) continue;
            const lock = applyLockDamage(gate.lockHp, b.damage);
            gate.lockHp = lock.remaining;
            this.spawnHitParticles(b.mesh.position, 0xfbbf24, 2);
            if (lock.broken) {
              // An open lock is a teammate won, whatever the charge under it still read.
              gate.value = Math.max(1, gate.value);
              this.emitFloating(
                new THREE.Vector3(gate.x, 2.6, gate.z),
                `${(gate.heroId || 'HERO').toUpperCase()} UNLOCKED!`,
                '#34d399',
                true
              );
              sound.playGateBuff(true);
            }
            this.redrawGateCanvas(gate);
            remove = true;
            break;
          }
        }

        for (const br of this.barrels) {
          if (br.exploded) continue;
          const dx = b.mesh.position.x - br.x;
          const dz = b.mesh.position.z - br.z;
          if (dx * dx + dz * dz < 1.0) {
            br.hp -= b.damage;
            this.spawnHitParticles(b.mesh.position, 0xfacc15, 3);
            if (br.hp <= 0) {
              br.exploded = true;
              this.combatGroup.remove(br.mesh);
              const blastDmg = getEffectiveWeaponDamage(this.currentWeapon, this.currentWeaponLevel) * 5.5;
              // Explosions already bypass riot shields and armour plating, so a barrel is the
              // answer to a shield wall. 4.2m is the plan's radius: wide enough to strip a
              // phalanx, tight enough that it is not a free clear.
              this.spawnExplosion(new THREE.Vector3(br.x, 0.5, br.z), 4.2, blastDmg, 0xff5722, true);
              this.chainDetonateBloaters(br.x, br.z);
            }
            remove = true;
            break;
          }
        }
      }

      const goal = this.runEvents.target;
      if (!remove && goal && Math.abs(b.mesh.position.z - goal.z) < 0.8 && Math.abs(b.mesh.position.x - goal.x) < goal.radius) {
        this.runEvents.hit(b.damage);
        remove = true;
      }

      if (!remove) {
        for (const cr of this.crates) {
          if (cr.broken) continue;
          const dx = b.mesh.position.x - cr.x;
          const dz = b.mesh.position.z - cr.z;
          if (dx * dx + dz * dz < 1.35) {
            cr.hp -= b.damage;
            cr.hpBarFill.scale.x = Math.max(0.01, cr.hp / cr.maxHp);
            this.spawnHitParticles(b.mesh.position, 0x38bdf8, 3);
            if (cr.hp <= 0) {
              cr.broken = true;
              this.combatGroup.remove(cr.group);
              const pickup = rollPickup(Math.random());
              if (pickup.id === 'grenade') {
                this.grenades = Math.min(3, this.grenades + 1);
              } else if (pickup.id === 'overdrive') {
                this.overdriveSec = Math.max(this.overdriveSec, pickup.durationSec);
              } else if (pickup.id === 'cryo') {
                this.cryoRoundsSec = Math.max(this.cryoRoundsSec, pickup.durationSec);
              } else if (pickup.id === 'sentry') {
                this.sentrySec = Math.max(this.sentrySec, pickup.durationSec);
                if (this.heroRig?.droneGroup) this.heroRig.droneGroup.visible = true;
              } else {
                const heal = Math.round(this.maxHp * REPAIR_HEAL_SHARE);
                this.hp = Math.min(this.maxHp, this.hp + heal);
              }
              sound.playGateBuff(true);
              this.emitFloating(
                new THREE.Vector3(cr.x, 2.2, cr.z),
                pickup.labelEn,
                pickup.colorHex,
                true
              );
            }
            remove = true;
            break;
          }
        }
      }

      // Pierce gates cleanly — NEVER stop bullets from hitting zombies behind gates!
      if (!remove) {
        for (const g of this.gates) {
          if (g.triggered || b.hitIds.has(g.id)) continue;
          if (
            Math.abs(b.mesh.position.z - g.z) < 0.85 &&
            Math.abs(b.mesh.position.x - g.x) < g.width * 0.48
          ) {
            b.hitIds.add(g.id);
            // Charge by the weapon's fire profile, not by how many bullets happen to be in the air:
            // a five-pellet pull charges the same as a single-pellet pull. Squad bullets come back
            // at weight 0, so this per-bullet call is the whole charge model and there is no
            // second place that adds charge the rate function does not know about.
            const hit = applyBulletToGate({
              step: g.step,
              kind: g.kind,
              value: g.value,
              pellets: b.pellets,
              fireRate: b.fireRate,
              squad: b.isSquad,
            });
            if (hit.charge > 0) {
              g.value = hit.value;
              // One trigger pull's charge, recovered from the per-bullet charge the hit reports: a
              // shotgun splits it across pellets, so multiplying back gives the pull, not the pellet.
              g.pullCharge = hit.charge * Math.max(1, b.pellets || 1);
              g.pulse = 1.0;
              this.redrawGateCanvas(g);
              this.spawnHitParticles(b.mesh.position, gateAppliedValue(g.value) >= 0 ? 0x10b981 : 0xf87171, 2);
            }
          }
        }
      }

      if (remove) {
        this.combatGroup.remove(b.mesh);
        disposeTransientRoot(b.mesh, [this.bulletGeo], [this.bulletMatNormal, this.bulletMatCrit, this.bulletMatExplosive]);
        this.bullets.splice(i, 1);
      }
    }

    // Move Gates, Barrels, Crates at unified ROAD_SPEED
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.z += ROAD_SPEED * enemyTimeScale * dt;
      g.group.position.z = g.z;
      if (g.pulse > 0) {
        g.pulse = Math.max(0, g.pulse - dt * 8);
        g.panelMesh.scale.setScalar(1 + g.pulse * 0.08);
      }
      // The bar eases toward the charge for the few frames after a hit, and the panel is only
      // repainted while it is still moving - a canvas texture upload every frame would cost more than
      // the animation is worth.
      {
        const chargeTarget = gateChargeFill(g.chargeStart, g.value, gateChargeCeiling(g.kind));
        const shown = Number.isFinite(g.displayCharge) ? (g.displayCharge as number) : chargeTarget;
        if (shown !== chargeTarget) {
          const next = gateChargeEase(shown, chargeTarget, dt);
          g.displayCharge = next;
          if (!g.triggered) this.redrawGateCanvas(g);
        }
      }
      if (g.z > PLAYER_Z + 5) {
        this.combatGroup.remove(g.group);
        disposeTransientRoot(g.group);
        this.gates.splice(i, 1);
      }
    }

    // Resolve triggered gate(s) closest to playerX first so walking down center x=0 collects one
    // gate while immediately locking its pair sibling.
    let g: GateEntity | null;
    while ((g = pickTriggeredGate(this.gates, this.playerX, PLAYER_Z)) !== null) {
      if (g.lockHp !== undefined && g.lockHp > 0) {
        // A locked hero gate is not taken by walking into it: shoot the lock first.
        g.triggered = true;
        this.emitFloating(
          new THREE.Vector3(this.playerX, 2.5, PLAYER_Z),
          gateText('lockedShootIt', this.language === 'ar'),
          '#fbbf24',
          true
        );
        continue;
      }
      g.triggered = true;
      if (g.pairId !== undefined) {
        for (const sibling of this.gates) {
          if (sibling !== g && sibling.pairId === g.pairId && !sibling.triggered) {
            sibling.triggered = true;
            sibling.topGlowMat.color.setHex(0x475569);
            const sibMat = sibling.panelMesh.material;
            if (sibMat instanceof THREE.MeshBasicMaterial) sibMat.opacity = 0.2;
          }
        }
      }
      // Resolve at the number the board showed. Reading the raw value let a gate display "0" in
      // green and then hand out TRAP JAM because the unrounded charge was still negative.
      const appliedValue = gateAppliedValue(g.value);
      const pos = appliedValue >= 0;
      sound.playGateBuff(pos);
      sound.haptic(pos ? 15 : 35);

      if (g.kind === 'trap') {
        if (pos) {
          this.damageMult = THREE.MathUtils.clamp(this.damageMult + 0.3, 0.65, 1.75);
          this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), 'JACKPOT +30% DMG!', '#10b981', true);
        } else {
          this.weaponJammedSec = 2.0;
          this.damagePlayer(35, { bypassGrace: true, label: 'TRAP JAM!' });
        }
      } else if (g.kind === 'firerate') {
        this.fireRateMult = THREE.MathUtils.clamp(this.fireRateMult + appliedValue / 100, 0.65, 1.65);
        this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), pos ? 'FIRE RATE UP!' : 'FIRE RATE DOWN!', pos ? '#10b981' : '#ef4444', true);
      } else if (g.kind === 'damage') {
        this.damageMult = THREE.MathUtils.clamp(this.damageMult + appliedValue / 100, 0.65, 1.7);
        this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), pos ? 'DAMAGE UP!' : 'DAMAGE DOWN!', pos ? '#10b981' : '#ef4444', true);
      } else if (g.kind === 'squad') {
        if (appliedValue > 0) {
          const before = this.squadRigs.length;
          this.addSquadmate(g.cardHeroId);
          if (!g.heroId) for (let s = 1; s < appliedValue; s++) this.addSquadmate();
          // Another gate on the road may still show whoever has just joined.
          for (const other of this.gates) {
            if (other.triggered || !this.squadRigs.some((r) => this.squadRigHero.get(r) === other.cardHeroId)) continue;
            other.cardHeroId = this.nextSquadmate().id;
            if (other.heroId) other.heroId = other.cardHeroId;
            this.redrawGateCanvas(other);
          }
          const added = this.squadRigs.length - before;
          if (added > 0) {
            this.emitFloating(
              new THREE.Vector3(this.playerX, 2.5, PLAYER_Z),
              `+${added} SQUAD (${1 + this.squadRigs.length}/5)!`,
              '#10b981',
              true
            );
          } else {
            this.damageMult = THREE.MathUtils.clamp(this.damageMult + 0.05, 0.65, 1.7);
            this.emitFloating(
              new THREE.Vector3(this.playerX, 2.5, PLAYER_Z),
              'MAX SQUAD 5/5 · +5% DMG!',
              '#fbbf24',
              true
            );
          }
        } else if (appliedValue < 0) {
          const loseCount = Math.abs(appliedValue);
          let lostAny = false;
          for (let s = 0; s < loseCount; s++) {
            if (this.removeSquadmate(true)) {
              lostAny = true;
            }
          }
          if (!lostAny) {
            this.damagePlayer(24, { bypassGrace: true, label: 'RED GATE!' });
          } else {
            this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), `-${loseCount} SQUAD!`, '#ef4444', true);
          }
        } else {
          // The board reads 0, so the gate neither gives nor takes a squadmate.
          this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), '0 SQUAD · NO CHANGE', '#94a3b8', true);
        }
      } else if (g.kind === 'heal') {
        this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * (Math.max(15, appliedValue) / 100)));
        this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), 'MEDKIT HEAL!', '#10b981', true);
      } else if (g.kind === 'explosive') {
        if (pos) {
          this.explosiveAmmo = true;
          this.emitFloating(new THREE.Vector3(this.playerX, 2.5, PLAYER_Z), 'BLAST AMMO!', '#10b981', true);
        } else {
          this.damagePlayer(20, { bypassGrace: true, label: 'MISFIRE!' });
        }
      }

      this.combatGroup.remove(g.group);
      disposeTransientRoot(g.group);
      const idx = this.gates.indexOf(g);
      if (idx > -1) this.gates.splice(idx, 1);
    }

    for (let i = this.barrels.length - 1; i >= 0; i--) {
      const br = this.barrels[i];
      if (br.exploded) {
        disposeTransientRoot(br.mesh);
        this.barrels.splice(i, 1);
        continue;
      }
      br.z += ROAD_SPEED * enemyTimeScale * dt;
      br.mesh.position.z = br.z;
      if (br.z > PLAYER_Z + 4) {
        this.combatGroup.remove(br.mesh);
        disposeTransientRoot(br.mesh);
        this.barrels.splice(i, 1);
      }
    }

    for (let i = this.crates.length - 1; i >= 0; i--) {
      const cr = this.crates[i];
      if (cr.broken) {
        disposeTransientRoot(cr.group);
        this.crates.splice(i, 1);
        continue;
      }
      cr.z += ROAD_SPEED * enemyTimeScale * dt;
      cr.group.position.z = cr.z;
      if (cr.z > PLAYER_Z + 4) {
        this.combatGroup.remove(cr.group);
        disposeTransientRoot(cr.group);
        this.crates.splice(i, 1);
      }
    }

    // Grenades & Spitter Acid Glob projectiles
    for (let i = this.grenadesInFlight.length - 1; i >= 0; i--) {
      const gr = this.grenadesInFlight[i];
      gr.t += dt / gr.duration;
      const p = Math.min(1, gr.t);
      gr.mesh.position.lerpVectors(gr.startPos, gr.targetPos, p);
      gr.mesh.position.y += Math.sin(p * Math.PI) * (gr.isAcidSpit ? 2.6 : 4.2);
      gr.mesh.rotation.x += dt * 12;
      if (p >= 1) {
        this.combatGroup.remove(gr.mesh);
        disposeTransientRoot(gr.mesh);
        if (gr.isAcidSpit) {
          const rad = gr.acidRadius ?? 1.45;
          const dmg = gr.acidDamage ?? Math.round(this.normalMaxHp * 0.16);
          const dx = this.playerX - gr.targetPos.x;
          const dz = PLAYER_Z - gr.targetPos.z;
          if (dx * dx + dz * dz <= rad * rad) {
            this.damagePlayer(dmg, { bypassGrace: true, directHp: true, label: '☣ ACID HIT!' });
          }
          this.spawnAcidPool(gr.targetPos.x, gr.targetPos.z, rad);
          this.particlePool.spawnBurst({ x: gr.targetPos.x, y: 0.35, z: gr.targetPos.z, kind: 'acid', count: 12, speed: 5.5 });
        } else {
          const dmg = getEffectiveWeaponDamage(this.currentWeapon, this.currentWeaponLevel) * 8.0;
          this.spawnExplosion(gr.targetPos, 5.5, dmg, 0xf97316, true);
        }
        this.grenadesInFlight.splice(i, 1);
      }
    }

    // Ground telegraphs (Spitter circles, Boss Safe-Pocket circles, Boss Lane Smash)
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      hz.timer -= dt;
      const progress = 1 - Math.max(0, hz.timer / hz.maxTimer);
      updateRoadMark(hz.mesh, this.elapsed, progress);

      if (hz.timer <= 0 && !hz.detonated) {
        hz.detonated = true;
        if (hz.shape === 'circle') {
          const dx = this.playerX - hz.x;
          const dz = PLAYER_Z - hz.z;
          if (dx * dx + dz * dz <= hz.radius * hz.radius) {
            this.damagePlayer(hz.damage, { bypassGrace: true, label: 'DIRECT HIT!' });
          }
          if (hz.leavesAcidPool) {
            this.spawnAcidPool(hz.x, hz.z, hz.radius * 0.92);
          }
          this.spawnHitParticles(new THREE.Vector3(hz.x, 0.4, hz.z), hz.leavesAcidPool ? 0x84cc16 : 0xef4444, 10);
        } else {
          // Full lane smash! A lane hazard with no damage is a telegraph, not a hit: the ambush's
          // own charger does the damage, so the lane only hurts the player who is standing in it.
          if (hz.damage > 0 && Math.abs(this.playerX - hz.x) <= hz.radius) {
            this.damagePlayer(hz.damage, { bypassGrace: true, label: hz.label || 'BOSS SMASH!', wipeSquad: true });
          }
          this.spawnHitParticles(new THREE.Vector3(hz.x, 0.5, PLAYER_Z), 0xef4444, 14);
          this.createShockwave(hz.x, PLAYER_Z, hz.radius * 1.4, 0xef4444);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.36);
        }
        this.combatGroup.remove(hz.mesh);
        disposeTransientRoot(hz.mesh);
        this.hazards.splice(i, 1);
      }
    }

    // Persistent Toxic Acid Pools (4.0s hazard on road with bubbling VFX & clear burn alert)
    for (let i = this.acidPools.length - 1; i >= 0; i--) {
      const pool = this.acidPools[i];
      pool.life -= dt;
      pool.tickTimer -= dt;
      updateRoadMark(pool.mesh, this.elapsed);
      if (Math.random() < dt * 7) {
        this.particlePool.spawnBurst({
          x: pool.x + (Math.random() - 0.5) * pool.radius,
          y: 0.15,
          z: pool.z + (Math.random() - 0.5) * pool.radius,
          kind: 'acid',
          count: 2,
          speed: 2.2,
          lifeSec: 0.35,
        });
      }
      if (pool.tickTimer <= 0) {
        pool.tickTimer = 0.45;
        const dx = this.playerX - pool.x;
        const dz = PLAYER_Z - pool.z;
        if (dx * dx + dz * dz <= pool.radius * pool.radius) {
          sound.playGateBuff(false);
          this.damagePlayer(10, { directHp: true, label: '☣ ACID BURN!' });
        }
      }
      if (pool.life <= 0) {
        this.combatGroup.remove(pool.mesh);
        disposeTransientRoot(pool.mesh);
        this.acidPools.splice(i, 1);
      }
    }

    if (this.bossBannerSec > 0) {
      this.bossBannerSec = Math.max(0, this.bossBannerSec - dt);
      if (this.bossBannerSec <= 0) this.bossBannerText = null;
    }
    if (this.bossArrivalSec > 0) this.bossArrivalSec = Math.max(0, this.bossArrivalSec - dt);

    // Update Zombies
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      if (z.knockbackCd > 0) z.knockbackCd = Math.max(0, z.knockbackCd - dt);
      if (z.flinch > 0) z.flinch = Math.max(0, z.flinch - dt * 9);

      if (z.burnTimer && z.burnTimer > 0 && !z.dying) {
        z.burnTimer -= dt;
        const bDmg = (z.burnDps || 4) * dt;
        if (z.type === 'boss') {
          const bossKind: BossKind = this.bossKindFor(z);
          const floored = applyBossDamageWithPhaseFloor({
            kind: bossKind,
            phase: z.bossPhase ?? 1,
            currentHp: z.hp,
            maxHp: z.maxHp,
            rawDamage: bDmg,
            phaseElapsedSec: z.bossPhaseElapsed ?? 0,
          });
          z.hp = floored.nextHp;
          if (floored.capped) z.bossPhaseShielded = true;
        } else {
          z.hp -= bDmg;
        }
        if (z.rig.hpBarFill) z.rig.hpBarFill.scale.x = Math.max(0.01, z.hp / z.maxHp);
        if (z.hp <= 0) {
          // A death by burning is a fire hit, not a plain one.
          this.damageZombie(z, 1, false, 0, true, true, undefined, 'burn');
          continue;
        }
      }
      if (z.hitFlashTimer > 0) {
        z.hitFlashTimer -= dt;
        if (z.hitFlashTimer <= 0) {
          z.rig.hitMeshes.forEach((m, idx) => {
            const mat = m.material as THREE.MeshStandardMaterial;
            if (mat.emissive) mat.emissive.setHex(z.rig.originalEmissives[idx] || 0);
          });
        }
      }

      if (z.dying) {
        z.deathTimer -= dt;
        z.deathElapsed = (z.deathElapsed ?? 0) + dt;
        z.rig.mixer?.update(dt);
        z.rig.root.position.addScaledVector(z.deathVel, dt);
        z.deathVel.y -= 16 * dt;
        if (z.rig.root.position.y < 0.1) {
          z.rig.root.position.y = 0.1;
          z.deathVel.y = 0;
          z.deathVel.multiplyScalar(0.82);
        }
        // A body falls once and lies still. The old code added the spin every frame with no cap, which
        // is why they rolled along the road with half of themselves under it: see deathFall.ts.
        const fall = deathFallPose(z.deathElapsed ?? 0, z.deathSpin.x, DEATH_FALL_SEC);
        z.rig.root.rotation.x = fall.pitch;
        z.rig.root.rotation.z = fall.roll;
        z.rig.root.position.y = deathGroundY(z.rig.root.position.y);
        // Fade out where it fell instead of vanishing on a frame boundary.
        const fade = Math.min(1, Math.max(0, z.deathTimer / 0.45));
        if (fade < 1) {
          z.rig.hitMeshes.forEach((m) => {
            const mat = m.material as THREE.MeshStandardMaterial;
            if (mat) mat.opacity = fade;
          });
        }
        if (z.deathTimer <= 0) {
          this.releaseZombie(z);
          this.zombies.splice(i, 1);
        }
        continue;
      }

      const dx = this.playerX - z.rig.root.position.x;
      const distZ = PLAYER_Z - z.rig.root.position.z;
      const moveDt = dt * enemyTimeScale;

      // CHARGER special behavior: lock lane -> 1.0s red laser telegraph -> rocket rush!
      if (z.type === 'charger') {
        if (z.chargeState === 'approach') {
          z.rig.root.position.z += z.speed * moveDt;
          if (!z.ambushArmored) {
            z.rig.root.position.x += THREE.MathUtils.clamp(dx, -1, 1) * 1.8 * moveDt;
          }
          if (z.rig.root.position.z >= -16) {
            z.chargeState = 'telegraph';
            z.chargeTimer = 1.0;
            const beam = createLaneWarning(0.75, 26);
            beam.position.set(z.rig.root.position.x, 0.08, z.rig.root.position.z + 13);
            this.combatGroup.add(beam);
            z.chargeBeam = beam;
            this.emitFloating(
              new THREE.Vector3(z.rig.root.position.x, 2.4, z.rig.root.position.z),
              '⚠ CHARGE!',
              '#ef4444',
              true
            );
          }
        } else if (z.chargeState === 'telegraph') {
          z.chargeTimer = (z.chargeTimer || 0) - moveDt;
          if (z.chargeBeam) {
            updateRoadMark(z.chargeBeam, this.elapsed, 1 - Math.max(0, z.chargeTimer ?? 0));
          }
          if ((z.chargeTimer || 0) <= 0) {
            z.chargeState = 'charging';
            if (z.chargeBeam) {
              this.combatGroup.remove(z.chargeBeam);
              disposeTransientRoot(z.chargeBeam);
              z.chargeBeam = undefined;
            }
          }
        } else if (z.chargeState === 'charging') {
          z.rig.root.position.z += 23.5 * moveDt;
          if (isChargerHit(this.playerX, z.rig.root.position.x, PLAYER_Z - z.rig.root.position.z)) {
            this.damagePlayer(z.damage, { bypassGrace: true, label: 'CHARGER SMASH!', wipeSquad: true });
            z.chargeState = 'done';
          }
          if (z.rig.root.position.z > PLAYER_Z + 4) {
            this.releaseZombie(z);
            this.zombies.splice(i, 1);
            continue;
          }
        } else {
          z.rig.root.position.z += 16 * moveDt;
          if (z.rig.root.position.z > PLAYER_Z + 4) {
            this.releaseZombie(z);
            this.zombies.splice(i, 1);
            continue;
          }
        }
        animateZombieRig(z.rig, this.elapsed, z.seed, z.speed * enemyTimeScale, z.type, z.flinch, moveDt);
        continue;
      }

      // BLOATER suicide burst if allowed into close range!
      if (z.type === 'bloater' && distZ < BLOATER_TRIGGER_DIST_Z) {
        if (isBloaterBlastHit(this.playerX, z.rig.root.position.x, distZ)) {
          this.damagePlayer(z.damage, { bypassGrace: true, label: 'TOXIC BLAST!', wipeSquad: true });
        }
        this.spawnExplosion(z.rig.root.position, 3.8, 120, 0x84cc16);
        this.releaseZombie(z);
        this.zombies.splice(i, 1);
        continue;
      }

      // BOSS: holds clean frontal standoff (9.5u ahead) and executes HP-driven phases!
      if (z.type === 'boss') {
        const bossKind: BossKind = this.bossKindFor(z);
        const hpRatio = Math.max(0, z.hp / Math.max(1, z.maxHp));
        const activeCity = this.currentStage
          ? findCityForCampaignStage(this.currentStage.stage)
          : null;
        const cityId = activeCity
          ? activeCity.id
          : `${this.runMode}_s${this.currentStage?.stage || 1}`;

        if (z.bossPhase === undefined) {
          z.bossPhase = 1;
          z.bossPhaseElapsed = 0;
          z.bossPhaseShielded = false;
          z.bossPhaseAnnouncementShown = false;
          z.bossBaseSpeed = z.speed;
          trackBossPhase({ cityId, phase: 1, atSec: this.runTime, hpRatio });
          // Phase 1 is where an endless main boss brings its first escort, and this is the only
          // place phase 1 is ever set up. Without this call the escort table entry was decoration:
          // escorts were spawned only on a transition into phase 2 or later.
          const phaseOneZ = THREE.MathUtils.clamp(z.rig.root.position.z + 2, -36, -22);
          this.spawnBossEscort(resolveBossPhase(bossKind, hpRatio), phaseOneZ, z);
        }

        z.bossPhaseElapsed = distZ <= 16.0 ? (z.bossPhaseElapsed ?? 0) + dt : (z.bossPhaseElapsed ?? 0);
        const preSpec = resolveBossPhase(bossKind, hpRatio);
        if (z.bossPhaseShielded && z.bossPhaseElapsed >= preSpec.smashIntervalSec) {
          z.bossPhaseShielded = false;
          z.bossPhaseAnnouncementShown = false;
          if (preSpec.fromRatio > 0) {
            // Once the phase smash cycle completes, drop past the phase boundary cleanly.
            z.hp = Math.min(z.hp, Math.floor(z.maxHp * preSpec.fromRatio));
            if (z.rig.hpBarFill) z.rig.hpBarFill.scale.x = Math.max(0.01, z.hp / z.maxHp);
          }
        }

        const effectiveRatio = Math.max(0, z.hp / Math.max(1, z.maxHp));
        const transition = advanceBossPhaseTransition(z.bossPhase, bossKind, effectiveRatio);
        const phaseSpec = transition.nextSpec;
        if (transition.transitionedPhases.length > 0) {
          for (const p of transition.transitionedPhases) {
            trackBossPhase({ cityId, phase: p, atSec: this.runTime, hpRatio: effectiveRatio });
          }
          z.bossPhase = phaseSpec.phase;
          z.bossPhaseElapsed = 0;
          z.bossPhaseShielded = false;
          z.bossPhaseAnnouncementShown = false;
          const baseSpd = z.bossBaseSpeed ?? z.speed;
          z.speed = baseSpd * phaseSpec.moveSpeedMult * (z.bossEnraged ? 1.4 : 1);

          this.spawnBossEscort(phaseSpec, -22, z);

          const banner = `⚠ BOSS PHASE ${phaseSpec.phase}!`;
          this.bossBannerText = banner;
          this.bossBannerSec = 2.4;
          this.emitFloating(
            new THREE.Vector3(0, 3.6, z.rig.root.position.z),
            banner,
            phaseSpec.phase === 3 ? '#ef4444' : '#fbbf24',
            true
          );
          sound.playUltimate();
        }

        z.bossAge = (z.bossAge || 0) + dt;
        if (phaseSpec.ageEnrage && !z.bossEnraged && z.bossAge >= 28) {
          z.bossEnraged = true;
          z.speed *= 1.4;
          this.emitFloating(new THREE.Vector3(0, 3.6, z.rig.root.position.z), '🔥 BOSS ENRAGED!', '#ef4444', true);
          sound.playUltimate();
        }
        if (z.bossSlamTimer && z.bossSlamTimer > 0) {
          z.bossSlamTimer = Math.max(0, z.bossSlamTimer - dt);
        }
        const bossStandoff = BOSS_STANDOFF_DIST_Z;
        if (distZ > bossStandoff) {
          z.rig.root.position.z += bossClosingSpeed(z.speed) * moveDt;
          // Every step lands: the ground shakes a little more the closer it gets.
          z.bossStepTimer = (z.bossStepTimer ?? 0) - moveDt;
          if (z.bossStepTimer <= 0) {
            z.bossStepTimer = 0.6;
            this.vfxShake.addTrauma(distZ < 20 ? 0.2 : 0.12);
          }
        } else if (!z.bossArrived) {
          // It stops and hits the ground before the fight starts. For show: nothing here does damage.
          z.bossArrived = true;
          z.bossSlamTimer = 0.65;
          this.createShockwave(z.rig.root.position.x, z.rig.root.position.z, 3.2, 0xef4444);
          this.vfxShake.addTrauma(0.45);
          sound.playExplosion();
          sound.haptic([40, 30, 60]);
        }
        // Trigger first boss strike after entering standoff range with clear reaction time.
        if (distZ <= 12.5 && z.specialTimer > 1.4 && (z.bossAge || 0) < 4.5) {
          z.specialTimer = Math.min(z.specialTimer, 1.4);
        }
        z.rig.root.position.x += THREE.MathUtils.clamp(dx, -1, 1) * 1.55 * moveDt;
        z.rig.root.position.x = THREE.MathUtils.clamp(z.rig.root.position.x, -LANE_HALF_WIDTH + 0.5, LANE_HALF_WIDTH - 0.5);
      } else {
        // Regular zombies NEVER stop and magnet-stick to you:
        // They drift gently only while far back, commit to their lane well ahead of PLAYER_Z,
        // deal ONE narrow dodgeable breach strike if they clip you, then pass cleanly behind!
        const boss = z.escortOf !== undefined
          ? this.zombies.find((other) => other.id === z.escortOf)
          : undefined;
        const bossDistZ = boss ? PLAYER_Z - boss.rig.root.position.z : Number.NaN;
        if (boss && z.escortLane !== undefined && isEscortStationActive(bossDistZ)) {
          // Walking a boss's escort: hold the lead and the lane instead of racing the player, so the
          // boss cannot overtake its own escort and the lanes stay apart.
          const next = advanceEscortStation({
            escortZ: z.rig.root.position.z,
            escortX: z.rig.root.position.x,
            bossZ: boss.rig.root.position.z,
            bossSpeed: bossClosingSpeed(boss.speed),
            ownSpeed: z.speed,
            laneX: z.escortLane,
            dt: moveDt,
          });
          z.rig.root.position.z = next.z;
          z.rig.root.position.x = next.x;
        } else {
          z.rig.root.position.z += z.speed * moveDt;
          z.rig.root.position.x = computeZombieLaneStepX({
            currentX: z.rig.root.position.x,
            playerX: this.playerX,
            distZ,
            type: z.type,
            moveDt,
            maxHalfWidth: LANE_HALF_WIDTH,
          });
        }

        if (!z.breached && isLaneBreachHit(this.playerX, z.rig.root.position.x, distZ, z.radius)) {
          z.breached = true;
          this.damagePlayer(z.damage, { label: 'BREACH!', drainUlt: true });
        }

        if (z.rig.root.position.z > PLAYER_Z + 4.5) {
          if (!z.breached) {
            // An escape is its own event, not a second kind of breach: it costs a share of the
            // zombie's damage, capped per stage, and it breaks the combo either way.
            const escape = resolveEscape({
              damage: z.damage,
              maxHp: this.maxHp,
              damageSoFar: this.leakDamageThisStage,
              hp: this.hp,
              mode: this.runMode === 'endless' ? 'endless' : 'campaign',
              protectionUsed: this.escapeProtectionUsed,
            });
            this.leakDamageThisStage += escape.damage;
            this.combo = 0;
            if (escape.spendsProtection) this.escapeProtectionUsed = true;
            if (escape.damage > 0) {
              this.damagePlayer(escape.damage, {
                bypassGrace: true,
                directHp: true,
                nonLethal: escape.protected,
                label: leakLabel(escape.damage),
              });
            } else {
              // The stage cap is spent. Say so instead of letting a free escape look like a bug.
              this.emitFloating(
                new THREE.Vector3(this.playerX, 2.2, PLAYER_Z),
                'ESCAPED · CAP REACHED',
                '#94a3b8',
                false
              );
            }
          }
          this.releaseZombie(z);
          this.zombies.splice(i, 1);
          continue;
        }
      }

      // Spitter lobs a visible glowing green acid projectile onto a warned landing circle!
      if (z.type === 'spitter' && distZ > 3 && distZ < 28) {
        z.specialTimer -= dt;
        if (z.specialTimer <= 0) {
          z.specialTimer = 4.0;
          const targetX = this.playerX;
          const targetZ = PLAYER_Z;
          const orb = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 10, 10),
            new THREE.MeshBasicMaterial({ color: 0xbef264, toneMapped: false })
          );
          orb.position.set(z.rig.root.position.x, 1.45, z.rig.root.position.z);
          this.combatGroup.add(orb);
          this.grenadesInFlight.push({
            mesh: orb,
            startPos: orb.position.clone(),
            targetPos: new THREE.Vector3(targetX, 0.2, targetZ),
            t: 0,
            duration: 0.9,
            isAcidSpit: true,
            acidRadius: 1.45,
            acidDamage: Math.round(this.normalMaxHp * 0.16),
          });
          this.emitFloating(new THREE.Vector3(targetX, 2.3, targetZ - 1.5), '☣ ACID INCOMING!', '#a3e635', true);
        }
      } else if (z.type === 'boss' && distZ > 2.5 && distZ <= 18) {
        const bossKind: BossKind = this.bossKindFor(z);
        const phaseSpec = resolveBossPhase(
          bossKind,
          Math.max(0, z.hp / Math.max(1, z.maxHp))
        );

        if (z.bossFollowUpTimer !== undefined && z.bossFollowUpTimer > 0) {
          z.bossFollowUpTimer -= dt;
          if (z.bossFollowUpTimer <= 0) {
            z.bossFollowUpTimer = undefined;
            z.bossSlamTimer = 0.65;
            const followX = z.bossFollowUpLaneX ?? 0;
            this.spawnLaneHazard(followX, 1.0, Math.round(this.normalMaxHp * 0.22), phaseSpec.telegraphSec);
            this.createShockwave(z.rig.root.position.x, z.rig.root.position.z, 2.8, 0xef4444);
            this.emitFloating(new THREE.Vector3(followX, 2.7, PLAYER_Z - 4), '⚠ DOUBLE SMASH!', '#ef4444', true);
          }
        }

        // Turn-based ranged volley: waits cleanly when a lane smash or follow-up hazard is already active.
        if (!z.bossFollowUpTimer && this.hazards.length === 0) {
          z.bossThrowTimer = (z.bossThrowTimer ?? 4.8) - dt;
          if (z.bossThrowTimer <= 0 && distZ <= 16.5) {
            z.bossThrowTimer = phaseSpec.phase === 3 ? 4.4 : 4.8;
            z.specialTimer = Math.max(z.specialTimer, 2.4);
            z.bossSlamTimer = 0.55;
            const targetX = this.playerX;
            const targetZ = PLAYER_Z;
            const orb = new THREE.Mesh(
              new THREE.SphereGeometry(0.42, 12, 10),
              new THREE.MeshBasicMaterial({ color: 0xf97316, toneMapped: false })
            );
            orb.position.set(z.rig.root.position.x, 2.2, z.rig.root.position.z);
            this.combatGroup.add(orb);
            this.grenadesInFlight.push({
              mesh: orb,
              startPos: orb.position.clone(),
              targetPos: new THREE.Vector3(targetX, 0.25, targetZ),
              t: 0,
              duration: 1.35,
              isAcidSpit: true,
              acidRadius: 1.15,
              acidDamage: Math.round(this.normalMaxHp * 0.12),
            });
            this.spawnCircleHazard(targetX, targetZ, 1.15, 0, 0xf97316, false);
            this.emitFloating(new THREE.Vector3(z.rig.root.position.x, 3.8, z.rig.root.position.z), '🔥 BOSS VOLLEY!', '#fb923c', true);
          }
        }

        z.specialTimer -= dt;
        if (z.specialTimer <= 0) {
          z.bossSlamTimer = 0.65;
          this.createShockwave(z.rig.root.position.x, z.rig.root.position.z, 3.2, 0xef4444);
          sound.haptic(20);
          z.specialTimer =
            this.currentChapter.id === 1
              ? phaseSpec.smashIntervalSec
              : z.bossEnraged
                ? 4.0
                : this.currentChapter.id === 2
                  ? 4.8
                  : 5.2;
          z.bossThrowTimer = Math.max(
            z.bossThrowTimer ?? 0,
            phaseSpec.telegraphSec + (phaseSpec.smashLanesPerCycle === 2 ? 3.2 : 2.2)
          );
          z.bossPatternToggle = (z.bossPatternToggle || 0) + 1;

          if (this.currentChapter.id === 2) {
            // Acid Matriarch: persistent toxic zones force the player to rotate lanes.
            const targetX = z.bossPatternToggle % 2 === 1
              ? this.playerX
              : THREE.MathUtils.clamp(this.playerX + (this.playerX >= 0 ? -1.8 : 1.8), -2.35, 2.35);
            this.spawnCircleHazard(
              targetX,
              PLAYER_Z - (z.bossPatternToggle % 2 === 1 ? 0 : 2.4),
              1.65,
              Math.round(this.normalMaxHp * 0.2),
              0x84cc16,
              true
            );
            this.emitFloating(new THREE.Vector3(targetX, 2.7, PLAYER_Z - 4), '☣ ACID LOCK!', '#a3e635', true);
          } else if (this.currentChapter.id === 3) {
            // Armored Juggernaut: two-lane armor barrage with one readable safe lane.
            const lanes = [-2.2, 0, 2.2];
            const safeIdx = (z.bossPatternToggle + 1) % 3;
            lanes.forEach((lx, idx) => {
              if (idx !== safeIdx) {
                this.spawnLaneHazard(lx, 0.78, Math.round(this.normalMaxHp * 0.2), 1.6);
              }
            });
            this.emitFloating(new THREE.Vector3(0, 2.7, PLAYER_Z - 4), '⚠ ARMOR BARRAGE!', '#f97316', true);
          } else {
            // Liberation / Sector Boss: phase-driven lane smash (with optional 1.8s follow-up smash in Phase 3).
            const targetLane = pickNearestAmbushLane(this.playerX);
            this.spawnLaneHazard(
              targetLane,
              1.0,
              Math.round(this.normalMaxHp * 0.22),
              phaseSpec.telegraphSec
            );
            this.emitFloating(
              new THREE.Vector3(targetLane, 2.7, PLAYER_Z - 4),
              phaseSpec.smashLanesPerCycle === 2 ? '⚠ ENRAGE SMASH!' : '⚠ DODGE LANE!',
              '#ef4444',
              true
            );
            if (phaseSpec.smashLanesPerCycle === 2) {
              const otherLanes = AMBUSH_LANES.filter((l) => l !== targetLane);
              z.bossFollowUpLaneX = otherLanes[z.bossPatternToggle % otherLanes.length];
              z.bossFollowUpTimer = 1.8;
            }
          }
        }
      }

      // Keep bodies readable and prevent crowd stacks from hiding threats or clipping through gates.
      if (z.type !== 'boss') {
        const neighbors = this.zombies
          .filter((other) => other !== z && !other.dying && Math.abs(other.rig.root.position.z - z.rig.root.position.z) < 1.15)
          .map((other) => ({ x: other.rig.root.position.x, z: other.rig.root.position.z }));
        z.rig.root.position.x = separateCrowd(
          z.rig.root.position.x,
          z.rig.root.position.z,
          neighbors,
          1.05,
          LANE_HALF_WIDTH - 0.35
        );
      }
      const slamProg = z.type === 'boss' && z.bossSlamTimer ? z.bossSlamTimer / 0.65 : 0;
      animateZombieRig(z.rig, this.elapsed, z.seed, z.speed * enemyTimeScale, z.type, z.flinch, moveDt, slamProg);
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.y -= p.gravity * dt;
      if (p.scaleRate !== 0) {
        const nextScale = Math.max(0.01, p.mesh.scale.x + p.scaleRate * dt);
        p.mesh.scale.setScalar(nextScale);
      }
      if (p.life <= 0) {
        this.combatGroup.remove(p.mesh);
        disposeTransientRoot(p.mesh, [this.particleGeo]);
        this.particles.splice(i, 1);
      }
    }

    this.particlePool.update(dt);
    this.decalPool.update(dt);
    this.blasts.update(dt, 0);
    this.shakeIntensity = THREE.MathUtils.lerp(this.shakeIntensity, 0, Math.min(1, dt * 12));
    const vfxShake = this.vfxShake.step(dt);
    const sx = (Math.random() - 0.5) * this.shakeIntensity + vfxShake.x;
    const sy = (Math.random() - 0.5) * this.shakeIntensity + vfxShake.y;
    frameCombatCamera(this.camera, {
      playerX: this.playerX,
      playerZ: PLAYER_Z,
      dt,
      shakeX: sx,
      shakeY: sy,
    });

    this.hudEmitTimer -= dt;
    if (this.hudEmitTimer <= 0) {
      this.hudEmitTimer = 0.065;
      this.emitHud();
    }
  }

  /** The scene group and the two hazard arrays, in the shape the hazard module wants them. */
  private hazardWorld(): HazardWorld {
    return {
      combatGroup: this.combatGroup,
      hazards: this.hazards,
      acidPools: this.acidPools,
      playerZ: PLAYER_Z,
    };
  }

  private spawnCircleHazard(
    x: number,
    z: number,
    radius: number,
    damage: number,
    color: number,
    leavesAcidPool: boolean
  ): void {
    spawnCircleHazard(this.hazardWorld(), x, z, radius, damage, color, leavesAcidPool);
  }

  private spawnLaneHazard(x: number, halfWidth: number, damage: number, duration: number): void {
    spawnLaneHazard(this.hazardWorld(), x, halfWidth, damage, duration);
  }

  private spawnAcidPool(x: number, z: number, radius: number): void {
    spawnAcidPool(this.hazardWorld(), x, z, radius);
  }

  private findNearestTarget(useLaneCone = true): ZombieEntity | null {
    let best: ZombieEntity | null = null;
    let bestScore = Infinity;
    for (const z of this.zombies) {
      if (z.dying) continue;
      const dz = PLAYER_Z - z.rig.root.position.z;
      if (dz < -0.5 || dz > this.currentWeapon.range) continue;
      const absDx = Math.abs(z.rig.root.position.x - this.playerX);
      if (useLaneCone) {
        const allowedX = allowedFiringHalfWidth(dz, z.radius);
        if (absDx > allowedX) continue;
      }
      const score = dz + absDx * 1.4;
      if (score < bestScore) {
        bestScore = score;
        best = z;
      }
    }
    return best;
  }

  private findBestAimPoint(): THREE.Vector3 | null {
    const nearestZombie = this.findNearestTarget(true);
    if (nearestZombie && PLAYER_Z - nearestZombie.rig.root.position.z < 16) {
      return nearestZombie.rig.root.position;
    }
    const goal = this.runEvents.target;
    if (goal && Math.abs(goal.x - this.playerX) < 1.8 && goal.z < PLAYER_Z && PLAYER_Z - goal.z < 30) {
      return new THREE.Vector3(goal.x, 0.9, goal.z);
    }
    for (const br of this.barrels) {
      if (!br.exploded && Math.abs(br.x - this.playerX) < 1.8 && br.z < PLAYER_Z && PLAYER_Z - br.z < 28) {
        return new THREE.Vector3(br.x, 1, br.z);
      }
    }
    for (const cr of this.crates) {
      if (!cr.broken && Math.abs(cr.x - this.playerX) < 1.8 && cr.z < PLAYER_Z && PLAYER_Z - cr.z < 30) {
        return new THREE.Vector3(cr.x, 1, cr.z);
      }
    }
    if (nearestZombie) return nearestZombie.rig.root.position;

    for (const g of this.gates) {
      if (!g.triggered && Math.abs(g.x - this.playerX) < g.width * 0.48 && g.z < PLAYER_Z && PLAYER_Z - g.z < 30) {
        return new THREE.Vector3(g.x, 1.3, g.z);
      }
    }
    return null;
  }

  private bindInputs(): void {
    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';

    let pressTap: { x: number; y: number } | null = null;
    let lastEdgeTap: EdgeTap | null = null;

    const onPointerDown = (e: PointerEvent) => {
      sound.unlock();
      this.lastInputAt = this.runTime;
      this.pointersDown.set(e.pointerId, e.clientX);
      // The first finger down steers. A second one joins the set but does not take the aim.
      if (this.dragPointerId === null) {
        this.dragPointerId = e.pointerId;
        this.lastPointerX = e.clientX;
      }
      pressTap = { x: e.clientX, y: e.clientY };
      dom.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (this.pointersDown.size === 0) {
        // A blur or a hidden tab cleared the set while a finger was still down, and the browser does
        // not send a second pointerdown for it. Only a pointer this engine dropped may come back, so a
        // finger sliding off a HUD button cannot be adopted as a drag.
        if (e.buttons === 0 || !this.droppedPointers.has(e.pointerId)) return;
        this.droppedPointers.delete(e.pointerId);
        this.pointersDown.set(e.pointerId, e.clientX);
        if (this.dragPointerId === null) {
          this.dragPointerId = e.pointerId;
          this.lastPointerX = e.clientX;
        }
      } else if (
        this.pointersDown.has(e.pointerId) ||
        (e.buttons !== 0 && this.droppedPointers.has(e.pointerId))
      ) {
        // A pointer this engine itself dropped may come back while another one is already down: after a
        // blur both fingers are dropped, and whichever moves first must not lock the other one out.
        this.droppedPointers.delete(e.pointerId);
        // Only a finger that went down on the road may be in the set. Movement arrives on `window`, so
        // a thumb resting on a skill button also moves - and adding it here would let the handover pick
        // it as the next steering finger when the road finger lifts.
        this.pointersDown.set(e.pointerId, e.clientX);
      }
      // A held drag is the player aiming: without this, an aiming player reads as idle. Any finger
      // moving counts, including one that is not the one steering.
      this.lastInputAt = this.runTime;
      if (e.pointerId !== this.dragPointerId) return;
      const deltaX = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      if (this.mode === 'lobby') {
        this.lobbySpinOffset += deltaX * 0.012;
        return;
      }
      if (this.mode !== 'combat') return;
      const width = this.container.clientWidth || window.innerWidth;
      const worldPerPx = (LANE_HALF_WIDTH * 2.4) / Math.max(width, 280);
      this.targetPlayerX = THREE.MathUtils.clamp(
        this.targetPlayerX + deltaX * worldPerPx,
        -LANE_HALF_WIDTH,
        LANE_HALF_WIDTH
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasSteering = this.dragPointerId === e.pointerId;
      this.pointersDown.delete(e.pointerId);
      this.droppedPointers.delete(e.pointerId);
      // Hand the drag to a finger that is still down rather than ending it, so lifting one of two
      // fingers neither freezes the run nor stops the aim.
      if (wasSteering) {
        const next = this.pointersDown.keys().next();
        this.dragPointerId = next.done ? null : next.value;
        if (!next.done) this.lastPointerX = this.pointersDown.get(next.value) ?? this.lastPointerX;
      }
      if (
        wasSteering &&
        pressTap &&
        this.mode === 'combat' &&
        !this.paused &&
        !this.runEnded &&
        Math.hypot(e.clientX - pressTap.x, e.clientY - pressTap.y) < DOUBLE_TAP_MAX_DRAG_PX
      ) {
        const rect = dom.getBoundingClientRect();
        const currTap: EdgeTap = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          width: rect.width || window.innerWidth,
          height: rect.height || window.innerHeight,
          timeMs: performance.now(),
        };
        const res = detectEdgeDoubleTap(lastEdgeTap, currTap);
        lastEdgeTap = res.nextPrev;
        if (res.dir) {
          this.requestDodge(res.dir);
        }
      } else {
        lastEdgeTap = null;
      }
      pressTap = null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      this.lastInputAt = this.runTime;
      this.keysPressed.add(e.code);
      if (e.code === 'KeyQ' || e.code === 'KeyE') this.triggerUltimate();
      if (e.code === 'KeyG') this.throwGrenade();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keysPressed.delete(e.code);
    };

    const onResize = () => {
      if (this.destroyed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.syncPostFx();
    };

    // A pointer that never reports its own release would leave a finger "down" for ever: a window that
    // loses focus mid-drag, or a tab that is hidden. Neither delivers a pointerup.
    const releaseAllPointers = () => {
      if (this.pointersDown.size === 0 && this.dragPointerId === null) return;
      for (const pointerId of this.pointersDown.keys()) this.droppedPointers.add(pointerId);
      this.pointersDown.clear();
      this.dragPointerId = null;
      pressTap = null;
    };
    // A run can end and a new one start while a finger is down, and the listeners go with the run. An
    // id left in the set would make the next run start with `dragging` true and no finger, which never
    // closes the gate. Reset at both ends.
    const forgetPointers = () => {
      this.pointersDown.clear();
      this.droppedPointers.clear();
      this.dragPointerId = null;
    };
    this.forgetPointers = forgetPointers;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        releaseAllPointers();
      } else {
        // The tab was throttled or frozen; the frames since it went away are not a trend.
        this.resetFrameHistory();
      }
    };
    const onWindowFocus = () => this.resetFrameHistory();

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', releaseAllPointers);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onWindowFocus);

    this.cleanupListeners = () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', releaseAllPointers);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onWindowFocus);
    };
  }

  private cleanupListeners: () => void = () => {};

  public dispose(): void {
    this.destroyed = true;
    this.unsubscribePostFx?.();
    this.unsubscribePostFx = null;
    if (typeof window !== 'undefined' && (window as unknown as { __lsEngine?: unknown }).__lsEngine === this) {
      (window as unknown as { __lsEngine?: unknown }).__lsEngine = undefined;
    }
    cancelAnimationFrame(this.rafId);
    this.cleanupListeners();
    this.clearCombatWorld();
    this.lobbyStreet.clear();
    const lobbyGeometries = new Set<THREE.BufferGeometry>();
    const lobbyMaterials = new Set<THREE.Material>();
    const lobbyTextures = new Set<THREE.Texture>();
    for (const child of this.lobbyGroup.children) {
      // GLB hero clones share source geometry/materials with the global model cache.
      if (this.lobbyHeroRig && child === this.lobbyHeroRig.root) continue;
      disposeTransientTree(
        child,
        new Set(),
        new Set(),
        lobbyGeometries,
        lobbyMaterials,
        lobbyTextures
      );
    }
    this.dayEnvMap.dispose();
    this.cityEnv?.target.dispose();
    this.particlePool.dispose();
    this.decalPool.dispose();
    this.blasts.dispose();
    this.renderer.dispose();
  }
}
