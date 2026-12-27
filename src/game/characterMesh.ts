import * as THREE from 'three';
import type { HeroDef, WeaponDef } from './data';
import { modelStore } from './modelLoader';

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
  riotShield?: THREE.Mesh;
  // Real GLB skeletal animation properties
  isGlb: boolean;
  mixer?: THREE.AnimationMixer;
  modelPivot?: THREE.Group;
  /** The model's own baked Death clip, when it ships one. */
  deathAction?: THREE.AnimationAction;
}

const shadowDiscGeo = new THREE.CircleGeometry(0.6, 14);
const shadowDiscMat = new THREE.MeshBasicMaterial({
  color: 0x000000,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
});

export function buildWeaponMesh(weapon: WeaponDef): { group: THREE.Group; muzzleZ: number } {
  const g = new THREE.Group();
  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x262b33,
    roughness: 0.36,
    metalness: 0.84,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: weapon.color,
    roughness: 0.5,
    metalness: 0.28,
  });
  const opticGlow = new THREE.MeshStandardMaterial({
    color: 0x111827,
    emissive: new THREE.Color(weapon.accentHex),
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  const isShotgun = weapon.id === 'sg_m870';
  const isSniper = weapon.id === 'sr_m24';
  const isSmg = weapon.id === 'smg_mp5';

  const barrelLen = isSniper ? 0.96 : isShotgun ? 0.72 : isSmg ? 0.42 : 0.66;
  const receiverLen = isSniper ? 0.46 : isSmg ? 0.36 : 0.44;

  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.14, receiverLen),
    polymer
  );
  receiver.position.set(0, 0, -0.05);
  receiver.castShadow = true;
  g.add(receiver);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(isShotgun ? 0.036 : 0.024, isShotgun ? 0.036 : 0.024, barrelLen, 8),
    gunMetal
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -receiverLen * 0.5 - barrelLen * 0.45);
  g.add(barrel);

  const handguard = new THREE.Mesh(
    new THREE.BoxGeometry(0.095, 0.085, barrelLen * 0.58),
    gunMetal
  );
  handguard.position.set(0, -0.005, -receiverLen * 0.5 - barrelLen * 0.22);
  g.add(handguard);

  if (!isShotgun) {
    const magH = isSmg ? 0.28 : isSniper ? 0.16 : 0.24;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, magH, 0.09), gunMetal);
    mag.position.set(0, -magH * 0.5 - 0.04, -0.09);
    mag.rotation.x = 0.18;
    g.add(mag);
  }

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.12, 0.28), polymer);
  stock.position.set(0, -0.02, receiverLen * 0.5 + 0.08);
  g.add(stock);

  const optic = new THREE.Mesh(
    isSniper
      ? new THREE.CylinderGeometry(0.038, 0.032, 0.34, 8)
      : new THREE.BoxGeometry(0.07, 0.065, 0.14),
    gunMetal
  );
  if (isSniper) optic.rotation.x = Math.PI / 2;
  optic.position.set(0, 0.105, -0.04);
  g.add(optic);

  const reticle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.022, 0.02), opticGlow);
  reticle.position.set(0, 0.108, -0.115);
  g.add(reticle);

  const muzzleZ = -receiverLen * 0.5 - barrelLen * 0.92;
  return { group: g, muzzleZ };
}

function attachHeroCombatExtras(
  root: THREE.Group,
  weaponMount: THREE.Group,
  weapon: WeaponDef,
  isSquadmate: boolean,
  enableFlashlight: boolean
) {
  const builtWeapon = buildWeaponMesh(weapon);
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
function coolTintedMap(tex: THREE.Texture): THREE.Texture {
  const cached = coolTintCache.get(tex.uuid);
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
    const lum = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
    px[i] = Math.min(255, lum * 0.78 + 46);
    px[i + 1] = Math.min(255, lum * 0.86 + 52);
    px[i + 2] = Math.min(255, lum * 0.92 + 62);
  }
  ctx.putImageData(image, 0, 0);
  const out = tex.clone();
  out.image = canvas;
  out.needsUpdate = true;
  coolTintCache.set(tex.uuid, out);
  return out;
}


/** Same idea as the hero's re-tint, for the enemies: pale, low-saturation flesh so the street stays
 *  the brightest thing and the enemies read by silhouette, not by hue. */
const paleZombieCache = new Map<string, THREE.Texture>();
function paleZombieMap(tex: THREE.Texture): THREE.Texture {
  const cached = paleZombieCache.get(tex.uuid);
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
    // This used to collapse every channel toward luminance and then add ~50, which crushed the
    // texture into flat near-white: the "silly and white, not realistic" report. Keep 85% of the
    // original pixel and lift it a little, cooling the shadows instead of bleaching them.
    px[i] = Math.min(255, px[i] * 0.85 + 16);
    px[i + 1] = Math.min(255, px[i + 1] * 0.85 + 18);
    px[i + 2] = Math.min(255, px[i + 2] * 0.86 + 22);
  }
  ctx.putImageData(image, 0, 0);
  const out = tex.clone();
  out.image = canvas;
  out.needsUpdate = true;
  paleZombieCache.set(tex.uuid, out);
  return out;
}

export function createHeroRig(
  hero: HeroDef,
  weapon: WeaponDef,
  isSquadmate = false,
  enableFlashlight = false
): HumanoidRig {
  const root = new THREE.Group();
  const baseScale = isSquadmate ? 0.84 : hero.id === 'tarek' ? 1.1 : 1.0;
  root.scale.setScalar(baseScale);

  const contactShadow = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // Prefer each Hero's UNIQUE rigged 3D GLB model when loaded (squadmates use Vanguard Soldier)
  const cloned = modelStore.cloneHero(isSquadmate ? 'marcus' : hero.id);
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

          if (hero.id === 'marcus' || isSquadmate) {
            if (meshName.includes('visor')) {
              mat.emissive = visorColor.clone();
              mat.emissiveIntensity = isSquadmate ? 1.0 : 2.1;
              mat.roughness = 0.12;
              mat.metalness = 0.92;
              mat.envMapIntensity = 1.6;
            } else {
              // The survivor is lit by a 2.2-intensity warm sun at 1.24 exposure, so anything
              // near-white clips to the light's own hue and loses its form. Keep the body pale
              // but mid-light, and make sure it carries no emissive of its own.
              if (mat.emissive) mat.emissive.setHex(0x000000);
              mat.emissiveIntensity = 1;
              if (mat.map) mat.map = coolTintedMap(mat.map);
              mat.color.multiply(new THREE.Color(isSquadmate ? 0xd8e2e2 : 0xf0f5f7));
              mat.roughness = Math.min(0.9, (mat.roughness ?? 0.55) * 1.1);
              mat.envMapIntensity = 1.0;
            }
          } else if (hero.id === 'tarek') {
            // Heavy Cyber-Exo Trooper: dark titanium chassis + glowing crimson armor plates
            if (meshName.includes('joint') || meshName.includes('001')) {
              mat.color = new THREE.Color(0x1e2430);
              mat.emissive = new THREE.Color(0x991b1b);
              mat.emissiveIntensity = 0.75;
              mat.roughness = 0.28;
              mat.metalness = 0.85;
              mat.envMapIntensity = 1.5;
            } else {
              mat.color = new THREE.Color(0x3a2328);
              mat.roughness = 0.34;
              mat.metalness = 0.78;
              mat.envMapIntensity = 1.45;
            }
          } else if (hero.id === 'elena') {
            // Ghost Sniper Elena: sleek midnight-cobalt highlight over her operative outfit
            mat.roughness = Math.min(0.72, (mat.roughness ?? 0.55) * 0.92);
            mat.envMapIntensity = 1.15;
          } else if (hero.id === 'sara') {
            // Tech-Medic Sara: crisp natural textures with subtle emerald sheen
            mat.roughness = Math.min(0.78, (mat.roughness ?? 0.62) * 0.94);
            mat.envMapIntensity = 1.05;
          }
          mesh.material = mat;
        }
      }
    });

    // Signature tactical back/shoulder silhouette accents for Elena, Tarek & Sara
    if (!isSquadmate && hero.id === 'tarek') {
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({ color: 0xff3b4e })
      );
      core.position.set(0, 1.38, -0.18);
      modelPivot.add(core);
    } else if (!isSquadmate && hero.id === 'sara') {
      const medPack = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.38, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.65 })
      );
      medPack.position.set(0, 1.24, 0.18);
      const medStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.06, 0.04),
        new THREE.MeshBasicMaterial({ color: 0x10b981 })
      );
      medStrip.position.set(0, 1.26, 0.27);
      const medStripV = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.18, 0.04),
        new THREE.MeshBasicMaterial({ color: 0x10b981 })
      );
      medStripV.position.set(0, 1.26, 0.27);
      modelPivot.add(medPack, medStrip, medStripV);
    }

    // Skeletal AnimationMixer (Idle / Run or fast Walking)
    const mixer = new THREE.AnimationMixer(animTarget);
    const idleClip =
      animations.find((a) => a.name.toLowerCase().includes('idle')) || animations[0];
    const runClip =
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

    // Locate Mixamo / ReadyPlayerMe arm & hand bones for two-handed rifle grip IK
    let rArmBone: THREE.Object3D | undefined;
    let rForeArmBone: THREE.Object3D | undefined;
    let rHandBone: THREE.Object3D | undefined;
    let lArmBone: THREE.Object3D | undefined;
    let lForeArmBone: THREE.Object3D | undefined;
    let lHandBone: THREE.Object3D | undefined;

    animTarget.traverse((obj) => {
      const n = obj.name.toLowerCase().replace(/^mixamorig\d*[:_]?/, '');
      if (n === 'rightarm') rArmBone = obj;
      else if (n === 'rightforearm') rForeArmBone = obj;
      else if (n === 'righthand') rHandBone = obj;
      else if (n === 'leftarm') lArmBone = obj;
      else if (n === 'leftforearm') lForeArmBone = obj;
      else if (n === 'lefthand') lHandBone = obj;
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

    const extras = attachHeroCombatExtras(root, weaponMount, weapon, isSquadmate, enableFlashlight);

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
    color: isSquadmate ? 0x36413b : hero.suitColor,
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

  const extras = attachHeroCombatExtras(root, weaponMount, weapon, isSquadmate, enableFlashlight);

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
      if (prev.isRunning()) prev.crossFadeTo(next, 0.15, false);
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

/** Readability tuning for enemies against the street (see the material pass in createZombieRig). */
const ENEMY_VALUE_LIFT = 1.18;
const ENEMY_EMISSIVE_LIFT = 1.5;

/** Palette experiment: pale flesh, dark cool gear, no glow. */
const ENEMY_FLESH = new THREE.Color(0xd2d8d6);
const ENEMY_FLESH_MIX = 0.35;
const ENEMY_CLOTH = new THREE.Color(0x39434f);
const ENEMY_CLOTH_MIX = 0.65;
const ENEMY_FLESH_LUMA = 0.34;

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
  let tintHex = 0xffffff;
  let emissiveHex = 0x000000;
  let emissiveInt = 0;

  if (type === 'runner') {
    scaleX = 0.92;
    scaleY = 0.95;
    scaleZ = 0.92;
    tintHex = 0xd97373;
    emissiveHex = 0x3b0a0a;
    emissiveInt = 0.35;
  } else if (type === 'charger') {
    scaleX = 1.24;
    scaleY = 1.18;
    scaleZ = 1.24;
    tintHex = 0xe84a5f;
    emissiveHex = 0x991b1b;
    emissiveInt = 0.65;
  } else if (type === 'spitter') {
    scaleX = 1.02;
    scaleY = 1.04;
    scaleZ = 1.02;
    tintHex = 0x86efac;
    emissiveHex = 0x3f6212;
    emissiveInt = 0.7;
  } else if (type === 'bloater') {
    scaleX = 1.48;
    scaleY = 1.16;
    scaleZ = 1.48;
    tintHex = 0xbef264;
    emissiveHex = 0x4d7c0f;
    emissiveInt = 0.65;
  } else if (type === 'shielder') {
    scaleX = 1.18;
    scaleY = 1.2;
    scaleZ = 1.18;
    tintHex = 0x93c5fd;
    emissiveHex = 0x0c4a6e;
    emissiveInt = 0.45;
  } else if (type === 'brute') {
    scaleX = 1.42;
    scaleY = 1.42;
    scaleZ = 1.42;
    tintHex = 0x8f9aa8;
    emissiveHex = 0x1e293b;
    emissiveInt = 0.4;
  } else if (type === 'boss') {
    scaleX = 2.25;
    scaleY = 2.2;
    scaleZ = 2.25;
    tintHex = 0xa85568;
    emissiveHex = 0x7f1d1d;
    emissiveInt = 0.85;
  }

  root.scale.set(scaleX, scaleY, scaleZ);

  const contactShadow = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  contactShadow.scale.setScalar(1.05);
  root.add(contactShadow);

  // One body per archetype family, so a bloater and a runner are different silhouettes instead
  // of the same model in two tints.
  const variant: 'basic' | 'runner' | 'bloater' =
    type === 'runner' || type === 'charger' || type === 'spitter'
      ? 'runner'
      : type === 'bloater' || type === 'brute' || type === 'boss'
        ? 'bloater'
        : 'basic';
  const cloned = modelStore.cloneZombie(variant);
  if (cloned) {
    const { model, animations } = cloned;
    const modelPivot = new THREE.Group();
    modelPivot.add(model);
    root.add(modelPivot);

    // The silhouette now does the archetype work, so the tint is a hint rather than a paint job:
    // these models carry their own textures and a full-strength tint turned them cartoon orange
    // and green against a pale, low-saturation street.
    const tintColor = new THREE.Color(tintHex).lerp(new THREE.Color(0xffffff), 0.62);
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = type === 'boss' || type === 'brute';
        mesh.receiveShadow = false;
        const origMat = mesh.material as THREE.MeshStandardMaterial;
        if (origMat && origMat.clone) {
          const mat = origMat.clone();
          if (mat.map) mat.map = paleZombieMap(mat.map);
          mat.color.multiply(tintColor);
          // Enemies are small, fast and mostly seen against mid-grey asphalt. The tint multiply
          // alone left them reading as dark blobs at phone size, so lift their value a little and
          // let the archetype glow carry further. Both are free: no extra draw calls, no new art.
          mat.color.multiplyScalar(1.0);
          // Reference palette (Last Human: Final Stand): the enemy reads by value, not hue.
          // Flesh goes near-white, clothing and gear go dark and cool, and the glow is removed
          // entirely - so the silhouette is the brightest thing on the road instead of a tinted
          // shape competing with the neon gates.
          const lum = mat.color.r * 0.299 + mat.color.g * 0.587 + mat.color.b * 0.114;
          if (lum > ENEMY_FLESH_LUMA) {
            mat.color.lerp(ENEMY_FLESH, ENEMY_FLESH_MIX);
          } else {
            mat.color.lerp(ENEMY_CLOTH, ENEMY_CLOTH_MIX);
          }
          mat.envMapIntensity = 0.55;
          if (emissiveHex) {
            mat.emissive = new THREE.Color(0x000000);
            mat.emissiveIntensity = 0;
          }
          mesh.material = mat;
          register(mesh);
        }
      }
    });

    // Attach archetype tactical silhouettes so every special enemy reads instantly
    if (type === 'charger') {
      const hornMat = new THREE.MeshStandardMaterial({
        color: 0xff2244,
        emissive: 0xdc2626,
        emissiveIntensity: 2.0,
      });
      [-0.36, 0.36].forEach((hx) => {
        const spike = register(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.45, 6), hornMat.clone()));
        spike.position.set(hx, 1.52, 0.14);
        spike.rotation.x = 0.65;
        modelPivot.add(spike);
      });
    }

    let riotShield: THREE.Mesh | undefined;
    if (type === 'shielder') {
      const shieldMat = new THREE.MeshStandardMaterial({
        color: 0x1e3a5f,
        emissive: 0x0284c7,
        emissiveIntensity: 0.9,
        metalness: 0.85,
        roughness: 0.22,
      });
      riotShield = register(new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.32, 0.12), shieldMat));
      riotShield.position.set(0, 1.08, 0.56);
      modelPivot.add(riotShield);

      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.14, 0.16),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      bar.position.set(0, 1.4, 0.56);
      modelPivot.add(bar);
    }

    if (type === 'bloater') {
      const sac = register(
        new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 10, 8),
          new THREE.MeshStandardMaterial({
            color: 0xd9f99d,
            emissive: 0xa3e635,
            emissiveIntensity: 1.9,
          })
        )
      );
      sac.position.set(0, 1.08, 0.28);
      modelPivot.add(sac);
    }

    if (type === 'runner') {
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2244 });
      [-0.08, 0.08].forEach((ex) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), eyeMat);
        eye.position.set(ex, 1.56, 0.22);
        modelPivot.add(eye);
      });
    }

    if (type === 'spitter') {
      const podMat = new THREE.MeshStandardMaterial({
        color: 0x84cc16,
        emissive: 0x65a30d,
        emissiveIntensity: 2.2,
      });
      [-0.3, 0.3].forEach((px) => {
        const pod = register(new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), podMat.clone()));
        pod.position.set(px, 1.42, 0.06);
        modelPivot.add(pod);
      });
    }

    if (type === 'brute') {
      const armorMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.78,
        roughness: 0.3,
      });
      [-0.44, 0.44].forEach((px) => {
        const pauldron = register(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.42), armorMat.clone()));
        pauldron.position.set(px, 1.45, 0.02);
        modelPivot.add(pauldron);
      });
    }

    if (type === 'boss') {
      const core = register(
        new THREE.Mesh(
          new THREE.OctahedronGeometry(0.26, 0),
          new THREE.MeshStandardMaterial({
            color: 0xff2244,
            emissive: 0xff1133,
            emissiveIntensity: 3.0,
          })
        )
      );
      core.position.set(0, 1.25, 0.38);
      modelPivot.add(core);

      const bossArmorMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.85,
        metalness: 0.85,
        roughness: 0.25,
      });
      [-0.5, 0.5].forEach((px) => {
        const pauldron = register(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.48), bossArmorMat.clone()));
        pauldron.position.set(px, 1.5, 0.04);
        modelPivot.add(pauldron);
      });

      const hornMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xef4444,
        emissiveIntensity: 2.4,
      });
      [-0.22, 0.22].forEach((hx) => {
        const horn = register(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.42, 6), hornMat.clone()));
        horn.position.set(hx, 1.88, 0.06);
        horn.rotation.z = hx < 0 ? 0.35 : -0.35;
        modelPivot.add(horn);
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
    if (type === 'brute' || type === 'bloater' || type === 'charger' || type === 'shielder') {
      const barBg = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 0.13),
        new THREE.MeshBasicMaterial({ color: 0x0f172a })
      );
      barBg.position.set(0, 2.2, 0);
      root.add(barBg);

      hpBarFill = new THREE.Mesh(
        new THREE.PlaneGeometry(1.08, 0.09),
        new THREE.MeshBasicMaterial({
          color: type === 'shielder' ? 0x38bdf8 : type === 'charger' ? 0xf97316 : 0xef4444,
        })
      );
      hpBarFill.position.set(0, 2.2, 0.01);
      root.add(hpBarFill);
    }

    // Play real skeletal Walk / Run animation with randomized phase offset!
    const mixer = new THREE.AnimationMixer(model);
    const wantRun = type === 'runner' || type === 'charger';
    const clip =
      animations.find((a) => a.name.toLowerCase().includes(wantRun ? 'run' : 'walk')) ||
      animations[0];
    if (clip) {
      const action = mixer.clipAction(clip);
      action.timeScale =
        type === 'runner'
          ? 1.35
          : type === 'charger'
            ? 1.5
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
      hpBarFill,
      riotShield,
      isGlb: true,
      mixer,
      modelPivot,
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
    isGlb: false,
  };
}

export function resetZombieRig(rig: ZombieRig): void {
  rig.root.visible = false;
  rig.root.position.set(0, 0, -60);
  rig.root.rotation.set(0, 0, 0);
  if (rig.modelPivot) {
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
  dt = 0.016
): void {
  if (rig.isGlb && rig.mixer) {
    rig.mixer.update(dt);
    if (rig.modelPivot) {
      rig.modelPivot.rotation.x = -flinch * 0.28;
    }
    return;
  }

  const freq = type === 'runner' || type === 'charger' ? 14.0 : 7.5 + speed * 0.25;
  const phase = time * freq + seed;
  rig.pelvis.position.y = 0.92 + Math.abs(Math.cos(phase)) * 0.075;
  rig.torso.rotation.x = 0.2 - flinch * 0.4;
}
