import * as THREE from 'three';
import type { CfHeroDef, CfWeaponDef } from './data';
import type { CfEnemyKind } from './CrownfallTactics';
import { crownfallModels, type CfEnemyModelKey } from './crownfallModels';

export interface MedievalHeroRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  cape: THREE.Mesh;
  bowGroup: THREE.Group;
  arrowMesh: THREE.Mesh;
  drawTimer: number;
  usesGlb?: boolean;
  usesGlbWeapon?: boolean;
  mixer?: THREE.AnimationMixer;
  actions?: {
    idle?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    shoot?: THREE.AnimationAction;
    /** True standing idle (breathing), used in the lobby instead of the combat aiming loop. */
    rest?: THREE.AnimationAction;
  };
  activeAnim?: 'idle' | 'run' | 'shoot' | 'rest';
}

export interface MedievalEnemyRig {
  root: THREE.Group;
  leftLeg?: THREE.Group;
  rightLeg?: THREE.Group;
  weaponArm?: THREE.Group;
  ramLog?: THREE.Mesh;
  hpBar?: THREE.Mesh;
  aura?: THREE.Mesh;
  telegraph?: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
  /** Wing pivots for the procedural flying raider. */
  leftWing?: THREE.Group;
  rightWing?: THREE.Group;
  usesGlb?: boolean;
  mixer?: THREE.AnimationMixer;
  actions?: {
    move?: THREE.AnimationAction;
    attack?: THREE.AnimationAction;
    death?: THREE.AnimationAction;
  };
  activeAnim?: 'move' | 'attack' | 'death';
}

export interface MedievalAllyRig {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  swordArm: THREE.Group;
  usesGlb?: boolean;
  mixer?: THREE.AnimationMixer;
  actions?: {
    idle?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    attack?: THREE.AnimationAction;
  };
  activeAnim?: 'idle' | 'run' | 'attack';
}

function findClip(clips: THREE.AnimationClip[], candidates: string[]): THREE.AnimationClip | undefined {
  for (const name of candidates) {
    const exact = clips.find((c) => c.name === name);
    if (exact) return exact;
  }
  for (const name of candidates) {
    const lower = name.toLowerCase();
    const partial = clips.find((c) => c.name.toLowerCase().includes(lower));
    if (partial) return partial;
  }
  return clips[0];
}

function hideSlotChildren(slot: THREE.Object3D | undefined, keepNames: string[] = []): void {
  if (!slot) return;
  const keep = new Set(keepNames);
  for (const child of slot.children) {
    child.visible = keep.has(child.name);
  }
}

/**
 * Builds a real 3D curved medieval Bow, Crossbow, Triple Warbow, or Dragon Ballista
 * with nocked arrow/bolt.
 */
export function buildMedievalWeapon(weapon: CfWeaponDef): { group: THREE.Group; arrow: THREE.Mesh } {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: weapon.id === 'bow_royal' ? 0x854d0e : weapon.color,
    roughness: 0.55,
    metalness: 0.2,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: weapon.id === 'xbow_rapid' ? 0x38bdf8 : weapon.id === 'warbow_tri' ? 0xc084fc : 0xfbbf24,
    emissive: weapon.id === 'ballista_dragon' ? 0xdc2626 : 0xd97706,
    emissiveIntensity: 0.35,
    metalness: 0.85,
    roughness: 0.22,
  });
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });

  if (weapon.id === 'xbow_rapid' || weapon.id === 'ballista_dragon') {
    const scale = weapon.id === 'ballista_dragon' ? 1.28 : 0.95;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.11 * scale, 0.1 * scale, 0.72 * scale), woodMat);
    stock.position.set(0, 0, 0.18 * scale);
    group.add(stock);
    [-1, 1].forEach((side) => {
      const limb = new THREE.Mesh(new THREE.BoxGeometry(0.46 * scale, 0.06 * scale, 0.08 * scale), goldMat);
      limb.position.set(side * 0.22 * scale, 0.02, 0.44 * scale);
      limb.rotation.y = side * -0.28;
      group.add(limb);
    });
    const str = new THREE.Mesh(new THREE.BoxGeometry(0.84 * scale, 0.016, 0.016), stringMat);
    str.position.set(0, 0.02, 0.32 * scale);
    group.add(str);
  } else {
    const radius = weapon.id === 'warbow_tri' ? 0.62 : 0.56;
    const arc = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.042, 8, 18, Math.PI * 0.92), woodMat);
    arc.rotation.z = -Math.PI * 0.46;
    arc.rotation.y = Math.PI / 2;
    arc.position.set(0, 0.02, -0.04);
    group.add(arc);

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.18, 8), goldMat);
    grip.position.set(0, 0.02, radius - 0.04);
    group.add(grip);
    [-1, 1].forEach((dir) => {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 6), goldMat);
      tip.position.set(0, 0.02 + dir * (radius * 0.96), 0.02);
      tip.rotation.x = dir > 0 ? 0 : Math.PI;
      group.add(tip);
    });

    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, radius * 1.9, 6), stringMat);
    str.position.set(0, 0.02, 0.02);
    group.add(str);
  }

  const arrow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.78, 6),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: weapon.id === 'ballista_dragon' ? 0xf97316 : 0xf59e0b,
      emissiveIntensity: 0.75,
    })
  );
  arrow.rotation.x = Math.PI / 2;
  arrow.position.set(0, 0.04, 0.38);

  const arrowhead = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.16, 5),
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xef4444,
      emissiveIntensity: 1.1,
    })
  );
  arrowhead.position.set(0, 0.42, 0);
  arrow.add(arrowhead);
  group.add(arrow);

  return { group, arrow };
}

/**
 * Creates an animated 3D Medieval Hero using CC0 KayKit Adventurers GLB models
 * when loaded, with a clean procedural fallback while streaming.
 */
export function createMedievalHeroRig(hero: CfHeroDef, weapon: CfWeaponDef): MedievalHeroRig {
  const glb = crownfallModels.cloneHero(hero.id);
  if (glb) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    body.add(glb.model);

    // Cleanly manage built-in KayKit handslot props so no shield/sword clashes with ranged weapons
    const handR = glb.model.getObjectByName('handslot.r');
    const handL = glb.model.getObjectByName('handslot.l');
    const isHoodedRanger = hero.id === 'arthur' || hero.id === 'lyra';
    const useTwoHandedXbow = weapon.id === 'ballista_dragon' || weapon.id === 'warbow_tri';
    const keepL: string[] = hero.id === 'selene' ? ['Spellbook_open'] : [];
    const keepR: string[] = isHoodedRanger
      ? [useTwoHandedXbow ? '2H_Crossbow' : '1H_Crossbow']
      : [];
    hideSlotChildren(handR, keepR);
    hideSlotChildren(handL, keepL);

    // Attach ranged weapon model ONLY when the GLB does not already provide a native rigged crossbow
    const bowGroup = new THREE.Group();
    const dummyArrow: THREE.Mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.01, 0.01, 0.01),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    let arrowMesh: THREE.Mesh = dummyArrow;

    let usesGlbWeapon = isHoodedRanger;

    if (!isHoodedRanger) {
      const wepKey = useTwoHandedXbow ? 'crossbow_2h' : 'crossbow_1h';
      const wepScale = weapon.id === 'ballista_dragon' ? 1.18 : 1.05;
      const xbow = crownfallModels.cloneWeapon(wepKey, wepScale);
      if (xbow) {
        xbow.position.set(0, 0, 0);
        bowGroup.add(xbow);
        usesGlbWeapon = true;
      } else {
        const built = buildMedievalWeapon(weapon);
        built.group.scale.setScalar(0.95);
        built.group.position.set(0, 0, 0);
        bowGroup.add(built.group);
        arrowMesh = built.arrow;
      }

      if (handR) {
        handR.add(bowGroup);
      } else {
        bowGroup.position.set(0.32, 1.0, 0.3);
        body.add(bowGroup);
      }
    }

    // Add a gleaming royal crown on King Arthur's head bone for instant readability
    if (hero.id === 'arthur') {
      const headNode = glb.model.getObjectByName('head');
      if (headNode) {
        const goldMat = new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xd97706,
          emissiveIntensity: 0.35,
          metalness: 0.85,
          roughness: 0.2,
        });
        const crown = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 8, 16), goldMat);
        crown.rotation.x = Math.PI / 2;
        crown.position.set(0, 0.62, 0);
        headNode.add(crown);
      }
    }

    const mixer = new THREE.AnimationMixer(glb.model);
    const idleClip = findClip(glb.animations, ['1H_Ranged_Aiming', 'Idle', 'Unarmed_Idle']);
    const runClip = findClip(glb.animations, ['Running_A', 'Running_B', 'Walking_A']);
    const shootClip = findClip(glb.animations, [
      useTwoHandedXbow ? '2H_Ranged_Shoot' : '1H_Ranged_Shoot',
      '1H_Ranged_Shooting',
      '2H_Ranged_Shooting',
      'Spellcast_Shoot',
    ]);

    const actions: MedievalHeroRig['actions'] = {};
    if (idleClip) actions.idle = mixer.clipAction(idleClip);
    // The lobby used to loop the 1s combat aiming clip, which reads as a twitch every second.
    // Give the rig a real standing idle for calm, non-repeating posing.
    const restClip = findClip(glb.animations, ['Idle', 'Unarmed_Idle', '2H_Melee_Idle']);
    if (restClip) {
      actions.rest = mixer.clipAction(restClip);
      actions.rest.timeScale = 0.7;
    }
    if (runClip) actions.run = mixer.clipAction(runClip);
    if (shootClip) {
      actions.shoot = mixer.clipAction(shootClip);
      actions.shoot.setLoop(THREE.LoopOnce, 1);
      actions.shoot.clampWhenFinished = false;
      actions.shoot.timeScale = 2.0;
    }
    actions.idle?.play();

    const emptyGroup = new THREE.Group();
    const dummyCape = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial({ visible: false }));
    return {
      root,
      body,
      leftLeg: emptyGroup,
      rightLeg: emptyGroup,
      leftArm: emptyGroup,
      rightArm: emptyGroup,
      cape: dummyCape,
      bowGroup,
      arrowMesh,
      drawTimer: 0,
      usesGlb: true,
      usesGlbWeapon,
      mixer,
      actions,
      activeAnim: 'idle',
    };
  }

  // Procedural fallback while GLB is streaming
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.6 });
  const armorMat = new THREE.MeshStandardMaterial({
    color: hero.id === 'magnus' ? 0x991b1b : hero.id === 'lyra' ? 0x1e3a5f : hero.id === 'selene' ? 0x065f46 : 0xcbd5e1,
    metalness: hero.id === 'arthur' || hero.id === 'magnus' ? 0.78 : 0.35,
    roughness: 0.3,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: hero.crownColor,
    emissive: hero.crownColor,
    emissiveIntensity: 0.25,
    metalness: 0.85,
    roughness: 0.22,
  });
  const tunicMat = new THREE.MeshStandardMaterial({ color: hero.capeColor, roughness: 0.65 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.75 });

  const makeLeg = (x: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.56, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), tunicMat);
    thigh.position.y = -0.16;
    thigh.castShadow = true;
    leg.add(thigh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.3), bootMat);
    boot.position.set(0, -0.42, 0.04);
    boot.castShadow = true;
    leg.add(boot);
    body.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-0.16);
  const rightLeg = makeLeg(0.16);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.68, 0.38), armorMat);
  torso.position.y = 0.94;
  torso.castShadow = true;
  body.add(torso);

  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.96, 0.06), tunicMat);
  cape.position.set(0, 0.82, -0.24);
  cape.rotation.x = 0.18;
  body.add(cape);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.4), skinMat);
  head.position.set(0, 1.48, 0.02);
  body.add(head);

  const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.13, 8), goldMat);
  crownBand.position.set(0, 1.74, 0.02);
  body.add(crownBand);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.42, 1.16, 0.04);
  const { group: bowGroup, arrow: arrowMesh } = buildMedievalWeapon(weapon);
  bowGroup.position.set(0.08, -0.02, 0.44);
  leftArm.add(bowGroup);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.42, 1.16, 0.04);
  body.add(rightArm);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    cape,
    bowGroup,
    arrowMesh,
    drawTimer: 0,
    usesGlb: false,
  };
}

export function animateMedievalHero(
  rig: MedievalHeroRig,
  time: number,
  isMoving: boolean,
  dt: number,
  opts: { lobby?: boolean } = {}
): void {
  if (rig.drawTimer > 0) rig.drawTimer = Math.max(0, rig.drawTimer - dt);

  if (rig.usesGlb && rig.mixer && rig.actions) {
    const resting = !isMoving && opts.lobby && rig.actions.rest;
    const desired: 'idle' | 'run' | 'shoot' | 'rest' = resting
      ? 'rest'
      : isMoving
        ? 'run'
        : rig.drawTimer > 0.02
          ? 'shoot'
          : 'idle';
    if (desired !== rig.activeAnim) {
      const prev = rig.activeAnim ? rig.actions[rig.activeAnim] : undefined;
      const next = rig.actions[desired] || rig.actions.idle;
      if (next && next !== prev) {
        next.reset().fadeIn(desired === 'rest' ? 0.45 : 0.12).play();
        prev?.fadeOut(desired === 'rest' ? 0.45 : 0.12);
      }
      rig.activeAnim = desired;
    }
    if (resting && rig.actions.rest) {
      // Never let the idle settle into a metronome: the playback rate breathes with the scene,
      // so the loop does not land on the same beat every second.
      rig.actions.rest.timeScale = 0.62 + Math.sin(time * 0.27) * 0.09;
      rig.root.position.y = Math.sin(time * 0.85) * 0.012;
    }
    rig.mixer.update(dt);
    return;
  }

  if (isMoving) {
    const swing = Math.sin(time * 13);
    rig.leftLeg.rotation.x = swing * 0.72;
    rig.rightLeg.rotation.x = -swing * 0.72;
    rig.body.position.y = Math.abs(Math.cos(time * 13)) * 0.09;
    rig.cape.rotation.x = 0.34 + Math.sin(time * 12) * 0.1;
  } else {
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0, dt * 10);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0, dt * 10);
    // Slow breathing instead of a fixed one-second bob.
    const breath = opts.lobby ? Math.sin(time * 0.9) : Math.sin(time * 2.6);
    rig.body.position.y = breath * (opts.lobby ? 0.02 : 0.03);
    rig.cape.rotation.x = 0.18 + Math.sin(time * (opts.lobby ? 0.75 : 3)) * 0.04;
  }

  const pull = rig.drawTimer > 0 ? Math.sin(rig.drawTimer * 18) * 0.12 : 0;
  rig.rightArm.position.z = 0.04 - pull;
  rig.arrowMesh.position.z = 0.38 - pull;
}

function getEnemyModelConfig(kind: CfEnemyKind): { key: CfEnemyModelKey; scale: number } {
  if (kind === 'boss') return { key: 'warrior', scale: 1.92 };
  if (kind === 'tank') return { key: 'warrior', scale: 1.42 };
  if (kind === 'shield') return { key: 'warrior', scale: 1.12 };
  if (kind === 'assassin') return { key: 'rogue', scale: 0.96 };
  if (kind === 'healer') return { key: 'mage', scale: 1.04 };
  if (kind === 'runner') return { key: 'minion', scale: 0.84 };
  return { key: 'minion', scale: 0.96 };
}

export function createMedievalEnemyRig(kind: CfEnemyKind): MedievalEnemyRig {
  const root = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const reg = <T extends THREE.Mesh>(m: T): T => {
    m.castShadow = true;
    hitMeshes.push(m);
    return m;
  };

  // Flying raider: a procedural wyvern that hovers above the lane.
  if (kind === 'flyer') {
    const hideMat = new THREE.MeshStandardMaterial({ color: 0x3f2d5c, roughness: 0.72, emissive: 0x2a1b3d, emissiveIntensity: 0.3 });
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xc7b299, roughness: 0.6 });
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x6b3f7a,
      roughness: 0.66,
      side: THREE.DoubleSide,
      emissive: 0x3b1e4a,
      emissiveIntensity: 0.45,
    });

    const body = reg(new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.7, 6, 10), hideMat));
    body.rotation.x = Math.PI / 2;
    root.add(body);

    const head = reg(new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.58, 8), hideMat));
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 0.1, 0.64);
    root.add(head);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5252 });
    [-0.11, 0.11].forEach((x) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
      eye.position.set(x, 0.2, 0.76);
      root.add(eye);
    });

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.8, 6), hideMat);
    tail.rotation.x = -Math.PI / 2.2;
    tail.position.set(0, 0.02, -0.64);
    root.add(tail);

    const makeWing = (side: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.24, 0.14, 0.04);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.07, 0.1), boneMat);
      arm.position.x = side * 0.46;
      pivot.add(arm);
      const membrane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9), wingMat);
      membrane.position.set(side * 0.82, -0.12, -0.1);
      membrane.rotation.y = side * 0.16;
      pivot.add(membrane);
      root.add(pivot);
      return pivot;
    };
    const leftWing = makeWing(-1);
    const rightWing = makeWing(1);

    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.14), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
    bg.position.set(0, 1.02, 0);
    root.add(bg);
    const hpBar = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.1), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
    hpBar.position.set(0, 1.02, 0.01);
    root.add(hpBar);

    return { root, hpBar, hitMeshes, usesGlb: false, leftWing, rightWing };
  }

  // Siege Ram keeps its dedicated wooden wheeled ram rig
  if (kind === 'ram') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.3 });
    const frame = reg(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 2.0), woodMat));
    frame.position.y = 0.45;
    root.add(frame);
    const roof = reg(new THREE.Mesh(new THREE.ConeGeometry(1.25, 0.9, 4), woodMat));
    roof.position.y = 1.45;
    roof.rotation.y = Math.PI / 4;
    root.add(roof);
    const ramLog = reg(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 2.3, 8), ironMat));
    ramLog.rotation.x = Math.PI / 2;
    ramLog.position.set(0, 0.85, 0.2);
    root.add(ramLog);
    [[-0.8, -0.65], [0.8, -0.65], [-0.8, 0.65], [0.8, 0.65]].forEach(([wx, wz]) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.16, 10), ironMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.35, wz);
      root.add(wheel);
    });
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.16), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
    bg.position.set(0, 2.25, 0);
    root.add(bg);
    const hpBar = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.11), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
    hpBar.position.set(0, 2.25, 0.01);
    root.add(hpBar);
    return { root, ramLog, hpBar, hitMeshes, usesGlb: false };
  }

  // Try real animated KayKit Skeleton GLB!
  const cfg = getEnemyModelConfig(kind);
  const glb = crownfallModels.cloneEnemy(cfg.key, cfg.scale);
  if (glb) {
    root.add(glb.model);
    const handR = glb.model.getObjectByName('handslot.r');
    const handL = glb.model.getObjectByName('handslot.l');

    if (handR) {
      const wepKey = kind === 'healer' ? 'staff' : kind === 'shield' || kind === 'tank' ? 'sword_1h' : 'axe_1h';
      const wep = crownfallModels.cloneWeapon(wepKey, 1.05);
      if (wep) handR.add(wep);
    }
    if (handL && (kind === 'shield' || kind === 'tank' || kind === 'boss')) {
      const sh = crownfallModels.cloneWeapon('shield', 1.15);
      if (sh) handL.add(sh);
    }

    let aura: THREE.Mesh | undefined;
    let telegraph: THREE.Mesh | undefined;

    if (kind === 'healer') {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.46, 0.065, 8, 18),
        new THREE.MeshStandardMaterial({ color: 0x86efac, emissive: 0x22c55e, emissiveIntensity: 1.4 })
      );
      halo.position.y = 2.25;
      aura = halo;
      root.add(halo);
    }

    if (kind === 'boss') {
      const bossAura = new THREE.Mesh(
        new THREE.RingGeometry(1.35, 1.75, 24),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
      );
      bossAura.rotation.x = -Math.PI / 2;
      bossAura.position.y = 0.06;
      aura = bossAura;
      root.add(bossAura);

      const bossTelegraph = new THREE.Mesh(
        new THREE.RingGeometry(2.0, 2.22, 32),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0, side: THREE.DoubleSide })
      );
      bossTelegraph.rotation.x = -Math.PI / 2;
      bossTelegraph.position.y = 0.08;
      bossTelegraph.visible = false;
      telegraph = bossTelegraph;
      root.add(bossTelegraph);
    }

    let hpBar: THREE.Mesh | undefined;
    if (kind !== 'raider') {
      const barY = kind === 'boss' ? 4.0 : kind === 'tank' ? 2.8 : 2.35;
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.16), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
      bg.position.set(0, barY, 0);
      root.add(bg);
      hpBar = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.11), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      hpBar.position.set(0, barY, 0.01);
      root.add(hpBar);
    }

    const mixer = new THREE.AnimationMixer(glb.model);
    const moveClip = findClip(
      glb.animations,
      kind === 'runner' || kind === 'assassin'
        ? ['Running_A', 'Running_B', 'Walking_A']
        : ['Walking_A', 'Walking_B', 'Running_A']
    );
    const attackClip = findClip(
      glb.animations,
      kind === 'healer' ? ['Spellcast_Shoot', '1H_Melee_Attack_Chop'] : ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal']
    );
    const deathClip = findClip(glb.animations, ['Death_A', 'Death_B']);

    const actions: MedievalEnemyRig['actions'] = {};
    if (moveClip) {
      actions.move = mixer.clipAction(moveClip);
      actions.move.timeScale = kind === 'runner' ? 1.35 : kind === 'boss' ? 0.85 : 1.05;
    }
    if (attackClip) {
      actions.attack = mixer.clipAction(attackClip);
      actions.attack.timeScale = 1.3;
    }
    if (deathClip) {
      actions.death = mixer.clipAction(deathClip);
      actions.death.setLoop(THREE.LoopOnce, 1);
      actions.death.clampWhenFinished = true;
    }
    actions.move?.play();

    return {
      root,
      hpBar,
      aura,
      telegraph,
      hitMeshes,
      usesGlb: true,
      mixer,
      actions,
      activeAnim: 'move',
    };
  }

  // Procedural fallback if skeleton GLB hasn't finished loading yet
  const s = cfg.scale;
  const skinMat = new THREE.MeshStandardMaterial({
    color: kind === 'boss' ? 0x7f1d1d : kind === 'assassin' ? 0x4338ca : 0x65a30d,
    roughness: 0.7,
  });
  const armorColor =
    kind === 'boss' ? 0x1e293b : kind === 'tank' ? 0x475569 : kind === 'shield' ? 0x334155 : kind === 'healer' ? 0x166534 : 0xb91c1c;
  const armorMat = new THREE.MeshStandardMaterial({ color: armorColor, metalness: 0.5, roughness: 0.4 });

  const makeLeg = (x: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x * s, 0.5 * s, 0);
    const m = reg(new THREE.Mesh(new THREE.BoxGeometry(0.2 * s, 0.5 * s, 0.2 * s), armorMat));
    m.position.y = -0.25 * s;
    g.add(m);
    root.add(g);
    return g;
  };
  const leftLeg = makeLeg(-0.16);
  const rightLeg = makeLeg(0.16);

  const torso = reg(new THREE.Mesh(new THREE.BoxGeometry(0.58 * s, 0.65 * s, 0.36 * s), armorMat));
  torso.position.y = 0.84 * s;
  root.add(torso);
  const head = reg(new THREE.Mesh(new THREE.BoxGeometry(0.36 * s, 0.36 * s, 0.36 * s), skinMat));
  head.position.y = 1.36 * s;
  root.add(head);

  const weaponArm = new THREE.Group();
  weaponArm.position.set(0.38 * s, 1.04 * s, 0.1 * s);
  const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08 * s, 0.45 * s, 0.22 * s), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85 }));
  axeBlade.position.set(0, 0.15 * s, 0.35 * s);
  weaponArm.add(axeBlade);
  root.add(weaponArm);

  let hpBar: THREE.Mesh | undefined;
  if (kind !== 'raider') {
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.15), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
    bg.position.set(0, kind === 'boss' ? 3.8 : 2.1, 0);
    root.add(bg);
    hpBar = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.1), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    hpBar.position.set(0, kind === 'boss' ? 3.8 : 2.1, 0.01);
    root.add(hpBar);
  }

  return { root, leftLeg, rightLeg, weaponArm, hpBar, hitMeshes, usesGlb: false };
}

export function animateMedievalEnemy(
  rig: MedievalEnemyRig,
  dt: number,
  state: 'move' | 'attack' | 'death',
  nowSec: number,
  phase: number
): void {
  if (rig.usesGlb && rig.mixer && rig.actions) {
    if (state !== rig.activeAnim) {
      const prev = rig.activeAnim ? rig.actions[rig.activeAnim] : undefined;
      const next = rig.actions[state] || rig.actions.move;
      if (next && next !== prev) {
        next.reset().fadeIn(0.12).play();
        prev?.fadeOut(0.12);
      }
      rig.activeAnim = state;
    }
    rig.mixer.update(dt);
    return;
  }

  if (rig.leftWing && rig.rightWing) {
    const flap = Math.sin(nowSec * 7.5 + phase) * 0.62;
    rig.leftWing.rotation.z = 0.22 + flap;
    rig.rightWing.rotation.z = -0.22 - flap;
  }

  if (state === 'move') {
    const sSwing = Math.sin(nowSec * 10 + phase) * 0.55;
    if (rig.leftLeg) rig.leftLeg.rotation.x = sSwing;
    if (rig.rightLeg) rig.rightLeg.rotation.x = -sSwing;
  } else if (state === 'attack') {
    if (rig.weaponArm) rig.weaponArm.rotation.x = Math.sin(nowSec * 10 + phase) * 0.7;
    if (rig.ramLog) rig.ramLog.position.z = 0.2 + Math.sin(nowSec * 9) * 0.32;
  }
}

export function createMedievalAllyRig(): MedievalAllyRig {
  const glb = crownfallModels.cloneAllyKnight();
  if (glb) {
    const root = new THREE.Group();
    glb.model.scale.multiplyScalar(0.84);
    glb.model.position.y *= 0.84;
    root.add(glb.model);

    const handR = glb.model.getObjectByName('handslot.r');
    const handL = glb.model.getObjectByName('handslot.l');
    hideSlotChildren(handR, ['1H_Sword']);
    hideSlotChildren(handL, ['Badge_Shield']);

    // Blue ally base ring so player can distinguish royal knights at a glance
    const allyRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    allyRing.rotation.x = -Math.PI / 2;
    allyRing.position.y = 0.04;
    root.add(allyRing);

    const mixer = new THREE.AnimationMixer(glb.model);
    const idleClip = findClip(glb.animations, ['Idle']);
    const runClip = findClip(glb.animations, ['Running_A', 'Walking_A']);
    const attackClip = findClip(glb.animations, ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal']);

    const actions: MedievalAllyRig['actions'] = {};
    if (idleClip) actions.idle = mixer.clipAction(idleClip);
    if (runClip) actions.run = mixer.clipAction(runClip);
    if (attackClip) {
      actions.attack = mixer.clipAction(attackClip);
      actions.attack.timeScale = 1.4;
    }
    actions.idle?.play();

    const empty = new THREE.Group();
    return {
      root,
      leftLeg: empty,
      rightLeg: empty,
      swordArm: empty,
      usesGlb: true,
      mixer,
      actions,
      activeAnim: 'idle',
    };
  }

  const root = new THREE.Group();
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.65, roughness: 0.3 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.25 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.25 });

  const makeLeg = (x: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, 0.45, 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, 0.18), armorMat);
    m.position.y = -0.22;
    g.add(m);
    root.add(g);
    return g;
  };
  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.6, 0.34), armorMat);
  torso.position.y = 0.78;
  torso.castShadow = true;
  root.add(torso);

  const helm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), steelMat);
  helm.position.y = 1.26;
  root.add(helm);

  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 0.42), goldMat);
  shield.position.set(-0.32, 0.8, 0.18);
  root.add(shield);

  const swordArm = new THREE.Group();
  swordArm.position.set(0.32, 0.94, 0.08);
  const sword = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.68, 0.1), steelMat);
  sword.position.set(0, 0.24, 0.22);
  sword.rotation.x = 0.45;
  swordArm.add(sword);
  root.add(swordArm);

  return { root, leftLeg, rightLeg, swordArm, usesGlb: false };
}

export function animateMedievalAlly(
  rig: MedievalAllyRig,
  dt: number,
  state: 'idle' | 'run' | 'attack',
  nowSec: number,
  phase: number
): void {
  if (rig.usesGlb && rig.mixer && rig.actions) {
    if (state !== rig.activeAnim) {
      const prev = rig.activeAnim ? rig.actions[rig.activeAnim] : undefined;
      const next = rig.actions[state] || rig.actions.idle;
      if (next && next !== prev) {
        next.reset().fadeIn(0.12).play();
        prev?.fadeOut(0.12);
      }
      rig.activeAnim = state;
    }
    rig.mixer.update(dt);
    return;
  }

  const stride = state === 'run' ? Math.sin(nowSec * 11 + phase) * 0.6 : 0;
  rig.leftLeg.rotation.x = stride;
  rig.rightLeg.rotation.x = -stride;
  rig.swordArm.rotation.x = state === 'attack' ? Math.sin(nowSec * 12 + phase) * 0.75 : 0.15;
}
