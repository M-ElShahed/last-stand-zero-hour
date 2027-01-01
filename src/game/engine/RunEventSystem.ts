import * as THREE from 'three';
import type { HumanoidRig, ZombieArchetype } from '../characterMesh';
import { modelStore } from '../modelLoader';
import { AMBUSH_LANES, pickNearestAmbushLane } from '../laneCombat';
import { RUN_EVENTS, type RunEventDef, type RunEventId } from '../runEvents';
import { disposeTransientRoot } from './disposal';
import type { ZombieEntity } from './entityTypes';

/** What an event may ask of the run. The engine supplies these; an event never reaches into it. */
export interface RunEventWorld {
  group: THREE.Group;
  playerZ: number;
  roadSpeed: number;
  playerX(): number;
  /** What one second of the player's fire is worth, so targets stay breakable with any gun. */
  dps(): number;
  spawnZombie(type: ZombieArchetype, x: number, z: number): ZombieEntity;
  /** Starts the horde and says how many came. */
  spawnSurge(): number;
  kills(): number;
  laneWarning(x: number, halfWidth: number, seconds: number): void;
  explode(x: number, z: number, radius: number, hurtsZombies: boolean): void;
  hurtPlayer(share: number, label: string): void;
  sparks(x: number, y: number, z: number, color: number): void;
  say(x: number, y: number, z: number, en: string, ar: string, color: string): void;
  /** A hidden teammate to stand behind the barricade, or null when the squad is full. */
  borrowSurvivor(): { rig: HumanoidRig; join(): void } | null;
  reward(def: RunEventDef): void;
  cue(good: boolean): void;
}

/** Something an event puts on the road for the player to shoot. */
export interface EventTarget {
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
}

export interface RunEventHud {
  titleEn: string;
  titleAr: string;
  rewardEn: string;
  rewardAr: string;
  gold: number;
  value: number;
  target: number;
  timeLeft: number;
  state: 'active' | 'won' | 'lost';
}

interface Box {
  root: THREE.Group;
  canopy: THREE.Object3D;
  x: number;
  z: number;
  taken: boolean;
}

/** How long the result stays on the strip. */
const RESULT_SEC = 2.2;
const SHELL_WARNING_SEC = 1.7;
const SHELL_EVERY_SEC = 2.4;
const SHELL_HALF_WIDTH = 0.95;
const GOLD = 0xfbbf24;

const mat = (color: number, roughness = 0.8, metalness = 0.1) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};

/** Runs one event at a time and owns everything that event put on the road. */
export class RunEventSystem {
  public target: EventTarget | null = null;
  private def: RunEventDef | null = null;
  private goal = 0;
  private value = 0;
  private age = 0;
  private state: RunEventHud['state'] = 'active';
  private resultSec = 0;
  private props: THREE.Object3D[] = [];
  private bar: THREE.Mesh | null = null;
  private boxes: Box[] = [];
  private marked: ZombieEntity | null = null;
  private halo: THREE.Object3D | null = null;
  private survivor: ReturnType<RunEventWorld['borrowSurvivor']> = null;
  private startKills = 0;
  private shells: Array<{ x: number; at: number; fired: boolean }> = [];
  private truck: THREE.Object3D | null = null;

  constructor(private readonly world: RunEventWorld) {}

  public get active(): boolean {
    return this.def !== null && this.state === 'active';
  }

  public get activeId(): RunEventId | null {
    return this.active ? this.def!.id : null;
  }

  /** The lanes about to be shelled, for anything that wants to keep out of them. */
  public get dangerLanes(): number[] {
    return this.shells.filter((s) => !s.fired && s.at - this.age < SHELL_WARNING_SEC).map((s) => s.x);
  }

  /** Boxes still waiting on the road. */
  public get openBoxes(): ReadonlyArray<{ x: number; z: number }> {
    return this.boxes.filter((b) => !b.taken);
  }

  public hud(): RunEventHud | null {
    const d = this.def;
    if (!d) return null;
    return {
      titleEn: d.titleEn, titleAr: d.titleAr, rewardEn: d.rewardEn, rewardAr: d.rewardAr, gold: d.gold,
      value: Math.min(this.value, this.goal), target: this.goal,
      timeLeft: Math.max(0, 1 - this.age / d.seconds), state: this.state,
    };
  }

  /** False when this event cannot happen right now, so the caller can draw another. */
  public start(id: RunEventId): boolean {
    if (this.active) return false;
    const survivor = id === 'rescue' ? this.world.borrowSurvivor() : null;
    if (id === 'rescue' && !survivor) return false;
    this.clear();
    this.def = RUN_EVENTS[id];
    this.goal = this.def.target;
    this.value = 0;
    this.age = 0;
    this.state = 'active';
    this.survivor = survivor;
    if (id === 'rush') {
      this.startKills = this.world.kills();
      this.goal = Math.max(1, Math.round(this.world.spawnSurge() * 0.6));
    } else if (id === 'airdrop') this.dropBoxes();
    else if (id === 'bounty') this.markOne();
    else if (id === 'rescue') this.raiseBarricade();
    else if (id === 'artillery') this.planShells();
    else this.sendTruck();
    this.world.cue(true);
    return true;
  }

  /** A bullet reached the target. */
  public hit(damage: number): void {
    const t = this.target;
    if (!t || !this.active) return;
    const before = Math.ceil((t.hp / t.maxHp) * this.goal);
    t.hp = Math.max(0, t.hp - damage);
    if (this.bar) this.bar.scale.x = Math.max(0.01, t.hp / t.maxHp);
    this.world.sparks(t.x, 0.9, t.z + 0.4, this.def!.id === 'truck' ? GOLD : 0xd6a679);
    this.value = this.goal - Math.ceil((t.hp / t.maxHp) * this.goal);
    if (this.goal - this.value < before && this.value < this.goal) this.world.cue(true);
    if (t.hp > 0) return;
    if (this.survivor) {
      this.survivor.join();
      this.survivor = null;
    } else if (this.truck) this.world.explode(t.x, t.z, 3.2, true);
    this.finish(true);
  }

  public update(dt: number, scroll: number): void {
    if (!this.def) return;
    if (this.state !== 'active') {
      this.resultSec -= dt;
      for (const p of this.props) p.position.z += this.world.roadSpeed * scroll * dt;
      if (this.resultSec <= 0) this.clear();
      return;
    }
    this.age += dt;
    const step = this.world.roadSpeed * scroll * dt;
    if (this.def.id === 'rush') {
      this.value = this.world.kills() - this.startKills;
      if (this.value >= this.goal) return this.finish(true);
    } else if (this.def.id === 'airdrop') this.updateBoxes(step);
    else if (this.def.id === 'bounty') this.updateBounty(dt);
    else if (this.def.id === 'rescue') this.updateRescue(step, dt);
    else if (this.def.id === 'artillery') this.updateShells();
    else this.updateTruck(dt);
    if (this.active && this.age >= this.def.seconds) this.finish(this.value >= this.goal);
  }

  /** Takes everything off the road. Also the reset between runs. */
  public clear(): void {
    if (this.survivor) this.survivor.rig.root.visible = false;
    const keepGeometry = new Set<THREE.BufferGeometry>();
    const keepMaterial = new Set<THREE.Material>();
    modelStore.collectProtectedPropAssets(keepGeometry, keepMaterial);
    for (const p of this.props) {
      p.removeFromParent();
      disposeTransientRoot(p, [...keepGeometry], [...keepMaterial]);
    }
    this.props = [];
    this.boxes = [];
    this.shells = [];
    this.target = null;
    this.bar = null;
    this.marked = null;
    this.halo = null;
    this.survivor = null;
    this.truck = null;
    this.def = null;
  }

  private finish(won: boolean): void {
    this.state = won ? 'won' : 'lost';
    this.resultSec = RESULT_SEC;
    this.target = null;
    if (this.halo) this.halo.visible = false;
    if (this.bar) this.bar.parent!.visible = false;
    if (won) this.world.reward(this.def!);
    else this.world.cue(false);
    // A survivor who was not reached stays with the barricade as it slides away.
    if (this.survivor) this.survivor.rig.root.visible = false;
    if (this.truck || (won && this.def!.id === 'rescue')) for (const p of this.props) p.visible = false;
  }

  private add<T extends THREE.Object3D>(object: T): T {
    this.world.group.add(object);
    this.props.push(object);
    return object;
  }

  /** A health bar that faces the camera; the fill is what `hit` shrinks. */
  private addBar(parent: THREE.Object3D, width: number, y: number, color: number): void {
    const holder = new THREE.Group();
    holder.position.set(0, y, 0);
    holder.add(new THREE.Mesh(new THREE.PlaneGeometry(width + 0.1, 0.2), new THREE.MeshBasicMaterial({ color: 0x0f172a })));
    this.bar = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.12), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    this.bar.position.z = 0.02;
    holder.add(this.bar);
    parent.add(holder);
  }

  // ---- airdrop ---------------------------------------------------------------------------------

  private dropBoxes(): void {
    const first = this.world.playerX() > 0 ? 0 : 2;
    const order = [1, first, 1, 2 - first, 1];
    order.forEach((lane, i) => {
      const root = new THREE.Group();
      const x = AMBUSH_LANES[lane];
      const z = this.world.playerZ - 15 - i * 6.2;
      root.position.set(x, 0, z);
      const crate = modelStore.cloneProp('crate');
      if (crate) crate.scale.setScalar(0.72);
      root.add(crate ?? mesh(new THREE.BoxGeometry(0.9, 0.8, 0.9), mat(0x5b6142), 0, 0.4));
      const beam = mesh(
        new THREE.CylinderGeometry(0.34, 0.5, 3.4, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
        0, 1.7
      );
      beam.castShadow = false;
      root.add(beam);
      const canopy = new THREE.Group();
      const cloth = mesh(new THREE.SphereGeometry(1.05, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(0x8a8f6a, 0.95, 0), 0, 1.9);
      (cloth.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      canopy.add(cloth);
      // The cords: an upside-down wireframe cone. A mesh, so the road's own cleanup disposes of it.
      const cords = mesh(new THREE.ConeGeometry(1.02, 1.3, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xd6d3c4, wireframe: true }), 0, 1.45);
      cords.rotation.x = Math.PI;
      cords.castShadow = false;
      canopy.add(cords);
      root.add(canopy);
      this.add(root);
      this.boxes.push({ root, canopy, x, z, taken: false });
    });
  }

  private updateBoxes(step: number): void {
    for (const b of this.boxes) {
      b.z += step;
      b.root.position.z = b.z;
      const ahead = this.world.playerZ - b.z;
      // Each box lands well before it reaches the player; its canopy folds once it is down.
      b.root.position.y = Math.max(0, (ahead - 9) * 0.62);
      b.canopy.scale.setScalar(THREE.MathUtils.clamp((ahead - 6) / 3, 0.001, 1));
      if (b.taken || Math.abs(ahead) > 0.9 || Math.abs(this.world.playerX() - b.x) > 1.05) continue;
      b.taken = true;
      b.root.visible = false;
      this.value += 1;
      this.world.sparks(b.x, 0.9, this.world.playerZ, 0x38bdf8);
      this.world.say(b.x, 2.3, this.world.playerZ, `${this.value}/${this.goal}`, `${this.value}/${this.goal}`, '#38bdf8');
      this.world.cue(true);
    }
    if (this.value >= this.goal) this.finish(true);
    else if (this.boxes.every((b) => b.taken || b.z > this.world.playerZ + 1)) this.finish(false);
  }

  // ---- bounty ----------------------------------------------------------------------------------

  private markOne(): void {
    const lane = AMBUSH_LANES[Math.floor(Math.random() * AMBUSH_LANES.length)];
    const z = this.world.spawnZombie('walker', lane, -25);
    // Worth about three seconds of steady fire, whatever the gun.
    z.maxHp = Math.round(Math.max(z.maxHp * 2, Math.min(z.maxHp * 7, this.world.dps() * 2.6)));
    z.hp = z.maxHp;
    z.speed = this.world.roadSpeed * 0.72;
    this.marked = z;
    const halo = new THREE.Group();
    const glow = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.95, 28), glow);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.26), glow);
    gem.position.y = 2.75;
    gem.name = 'gem';
    halo.add(ring, gem);
    this.addBar(halo, 1.2, 2.3, GOLD);
    this.halo = this.add(halo);
    this.updateBounty(0);
  }

  private updateBounty(dt: number): void {
    const z = this.marked!;
    if (z.dying) {
      this.value = 1;
      return this.finish(true);
    }
    const p = z.rig.root.position;
    this.halo!.position.set(p.x, 0, p.z);
    this.halo!.getObjectByName('gem')!.rotation.y += dt * 3;
    if (this.bar) this.bar.scale.x = Math.max(0.01, z.hp / z.maxHp);
    if (p.z > this.world.playerZ + 1) this.finish(false);
  }

  // ---- rescue ----------------------------------------------------------------------------------

  private raiseBarricade(): void {
    const x = AMBUSH_LANES[Math.random() < 0.5 ? 0 : 2];
    const z = this.world.playerZ - 41;
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const wood = mat(0x8b6b45, 0.9, 0);
    const old = mat(0x6d5236, 0.95, 0);
    const steel = mat(0x5f666e, 0.5, 0.6);
    for (const side of [-1, 1]) root.add(mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), steel, side * 0.95, 0.75));
    [0.3, 0.68, 1.06].forEach((y, i) => {
      const plank = mesh(new THREE.BoxGeometry(2.15, 0.24, 0.07), i % 2 ? old : wood, 0, y, 0.09);
      plank.rotation.z = (i - 1) * 0.05;
      root.add(plank);
    });
    for (const side of [-1, 1]) {
      const brace = mesh(new THREE.BoxGeometry(2.3, 0.18, 0.06), old, 0, 0.72, 0.16);
      brace.rotation.z = side * 0.5;
      root.add(brace);
    }
    this.addBar(root, 1.9, 2.55, 0x34d399);
    this.add(root);
    const maxHp = Math.round(THREE.MathUtils.clamp(this.world.dps() * 2.3, 90, 1600));
    this.target = { x, z, radius: 1.15, hp: maxHp, maxHp };
    const rig = this.survivor!.rig.root;
    rig.visible = true;
    rig.rotation.set(0, Math.PI, 0);
    this.updateRescue(0, 0);
    // Two of them are at the barricade already.
    for (const side of [-0.55, 0.55]) this.world.spawnZombie('walker', x + side, z + 9);
  }

  private updateRescue(step: number, dt: number): void {
    const t = this.target!;
    t.z += step;
    this.props[0].position.z = t.z;
    const rig = this.survivor!.rig;
    rig.root.position.set(t.x, 0, t.z - 0.95);
    rig.mixer?.update(dt);
    if (t.z > this.world.playerZ - 0.4) this.finish(false);
  }

  // ---- artillery -------------------------------------------------------------------------------

  private planShells(): void {
    // The first shell falls where the player stands, then it takes turns, so standing still loses.
    this.shells = Array.from({ length: this.goal }, (_, i) => ({ x: Number.NaN, at: 0.5 + SHELL_WARNING_SEC + i * SHELL_EVERY_SEC, fired: false }));
  }

  private updateShells(): void {
    for (const s of this.shells) {
      if (Number.isNaN(s.x) && this.age >= s.at - SHELL_WARNING_SEC) {
        s.x = pickNearestAmbushLane(this.world.playerX());
        this.world.laneWarning(s.x, SHELL_HALF_WIDTH, SHELL_WARNING_SEC);
      }
      if (s.fired || this.age < s.at) continue;
      s.fired = true;
      const { playerZ } = this.world;
      for (const back of [0.5, 6, 11.5, 17]) this.world.explode(s.x, playerZ - back, 1.7, true);
      if (Math.abs(this.world.playerX() - s.x) < SHELL_HALF_WIDTH) this.world.hurtPlayer(0.12, 'SHELLED!');
      else this.value += 1;
    }
    if (this.shells.every((s) => s.fired)) this.finish(this.value >= this.goal - 1);
  }

  // ---- loot truck ------------------------------------------------------------------------------

  private sendTruck(): void {
    const root = new THREE.Group();
    const body = modelStore.cloneProp('armoredPickup');
    root.add(body ?? mesh(new THREE.BoxGeometry(1.7, 1.3, 3.4), mat(0x4b5320, 0.6, 0.4), 0, 0.85));
    this.addBar(root, 1.9, 2.6, GOLD);
    this.truck = this.add(root);
    const maxHp = Math.round(THREE.MathUtils.clamp(this.world.dps() * 4.2, 160, 3200));
    this.target = { x: 0, z: -34, radius: 1.25, hp: maxHp, maxHp };
    this.updateTruck(0);
  }

  private updateTruck(dt: number): void {
    const t = this.target!;
    const leaving = this.age > this.def!.seconds - 1.8;
    const hold = this.world.playerZ - 13.5;
    t.z += leaving ? -16 * dt : Math.min(11 * dt, Math.max(0, hold - t.z));
    const before = t.x;
    t.x = Math.sin(this.age * 0.95) * 2;
    this.truck!.position.set(t.x, 0, t.z);
    if (dt > 0) this.truck!.rotation.y = THREE.MathUtils.clamp(((before - t.x) / dt) * 0.09, -0.25, 0.25);
  }
}
