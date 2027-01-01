/**
 * Turns a downloaded body into one kind of infected: its build, its clothes, what grows on it or is
 * strapped to it, and its walk. Several kinds share a body, so nothing here adds a download.
 *
 * The body is rebuilt as one mesh. The files arrive in up to six pieces, and each piece was a draw
 * call for every zombie on the road.
 */
import * as THREE from 'three';
import type { ZombieArchetype } from './characterMesh';
import { hash } from './cityTextures';
import { at, bend, box, crown, gearMaterials, Kit, readBody, shortName, type Body } from './heroGear';
import { bakeGaits, solvePose, ZOMBIE_GAITS, type GaitRig } from './zombieGait';
import { zombieSkin } from './zombieSkins';

/** Limbs that keep still in every pose but should not be spread flat like the bind pose leaves them. */
const FINGER = /^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)[123]$/;

type Shape = (p: THREE.Vector3, bone: string) => void;

const bump = (d: number, width: number) => Math.exp(-((d / width) ** 2));
const isLeg = (bone: string) => /UpLeg|Leg$/.test(bone);
const isArm = (bone: string) => /Arm|Hand/.test(bone);

/** Swells a limb around the line of its own joints. */
function thicken(p: THREE.Vector3, axis: THREE.Vector3, along: 'x' | 'y', by: number): void {
  if (along !== 'x') p.x = axis.x + (p.x - axis.x) * by;
  if (along !== 'y') p.y = axis.y + (p.y - axis.y) * by;
  p.z = axis.z + (p.z - axis.z) * by;
}

function shapeFor(type: ZombieArchetype, body: Body): Shape | null {
  const leg = body.joint('LeftLeg');
  const elbow = body.joint('LeftForeArm');
  const belly = body.joint('Hips').y + 0.13;
  const mirrored = (j: THREE.Vector3, x: number) => new THREE.Vector3(Math.sign(x) * Math.abs(j.x), j.y, j.z);
  if (type === 'bloater') {
    return (p, bone) => {
      if (isArm(bone)) return thicken(p, mirrored(elbow, p.x), 'x', 1.22);
      if (isLeg(bone)) thicken(p, mirrored(leg, p.x), 'y', 1 + 0.32 * bump(p.y - 0.75, 0.35));
      const k = bump(p.y - belly, 0.25);
      p.x *= 1 + 0.6 * k;
      p.z = p.z * (1 + 0.75 * k) + (p.z > -0.02 ? 0.13 * k : -0.03 * k);
      p.x *= 1 + 0.16 * bump(p.y - belly - 0.32, 0.16);
    };
  }
  if (type === 'brute') {
    return (p, bone) => {
      if (isArm(bone)) return thicken(p, mirrored(elbow, p.x), 'x', 1.42);
      if (isLeg(bone)) thicken(p, mirrored(leg, p.x), 'y', 1.16);
      const k = bump(p.y - belly - 0.32, 0.2);
      p.x *= 1 + 0.24 * k;
      p.z *= 1 + 0.4 * k;
    };
  }
  return null;
}

/** One mesh out of every piece of the body, in body space, on one skeleton. */
function mergeBody(body: Body, shape: Shape | null): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const index: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const moved = (origin: THREE.Vector3, along: THREE.Vector3, bone: string) => {
    const q = origin.clone().addScaledVector(along, 0.002);
    shape!(q, bone);
    return q;
  };
  for (const part of body.parts) {
    const g = part.mesh.geometry;
    const { uv: uvs, skinIndex: joints, skinWeight: weights } = g.attributes;
    const base = position.length / 3;
    for (let i = 0; i < part.dominant.length; i++) {
      p.fromArray(part.positions, i * 3);
      n.fromArray(part.normals, i * 3);
      if (shape) {
        const bone = part.dominant[i];
        u.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize();
        v.crossVectors(n, u);
        const [pu, pv] = [moved(p, u, bone), moved(p, v, bone)];
        shape(p, bone);
        n.crossVectors(pu.sub(p), pv.sub(p)).normalize();
      }
      position.push(p.x, p.y, p.z);
      normal.push(n.x, n.y, n.z);
      uv.push(uvs.getX(i), uvs.getY(i));
      for (let k = 0; k < 4; k++) {
        skinIndex.push(part.boneMap[joints.getComponent(i, k)] ?? 0);
        skinWeight.push(weights.getComponent(i, k));
      }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
    else for (let i = 0; i < part.dominant.length; i++) index.push(base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  g.setIndex(index);
  return g;
}

function gaitRig(body: Body, units: number): GaitRig {
  const bones: GaitRig['bones'] = new Map();
  body.reference.skeleton.bones.forEach((bone, i) => {
    const name = shortName(bone.name);
    const bind = body.boneInverses[i].clone().invert();
    const rest = new THREE.Quaternion();
    const place = new THREE.Vector3();
    bind.decompose(place, rest, new THREE.Vector3());
    const up = bone.parent ? shortName(bone.parent.name) : '';
    bones.set(name, { bone, parent: body.boneIndex.has(up) ? up : null, rest, at: place });
  });
  return { bones, units };
}

/** Curls the fingers into claws. They are never animated, so this costs nothing per frame. */
function curlFingers(rig: GaitRig, curl: number): void {
  for (const [name, { bone, parent, rest }] of rig.bones) {
    if (!FINGER.test(name) || !parent) continue;
    const sign = name.startsWith('Left') ? -1 : 1;
    const amount = curl * (/Thumb/.test(name) ? 0.4 : 0.7 + 0.6 * hash(name.length, name.charCodeAt(9)));
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, sign * amount));
    bone.quaternion.copy(rig.bones.get(parent)!.rest).invert().multiply(turn).multiply(rest);
  }
}

const BONE = 0xb9a98a;
const STEEL = 0x59605c;
const OLIVE = 0x4c513c;
const NAVY = 0x27364a;

interface Growth {
  hard: Kit;
  glow: Kit;
  body: Body;
  bone: (name: string) => number;
  /** Turns a place in the walking pose into the bind pose, for things held rather than worn. */
  held: (name: string, m: THREE.Matrix4) => THREE.Matrix4;
}

/** A bent spur of bone breaking out of the skin. */
function spur(length: number, radius: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, length, 7, 4);
  g.translate(0, length * 0.42, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - (pos.getY(i) ** 2 / length) * 0.45);
  g.computeVertexNormals();
  return g;
}

/** A blister: a sphere no two of which are the same shape. */
function blister(r: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 10, 8);
  g.scale(0.85 + 0.4 * hash(seed, 1), 0.8 + 0.5 * hash(seed, 2), 0.7 + 0.3 * hash(seed, 3));
  return g;
}

const GROW: Partial<Record<ZombieArchetype, (g: Growth) => void>> = {
  shielder({ hard, bone, held }) {
    // A riot shield, strapped to the left forearm and held clear of the hand.
    const forearm = bone('LeftForeArm');
    const put = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, hex: number) =>
      hard.rigid(geometry, held('LeftForeArm', at(0.08 + x, 0.98 + y, 0.74 + z, -0.1, 0.08, 0.05)), hex, forearm);
    const plate = (w: number, h: number, d: number) => bend(new THREE.BoxGeometry(w, h, d, 10, 1, 1), 0.55, 1);
    put(plate(0.6, 0.92, 0.03), 0, 0, 0, NAVY);
    put(plate(0.5, 0.2, 0.012), 0, 0.3, 0.018, 0x9fb4bd);
    put(plate(0.6, 0.035, 0.016), 0, 0.43, 0.014, 0x86909a);
    put(plate(0.6, 0.035, 0.016), 0, -0.43, 0.014, 0x86909a);
    put(plate(0.5, 0.12, 0.012), 0, 0.02, 0.018, 0xc9ced0);
  },
  brute({ hard, body, bone }) {
    const chest = body.joint('Spine2');
    const head = body.joint('Head');
    const shoulder = body.joint('LeftArm');
    const spine = bone('Spine2');
    hard.rigid(crown(0.135, 0.15, 0.15, 0.18, -0.08, -0.25), at(0, head.y + 0.1, head.z + 0.02, 0.06), OLIVE, bone('Head'));
    for (const [y, w] of [[0.06, 0.42], [-0.13, 0.38]] as const) {
      hard.rigid(bend(new THREE.BoxGeometry(w, 0.17, 0.035, 8, 1, 1), 0.3, 1), at(0, chest.y + y, chest.z + 0.24, -0.08), STEEL, spine);
    }
    hard.rigid(bend(box(0.44, 0.4, 0.05), 0.4, -1), at(0, chest.y - 0.02, chest.z - 0.22), STEEL, spine);
    for (const s of [1, -1]) {
      const arm = bone(s > 0 ? 'LeftArm' : 'RightArm');
      const fore = bone(s > 0 ? 'LeftForeArm' : 'RightForeArm');
      const x = s * Math.abs(shoulder.x);
      hard.rigid(box(0.2, 0.07, 0.24), at(x + s * 0.05, shoulder.y + 0.1, shoulder.z, 0, 0, s * -0.12), OLIVE, arm);
      hard.rigid(box(0.15, 0.05, 0.22), at(x + s * 0.17, shoulder.y + 0.085, shoulder.z, 0, 0, s * -0.2), STEEL, arm);
      const elbow = body.joint(s > 0 ? 'LeftForeArm' : 'RightForeArm');
      hard.rigid(box(0.2, 0.05, 0.15), at(elbow.x + s * 0.13, elbow.y + 0.07, elbow.z), STEEL, fore);
    }
  },
  charger({ hard, body, bone }) {
    const shoulder = body.joint('LeftArm');
    const chest = body.joint('Spine2');
    for (const s of [1, -1]) {
      const arm = bone(s > 0 ? 'LeftShoulder' : 'RightShoulder');
      for (let i = 0; i < 3; i++) {
        hard.rigid(
          spur(0.3 - i * 0.05, 0.05 - i * 0.008),
          at(s * (Math.abs(shoulder.x) - i * 0.065), shoulder.y + 0.05, shoulder.z - 0.05 + i * 0.01, 0.35, 0, s * (-0.75 + i * 0.3)),
          BONE,
          arm
        );
      }
    }
    for (let i = 0; i < 3; i++) {
      hard.rigid(spur(0.2, 0.034), at(0, chest.y + 0.12 - i * 0.13, chest.z - 0.13, -1.0), BONE, bone(i ? 'Spine1' : 'Spine2'));
    }
  },
  spitter({ glow, body, bone }) {
    const neck = body.joint('Neck');
    const spots = [[0, 0.03, 0.085, 0.066], [0.05, 0.0, 0.07, 0.045], [-0.05, 0.05, 0.065, 0.04], [0.035, 0.07, 0.07, 0.03]];
    spots.forEach(([x, y, z, r], i) => glow.rigid(blister(r, i), at(x, neck.y + y, neck.z + z), 0x8f9c3c, bone('Neck')));
    [[0.12, 0.02, -0.1, 0.055], [0.05, -0.05, -0.12, 0.045], [-0.1, 0.0, -0.11, 0.05]].forEach(([x, y, z, r], i) =>
      glow.rigid(blister(r, i + 9), at(x, neck.y - 0.08 + y, neck.z + z), 0x7f8a3a, bone('Spine2'))
    );
  },
  bloater({ glow, body, bone }) {
    const hips = body.joint('Hips');
    const boils = [[0.1, 0.2, 0.31, 0.055], [-0.13, 0.13, 0.31, 0.068], [0.02, 0.07, 0.34, 0.042], [0.22, 0.1, 0.22, 0.05], [-0.22, 0.24, 0.17, 0.04], [0.14, 0.3, -0.16, 0.065], [-0.1, 0.36, -0.16, 0.055]];
    boils.forEach(([x, y, z, r], i) => glow.rigid(blister(r, i + 20), at(x, hips.y + y, hips.z + z), 0xb3bd4a, bone('Spine')));
  },
  boss({ hard, body, bone }) {
    const shoulder = body.joint('LeftArm');
    const chest = body.joint('Spine2');
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) {
        hard.rigid(
          spur(0.34 - i * 0.045, 0.046 - i * 0.005),
          at(s * (Math.abs(shoulder.x) + 0.02 - i * 0.055), shoulder.y + 0.045, shoulder.z - 0.03 - i * 0.012, 0.5, 0, s * (-0.95 + i * 0.26)),
          0xa3937a,
          bone(s > 0 ? 'LeftShoulder' : 'RightShoulder')
        );
      }
    }
    for (let i = 0; i < 4; i++) {
      hard.rigid(spur(0.26 - i * 0.03, 0.036), at(0, chest.y + 0.16 - i * 0.12, chest.z - 0.12, -0.95), 0xa3937a, bone(i > 1 ? 'Spine1' : 'Spine2'));
    }
  },
};

let glowMaterial: THREE.MeshStandardMaterial | null = null;

export interface PreparedZombie {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

/** Rebuilds `scene` (a private copy of a loaded body) as `type`. Null when the body cannot be read. */
export function prepareZombie(type: ZombieArchetype, scene: THREE.Object3D, height: number, normScale: number): PreparedZombie | null {
  if (typeof document === 'undefined') return null;
  scene.updateMatrixWorld(true);
  const body = readBody(scene, height, /^$/);
  if (!body) return null;
  const rig = gaitRig(body, 1 / normScale);
  const gaits = ZOMBIE_GAITS[type];
  const animations = bakeGaits(rig, gaits);

  const skeleton = new THREE.Skeleton(body.reference.skeleton.bones, body.boneInverses);
  // The piece whose texture still has its cut-outs carries hair and rags as well as skin.
  const materials = body.parts.map((p) => p.mesh.material as THREE.MeshStandardMaterial);
  const source = materials.find((m) => m.transparent) ?? materials[0];
  const skin = new THREE.MeshStandardMaterial({
    map: source.map && zombieSkin(type, source.map),
    normalMap: source.normalMap,
    roughness: 0.8,
    metalness: 0,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.SkinnedMesh(mergeBody(body, shapeFor(type, body)), skin);
  mesh.name = 'zombie_body';
  const parent = body.reference.parent ?? scene;
  for (const part of body.parts) part.mesh.removeFromParent();
  parent.add(mesh);
  mesh.bind(skeleton, new THREE.Matrix4());

  const pose = solvePose(rig, gaits[0], 0);
  const growth: Growth = {
    hard: new Kit(),
    glow: new Kit(),
    body,
    bone: (name) => body.boneIndex.get(name) ?? 0,
    held: (name, m) => {
      const { at: home } = rig.bones.get(name)!;
      const now = pose.get(name)!;
      return new THREE.Matrix4()
        .makeTranslation(home.x, home.y, home.z)
        .multiply(new THREE.Matrix4().makeRotationFromQuaternion(now.turn.clone().invert()))
        .multiply(new THREE.Matrix4().makeTranslation(-now.at.x, -now.at.y, -now.at.z))
        .multiply(m);
    },
  };
  GROW[type]?.(growth);
  glowMaterial ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x4a5c10, emissiveIntensity: 0.5 });
  growth.hard.build(parent, skeleton, 'zombie_gear', gearMaterials().hard);
  growth.glow.build(parent, skeleton, 'zombie_growth', glowMaterial);
  curlFingers(rig, 0.55);
  return { scene, animations };
}
