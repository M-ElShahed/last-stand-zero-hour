import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  weaponGeometry,
  type WeaponAttachmentLevels,
  type WeaponMaterialId,
} from './weaponGeometry';
import type { HeroDef, WeaponDef } from './data';
import { modelStore } from './modelLoader';
import { SHADOW_PLANE, shadowTransform } from './unitShadow';

export interface HumanoidRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  flashlight?: THREE.SpotLight;
  shieldMesh?: THREE.Mesh;
  droneGroup?: THREE.Group;
  /** The painted ground shadow a body carries when the renderer draws no real one. */
  contactShadow?: THREE.Mesh;
  recoilOffset: number;
  // Real GLB skeletal animation properties
  isGlb: boolean;
  mixer?: THREE.AnimationMixer;
  idleAction?: THREE.AnimationAction;
  runAction?: THREE.AnimationAction;
  activeAnim?: 'idle' | 'run';
  modelPivot?: THREE.Group;
  // Two-handed rifle grip IK bones & targets
  rArmBone?: THREE.Object3D;
  rForeArmBone?: THREE.Object3D;
  rHandBone?: THREE.Object3D;
  lArmBone?: THREE.Object3D;
  lForeArmBone?: THREE.Object3D;
  lHandBone?: THREE.Object3D;
  rightGripTarget?: THREE.Object3D;
  leftGripTarget?: THREE.Object3D;
}

export type ZombieArchetype =
  | 'walker'
  | 'runner'
  | 'charger'
  | 'spitter'
  | 'bloater'
  | 'shielder'
  | 'brute'
  | 'boss';

export interface ZombieRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  hitMeshes: THREE.Mesh[];
  originalEmissives: number[];
  hpBarFill?: THREE.Mesh;
  /** The bar's frame and fill together, so a dead unit can put the whole thing away. */
  hpBar?: THREE.Group;
  riotShield?: THREE.Mesh;
  // Real GLB skeletal animation properties
  isGlb: boolean;
  mixer?: THREE.AnimationMixer;
  modelPivot?: THREE.Group;
  contactShadow?: THREE.Mesh;
  /**
   * The scale the archetype was built at.
   *
   * A boss can be drawn smaller or larger than its archetype per spawn (a mini-boss is not the main
   * boss), and rigs are pooled by archetype, so the multiplier has to be undone on release or it
   * leaks onto whatever walks out of the pool next.
   */
  baseScale?: THREE.Vector3;
  /** The model's own baked Death clip, when it ships one. */
  deathAction?: THREE.AnimationAction;
}

function createSoftShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  // A wider soft band than before: the edge of a shadow on asphalt is where the light wraps, and a
  // hard edge is what made the disc read as a painted circle rather than as a shadow.
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.46)');
  grad.addColorStop(0.42, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(0.74, 'rgba(0, 0, 0, 0.07)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** Seeds each unit's shadow, so a crowd varies while a given build stays reproducible. */
let shadowSeed = 0;

const shadowTex = createSoftShadowTexture();
// The plane is an ellipse with its long axis along the unit's facing, not a circle: see unitShadow.ts.
const shadowDiscGeo = new THREE.PlaneGeometry(SHADOW_PLANE.width, SHADOW_PLANE.length);
const shadowDiscMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  map: shadowTex ?? undefined,
  transparent: true,
  opacity: shadowTex ? 0.85 : 0.28,
  depthWrite: false,
});

export function buildWeaponMesh(
  weapon: WeaponDef,
  attachments: WeaponAttachmentLevels = {}
): { group: THREE.Group; muzzleZ: number } {
  const g = new THREE.Group();
  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x33363b,
    roughness: 0.5,
    metalness: 0.62,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: weapon.color,
    roughness: 0.62,
    metalness: 0.16,
  });
  // The accent is the weapon's own colour, so a tier band and the muzzle device read as this gun's
  // trim rather than as a generic highlight.
  const accent = new THREE.MeshStandardMaterial({
    color: weapon.accentHex,
    roughness: 0.3,
    metalness: 0.7,
  });
  const glow = new THREE.MeshStandardMaterial({
    color: 0x111827,
    emissive: new THREE.Color(weapon.accentHex),
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  // Glass in front of the sights: dark and reflective, where the glow used to read as a white tile.
  const glass = new THREE.MeshStandardMaterial({
    color: 0x0c1c2c,
    emissive: new THREE.Color(weapon.accentHex),
    emissiveIntensity: 0.12,
    roughness: 0.06,
    metalness: 0.9,
  });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.85, metalness: 0.05 });

  const materials: Record<WeaponMaterialId, THREE.MeshStandardMaterial> = {
    metal: gunMetal,
    polymer,
    accent,
    glow,
    rubber,
  };

  const geometry = weaponGeometry(weapon.id, attachments);
  for (const part of geometry.parts) {
    const shape =
      part.shape.kind === 'box'
        ? // Bevelled edges catch the light; that thin line is what separates metal from a cardboard box.
          new RoundedBoxGeometry(
            part.shape.size[0],
            part.shape.size[1],
            part.shape.size[2],
            1,
            Math.min(0.012, Math.min(...part.shape.size) * 0.24)
          )
        : new THREE.CylinderGeometry(
            part.shape.radiusTop,
            part.shape.radiusBottom,
            part.shape.height,
            part.shape.segments
          );
    const mesh = new THREE.Mesh(shape, /^(optic|scope)_lens$/.test(part.name) ? glass : materials[part.material]);
    mesh.name = part.name;
    mesh.position.set(part.position[0], part.position[1], part.position[2]);
    if (part.rotation) mesh.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
    // The weapon is close to the camera in the lobby, so it casts; the small parts do not, which
    // keeps the shadow map doing work where it shows.
    if (part.material !== 'glow') mesh.castShadow = true;
    g.add(mesh);
  }

  // The parts are drawn thick to be legible; on a body wearing real kit that much width reads as a toy.
  g.scale.x = 0.78;
  return { group: g, muzzleZ: geometry.muzzleZ };
}

function attachHeroCombatExtras(
  root: THREE.Group,
  weaponMount: THREE.Group,
  weapon: WeaponDef,
  isSquadmate: boolean,
  enableFlashlight: boolean,
  attachments: WeaponAttachmentLevels = {}
) {
  const builtWeapon = buildWeaponMesh(weapon, attachments);
  weaponMount.add(builtWeapon.group);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.02, builtWeapon.muzzleZ - 0.08);
  weaponMount.add(muzzlePoint);

  const flashGeo = new THREE.OctahedronGeometry(0.18, 0);
  // Additive, so it reads as a burst of light rather than a solid pale shape hanging off the
  // barrel: a still of the old flash showed an octagon, not a flash.
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffe9b0,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.scale.set(0.8, 0.8, 1.9);
  muzzleFlash.visible = false;
  muzzlePoint.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffaa44, 0, 8, 2);
  muzzlePoint.add(muzzleLight);

  let flashlight: THREE.SpotLight | undefined;
  if (enableFlashlight && !isSquadmate) {
    flashlight = new THREE.SpotLight(0xdbeafe, 6.5, 38, Math.PI * 0.24, 0.45, 1.1);
    flashlight.position.set(0, 0.05, builtWeapon.muzzleZ);
    const target = new THREE.Object3D();
    target.position.set(0, -0.8, -18);
    weaponMount.add(target);
    flashlight.target = target;
    weaponMount.add(flashlight);
  }

  let shieldMesh: THREE.Mesh | undefined;
  if (!isSquadmate) {
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.1,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
    });
    shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1.15, 18, 14), shieldMat);
    shieldMesh.position.set(0, 1.05, 0);
    shieldMesh.visible = false;
    root.add(shieldMesh);
  }

  let droneGroup: THREE.Group | undefined;
  if (!isSquadmate) {
    droneGroup = new THREE.Group();
    const droneBody = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 1),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.2 })
    );
    const droneCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x10b981 })
    );
    droneCore.position.z = -0.15;
    droneGroup.add(droneBody, droneCore);
    droneGroup.position.set(0.95, 2.0, 0.2);
    droneGroup.visible = false;
    root.add(droneGroup);
  }

  return { muzzlePoint, muzzleFlash, muzzleLight, flashlight, shieldMesh, droneGroup };
}


/**
 * The survivor's model ships with a warm desert-camo texture, so no amount of multiplying his
 * material colour makes him read cool - the map dominates. Re-tint the map once, into a pale
 * cool ramp that keeps the luminance detail (so the model still has form) and drops the warm
 * hue. Cached per source texture, so each map is processed once no matter how many rigs use it.
 */
const coolTintCache = new Map<string, THREE.Texture>();
const nourShirtCache = new Map<string, THREE.Texture>();
const tarekTintCache = new Map<string, THREE.Texture>();
const elenaClothCache = new Map<string, THREE.Texture>();
const saraTintCache = new Map<string, THREE.Texture>();
const zombieTintCaches = new Map<ZombieArchetype, Map<string, THREE.Texture>>();

function tintedTextureMap(
  tex: THREE.Texture,
  cache: Map<string, THREE.Texture>,
  rMul: number,
  rAdd: number,
  gMul: number,
  gAdd: number,
  bMul: number,
  bAdd: number,
  regionFn?: (x: number, y: number, w: number, h: number) => boolean
): THREE.Texture {
  const cached = cache.get(tex.uuid);
  if (cached) return cached;
  const img = tex.image as { width?: number; height?: number } | undefined;
  if (!img || !img.width || !img.height || typeof document === 'undefined') return tex;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return tex;
  ctx.drawImage(img as CanvasImageSource, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) {
    if (regionFn) {
      const pIdx = i >> 2;
      const x = pIdx % canvas.width;
      const y = (pIdx - x) / canvas.width;
      if (!regionFn(x, y, canvas.width, canvas.height)) continue;
    }
    const lum = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
    px[i] = Math.min(255, Math.max(0, lum * rMul + rAdd));
    px[i + 1] = Math.min(255, Math.max(0, lum * gMul + gAdd));
    px[i + 2] = Math.min(255, Math.max(0, lum * bMul + bAdd));
  }
  ctx.putImageData(image, 0, 0);
  const out = tex.clone();
  out.image = canvas;
  out.needsUpdate = true;
  cache.set(tex.uuid, out);
  return out;
}

/** Repaints a texture pixel by pixel, once per source texture. The callback edits `out` in place. */
function repaintedMap(
  tex: THREE.Texture,
  cache: Map<string, THREE.Texture>,
  paint: (r: number, g: number, b: number, u: number, v: number, out: [number, number, number]) => void
): THREE.Texture {
  const cached = cache.get(tex.uuid);
  if (cached) return cached;
  const img = tex.image as { width?: number; height?: number } | undefined;
  if (!img || !img.width || !img.height || typeof document === 'undefined') return tex;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return tex;
  ctx.drawImage(img as CanvasImageSource, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) {
    const at = i >> 2;
    out[0] = px[i];
    out[1] = px[i + 1];
    out[2] = px[i + 2];
    paint(px[i], px[i + 1], px[i + 2], (at % canvas.width) / canvas.width, Math.floor(at / canvas.width) / canvas.height, out);
    px[i] = out[0];
    px[i + 1] = out[1];
    px[i + 2] = out[2];
  }
  ctx.putImageData(image, 0, 0);
  const painted = tex.clone();
  painted.image = canvas;
  painted.needsUpdate = true;
  cache.set(tex.uuid, painted);
  return painted;
}

const luminance = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b;

/** Pale urban camo. The black point stays low, so folds and plate edges keep their depth. */
function coolTintedMap(tex: THREE.Texture): THREE.Texture {
  return tintedTextureMap(tex, coolTintCache, 0.8, 4, 0.84, 7, 0.84, 9);
}

/** The same uniform in Tarek's burnt red and charcoal. */
function tarekMap(tex: THREE.Texture): THREE.Texture {
  return tintedTextureMap(tex, tarekTintCache, 0.54, 10, 0.48, 10, 0.46, 11);
}

/** Street clothes into one field uniform: the cloth keeps its folds and loses its colour. */
function elenaClothMap(tex: THREE.Texture): THREE.Texture {
  return tintedTextureMap(tex, elenaClothCache, 0.3, 30, 0.35, 37, 0.42, 46);
}

/** Yellow trousers, cyan patches and red trim become a sage uniform; skin is left alone. */
function saraMap(tex: THREE.Texture): THREE.Texture {
  return repaintedMap(tex, saraTintCache, (r, g, b, _u, _v, out) => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max < 92) return;
    const skin = r > g && g >= b && r - g < 75 && r - b < 110 && r < 190 && max - min > 24;
    if (skin) return;
    const l = luminance(r, g, b);
    out[0] = l * 0.17 + 38;
    out[1] = l * 0.18 + 41;
    out[2] = l * 0.14 + 32;
  });
}

/** Re-tints only Nour's shirt and trouser UV quadrants so face and hair keep natural RPM realism. */
function nourShirtMap(tex: THREE.Texture): THREE.Texture {
  return repaintedMap(tex, nourShirtCache, (r, g, b, u, v, out) => {
    const l = Math.min(120, luminance(r, g, b));
    if (u < 0.5 && v >= 0.5) {
      out[0] = l * 0.8 + 34;
      out[1] = l * 0.72 + 30;
      out[2] = l * 0.54 + 24;
    } else if (u >= 0.5 && v < 0.5) {
      out[0] = l * 1.7 + 44;
      out[1] = l * 1.6 + 40;
      out[2] = l * 1.3 + 31;
    }
  });
}

const ZOMBIE_TEXTURE_PALETTES: Partial<
  Record<ZombieArchetype, [number, number, number, number, number, number]>
> = {
  runner: [0.84, 0, 0.80, 0, 0.78, 0],
  spitter: [0.72, 0, 0.88, 6, 0.68, 0],
  bloater: [0.76, 2, 0.88, 4, 0.68, 0],
  shielder: [0.68, 2, 0.74, 4, 0.86, 8],
  charger: [0.74, 4, 0.70, 2, 0.72, 4],
  brute: [0.64, 4, 0.66, 6, 0.72, 8],
  boss: [0.54, 4, 0.52, 2, 0.60, 6],
};

function zombieVariantMap(tex: THREE.Texture, type: ZombieArchetype): THREE.Texture {
  const params = ZOMBIE_TEXTURE_PALETTES[type];
  if (!params) return tex;
  let cache = zombieTintCaches.get(type);
  if (!cache) {
    cache = new Map<string, THREE.Texture>();
    zombieTintCaches.set(type, cache);
  }
  return tintedTextureMap(tex, cache, ...params);
}


export function createHeroRig(
  hero: HeroDef,
  weapon: WeaponDef,
  isSquadmate = false,
  enableFlashlight = false,
  attachments: WeaponAttachmentLevels = {}
): HumanoidRig {
  const root = new THREE.Group();
  const baseScale = isSquadmate ? (hero.id === 'tarek' ? 0.92 : 0.84) : hero.id === 'tarek' ? 1.1 : 1.0;
  root.scale.setScalar(baseScale);

  const contactShadow = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
  {
    const shape = shadowTransform(`hero:${hero.id}:${shadowSeed++}`);
    contactShadow.rotation.set(shape.rotationX, 0, shape.yaw);
    contactShadow.position.y = shape.positionY;
    contactShadow.scale.set(shape.scaleX, shape.scaleZ, 1);
  }
  root.add(contactShadow);

  // Prefer each Hero's UNIQUE rigged 3D GLB model when loaded, including for unlocked squadmates.
  // No cross-hero substitution: if this hero's GLB is not here yet, the procedural rig below is
  // this hero, rather than a different hero's body that swaps out a moment later.
  const cloned = modelStore.cloneHero(hero.id);
  if (cloned) {
    const { model, animations, animTarget } = cloned;
    const modelPivot = new THREE.Group();
    modelPivot.add(model);
    root.add(modelPivot);

    const visorColor = new THREE.Color(hero.visorColor);

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        // Hero casts crisp real shadow; squadmates use fast ground contact disc to eliminate GPU spikes
        mesh.castShadow = !isSquadmate;
        mesh.receiveShadow = false;
        const origMat = mesh.material as THREE.MeshStandardMaterial;
        if (origMat && origMat.clone) {
          const mat = origMat.clone();
          // The visor decision has to key off the MESH name. The soldier's body mesh shares a
          // material named Vanguard_VisorMat with the visor itself, so matching on the material
          // name gave the whole body the visor's emissive - the survivor rendered as a flat
          // glowing amber silhouette with no shading in it.
          const meshName = (mesh.name || '').toLowerCase();

          if (meshName.startsWith('hero_gear')) {
            // The kit is already in the hero's own colours.
            mat.envMapIntensity = 1.0;
          } else if (hero.id === 'marcus' || hero.id === 'tarek') {
            const heavy = hero.id === 'tarek';
            if (meshName.includes('visor')) {
              mat.emissive = visorColor.clone();
              mat.emissiveIntensity = isSquadmate ? 0.3 : 0.45;
              mat.roughness = 0.1;
              mat.metalness = 0.9;
              mat.envMapIntensity = 1.6;
            } else {
              // Keep the body mid-light so the sun does not clip it, with no emissive of its own.
              if (mat.emissive) mat.emissive.setHex(0x000000);
              mat.emissiveIntensity = 1;
              if (mat.map) mat.map = heavy ? tarekMap(mat.map) : coolTintedMap(mat.map);
              mat.color.setHex(isSquadmate ? 0xd8e2e2 : 0xffffff);
              mat.roughness = heavy ? 0.62 : 0.74;
              mat.metalness = heavy ? 0.18 : 0.04;
              mat.envMapIntensity = 1.0;
            }
          } else if (hero.id === 'elena') {
            if (/outfit_(top|bottom|footwear)/.test(meshName) && mat.map) mat.map = elenaClothMap(mat.map);
            mat.roughness = Math.max(mat.roughness ?? 0.8, 0.8);
            mat.envMapIntensity = 1.0;
          } else if (hero.id === 'sara') {
            if (mat.map) mat.map = saraMap(mat.map);
            mat.roughness = 0.86;
            mat.metalness = 0.04;
            mat.envMapIntensity = 0.9;
          } else if (hero.id === 'nour') {
            if (mat.map) mat.map = nourShirtMap(mat.map);
            mat.roughness = 0.8;
            mat.metalness = 0.02;
            mat.envMapIntensity = 1.0;
          }
          mesh.material = mat;
        }
      }
    });

    // Skeletal AnimationMixer (prefer combat gun clips when present, e.g. Quaternius Lis)
    const mixer = new THREE.AnimationMixer(animTarget);
    const idleClip =
      animations.find((a) => a.name.toLowerCase() === 'idle_gun') ||
      animations.find((a) => a.name.toLowerCase().includes('idle')) ||
      animations[0];
    const runClip =
      animations.find((a) => a.name.toLowerCase() === 'run_gun') ||
      animations.find((a) => a.name.toLowerCase().includes('run')) ||
      animations.find((a) => a.name.toLowerCase().includes('walk')) ||
      animations[1] ||
      animations[0];
    const idleAction = idleClip ? mixer.clipAction(idleClip) : undefined;
    const runAction = runClip ? mixer.clipAction(runClip) : undefined;
    if (runAction && runClip && runClip.name.toLowerCase().includes('walk')) {
      runAction.setEffectiveTimeScale(1.65);
    }
    if (idleAction) {
      idleAction.play();
    }

    // Locate Mixamo / ReadyPlayerMe / Quaternius arm & hand bones for two-handed rifle grip IK
    let rArmBone: THREE.Object3D | undefined;
    let rForeArmBone: THREE.Object3D | undefined;
    let rHandBone: THREE.Object3D | undefined;
    let lArmBone: THREE.Object3D | undefined;
    let lForeArmBone: THREE.Object3D | undefined;
    let lHandBone: THREE.Object3D | undefined;

    animTarget.traverse((obj) => {
      const n = obj.name.toLowerCase().replace(/^mixamorig\d*[:_]?/, '');
      if (n === 'rightarm' || n === 'upperarm.r') rArmBone = obj;
      else if (n === 'rightforearm' || n === 'lowerarm.r') rForeArmBone = obj;
      else if (n === 'righthand' || n === 'wrist.r' || n === 'hand.r') rHandBone = obj;
      else if (n === 'leftarm' || n === 'upperarm.l') lArmBone = obj;
      else if (n === 'leftforearm' || n === 'lowerarm.l') lForeArmBone = obj;
      else if (n === 'lefthand' || n === 'wrist.l' || n === 'hand.l') lHandBone = obj;
    });

    // Aim & Weapon mount aligned smoothly at shoulder/chest forward -Z
    const dummy = new THREE.Group();
    const torso = new THREE.Group();
    torso.position.set(0, hero.id === 'tarek' ? 1.32 : 1.24, 0);
    root.add(torso);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.16, 0.04, -0.36);
    torso.add(weaponMount);

    // Pistol grip & handguard anchors so both hands physically hold the weapon
    const rightGripTarget = new THREE.Object3D();
    rightGripTarget.position.set(0.01, -0.05, 0.12);
    weaponMount.add(rightGripTarget);

    const leftGripTarget = new THREE.Object3D();
    leftGripTarget.position.set(-0.02, -0.035, -0.24);
    weaponMount.add(leftGripTarget);

    const extras = attachHeroCombatExtras(root, weaponMount, weapon, isSquadmate, enableFlashlight, attachments);

    return {
      root,
      pelvis: dummy,
      torso,
      head: dummy,
      leftArm: dummy,
      rightArm: dummy,
      leftLeg: dummy,
      rightLeg: dummy,
      weaponMount,
      ...extras,
      recoilOffset: 0,
      isGlb: true,
      mixer,
      idleAction,
      runAction,
      activeAnim: 'idle',
      modelPivot,
      rArmBone,
      rForeArmBone,
      rHandBone,
      lArmBone,
      lForeArmBone,
      lHandBone,
      rightGripTarget,
      leftGripTarget,
    };
  }

  // Fallback procedural rig while GLB streams in during first 200ms
  const suitMat = new THREE.MeshStandardMaterial({
    color: hero.suitColor,
    roughness: 0.72,
    metalness: 0.12,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: hero.armorColor,
    roughness: 0.45,
    metalness: 0.55,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: hero.skinTone,
    roughness: 0.65,
    metalness: 0.04,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    roughness: 0.7,
    metalness: 0.2,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: hero.visorColor,
    emissiveIntensity: isSquadmate ? 0.6 : 1.35,
    roughness: 0.18,
    metalness: 0.85,
  });

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.95, 0);
  root.add(pelvis);

  const hipMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.28), suitMat);
  hipMesh.castShadow = true;
  pelvis.add(hipMesh);

  const makeLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.15, -0.08, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.32, 6, 10), suitMat);
    thigh.position.y = -0.22;
    leg.add(thigh);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.3, 6, 10), suitMat);
    shin.position.y = -0.62;
    leg.add(shin);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.15, 0.29), bootMat);
    boot.position.set(0, -0.82, -0.05);
    leg.add(boot);
    return leg;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  pelvis.add(leftLeg, rightLeg);

  const torso = new THREE.Group();
  torso.position.set(0, 0.12, 0);
  pelvis.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 0.34), armorMat);
  chest.position.y = 0.28;
  chest.castShadow = true;
  torso.add(chest);

  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.175, 12, 10), skinMat);
  skull.position.y = 0.19;
  head.add(skull);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.085, 0.1), visorMat);
  visor.position.set(0, 0.21, -0.145);
  head.add(visor);

  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  torso.add(leftArm, rightArm);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.18, 0.24, -0.42);
  torso.add(weaponMount);

  const extras = attachHeroCombatExtras(root, weaponMount, weapon, isSquadmate, enableFlashlight, attachments);

  return {
    root,
    pelvis,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    ...extras,
    recoilOffset: 0,
    isGlb: false,
  };
}

// Pre-allocated scratch math objects for allocation-free 60 FPS two-bone arm IK
const _ikP0 = new THREE.Vector3();
const _ikP1 = new THREE.Vector3();
const _ikP2 = new THREE.Vector3();
const _ikTarget = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikCur = new THREE.Vector3();
const _ikWant = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
const _ikElbow = new THREE.Vector3();
const _ikQDelta = new THREE.Quaternion();
const _ikQParent = new THREE.Quaternion();
const _ikQBone = new THREE.Quaternion();
const _ikQRoot = new THREE.Quaternion();

function aimBoneWorld(bone: THREE.Object3D, childBone: THREE.Object3D, targetWorld: THREE.Vector3): void {
  if (!bone.parent) return;
  bone.updateWorldMatrix(true, false);
  childBone.updateWorldMatrix(true, false);
  bone.getWorldPosition(_ikP0);
  childBone.getWorldPosition(_ikP1);
  _ikCur.subVectors(_ikP1, _ikP0);
  _ikWant.subVectors(targetWorld, _ikP0);
  if (_ikCur.lengthSq() < 1e-6 || _ikWant.lengthSq() < 1e-6) return;
  _ikCur.normalize();
  _ikWant.normalize();
  _ikQDelta.setFromUnitVectors(_ikCur, _ikWant);
  bone.parent.getWorldQuaternion(_ikQParent);
  bone.getWorldQuaternion(_ikQBone);
  _ikQDelta.multiply(_ikQBone);
  bone.quaternion.copy(_ikQParent.invert().multiply(_ikQDelta));
  bone.updateMatrixWorld(true);
}

function solveTwoBoneArmIK(
  armBone: THREE.Object3D,
  foreArmBone: THREE.Object3D,
  handBone: THREE.Object3D,
  targetWorld: THREE.Vector3,
  poleWorldDir: THREE.Vector3
): void {
  armBone.updateWorldMatrix(true, false);
  foreArmBone.updateWorldMatrix(true, false);
  handBone.updateWorldMatrix(true, false);

  armBone.getWorldPosition(_ikP0);
  foreArmBone.getWorldPosition(_ikP1);
  handBone.getWorldPosition(_ikP2);

  const l1 = _ikP0.distanceTo(_ikP1);
  const l2 = _ikP1.distanceTo(_ikP2);
  if (l1 < 0.02 || l2 < 0.02) return;

  _ikDir.subVectors(targetWorld, _ikP0);
  const rawDist = _ikDir.length();
  if (rawDist < 0.01) return;
  _ikDir.divideScalar(rawDist);

  const maxReach = (l1 + l2) * 0.992;
  const minReach = Math.abs(l1 - l2) + 0.02;
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

  const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Project pole direction orthogonal to shoulder->target axis for natural outward/downward elbow bend
  _ikPole.copy(poleWorldDir).addScaledVector(_ikDir, -poleWorldDir.dot(_ikDir));
  if (_ikPole.lengthSq() < 1e-5) {
    _ikPole.set(0, -1, 0);
  } else {
    _ikPole.normalize();
  }

  _ikElbow
    .copy(_ikP0)
    .addScaledVector(_ikDir, l1 * cosA)
    .addScaledVector(_ikPole, l1 * sinA);

  aimBoneWorld(armBone, foreArmBone, _ikElbow);
  aimBoneWorld(foreArmBone, handBone, targetWorld);
}

export function animateHeroRig(
  rig: HumanoidRig,
  time: number,
  strafeVel: number,
  aimAngleY: number,
  isRunning: boolean,
  dt: number
): void {
  rig.recoilOffset = THREE.MathUtils.lerp(rig.recoilOffset, 0, Math.min(1, dt * 18));
  if (rig.isGlb && !isRunning) {
    // Classic heroic two-handed diagonal rifle ready stance in Lobby
    rig.weaponMount.position.set(0.06, -0.05 + Math.sin(time * 2.2) * 0.01, -0.33);
    rig.weaponMount.rotation.set(-0.14, 0.56, 0.06);
  } else if (rig.isGlb) {
    // Combat two-handed forward rifle aim downrange (-Z)
    rig.weaponMount.position.set(0.14, 0.03, -0.36 + rig.recoilOffset * 0.12);
    rig.weaponMount.rotation.set(rig.recoilOffset * 0.2, 0, 0);
  } else {
    rig.weaponMount.position.set(0.18, 0.24, -0.42 + rig.recoilOffset * 0.14);
    rig.weaponMount.rotation.set(rig.recoilOffset * 0.22, 0, 0);
  }

  if (rig.isGlb && rig.mixer) {
    const desired = isRunning ? 'run' : 'idle';
    if (rig.activeAnim !== desired && rig.idleAction && rig.runAction) {
      rig.activeAnim = desired;
      // Crossfade instead of stopping one clip and starting the other: the hard cut popped on
      // every start and stop, which is most of why the movement felt like a prototype.
      const next = desired === 'run' ? rig.runAction : rig.idleAction;
      const prev = desired === 'run' ? rig.idleAction : rig.runAction;
      next.reset().setEffectiveTimeScale(desired === 'run' ? 1.12 : 1).play();
      if (prev.isRunning()) prev.crossFadeTo(next, 0.16, false);
    }
    if (isRunning && rig.runAction) {
      const targetScale = THREE.MathUtils.clamp(0.95 + Math.abs(strafeVel) * 0.12, 0.95, 1.42);
      rig.runAction.setEffectiveTimeScale(targetScale);
    }
    rig.mixer.update(dt);

    if (rig.modelPivot) {
      // Weight: a runner leans into the run a touch, which reads as effort without touching the
      // animation clip or the silhouette's width.
      rig.modelPivot.rotation.x = THREE.MathUtils.lerp(
        rig.modelPivot.rotation.x,
        isRunning ? -0.05 : 0,
        Math.min(1, dt * 10)
      );
      rig.modelPivot.rotation.z = THREE.MathUtils.lerp(
        rig.modelPivot.rotation.z,
        isRunning ? THREE.MathUtils.clamp(-strafeVel * 0.022, -0.2, 0.2) : 0,
        Math.min(1, dt * 12)
      );
      rig.modelPivot.rotation.y = THREE.MathUtils.lerp(
        rig.modelPivot.rotation.y,
        isRunning ? THREE.MathUtils.clamp(aimAngleY * 0.6, -0.35, 0.35) : 0,
        Math.min(1, dt * 12)
      );
    }
    rig.torso.rotation.y = THREE.MathUtils.lerp(
      rig.torso.rotation.y,
      isRunning ? THREE.MathUtils.clamp(aimAngleY, -0.5, 0.5) : 0,
      Math.min(1, dt * 16)
    );

    // Apply universal 2-bone arm IK so BOTH hands physically grip the rifle in Lobby & Combat!
    rig.root.updateMatrixWorld(true);
    rig.root.getWorldQuaternion(_ikQRoot);

    if (rig.rArmBone && rig.rForeArmBone && rig.rHandBone && rig.rightGripTarget) {
      rig.rightGripTarget.getWorldPosition(_ikTarget);
      _ikPole.set(0.85, -0.78, 0.35).applyQuaternion(_ikQRoot);
      solveTwoBoneArmIK(rig.rArmBone, rig.rForeArmBone, rig.rHandBone, _ikTarget, _ikPole);
    }
    if (rig.lArmBone && rig.lForeArmBone && rig.lHandBone && rig.leftGripTarget) {
      rig.leftGripTarget.getWorldPosition(_ikTarget);
      _ikPole.set(-0.85, -0.82, 0.25).applyQuaternion(_ikQRoot);
      solveTwoBoneArmIK(rig.lArmBone, rig.lForeArmBone, rig.lHandBone, _ikTarget, _ikPole);
    }
  } else if (isRunning) {
    const stride = time * 9.5;
    const legSwing = Math.sin(stride) * 0.56;
    rig.leftLeg.rotation.x = legSwing;
    rig.rightLeg.rotation.x = -legSwing;
    rig.pelvis.position.y = 0.95 + Math.abs(Math.cos(stride)) * 0.075;
    rig.pelvis.rotation.z = THREE.MathUtils.lerp(
      rig.pelvis.rotation.z,
      THREE.MathUtils.clamp(-strafeVel * 0.025, -0.22, 0.22),
      Math.min(1, dt * 12)
    );
    rig.torso.rotation.y = THREE.MathUtils.lerp(
      rig.torso.rotation.y,
      THREE.MathUtils.clamp(aimAngleY, -0.52, 0.52),
      Math.min(1, dt * 14)
    );
  } else {
    rig.pelvis.position.y = 0.95 + Math.sin(time * 2.2) * 0.025;
  }

  if (rig.droneGroup && rig.droneGroup.visible) {
    rig.droneGroup.position.x = Math.cos(time * 3.5) * 1.05;
    rig.droneGroup.position.y = 2.05 + Math.sin(time * 5.2) * 0.15;
    rig.droneGroup.position.z = Math.sin(time * 3.5) * 0.5;
  }
}

export function createZombieRig(type: ZombieArchetype): ZombieRig {
  const root = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const originalEmissives: number[] = [];

  const register = (mesh: THREE.Mesh) => {
    hitMeshes.push(mesh);
    const mat = mesh.material as THREE.MeshStandardMaterial;
    originalEmissives.push(mat && mat.emissive ? mat.emissive.getHex() : 0x000000);
    return mesh;
  };

  let scaleX = 1.0;
  let scaleY = 1.0;
  let scaleZ = 1.0;

  if (type === 'runner') {
    scaleX = 0.92;
    scaleY = 0.95;
    scaleZ = 0.92;
  } else if (type === 'charger') {
    scaleX = 1.24;
    scaleY = 1.18;
    scaleZ = 1.24;
  } else if (type === 'spitter') {
    scaleX = 1.02;
    scaleY = 1.04;
    scaleZ = 1.02;
  } else if (type === 'bloater') {
    scaleX = 1.48;
    scaleY = 1.16;
    scaleZ = 1.48;
  } else if (type === 'shielder') {
    scaleX = 1.18;
    scaleY = 1.2;
    scaleZ = 1.18;
  } else if (type === 'brute') {
    scaleX = 1.42;
    scaleY = 1.42;
    scaleZ = 1.42;
  } else if (type === 'boss') {
    scaleX = 2.25;
    scaleY = 2.2;
    scaleZ = 2.25;
  }

  root.scale.set(scaleX, scaleY, scaleZ);

  const contactShadow = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
  {
    const shape = shadowTransform(`zombie:${type}:${shadowSeed++}`);
    contactShadow.rotation.set(shape.rotationX, 0, shape.yaw);
    contactShadow.position.y = shape.positionY;
    contactShadow.scale.set(shape.scaleX * 1.05, shape.scaleZ * 1.05, 1);
  }
  root.add(contactShadow);

  // Distinct GLB body per archetype so waves read as real zombie classes, not scaled clones.
  const cloned = modelStore.cloneZombie(type);
  if (cloned) {
    const { model, animations } = cloned;
    const modelPivot = new THREE.Group();
    modelPivot.add(model);
    root.add(modelPivot);

    const bones: THREE.Object3D[] = [];
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        // Every body casts now, not only the heavy two: under a daylight sun a zombie with no
        // shadow reads as pasted onto the road.
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        const origMat = mesh.material as THREE.MeshStandardMaterial;
        if (origMat && origMat.clone) {
          const mat = origMat.clone();
          if (mat.map) mat.map = zombieVariantMap(mat.map, type);
          mat.envMapIntensity = type === 'brute' || type === 'boss' ? 0.75 : 0.62;
          mesh.material = mat;
          register(mesh);
        }
      }
      if ((obj as THREE.Bone).isBone || /spine|torso|head|arm|body|shoulder/i.test(obj.name)) bones.push(obj);
    });

    const boneByName = (pattern: RegExp): THREE.Object3D | null => {
      for (const bone of bones) if (pattern.test(bone.name)) return bone;
      return null;
    };
    const attachProp = (
      bone: THREE.Object3D | null,
      mesh: THREE.Mesh,
      forwardMetres: number,
      upMetres = 0,
      sidewaysMetres = 0
    ): THREE.Mesh | null => {
      if (!bone) return null;
      bone.updateWorldMatrix(true, false);
      const worldScale = bone.getWorldScale(new THREE.Vector3()).x || 1;
      mesh.scale.setScalar(1 / worldScale);
      const toBoneSpace = new THREE.Vector3(sidewaysMetres, upMetres, forwardMetres)
        .applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert())
        .divideScalar(worldScale);
      mesh.position.copy(toBoneSpace);
      bone.add(mesh);
      register(mesh);
      return mesh;
    };

    // The shielder's shield handle. It is the mesh attachProp puts on the left forearm, so the block
    // behaviour and any future shield-break effect have something to point at; every other archetype
    // leaves it undefined.
    let riotShield: THREE.Mesh | undefined;

    // Shielder: reinforced riot shield with glowing cobalt chevron + heavy armored pauldron.
    if (type === 'shielder') {
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.68, 0.06),
        new THREE.MeshStandardMaterial({
          color: 0x1e3a5f,
          emissive: 0x0284c7,
          emissiveIntensity: 0.95,
          metalness: 0.85,
          roughness: 0.22,
        })
      );
      const slit = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.08, 0.075),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
      );
      slit.position.set(0, 0.18, 0);
      shield.add(slit);
      riotShield =
        attachProp(
          boneByName(/leftforearm|leftarm|left_forearm|lowerarm\.l|upperarm\.l/i) ||
            boneByName(/spine02|spine|torso|body/i),
          shield,
          0.18,
          0.04,
          0.08
        ) ?? undefined;
    }

    // Spitter: venomous lime throat sac + shoulder acid glands.
    if (type === 'spitter') {
      const acidMat = new THREE.MeshStandardMaterial({
        color: 0x84cc16,
        emissive: 0xa3e635,
        emissiveIntensity: 1.45,
        roughness: 0.28,
      });
      const throatPod = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), acidMat);
      attachProp(boneByName(/head|neck/i) || boneByName(/spine02|spine|torso|body/i), throatPod, 0.1, -0.05, 0);
      const shoulderPod = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), acidMat.clone());
      attachProp(boneByName(/rightarm|upperarm\.r|spine02|spine|torso/i), shoulderPod, 0.04, 0.08, 0.14);
    }

    // Bloater: glowing chest sac + dual dorsal acid blisters.
    if (type === 'bloater') {
      const bioMat = new THREE.MeshStandardMaterial({
        color: 0xd9f99d,
        emissive: 0xa3e635,
        emissiveIntensity: 1.25,
        roughness: 0.3,
      });
      const sac = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), bioMat);
      attachProp(boneByName(/spine02|spine|torso|body/i), sac, 0.12);
      [-0.1, 0.1].forEach((bx) => {
        const blister = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), bioMat.clone());
        attachProp(boneByName(/spine02|spine|torso|body/i), blister, -0.13, 0.06, bx);
      });
    }

    // Charger: curved crimson ram horns + glowing battering shoulder pauldrons.
    if (type === 'charger') {
      const hornMat = new THREE.MeshStandardMaterial({ color: 0xff2244, emissive: 0xdc2626, emissiveIntensity: 1.6 });
      const pauldronMat = new THREE.MeshStandardMaterial({
        color: 0x7c2d12,
        emissive: 0xf97316,
        emissiveIntensity: 0.9,
        metalness: 0.65,
        roughness: 0.32,
      });
      [-1, 1].forEach((side) => {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.19, 6), hornMat.clone());
        horn.rotation.x = 0.6;
        attachProp(boneByName(/head/i) || boneByName(/torso|body/i), horn, 0.09, 0.06, side * 0.095);

        const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.2), pauldronMat.clone());
        attachProp(boneByName(/spine02|spine|torso|body/i), pauldron, 0.04, 0.1, side * 0.22);
      });
    }

    // Brute: heavy Kevlar armored chest plate + bolted steel shoulder guards matching ArmorPlating.
    if (type === 'brute') {
      const kevlarMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.36,
        metalness: 0.78,
      });
      const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.24), kevlarMat);
      attachProp(boneByName(/spine02|spine|torso|body/i), chestPlate, 0.07, 0.02, 0);
      [-1, 1].forEach((side) => {
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.2), kevlarMat.clone());
        attachProp(boneByName(/spine02|spine|torso|body/i), guard, 0.02, 0.1, side * 0.22);
      });
    }

    // Runner: predatory forward sprint lean.
    if (type === 'runner') {
      modelPivot.rotation.x = 0.22;
    }

    if (type === 'boss') {
      // Warlord Siege Boss: crown horns + molten reactor pauldrons + dark titanium carapace + ground ring.
      const bossPlateMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.28,
        metalness: 0.85,
      });
      const bossCoreMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 1.7,
        roughness: 0.22,
      });
      const carapace = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.24), bossPlateMat);
      attachProp(boneByName(/spine02|spine/i), carapace, 0.08, 0.02, 0);
      [-1, 1].forEach((side) => {
        const crownHorn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 6), bossCoreMat.clone());
        crownHorn.rotation.x = 0.35;
        crownHorn.rotation.z = -side * 0.25;
        attachProp(boneByName(/head/i), crownHorn, 0.06, 0.09, side * 0.1);

        const reactor = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), bossCoreMat.clone());
        attachProp(boneByName(/spine02|spine/i), reactor, 0.02, 0.14, side * 0.24);
      });

      const auraRing = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.42, 24),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
        })
      );
      auraRing.rotation.x = -Math.PI / 2;
      auraRing.position.y = 0.05;
      root.add(auraRing);
    }

    let hpBarFill: THREE.Mesh | undefined;
    let hpBar: THREE.Group | undefined;
    if (type === 'brute' || type === 'bloater' || type === 'charger' || type === 'shielder') {
      // One group for the bar, so hiding it hides the frame and the fill together. They used to be two
      // meshes on the root, and a dead brute kept its empty black frame floating over the corpse.
      hpBar = new THREE.Group();
      hpBar.position.set(0, 2.2, 0);

      const barBg = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 0.13),
        new THREE.MeshBasicMaterial({ color: 0x0f172a })
      );
      hpBar.add(barBg);

      hpBarFill = new THREE.Mesh(
        new THREE.PlaneGeometry(1.08, 0.09),
        new THREE.MeshBasicMaterial({
          color: type === 'shielder' ? 0x38bdf8 : type === 'charger' ? 0xf97316 : 0xef4444,
        })
      );
      hpBarFill.position.set(0, 0, 0.01);
      hpBar.add(hpBarFill);

      root.add(hpBar);
    }

    // Play real skeletal Walk / Run animation with randomized phase offset!
    const mixer = new THREE.AnimationMixer(model);
    const wantRun = type === 'runner' || type === 'charger';
    const clip =
      animations.find((a) => a.name.toLowerCase().includes(wantRun ? 'run' : 'walk')) ||
      // A body with no run clip still has to move: walking fast is a better failure than standing
      // frozen on whatever clip happens to be first.
      (wantRun ? animations.find((a) => a.name.toLowerCase().includes('walk')) : undefined) ||
      animations[0];
    if (clip) {
      const action = mixer.clipAction(clip);
      action.timeScale =
        type === 'runner'
          ? 1.48
          : type === 'charger'
            ? 1.5
            : type === 'bloater' || type === 'brute'
              ? 0.9
              : type === 'boss'
                ? 0.8
                : 1.1;
      action.time = Math.random() * clip.duration;
      action.play();
    }

    // These models ship their own Death clip, so a kill plays the body's own collapse instead of
    // only a rotation we invented.
    const deathClip = animations.find((a) => a.name.toLowerCase().includes('death'));
    const deathAction = deathClip ? mixer.clipAction(deathClip) : undefined;

    const dummy = new THREE.Group();
    return {
      root,
      pelvis: dummy,
      torso: dummy,
      head: dummy,
      leftArm: dummy,
      rightArm: dummy,
      leftLeg: dummy,
      rightLeg: dummy,
      hitMeshes,
      originalEmissives,
      baseScale: root.scale.clone(),
      hpBarFill,
      hpBar,
      riotShield,
      isGlb: true,
      mixer,
      modelPivot,
      contactShadow,
      deathAction,
    };
  }

  // Fallback procedural zombie if GLB still loading
  const clothMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.9 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x6f7f67, roughness: 0.82 });
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.92, 0);
  root.add(pelvis);
  const torso = new THREE.Group();
  torso.position.set(0, 0.12, 0);
  pelvis.add(torso);
  const body = register(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.34), clothMat.clone()));
  body.position.y = 0.28;
  torso.add(body);
  const head = new THREE.Group();
  head.position.set(0, 0.65, 0);
  torso.add(head);
  head.add(register(new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), skinMat.clone())));
  const dummy = new THREE.Group();
  return {
    root,
    pelvis,
    torso,
    head,
    leftArm: dummy,
    rightArm: dummy,
    leftLeg: dummy,
    rightLeg: dummy,
    hitMeshes,
    originalEmissives,
    baseScale: root.scale.clone(),
    contactShadow,
    isGlb: false,
  };
}

export function resetZombieRig(rig: ZombieRig): void {
  rig.root.visible = false;
  rig.root.position.set(0, 0, -60);
  rig.root.rotation.set(0, 0, 0);
  // Undo any per-spawn size, so a mini-boss's scale cannot follow its rig back into the pool and
  // come out on the next main boss.
  if (rig.baseScale) rig.root.scale.copy(rig.baseScale);
  if (rig.contactShadow) {
    rig.contactShadow.visible = true;
  }
  if (rig.modelPivot) {
    rig.modelPivot.position.set(0, 0, 0);
    rig.modelPivot.rotation.set(0, 0, 0);
  }
  if (rig.hpBarFill) {
    rig.hpBarFill.scale.x = 1;
  }
  rig.hitMeshes.forEach((m, idx) => {
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat.emissive) mat.emissive.setHex(rig.originalEmissives[idx] || 0);
    if (mat && 'opacity' in mat) mat.opacity = 1;
  });
}

export function animateZombieRig(
  rig: ZombieRig,
  time: number,
  seed: number,
  speed: number,
  type: ZombieArchetype,
  flinch = 0,
  dt = 0.016,
  slamProgress = 0
): void {
  if (rig.isGlb && rig.mixer) {
    rig.mixer.update(dt);
    if (rig.modelPivot) {
      const slamArc = slamProgress > 0 ? Math.sin(Math.min(1, slamProgress) * Math.PI) : 0;
      rig.modelPivot.position.y = slamArc * 0.62;
      rig.modelPivot.rotation.x = -flinch * 0.28 + (type === 'runner' ? 0.22 : 0) + slamArc * 0.42;
    }
    return;
  }

  const freq = type === 'runner' || type === 'charger' ? 14.0 : 7.5 + speed * 0.25;
  const phase = time * freq + seed;
  rig.pelvis.position.y = 0.92 + Math.abs(Math.cos(phase)) * 0.075;
  rig.torso.rotation.x = 0.2 - flinch * 0.4;
}
