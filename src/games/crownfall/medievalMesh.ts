import * as THREE from 'three';
import type { CfHeroDef, CfWeaponDef } from './data';
import type { CfEnemyKind } from './CrownfallTactics';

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
}

export interface MedievalAllyRig {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  swordArm: THREE.Group;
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
    // Stock / tiller
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.11 * scale, 0.1 * scale, 0.72 * scale), woodMat);
    stock.position.set(0, 0, 0.18 * scale);
    group.add(stock);
    // Horizontal bow prod (curved with 2 angled limbs)
    [-1, 1].forEach((side) => {
      const limb = new THREE.Mesh(new THREE.BoxGeometry(0.46 * scale, 0.06 * scale, 0.08 * scale), goldMat);
      limb.position.set(side * 0.22 * scale, 0.02, 0.44 * scale);
      limb.rotation.y = side * -0.28;
      group.add(limb);
    });
    // Bowstring
    const str = new THREE.Mesh(new THREE.BoxGeometry(0.84 * scale, 0.016, 0.016), stringMat);
    str.position.set(0, 0.02, 0.32 * scale);
    group.add(str);
  } else {
    // Vertical curved Longbow / Triple Warbow (Torus arc!)
    const radius = weapon.id === 'warbow_tri' ? 0.62 : 0.56;
    const arc = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.042, 8, 18, Math.PI * 0.92), woodMat);
    arc.rotation.z = -Math.PI * 0.46;
    arc.rotation.y = Math.PI / 2;
    arc.position.set(0, 0.02, -0.04);
    group.add(arc);

    // Golden bow tips & grip
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.18, 8), goldMat);
    grip.position.set(0, 0.02, radius - 0.04);
    group.add(grip);
    [-1, 1].forEach((dir) => {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 6), goldMat);
      tip.position.set(0, 0.02 + dir * (radius * 0.96), 0.02);
      tip.rotation.x = dir > 0 ? 0 : Math.PI;
      group.add(tip);
    });

    // Taut vertical bowstring
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, radius * 1.9, 6), stringMat);
    str.position.set(0, 0.02, 0.02);
    group.add(str);
  }

  // Nocked glowing arrow pointing forward (+Z in local weapon space)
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
 * Builds a stylized chunky-heroic 3D Medieval Hero (King Arthur, Ranger Lyra,
 * Paladin Magnus, Arcane Selene) holding a real 3D bow & arrow!
 */
export function createMedievalHeroRig(hero: CfHeroDef, weapon: CfWeaponDef): MedievalHeroRig {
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

  // Legs (articulated at hip)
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

  // Armored Torso + Royal Belt + Tunic Skirt
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.68, 0.38), armorMat);
  torso.position.y = 0.94;
  torso.castShadow = true;
  body.add(torso);

  const chestEmblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
  chestEmblem.position.set(0, 1.02, 0.21);
  body.add(chestEmblem);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.42), bootMat);
  belt.position.y = 0.64;
  body.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.44), goldMat);
  buckle.position.y = 0.64;
  body.add(buckle);

  // Chunky Armored Shoulder Pauldrons
  [-0.4, 0.4].forEach((sx) => {
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), goldMat);
    pauldron.scale.set(1, 0.82, 0.95);
    pauldron.position.set(sx, 1.22, 0);
    pauldron.castShadow = true;
    body.add(pauldron);
  });

  // Flowing Royal Cape on the BACK (-Z)
  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.96, 0.06), tunicMat);
  cape.position.set(0, 0.82, -0.24);
  cape.rotation.x = 0.18;
  cape.castShadow = true;
  body.add(cape);

  // Quiver of arrows on back (slightly offset)
  const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.52, 8), bootMat);
  quiver.position.set(-0.22, 1.06, -0.24);
  quiver.rotation.z = 0.28;
  body.add(quiver);

  // Stylized Heroic Head facing +Z
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.48, 0.02);
  body.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.4), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // Eyes facing +Z
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  [-0.09, 0.09].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.04), eyeMat);
    eye.position.set(ex, 0.03, 0.2);
    headGroup.add(eye);
  });

  if (hero.id === 'arthur' || hero.id === 'magnus') {
    // Royal Beard & Mustache!
    const beardMat = new THREE.MeshStandardMaterial({
      color: hero.id === 'arthur' ? 0x92400e : 0x334155,
      roughness: 0.85,
    });
    const beard = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.18, 0.22), beardMat);
    beard.position.set(0, -0.14, 0.13);
    headGroup.add(beard);
  }

  // Distinct Royal Headgear
  if (hero.id === 'arthur' || hero.id === 'selene') {
    // Gleaming Golden Crown!
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.13, 8), goldMat);
    band.position.y = 0.25;
    headGroup.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 4), goldMat);
      spike.position.set(Math.cos(a) * 0.19, 0.36, Math.sin(a) * 0.19);
      headGroup.add(spike);
    }
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.05, 0),
      new THREE.MeshBasicMaterial({ color: hero.id === 'selene' ? 0x34d399 : 0xef4444 })
    );
    gem.position.set(0, 0.26, 0.23);
    headGroup.add(gem);
  } else if (hero.id === 'lyra') {
    // Ranger Hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.32, 0.46), tunicMat);
    hood.position.set(0, 0.14, -0.02);
    headGroup.add(hood);
  } else {
    // Paladin Winged Helm
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.26, 0.32, 8), armorMat);
    helm.position.y = 0.14;
    headGroup.add(helm);
    [-0.26, 0.26].forEach((wx) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.16), goldMat);
      wing.position.set(wx, 0.22, 0);
      wing.rotation.z = wx < 0 ? 0.35 : -0.35;
      headGroup.add(wing);
    });
  }

  // Arms: Left arm extends forward holding the Bow; Right arm draws the string!
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.42, 1.16, 0.04);
  const lUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.18), armorMat);
  lUpper.position.set(0, -0.04, 0.2);
  lUpper.rotation.x = Math.PI / 2;
  leftArm.add(lUpper);
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skinMat);
  lHand.position.set(0, -0.04, 0.44);
  leftArm.add(lHand);

  // Attach real 3D Medieval Bow to Left Hand!
  const { group: bowGroup, arrow: arrowMesh } = buildMedievalWeapon(weapon);
  bowGroup.position.set(0.08, -0.02, 0.44);
  leftArm.add(bowGroup);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.42, 1.16, 0.04);
  const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.18), armorMat);
  rUpper.position.set(-0.12, -0.04, 0.16);
  rUpper.rotation.x = Math.PI / 2;
  rUpper.rotation.z = 0.4;
  rightArm.add(rUpper);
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
  };
}

export function animateMedievalHero(rig: MedievalHeroRig, time: number, isMoving: boolean, dt: number): void {
  if (rig.drawTimer > 0) rig.drawTimer = Math.max(0, rig.drawTimer - dt);

  if (isMoving) {
    const swing = Math.sin(time * 13);
    rig.leftLeg.rotation.x = swing * 0.72;
    rig.rightLeg.rotation.x = -swing * 0.72;
    rig.body.position.y = Math.abs(Math.cos(time * 13)) * 0.09;
    rig.cape.rotation.x = 0.34 + Math.sin(time * 12) * 0.1;
  } else {
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0, dt * 10);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0, dt * 10);
    rig.body.position.y = Math.sin(time * 2.6) * 0.03;
    rig.cape.rotation.x = 0.18 + Math.sin(time * 3) * 0.04;
  }

  // Bow recoil / draw animation when firing
  const pull = rig.drawTimer > 0 ? Math.sin(rig.drawTimer * 18) * 0.12 : 0;
  rig.rightArm.position.z = 0.04 - pull;
  rig.arrowMesh.position.z = 0.38 - pull;
}

export function createMedievalEnemyRig(kind: CfEnemyKind): MedievalEnemyRig {
  const root = new THREE.Group();
  const hitMeshes: THREE.Mesh[] = [];
  const reg = <T extends THREE.Mesh>(m: T): T => {
    m.castShadow = true;
    hitMeshes.push(m);
    return m;
  };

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
    // 4 Wooden Wheels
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
    return { root, ramLog, hpBar, hitMeshes };
  }

  const s =
    kind === 'boss'
      ? 1.85
      : kind === 'tank'
        ? 1.4
        : kind === 'shield'
          ? 1.15
          : kind === 'assassin'
            ? 0.9
            : kind === 'runner'
              ? 0.82
              : kind === 'healer'
                ? 0.98
                : 0.92;
  const skinMat = new THREE.MeshStandardMaterial({
    color: kind === 'boss' ? 0x7f1d1d : kind === 'assassin' ? 0x4338ca : 0x65a30d,
    roughness: 0.7,
  });
  const armorColor =
    kind === 'boss'
      ? 0x1e293b
      : kind === 'tank'
        ? 0x475569
        : kind === 'shield'
          ? 0x334155
          : kind === 'assassin'
            ? 0x312e81
            : kind === 'healer'
              ? 0x166534
              : kind === 'runner'
                ? 0xea580c
                : 0xb91c1c;
  const armorMat = new THREE.MeshStandardMaterial({
    color: armorColor,
    metalness: kind === 'raider' || kind === 'runner' || kind === 'healer' ? 0.25 : 0.75,
    roughness: 0.38,
  });
  let aura: THREE.Mesh | undefined;
  let telegraph: THREE.Mesh | undefined;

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

  // Iron Helmet with spike / horns
  const helm = reg(new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.24 * s, 0.2 * s, 8), armorMat));
  helm.position.y = 1.54 * s;
  root.add(helm);

  if (kind === 'tank') {
    const plate = reg(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 1.0, 0.2),
        new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.82, roughness: 0.28 })
      )
    );
    plate.position.set(0, 0.92 * s, 0.28 * s);
    root.add(plate);
  }

  if (kind === 'assassin') {
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x818cf8, emissive: 0x4338ca, emissiveIntensity: 0.65, metalness: 0.8 });
    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.1), bladeMat);
      blade.position.set(side * 0.42, 0.86, 0.14);
      blade.rotation.z = side * -0.25;
      root.add(blade);
    }
  }

  if (kind === 'healer') {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.065, 8, 18),
      new THREE.MeshStandardMaterial({ color: 0x86efac, emissive: 0x22c55e, emissiveIntensity: 1.4 })
    );
    halo.position.y = 2.08;
    aura = halo;
    root.add(halo);
  }

  if (kind === 'boss') {
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xef4444, emissiveIntensity: 2.0 });
    [-0.24, 0.24].forEach((hx) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.65, 6), hornMat);
      horn.position.set(hx * s, 1.78 * s, 0.05);
      horn.rotation.z = hx < 0 ? 0.4 : -0.4;
      root.add(horn);
    });
    const bossAura = new THREE.Mesh(
      new THREE.RingGeometry(1.35, 1.7, 24),
      new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    bossAura.rotation.x = -Math.PI / 2;
    bossAura.position.y = 0.05;
    aura = bossAura;
    root.add(bossAura);

    const bossTelegraph = new THREE.Mesh(
      new THREE.RingGeometry(2.0, 2.18, 32),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    bossTelegraph.rotation.x = -Math.PI / 2;
    bossTelegraph.position.y = 0.07;
    bossTelegraph.visible = false;
    telegraph = bossTelegraph;
    root.add(bossTelegraph);
  }

  // Weapon Arm with Battle Axe
  const weaponArm = new THREE.Group();
  weaponArm.position.set(0.38 * s, 1.04 * s, 0.1 * s);
  const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.03 * s, 0.75 * s, 6), new THREE.MeshStandardMaterial({ color: 0x78350f }));
  axeHandle.rotation.x = Math.PI / 3;
  axeHandle.position.set(0, 0, 0.28 * s);
  weaponArm.add(axeHandle);
  const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06 * s, 0.32 * s, 0.26 * s), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85 }));
  axeBlade.position.set(0, 0.18 * s, 0.55 * s);
  weaponArm.add(axeBlade);
  root.add(weaponArm);

  if (kind === 'shield') {
    const shield = reg(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.95, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x1e3a5f, emissive: 0x0284c7, emissiveIntensity: 0.35, metalness: 0.8 })
      )
    );
    shield.position.set(-0.22, 0.95, 0.38);
    root.add(shield);
  }

  let hpBar: THREE.Mesh | undefined;
  if (kind !== 'raider') {
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.15), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
    bg.position.set(0, kind === 'boss' ? 3.8 : 2.1, 0);
    root.add(bg);
    hpBar = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.1), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    hpBar.position.set(0, kind === 'boss' ? 3.8 : 2.1, 0.01);
    root.add(hpBar);
  }

  return { root, leftLeg, rightLeg, weaponArm, hpBar, aura, telegraph, hitMeshes };
}

export function createMedievalAllyRig(): MedievalAllyRig {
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
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 5), goldMat);
  plume.position.y = 1.54;
  root.add(plume);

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

  return { root, leftLeg, rightLeg, swordArm };
}
