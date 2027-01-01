/**
 * Builds a hero's kit onto the body they were loaded with.
 *
 * Soft kit (carrier, sleeves, gloves, boots, straps) is cut out of the body mesh itself and pushed
 * outwards, so it fits every body and bends exactly where the body bends. Hard kit (helmet, pads,
 * pouches, packs) is modelled here and follows one bone. All of it ends up in two skinned meshes on
 * the hero's own skeleton: two draw calls, however much a hero carries, and no download.
 *
 * Everything is measured in "body space": metres, feet at y = 0, facing +Z, the hero's left at +X.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { HeroId } from './data';
import { HERO_LOADOUTS, type HeroLoadout } from './heroLoadout';
import { canvas2d, hash, toTexture } from './cityTextures';

export const shortName = (name: string) => name.replace(/^mixamorig\d*[:_]?/, '');
const IGNORED = /eye|teeth|glasses|visor/i;

interface BodyPart {
  mesh: THREE.SkinnedMesh;
  toBody: THREE.Matrix4;
  /** This mesh's bone index -> the reference skeleton's. */
  boneMap: number[];
  positions: Float32Array;
  normals: Float32Array;
  dominant: string[];
}

export interface Body {
  reference: THREE.SkinnedMesh;
  /** Undoes the bind pose into body space, one per bone of the reference skeleton. */
  boneInverses: THREE.Matrix4[];
  boneIndex: Map<string, number>;
  parts: BodyPart[];
  joint: (name: string) => THREE.Vector3;
}

function snapAxis(v: THREE.Vector3): THREE.Vector3 {
  const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)];
  const i = a.indexOf(Math.max(...a));
  const out = new THREE.Vector3();
  out.setComponent(i, Math.sign(v.getComponent(i)) || 1);
  return out;
}

/** Reads the body in its bind pose. Each mesh of a GLB may be quantised into a space of its own. */
export function readBody(scene: THREE.Object3D, height: number, ignored = IGNORED): Body | null {
  const meshes: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  const names = (m: THREE.SkinnedMesh) => m.skeleton.bones.map((b) => shortName(b.name));
  const reference = meshes
    .filter((m) => ['Hips', 'Head', 'LeftFoot', 'LeftToeBase'].every((n) => names(m).includes(n)))
    .sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
  if (!reference) return null;

  const boneIndex = new Map(names(reference).map((n, i) => [n, i] as const));
  const bindOf = (m: THREE.SkinnedMesh, i: number) => m.skeleton.boneInverses[i].clone().invert();
  const rawJoint = (n: string) =>
    new THREE.Vector3().setFromMatrixPosition(bindOf(reference, boneIndex.get(n) ?? 0));

  const up = snapAxis(rawJoint('Head').sub(rawJoint('Hips')));
  const step = rawJoint('LeftToeBase').sub(rawJoint('LeftFoot'));
  const front = snapAxis(step.addScaledVector(up, -step.dot(up)));
  const left = new THREE.Vector3().crossVectors(up, front);
  const turn = new THREE.Matrix4().makeBasis(left, up, front).transpose();

  const parts: BodyPart[] = [];
  let low = Infinity;
  let high = -Infinity;
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    if (ignored.test(mesh.name)) continue;
    const own = names(mesh);
    const shared = own.findIndex((n) => boneIndex.has(n));
    if (shared < 0) continue;
    const toBody = turn
      .clone()
      .multiply(bindOf(reference, boneIndex.get(own[shared])!))
      .multiply(mesh.skeleton.boneInverses[shared])
      .multiply(mesh.bindMatrix);
    const g = mesh.geometry.attributes;
    const count = g.position.count;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(g.position, i).applyMatrix4(toBody).toArray(positions, i * 3);
      low = Math.min(low, v.y);
      high = Math.max(high, v.y);
    }
    const dominant: string[] = [];
    for (let i = 0; i < count; i++) {
      let best = 0;
      for (let k = 1; k < 4; k++) {
        if (g.skinWeight.getComponent(i, k) > g.skinWeight.getComponent(i, best)) best = k;
      }
      dominant.push(own[g.skinIndex.getComponent(i, best)] ?? '');
    }
    parts.push({
      mesh,
      toBody,
      boneMap: own.map((n) => boneIndex.get(n) ?? 0),
      positions,
      normals: new Float32Array(count * 3),
      dominant,
    });
  }

  const metres = height / Math.max(1e-6, high - low);
  const hips = rawJoint('Hips').applyMatrix4(turn);
  const place = new THREE.Matrix4()
    .makeScale(metres, metres, metres)
    .multiply(new THREE.Matrix4().makeTranslation(-hips.x, -low, -hips.z));
  for (const part of parts) {
    part.toBody.premultiply(place);
    const rotate = new THREE.Matrix3().getNormalMatrix(part.toBody);
    const g = part.mesh.geometry.attributes;
    for (let i = 0; i < g.position.count; i++) {
      v.fromArray(part.positions, i * 3).applyMatrix4(place).toArray(part.positions, i * 3);
      v.fromBufferAttribute(g.normal, i).applyMatrix3(rotate).normalize().toArray(part.normals, i * 3);
    }
  }
  const toBody = place.clone().multiply(turn);
  const fromBody = toBody.clone().invert();
  return {
    reference,
    boneInverses: reference.skeleton.boneInverses.map((m) => m.clone().multiply(fromBody)),
    boneIndex,
    parts,
    joint: (n) => rawJoint(n).applyMatrix4(toBody),
  };
}

const TILE = 0.32;

/** Collects one material's worth of kit. */
export class Kit {
  position: number[] = [];
  normal: number[] = [];
  uv: number[] = [];
  color: number[] = [];
  skinIndex: number[] = [];
  skinWeight: number[] = [];
  index: number[] = [];

  vertex(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, bones: number[], weights: number[]): number {
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    const [u, w] = ax > ay && ax > az ? [p.z, p.y] : ay > az ? [p.x, p.z] : [p.x, p.y];
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u / TILE, w / TILE);
    this.color.push(c.r, c.g, c.b);
    this.skinIndex.push(bones[0], bones[1], bones[2], bones[3]);
    this.skinWeight.push(weights[0], weights[1], weights[2], weights[3]);
    return this.position.length / 3 - 1;
  }

  /** A modelled part that follows one bone. Its underside is darkened, as if it sat in its own shade. */
  rigid(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, hex: number, bone: number): void {
    const base = this.position.length / 3;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    const wear = 0.94 + hash(base, hex) * 0.12;
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(matrix);
      n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
      c.setHex(hex).multiplyScalar(wear * (0.86 + 0.14 * n.y));
      this.vertex(p, n, c, [bone, 0, 0, 0], [1, 0, 0, 0]);
    }
    if (geometry.index) for (let i = 0; i < geometry.index.count; i++) this.index.push(base + geometry.index.getX(i));
    else for (let i = 0; i < position.count; i++) this.index.push(base + i);
    geometry.dispose();
  }

  build(parent: THREE.Object3D, skeleton: THREE.Skeleton, name: string, material: THREE.Material): THREE.SkinnedMesh | null {
    if (this.index.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWeight, 4));
    g.setIndex(this.index);
    const mesh = new THREE.SkinnedMesh(g, material);
    mesh.name = name;
    parent.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    return mesh;
  }
}

/** Cuts the part of the body that `keep` accepts, pushes it out, and closes the edge back to the skin. */
function addShell(
  kit: Kit,
  body: Body,
  hex: number,
  offset: number,
  keep: (p: THREE.Vector3, bone: string) => boolean
): void {
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  for (const part of body.parts) {
    if (/hair/i.test(part.mesh.name)) continue;
    const g = part.mesh.geometry;
    const idx = g.index;
    if (!idx) continue;
    const kept = part.dominant.map((bone, i) => keep(p.fromArray(part.positions, i * 3), bone));
    const outer = new Map<number, number>();
    const emit = (i: number, push: number, shade: number) => {
      p.fromArray(part.positions, i * 3);
      n.fromArray(part.normals, i * 3);
      c.setHex(hex).multiplyScalar(shade);
      p.addScaledVector(n, push);
      p.y = Math.max(p.y, -0.006);
      const bones = [0, 1, 2, 3].map((k) => part.boneMap[g.attributes.skinIndex.getComponent(i, k)] ?? 0);
      const weights = [0, 1, 2, 3].map((k) => g.attributes.skinWeight.getComponent(i, k));
      return kit.vertex(p, n, c, bones, weights);
    };
    const at = (i: number) => {
      let o = outer.get(i);
      if (o === undefined) outer.set(i, (o = emit(i, offset, 0.92 + 0.08 * hash(i, 3))));
      return o;
    };
    const key = (i: number) =>
      [0, 1, 2].map((k) => Math.round(part.positions[i * 3 + k] * 5000)).join();
    const edges = new Map<string, [number, number] | null>();
    for (let t = 0; t < idx.count; t += 3) {
      const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      if (!tri.every((i) => kept[i])) continue;
      kit.index.push(at(tri[0]), at(tri[1]), at(tri[2]));
      for (let e = 0; e < 3; e++) {
        const [a, b] = [tri[e], tri[(e + 1) % 3]];
        const [ka, kb] = [key(a), key(b)];
        const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        edges.set(id, edges.has(id) ? null : [a, b]);
      }
    }
    for (const edge of edges.values()) {
      if (!edge) continue;
      const [a, b] = edge;
      const [ia, ib] = [emit(a, -0.004, 0.45), emit(b, -0.004, 0.45)];
      kit.index.push(at(a), ia, at(b), at(b), ia, ib);
    }
  }
}

interface Extent {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

function measure(body: Body, keep: (p: THREE.Vector3, bone: string) => boolean): Extent {
  const out: Extent = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const p = new THREE.Vector3();
  for (const part of body.parts) {
    for (let i = 0; i < part.dominant.length; i++) {
      if (!keep(p.fromArray(part.positions, i * 3), part.dominant[i])) continue;
      out.minX = Math.min(out.minX, p.x);
      out.maxX = Math.max(out.maxX, p.x);
      out.minY = Math.min(out.minY, p.y);
      out.maxY = Math.max(out.maxY, p.y);
      out.minZ = Math.min(out.minZ, p.z);
      out.maxZ = Math.max(out.maxZ, p.z);
    }
  }
  return out;
}

export const box = (w: number, h: number, d: number, r = Math.min(w, h, d) * 0.3) => new RoundedBoxGeometry(w, h, d, 1, r);

/** Wraps a flat part around a body of this radius. `sign` is the side of the body it sits on. */
export function bend(geometry: THREE.BufferGeometry, radius: number, sign: 1 | -1): THREE.BufferGeometry {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - (sign * pos.getX(i) ** 2) / (2 * radius));
  geometry.computeVertexNormals();
  return geometry;
}

export const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1)
  );

/** A helmet or cap crown: an ellipsoid whose lower edge rises over the brow and drops at the nape. */
export function crown(rx: number, ry: number, rz: number, front: number, side: number, back: number): THREE.BufferGeometry {
  const around = 28;
  const rows = 9;
  const pos: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rows + 1; r++) {
    for (let a = 0; a <= around; a++) {
      const az = (a / around) * Math.PI * 2;
      const f = Math.cos(az);
      const rim = f > 0 ? side + (front - side) * f * f : side + (back - side) * f * f;
      // The last row folds under, so the rim has a thickness.
      const lift = r > rows ? rim + 0.03 : rim + (Math.PI / 2 - rim) * (1 - r / rows);
      const s = r > rows ? 0.88 : 1;
      pos.push(Math.sin(az) * Math.cos(lift) * rx * s, Math.sin(lift) * ry * s, f * Math.cos(lift) * rz * s);
    }
  }
  for (let r = 0; r <= rows; r++) {
    for (let a = 0; a < around; a++) {
      const i = r * (around + 1) + a;
      index.push(i, i + around + 1, i + 1, i + 1, i + around + 1, i + around + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

interface Fit {
  soft: Kit;
  hard: Kit;
  body: Body;
  kit: HeroLoadout;
  bone: (name: string) => number;
}

const isTorso = (bone: string) => /^Spine\d*$|Shoulder$|^Neck$/.test(bone);

function fitHead({ soft, hard, body, kit, bone }: Fit): void {
  if (kit.headgear === 'none') return;
  const { shell, webbing, accent, leather } = kit.colors;
  const neck = body.joint('Head');
  const whole = measure(body, (p, b) => b === 'Head' && Math.abs(p.x) < 0.13);
  const tall = whole.maxY - neck.y;
  const skull = measure(body, (p, b) => b === 'Head' && Math.abs(p.x) < 0.13 && p.y > neck.y + tall * 0.55);
  const head = bone('Head');
  const y = neck.y + tall * 0.52;
  const z = (skull.minZ + skull.maxZ) / 2;
  const heavy = kit.headgear === 'heavy';
  const room = heavy ? 0.026 : kit.headgear === 'cap' ? 0.008 : 0.018;
  const rx = Math.max(skull.maxX, -skull.minX) + room;
  const rz = (skull.maxZ - skull.minZ) / 2 + room;
  const ry = skull.maxY - y + room * 0.8;

  if (kit.headgear === 'cap') {
    soft.rigid(crown(rx, ry, rz, 0.34, 0.2, 0.02), at(0, y, z), shell, head);
    const brim = new THREE.CylinderGeometry(rx * 0.92, rx * 0.95, 0.008, 20, 1, false, -Math.PI / 2, Math.PI);
    const bp = brim.attributes.position;
    for (let i = 0; i < bp.count; i++) bp.setY(i, bp.getY(i) - bp.getX(i) ** 2 * 2.2 - Math.max(0, bp.getZ(i)) * 0.16);
    brim.computeVertexNormals();
    soft.rigid(brim, at(0, y + ry * 0.36, z + rz * 0.72), webbing, head);
    hard.rigid(box(0.05, 0.028, 0.006), at(0, y + ry * 0.62, z + rz * 0.8, -0.55), accent, head);
  } else {
    hard.rigid(crown(rx, ry, rz, 0.3, heavy ? -0.18 : 0.02, -0.52), at(0, y, z), shell, head);
    // Shroud, side rails and the counterweight at the nape.
    hard.rigid(box(0.046, 0.04, 0.016), at(0, y + ry * 0.55, z + rz * 0.86, -0.5), leather, head);
    for (const s of [-1, 1]) hard.rigid(box(0.012, 0.024, 0.1), at(s * rx * 0.99, y + ry * 0.22, z - 0.005), leather, head);
    soft.rigid(bend(box(0.09, 0.05, 0.03), 0.09, -1), at(0, y + ry * 0.05, z - rz * 1.02), webbing, head);
    // A broad stripe over the crown: the one mark the camera behind and above always sees.
    for (let i = 0; i < 5; i++) {
      const a = -0.5 + i * 0.36;
      hard.rigid(
        box(0.034, 0.006, 0.05, 0.002),
        at(0, y + Math.cos(a) * (ry + 0.001), z - Math.sin(a) * (rz + 0.001), -a),
        accent,
        head
      );
    }
    if (heavy) {
      for (const s of [-1, 1]) {
        hard.rigid(box(0.022, 0.11, 0.1, 0.009), at(s * rx * 0.94, y - 0.055, z + 0.012, 0.12), shell, head);
      }
      hard.rigid(bend(box(rx * 1.7, 0.05, 0.022, 0.008), 0.085, 1), at(0, y - 0.115, z + rz * 1.02), leather, head);
    }
  }
  if (kit.headset) {
    for (const s of [-1, 1]) {
      hard.rigid(new THREE.SphereGeometry(0.04, 14, 10).scale(0.55, 1.05, 0.85), at(s * (rx + 0.004), y - 0.03, z), leather, head);
    }
    hard.rigid(new THREE.CapsuleGeometry(0.004, 0.075, 3, 6), at(rx * 0.86, y - 0.085, z + 0.05, 1.15, 0, 0.35), leather, head);
  }
  if (kit.goggles) {
    hard.rigid(bend(box(rx * 1.55, 0.06, 0.03, 0.014), 0.095, 1), at(0, y + ry * 0.62, z + rz * 0.92, -0.45), leather, head);
    hard.rigid(bend(box(rx * 1.32, 0.042, 0.03, 0.012), 0.095, 1), at(0, y + ry * 0.63, z + rz * 0.92 + 0.008, -0.45), accent, head);
  }
}

function fitTorso(fit: Fit): void {
  const { soft, hard, body, kit, bone } = fit;
  const { webbing, pouch, shell, accent, leather } = kit.colors;
  const hips = body.joint('Hips');
  const chest = body.joint('Spine2');
  const neck = body.joint('Neck');
  const shoulder = Math.abs(body.joint('LeftArm').x);
  const upper = bone('Spine2');
  const mid = bone('Spine1');
  const pelvis = bone('Hips');
  const chestY = chest.y + 0.03;
  const core = measure(body, (p, b) => isTorso(b) && Math.abs(p.x) < 0.09 && Math.abs(p.y - chestY) < 0.07);
  const belly = measure(body, (p, b) => /^(Spine\d*|Hips)$/.test(b) && Math.abs(p.x) < 0.09 && Math.abs(p.y - hips.y - 0.13) < 0.04);
  const waist = measure(body, (p, b) => /^(Spine|Hips)$/.test(b) && Math.abs(p.y - hips.y - 0.05) < 0.03);

  if (kit.carrier) {
    addShell(soft, body, webbing, 0.017, (p, b) => isTorso(b) && p.y > hips.y + 0.1 && p.y < neck.y - 0.005 && Math.abs(p.x) < shoulder * 0.93);
    // Plates front and back, then three magazine pouches with their flaps.
    soft.rigid(bend(box(0.24, 0.27, 0.03, 0.013), 0.28, 1), at(0, chestY - 0.03, core.maxZ + 0.02, 0.04), webbing, upper);
    soft.rigid(bend(box(0.13, 0.045, 0.012, 0.004), 0.28, 1), at(0, chestY + 0.06, core.maxZ + 0.038, 0.04), accent, upper);
    for (const x of [-0.082, 0, 0.082]) {
      const pz = belly.maxZ + 0.042 - Math.abs(x) * 0.18;
      soft.rigid(box(0.072, 0.125, 0.038, 0.01), at(x, hips.y + 0.17, pz, 0, x * 2), pouch, mid);
      soft.rigid(box(0.076, 0.04, 0.046, 0.01), at(x, hips.y + 0.222, pz + 0.002, 0, x * 2), webbing, mid);
    }
    hard.rigid(box(0.046, 0.1, 0.034, 0.008), at(0.115, chestY + 0.03, core.maxZ + 0.022, 0, 0.35), leather, upper);
    hard.rigid(new THREE.CylinderGeometry(0.003, 0.004, 0.17, 6), at(0.125, chestY + 0.15, core.maxZ + 0.012), leather, upper);
  }
  // Shoulder straps and the belt go on everyone.
  addShell(soft, body, webbing, kit.carrier ? 0.027 : 0.014, (p, b) => isTorso(b) && Math.abs(Math.abs(p.x) - shoulder * 0.62) < 0.036 && p.y > chestY - 0.05);
  addShell(soft, body, leather, 0.015, (p, b) => /^(Hips|Spine)$/.test(b) && p.y > hips.y + 0.015 && p.y < hips.y + 0.075);
  for (const s of [-1, 1]) {
    soft.rigid(box(0.05, 0.1, 0.085, 0.014), at(s * (Math.max(waist.maxX, -waist.minX) + 0.03), hips.y + 0.02, waist.minZ * 0.35, 0, 0, s * 0.08), pouch, pelvis);
    soft.rigid(box(0.085, 0.09, 0.045, 0.014), at(s * 0.062, hips.y + 0.035, waist.minZ - 0.028), pouch, pelvis);
  }

  const backZ = core.minZ - (kit.carrier ? 0.026 : 0.012);
  const pack = (w: number, h: number, d: number, hex: number, y = chestY - 0.045) => {
    soft.rigid(box(w, h, d, 0.035), at(0, y, backZ - d / 2, 0.03), hex, upper);
    return backZ - d;
  };
  if (kit.backpack === 'assault') {
    const z = pack(0.29, 0.38, 0.14, webbing);
    soft.rigid(box(0.235, 0.17, 0.055, 0.02), at(0, chestY - 0.13, z - 0.015, 0.03), pouch, upper);
    soft.rigid(box(0.3, 0.075, 0.15, 0.03), at(0, chestY + 0.135, backZ - 0.07, 0.12), pouch, upper);
    for (const s of [-1, 1]) {
      soft.rigid(box(0.06, 0.2, 0.09, 0.02), at(s * 0.16, chestY - 0.1, backZ - 0.065), pouch, upper);
      hard.rigid(box(0.022, 0.36, 0.008, 0.003), at(s * 0.082, chestY - 0.03, z - 0.006, 0.03), leather, upper);
    }
    soft.rigid(new THREE.CapsuleGeometry(0.052, 0.25, 5, 12), at(0, chestY + 0.215, backZ - 0.06, 0, 0, Math.PI / 2), 0x4d5145, upper);
    hard.rigid(box(0.085, 0.045, 0.006, 0.002), at(0, chestY - 0.085, z - 0.044, 0.03), accent, upper);
  } else if (kit.backpack === 'rifleCase') {
    // A slim pack with a long case across it: the only diagonal in the squad.
    const z = pack(0.23, 0.31, 0.09, webbing);
    soft.rigid(box(0.1, 0.78, 0.06, 0.025), at(0, chestY + 0.02, z - 0.025, 0.03, 0, -0.52), pouch, upper);
    for (const t of [-0.2, 0.04, 0.27]) {
      hard.rigid(box(0.106, 0.022, 0.066, 0.006), at(t * Math.sin(0.52), chestY + 0.02 + t * Math.cos(0.52), z - 0.025, 0.03, 0, -0.52), leather, upper);
    }
    hard.rigid(box(0.06, 0.1, 0.006, 0.002), at(0.02, chestY + 0.05, z - 0.057, 0.03, 0, -0.52), accent, upper);
  } else if (kit.backpack === 'ammo') {
    const z = pack(0.36, 0.36, 0.17, pouch);
    for (const s of [-1, 1]) {
      hard.rigid(new THREE.CylinderGeometry(0.098, 0.098, 0.13, 18), at(s * 0.115, chestY - 0.05, z - 0.045, 0, 0, Math.PI / 2), shell, upper);
      hard.rigid(new THREE.CylinderGeometry(0.05, 0.05, 0.138, 14), at(s * 0.115, chestY - 0.05, z - 0.045, 0, 0, Math.PI / 2), leather, upper);
    }
    hard.rigid(box(0.38, 0.06, 0.2, 0.018), at(0, chestY + 0.135, backZ - 0.09, 0.08), shell, upper);
    hard.rigid(box(0.13, 0.03, 0.012, 0.004), at(0, chestY + 0.135, backZ - 0.195, 0.08), accent, upper);
    for (let i = 0; i < 7; i++) {
      const a = i / 6;
      hard.rigid(box(0.05, 0.032, 0.03, 0.006), at(-0.19 - Math.sin(a * Math.PI) * 0.06, chestY - 0.02 - a * 0.2, backZ - 0.08 + a * 0.2, a), 0x8f6d2c, upper);
    }
  } else if (kit.backpack === 'medic') {
    const z = pack(0.32, 0.38, 0.15, webbing);
    soft.rigid(box(0.25, 0.25, 0.04, 0.016), at(0, chestY - 0.06, z - 0.012, 0.03), 0xd9ddd3, upper);
    hard.rigid(box(0.15, 0.046, 0.01, 0.002), at(0, chestY - 0.06, z - 0.034, 0.03), accent, upper);
    hard.rigid(box(0.046, 0.15, 0.01, 0.002), at(0, chestY - 0.06, z - 0.034, 0.03), accent, upper);
    for (const s of [-1, 1]) soft.rigid(new THREE.CapsuleGeometry(0.042, 0.14, 5, 12), at(s * 0.175, chestY - 0.08, backZ - 0.07), pouch, upper);
    soft.rigid(box(0.33, 0.07, 0.16, 0.028), at(0, chestY + 0.14, backZ - 0.075, 0.1), pouch, upper);
  } else {
    const z = pack(0.27, 0.32, 0.1, webbing);
    for (const x of [-0.083, 0, 0.083]) {
      hard.rigid(new THREE.CapsuleGeometry(0.037, 0.25, 5, 14), at(x, chestY - 0.03, z - 0.026, 0.03), 0x9a4a1e, upper);
      hard.rigid(new THREE.CylinderGeometry(0.018, 0.022, 0.035, 10), at(x, chestY + 0.15, z - 0.03, 0.03), leather, upper);
    }
    for (const y of [-0.11, 0.05]) hard.rigid(box(0.28, 0.026, 0.09, 0.008), at(0, chestY + y, z - 0.022, 0.03), leather, upper);
    hard.rigid(box(0.09, 0.05, 0.02, 0.006), at(0, chestY - 0.03, z - 0.068, 0.03), 0xe8c33a, upper);
  }

  if (kit.scarf) {
    const n = measure(body, (p, b) => /^Neck$/.test(b) && Math.abs(p.x) < 0.09 && p.y > neck.y);
    const r = Math.max(0.06, (n.maxZ - n.minZ) / 2);
    const cz = Number.isFinite(n.minZ) ? (n.minZ + n.maxZ) / 2 : neck.z;
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.TorusGeometry(r + 0.022 - i * 0.004, 0.024 - i * 0.003, 8, 22).rotateX(Math.PI / 2);
      soft.rigid(ring, at(0, neck.y + 0.012 + i * 0.026, cz + 0.006, 0.18 - i * 0.12, 0, (i - 1) * 0.09), kit.backpack === 'rifleCase' ? 0x6f8ea3 : 0xb08a5a, bone('Neck'));
    }
  }
  if (kit.heavyPlates) {
    hard.rigid(bend(box(0.33, 0.21, 0.045, 0.016), 0.26, 1), at(0, chestY + 0.02, core.maxZ + 0.026, 0.06), shell, upper);
    hard.rigid(bend(box(0.27, 0.13, 0.04, 0.014), 0.24, 1), at(0, chestY - 0.14, core.maxZ + 0.016, -0.05), shell, mid);
    hard.rigid(bend(box(0.16, 0.03, 0.012, 0.003), 0.26, 1), at(0, chestY + 0.07, core.maxZ + 0.052, 0.06), accent, upper);
  }
}

function fitLimbs({ soft, hard, body, kit, bone }: Fit): void {
  const { shell, sleeve, leather, webbing, pouch, accent } = kit.colors;
  const ankle = body.joint('LeftFoot').y;
  if (kit.sleeves) {
    addShell(soft, body, sleeve, 0.007, (p, b) => /(^|t)(Arm|ForeArm)$/.test(b) || (/Shoulder$/.test(b) && Math.abs(p.x) > Math.abs(body.joint('LeftArm').x) * 0.85));
  }
  if (kit.gloves) addShell(soft, body, leather, 0.0045, (_p, b) => /Hand/.test(b));
  if (kit.boots) {
    addShell(soft, body, leather, 0.012, (p, b) => /Foot$|Toe/.test(b) || (/Leg$/.test(b) && p.y < ankle + 0.13));
    addShell(soft, body, webbing, 0.018, (p, b) => /Leg$/.test(b) && p.y > ankle + 0.1 && p.y < ankle + 0.15);
  }
  for (const side of ['Left', 'Right'] as const) {
    const s = side === 'Left' ? 1 : -1;
    const knee = body.joint(`${side}Leg`);
    const shin = bone(`${side}Leg`);
    const thigh = bone(`${side}UpLeg`);
    const isLeg = (b: string) => b === `${side}Leg` || b === `${side}UpLeg`;
    const k = measure(body, (p, b) => isLeg(b) && Math.abs(p.y - knee.y) < 0.05);
    const kx = (k.minX + k.maxX) / 2;
    if (kit.carrier) {
      const half = Math.min(0.058, (k.maxX - k.minX) * 0.46);
      soft.rigid(bend(box(half * 2.3, 0.17, 0.024, 0.01), 0.075, 1), at(kx, knee.y - 0.01, k.maxZ + 0.004, 0.05), leather, shin);
      hard.rigid(bend(box(half * 1.8, 0.105, 0.026, 0.011), 0.07, 1), at(kx, knee.y, k.maxZ + 0.017, 0.05), pouch, shin);
      addShell(soft, body, leather, 0.01, (p, b) => b === `${side}Leg` && p.y < knee.y - 0.045 && p.y > knee.y - 0.085);
    }
    const hip = body.joint(`${side}UpLeg`);
    const my = hip.y - 0.17;
    const t = measure(body, (p, b) => b === `${side}UpLeg` && Math.abs(p.y - my) < 0.05);
    const outX = s > 0 ? t.maxX : t.minX;
    if (side === 'Right') {
      soft.rigid(box(0.036, 0.17, 0.085, 0.014), at(outX + s * 0.018, my, t.maxZ * 0.3, 0.06, 0, s * 0.05), leather, thigh);
      hard.rigid(box(0.026, 0.07, 0.038, 0.009), at(outX + s * 0.02, my + 0.105, t.maxZ * 0.3 - 0.02, 0.4), 0x1c1e21, thigh);
    } else {
      soft.rigid(box(0.042, 0.13, 0.1, 0.016), at(outX + s * 0.02, my + 0.01, t.maxZ * 0.2, 0, 0, s * 0.05), pouch, thigh);
    }
    addShell(soft, body, leather, 0.009, (p, b) => b === `${side}UpLeg` && Math.abs(p.y - my) < 0.026);

    if (kit.heavyPlates) {
      const joint = body.joint(`${side}Arm`);
      const arm = bone(`${side}Arm`);
      const a = measure(body, (p, b) => b === `${side}Arm` && Math.abs(p.x - joint.x) < 0.07);
      const top = Number.isFinite(a.maxY) ? a.maxY : joint.y + 0.07;
      for (let i = 0; i < 3; i++) {
        const plate = bend(box(0.19 - i * 0.012, 0.115, 0.024, 0.01), 0.12, 1);
        plate.rotateX(-Math.PI / 2);
        plate.rotateY(Math.PI / 2);
        hard.rigid(plate, at(joint.x + s * (0.01 + i * 0.066), top + 0.014 - i * 0.012, joint.z, 0, 0, -s * 0.1), i === 2 ? accent : shell, arm);
      }
    }
  }
}

/** Woven nylon and worn paint, shared by every hero: a light tile that the vertex colours tint. */
let materials: { soft: THREE.MeshStandardMaterial; hard: THREE.MeshStandardMaterial } | null = null;

function gearTile(weave: boolean): { map: THREE.Texture; normalMap: THREE.Texture } {
  const size = 256;
  const [mapCanvas, m] = canvas2d(size, size);
  const [normalCanvas, n] = canvas2d(size, size);
  const lift = new Float32Array(size * size);
  const wrapNoise = (x: number, y: number, cells: number, seed: number) => {
    const u = (x / size) * cells;
    const v = (y / size) * cells;
    const [ix, iy] = [Math.floor(u), Math.floor(v)];
    const smooth = (f: number) => f * f * (3 - 2 * f);
    const [fx, fy] = [smooth(u - ix), smooth(v - iy)];
    const h = (a: number, b: number) => hash(((a + cells) % cells) + seed * 57, (b + cells) % cells);
    return (h(ix, iy) * (1 - fx) + h(ix + 1, iy) * fx) * (1 - fy) + (h(ix, iy + 1) * (1 - fx) + h(ix + 1, iy + 1) * fx) * fy;
  };
  const px = m.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dirt = wrapNoise(x, y, 5, 1) * 0.6 + wrapNoise(x, y, 14, 2) * 0.4;
      let tone: number;
      if (weave) {
        const over = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
        lift[i] = Math.sin(((over ? x : y) % 4) * (Math.PI / 4)) * 0.9 + (y % 64 < 4 ? 1.4 : 0);
        const camo = wrapNoise(x, y, 7, 3) > 0.56 ? 0.8 : 1;
        tone = (0.8 + dirt * 0.28) * camo * (over ? 1 : 0.95) * (y % 64 < 4 ? 0.84 : 1);
      } else {
        const chip = wrapNoise(x, y, 40, 4) > 0.86 && wrapNoise(x, y, 9, 5) > 0.5;
        lift[i] = wrapNoise(x, y, 60, 6) * 0.5 - (chip ? 0.8 : 0);
        tone = (0.8 + dirt * 0.26) * (chip ? 1.22 : 1);
      }
      const c = Math.min(255, tone * 235);
      px.data.set([c, c, c, 255], i * 4);
    }
  }
  m.putImageData(px, 0, 0);
  const nd = n.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = lift[y * size + ((x + 1) % size)] - lift[y * size + ((x + size - 1) % size)];
      const dy = lift[((y + 1) % size) * size + x] - lift[((y + size - 1) % size) * size + x];
      const len = Math.hypot(dx, dy, 2);
      nd.data.set([128 - (dx / len) * 127, 128 + (dy / len) * 127, 128 + (2 / len) * 127, 255], (y * size + x) * 4);
    }
  }
  n.putImageData(nd, 0, 0);
  return { map: toTexture(mapCanvas, true, true), normalMap: toTexture(normalCanvas, false, true) };
}

export function gearMaterials() {
  materials ??= {
    soft: new THREE.MeshStandardMaterial({ ...gearTile(true), vertexColors: true, roughness: 0.92, metalness: 0 }),
    hard: new THREE.MeshStandardMaterial({ ...gearTile(false), vertexColors: true, roughness: 0.52, metalness: 0.22 }),
  };
  materials.soft.normalScale.setScalar(0.55);
  materials.hard.normalScale.setScalar(0.35);
  return materials;
}

/** Drops separate pieces of hair that stand out further than any headgear could cover. */
function trimHair(body: Body): void {
  for (const part of body.parts) {
    const idx = part.mesh.geometry.index;
    if (!idx || !part.dominant.includes('Head')) continue;
    const parent = Array.from({ length: part.dominant.length }, (_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    const seen = new Map<string, number>();
    for (let i = 0; i < parent.length; i++) {
      const k = [0, 1, 2].map((a) => Math.round(part.positions[i * 3 + a] * 5000)).join();
      const first = seen.get(k);
      if (first === undefined) seen.set(k, i);
      else parent[find(i)] = find(first);
    }
    for (let t = 0; t < idx.count; t += 3) {
      parent[find(idx.getX(t + 1))] = find(idx.getX(t));
      parent[find(idx.getX(t + 2))] = find(idx.getX(t));
    }
    const reach = new Map<number, number>();
    const headOnly = new Map<number, boolean>();
    for (let i = 0; i < parent.length; i++) {
      const r = find(i);
      reach.set(r, Math.max(reach.get(r) ?? 0, Math.abs(part.positions[i * 3])));
      headOnly.set(r, (headOnly.get(r) ?? true) && part.dominant[i] === 'Head');
    }
    const keep: number[] = [];
    for (let t = 0; t < idx.count; t += 3) {
      const r = find(idx.getX(t));
      if (headOnly.get(r) && (reach.get(r) ?? 0) > 0.135) continue;
      keep.push(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2));
    }
    part.mesh.geometry.setIndex(keep);
    const used = new Set(keep);
    part.dominant = part.dominant.map((b, i) => (used.has(i) ? b : ''));
  }
}

/** Dresses a freshly loaded hero scene. Safe to skip: a body it cannot read is left as it shipped. */
export function dressHero(heroId: HeroId, scene: THREE.Object3D, height: number): boolean {
  if (typeof document === 'undefined') return false;
  const body = readBody(scene, height);
  if (!body) return false;
  const kit = HERO_LOADOUTS[heroId];
  if (kit.trimHair) trimHair(body);
  const fit: Fit = {
    soft: new Kit(),
    hard: new Kit(),
    body,
    kit,
    bone: (name) => body.boneIndex.get(name) ?? 0,
  };
  fitHead(fit);
  fitTorso(fit);
  fitLimbs(fit);
  const skeleton = new THREE.Skeleton(body.reference.skeleton.bones, body.boneInverses);
  const { soft, hard } = gearMaterials();
  const parent = body.reference.parent ?? scene;
  fit.soft.build(parent, skeleton, 'hero_gear_soft', soft);
  fit.hard.build(parent, skeleton, 'hero_gear_hard', hard);
  return true;
}
