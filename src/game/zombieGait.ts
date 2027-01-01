/**
 * How each kind of infected moves, written as poses instead of borrowed from a soldier's march.
 *
 * One cycle is solved on the body's own skeleton: the feet follow a path on the ground and the legs
 * reach for them, then spine, head and arms are laid on top. It is baked once per body into an
 * ordinary clip, so a horde costs what it did before.
 *
 * Space: metres, feet at y = 0, facing +Z, the body's left at +X. Angles are radians.
 */
import * as THREE from 'three';
import type { ZombieArchetype } from './characterMesh';

/** Metres a second the road rolls towards the squad. A body standing still moves this fast. */
export const ROAD_SPEED = 4.2;

interface ArmStyle {
  /** 0 hangs, PI/2 points forward. */
  raise: number;
  out: number;
  elbow: number;
  swing: number;
}

export interface GaitStyle {
  /** Seconds for a left and a right step. */
  cycle: number;
  /** Metres a planted foot travels, and the share of the cycle it stays planted. */
  step: number;
  duty: number;
  lift: number;
  crouch: number;
  /** 0 walks evenly, 1 drags the right leg. */
  limp: number;
  lean: number;
  sway: number;
  twist: number;
  /** Head: forward droop, sideways tilt, and how much it lolls. */
  head: [number, number, number];
  left: ArmStyle;
  right: ArmStyle;
  width: number;
}

const arm = (raise: number, out: number, elbow: number, swing: number): ArmStyle => ({ raise, out, elbow, swing });

export const ZOMBIE_GAITS: Record<ZombieArchetype, GaitStyle[]> = {
  walker: [
    // Drags a leg, one arm out for whoever is ahead.
    { cycle: 0.95, step: 0.92, duty: 0.58, lift: 0.1, crouch: 0.05, limp: 0.85, lean: 0.3, sway: 0.06, twist: 0.2, head: [0.05, 0.34, 0.16], left: arm(1.25, 0.16, 0.35, 0.16), right: arm(0.15, 0.2, 0.3, 0.2), width: 0.1 },
    // Both arms reaching, short lurching steps.
    { cycle: 0.84, step: 0.88, duty: 0.56, lift: 0.12, crouch: 0.07, limp: 0.3, lean: 0.38, sway: 0.05, twist: 0.14, head: [-0.2, -0.22, 0.14], left: arm(1.4, 0.1, 0.4, 0.14), right: arm(1.12, 0.14, 0.55, 0.18), width: 0.1 },
    // Folded over, arms dead.
    { cycle: 0.98, step: 0.95, duty: 0.57, lift: 0.1, crouch: 0.1, limp: 0.55, lean: 0.62, sway: 0.07, twist: 0.28, head: [-0.42, -0.4, 0.2], left: arm(0.5, 0.14, 0.12, 0.34), right: arm(0.42, 0.18, 0.2, 0.3), width: 0.12 },
  ],
  runner: [
    { cycle: 0.6, step: 1.12, duty: 0.34, lift: 0.34, crouch: 0.1, limp: 0.16, lean: 0.55, sway: 0.03, twist: 0.34, head: [-0.5, 0.12, 0.1], left: arm(1.05, 0.3, 0.75, 0.55), right: arm(0.8, 0.36, 0.95, 0.6), width: 0.07 },
  ],
  spitter: [
    { cycle: 1.0, step: 0.8, duty: 0.6, lift: 0.09, crouch: 0.1, limp: 0.4, lean: 0.45, sway: 0.05, twist: 0.12, head: [-0.75, 0.08, 0.22], left: arm(0.45, 0.42, 1.15, 0.1), right: arm(0.5, 0.42, 1.2, 0.1), width: 0.12 },
  ],
  bloater: [
    { cycle: 1.05, step: 0.7, duty: 0.62, lift: 0.08, crouch: 0.03, limp: 0.12, lean: -0.08, sway: 0.13, twist: 0.2, head: [0.1, 0.14, 0.12], left: arm(0.2, 0.62, 0.35, 0.16), right: arm(0.2, 0.62, 0.35, 0.16), width: 0.19 },
  ],
  shielder: [
    { cycle: 0.92, step: 0.8, duty: 0.6, lift: 0.09, crouch: 0.12, limp: 0.2, lean: 0.3, sway: 0.04, twist: 0.06, head: [0, -0.12, 0.08], left: arm(1.0, -0.05, 0.85, 0.04), right: arm(0.25, 0.26, 0.5, 0.24), width: 0.13 },
  ],
  charger: [
    { cycle: 0.66, step: 1.1, duty: 0.4, lift: 0.26, crouch: 0.2, limp: 0, lean: 0.8, sway: 0.05, twist: 0.3, head: [-0.75, 0, 0.08], left: arm(0.75, 0.5, 0.75, 0.6), right: arm(0.75, 0.5, 0.75, 0.6), width: 0.14 },
  ],
  brute: [
    { cycle: 1.1, step: 0.85, duty: 0.6, lift: 0.14, crouch: 0.1, limp: 0.08, lean: 0.28, sway: 0.11, twist: 0.3, head: [0, 0.05, 0.06], left: arm(0.35, 0.44, 0.55, 0.4), right: arm(0.35, 0.44, 0.55, 0.4), width: 0.17 },
  ],
  boss: [
    { cycle: 1.3, step: 0.9, duty: 0.62, lift: 0.16, crouch: 0.08, limp: 0, lean: 0.3, sway: 0.09, twist: 0.26, head: [-0.2, 0, 0.08], left: arm(0.55, 0.4, 0.75, 0.3), right: arm(0.55, 0.4, 0.75, 0.3), width: 0.16 },
  ],
};

/** Metres of ground a gait covers in a second at its natural pace. */
export const gaitSpeed = (g: GaitStyle): number => g.step / (g.duty * g.cycle);

/**
 * How fast to play a gait so the feet keep up with the road. Free to run a little slow, because a
 * shamble played at sprint speed reads as a cartoon before a sliding boot is noticed.
 */
export function gaitRate(groundSpeed: number, natural: number): number {
  return Math.min(1.9, Math.max(0.45, 0.25 + (0.75 * groundSpeed) / natural));
}

export interface GaitRig {
  /** Bones by short name, each with its bind rotation and position in body space. */
  bones: Map<string, { bone: THREE.Object3D; parent: string | null; rest: THREE.Quaternion; at: THREE.Vector3 }>;
  /** Scene units per metre. */
  units: number;
}

export type Pose = Map<string, { turn: THREE.Quaternion; at: THREE.Vector3 }>;

const euler = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const ease = (t: number) => t * t * (3 - 2 * t);

/** Where a foot is at `t` (0..1) of its own cycle: along the road, off the road, and toe pitch. */
export function footPath(t: number, g: GaitStyle, drag: number): { z: number; y: number; pitch: number } {
  const reach = g.step * (1 - 0.3 * drag);
  if (t < g.duty) {
    const s = t / g.duty;
    const off = Math.max(0, (s - 0.7) / 0.3);
    return { z: reach * (0.5 - s), y: 0, pitch: s < 0.15 ? -0.3 * (1 - s / 0.15) * (1 - drag) : 0.6 * off * off };
  }
  const s = (t - g.duty) / (1 - g.duty);
  return {
    z: reach * (ease(s) - 0.5),
    y: Math.sin(Math.PI * s) * g.lift * (1 - 0.75 * drag),
    pitch: THREE.MathUtils.lerp(0.6 + 0.2 * drag, -0.3 * (1 - drag), ease(s)),
  };
}

/** Solves one instant. `t` runs 0..2: the second cycle is not a copy of the first. */
export function solvePose(rig: GaitRig, g: GaitStyle, t: number, fall = 0): Pose {
  const pose: Pose = new Map();
  const get = (n: string) => rig.bones.get(n);
  const place = (name: string, turn: THREE.Quaternion) => {
    const b = get(name);
    if (!b) return;
    const parent = b.parent ? get(b.parent) : undefined;
    const from = b.parent ? pose.get(b.parent) : undefined;
    const at = parent && from ? b.at.clone().sub(parent.at).applyQuaternion(from.turn).add(from.at) : b.at.clone();
    pose.set(name, { turn, at });
  };
  const turnOf = (n: string) => pose.get(n)?.turn ?? new THREE.Quaternion();
  const bend = (name: string, x: number, y: number, z: number) => {
    const b = get(name);
    if (b) place(name, turnOf(b.parent ?? '').clone().multiply(euler(x, y, z)));
  };
  /** Points a limb bone at `dir`, keeping whatever roll it inherited. */
  const aim = (name: string, child: string, dir: THREE.Vector3) => {
    const b = get(name);
    const c = get(child);
    if (!b || !c) return;
    const inherited = turnOf(b.parent ?? '');
    const now = c.at.clone().sub(b.at).applyQuaternion(inherited).normalize();
    place(name, new THREE.Quaternion().setFromUnitVectors(now, dir.clone().normalize()).multiply(inherited));
  };

  const a = t * Math.PI * 2;
  const slow = a / 2;
  const dip = g.limp * 0.05 * Math.max(0, Math.sin(a - 0.6));
  const hips = get('Hips')!;
  // The knees buckle on the way down and lie out straight at the end.
  const buckle = Math.sin(Math.PI * fall) * 0.34;
  const bounce = Math.cos(a * 2) * 0.02 * (g.duty < 0.5 ? 2.2 : 1);
  place('Hips', euler(g.lean * 0.25 + fall * 0.2, Math.sin(a) * g.twist * 0.5, Math.cos(a) * g.sway * 0.7 + g.limp * 0.05));
  pose.get('Hips')!.at.set(
    hips.at.x + Math.sin(a) * g.sway,
    hips.at.y + (bounce - g.crouch - dip) * (1 - fall) - buckle,
    hips.at.z - fall * 0.1
  );

  for (const [side, sign, offset, drag] of [['Left', 1, 0, 0], ['Right', -1, 0.5, g.limp]] as const) {
    const foot = get(`${side}Foot`);
    const knee = get(`${side}Leg`);
    const top = get(`${side}UpLeg`);
    if (!foot || !knee || !top) continue;
    place(`${side}UpLeg`, turnOf('Hips'));
    const from = pose.get(`${side}UpLeg`)!.at;
    const path = footPath((t + offset) % 1, g, drag);
    const calm = 1 - fall;
    const target = new THREE.Vector3(
      sign * (g.width + fall * 0.12),
      foot.at.y + path.y * calm + Math.max(0, Math.sin(path.pitch)) * 0.13 * calm,
      path.z * calm - fall * (sign > 0 ? 0.12 : -0.06) + g.lean * 0.06
    );
    const [l1, l2] = [knee.at.distanceTo(top.at), foot.at.distanceTo(knee.at)];
    const line = target.sub(from);
    const d = Math.min(line.length(), (l1 + l2) * 0.995);
    line.normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const out = new THREE.Vector3(sign * (0.12 + fall * 0.5), 0, 1);
    out.addScaledVector(line, -out.dot(line)).normalize();
    const bent = line.clone().multiplyScalar(along).addScaledVector(out, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    aim(`${side}UpLeg`, `${side}Leg`, bent);
    aim(`${side}Leg`, `${side}Foot`, line.clone().multiplyScalar(d).sub(bent));
    place(`${side}Foot`, euler(path.pitch * calm + fall * 0.7, sign * (0.16 + drag * 0.35), 0));
  }

  const twist = -Math.sin(a) * g.twist;
  const roll = -Math.cos(a) * g.sway * 0.9;
  for (const [name, share] of [['Spine', 0.4], ['Spine1', 0.35], ['Spine2', 0.25]] as const) {
    bend(name, (g.lean * 0.85 + Math.cos(a * 2 + 0.7) * 0.035 - fall * 0.5) * share, twist * share, roll * share);
  }
  const [droop, tilt, loll] = g.head;
  bend('Neck', (droop + Math.sin(a + 0.8) * loll * 0.3) * 0.5 - fall * 0.3, -twist * 0.4, tilt * 0.4);
  bend('Head', (droop + Math.sin(slow * 3) * loll * 0.4) * 0.5 - fall * 0.4, -twist * 0.4 + Math.sin(slow) * loll, tilt * 0.6 + Math.cos(slow) * loll * 0.7);

  for (const [side, sign, style] of [['Left', 1, g.left], ['Right', -1, g.right]] as const) {
    if (!get(`${side}Arm`)) continue;
    bend(`${side}Shoulder`, 0, 0, sign * 0.05);
    const beat = Math.sin(a + (sign > 0 ? Math.PI : 0) + 0.25);
    const raise = style.raise + beat * style.swing + Math.sin(slow * 3 + sign) * 0.05 + fall * 0.9;
    const open = style.out + Math.cos(slow + sign) * 0.05 + fall * 0.6;
    const dir = (r: number, o: number) =>
      new THREE.Vector3(sign * Math.sin(o), -Math.cos(r) * Math.cos(o), Math.sin(r) * Math.cos(o));
    aim(`${side}Arm`, `${side}ForeArm`, dir(raise, open));
    aim(`${side}ForeArm`, `${side}Hand`, dir(raise + style.elbow * (1 - fall * 0.5) + beat * style.swing * 0.3, open * 0.35));
    bend(`${side}Hand`, 0.25 + Math.sin(slow * 3 + sign * 2) * 0.12, 0, sign * -0.1);
  }
  return pose;
}

/** Writes solved poses as an ordinary clip: rotations, and the hips' position. */
function bake(rig: GaitRig, name: string, times: number[], poses: Pose[]): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const [key, { bone, parent, rest }] of rig.bones) {
    if (!poses[0].has(key)) continue;
    const up = parent ? rig.bones.get(parent) : undefined;
    const values: number[] = [];
    const last = new THREE.Quaternion();
    for (const pose of poses) {
      const base =
        up && parent && pose.has(parent)
          ? pose.get(parent)!.turn.clone().multiply(up.rest)
          : bone.parent!.getWorldQuaternion(new THREE.Quaternion());
      const q = base.invert().multiply(pose.get(key)!.turn).multiply(rest).normalize();
      if (q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      last.copy(q);
      values.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
  }
  const hips = rig.bones.get('Hips')!;
  const home = hips.bone.getWorldPosition(new THREE.Vector3());
  const toLocal = hips.bone.parent!.matrixWorld.clone().invert();
  tracks.push(
    new THREE.VectorKeyframeTrack(
      `${hips.bone.name}.position`,
      times,
      poses.flatMap((p) =>
        p.get('Hips')!.at.clone().sub(hips.at).multiplyScalar(rig.units).add(home).applyMatrix4(toLocal).toArray()
      )
    )
  );
  return new THREE.AnimationClip(name, times[times.length - 1], tracks);
}

const KEYS_PER_CYCLE = 20;

/** Every clip a body needs: one per gait it can have, and the way its limbs give out when it dies. */
export function bakeGaits(rig: GaitRig, gaits: GaitStyle[]): THREE.AnimationClip[] {
  const walks = gaits.map((g, i) => {
    const count = KEYS_PER_CYCLE * 2;
    const steps = Array.from({ length: count + 1 }, (_, k) => k);
    return bake(rig, `gait${i}`, steps.map((k) => (k / KEYS_PER_CYCLE) * g.cycle), steps.map((k) => solvePose(rig, g, (k % count) / KEYS_PER_CYCLE)));
  });
  const falls = [0, 0.35, 0.7, 1];
  const death = bake(rig, 'death', falls.map((f) => f * 0.42), falls.map((f) => solvePose(rig, gaits[0], 0.2, ease(f))));
  return [...walks, death];
}
