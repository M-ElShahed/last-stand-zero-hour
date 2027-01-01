import type * as THREE from 'three';
import { createAcidPuddle, createCircleWarning, createLaneWarning } from './RoadWarnings';
import type { AcidPoolEntity, HazardEntity } from './entityTypes';

/**
 * The hazard meshes a boss attack leaves on the road.
 *
 * Moved out of GameEngine.ts by PR 1B with every number and timer unchanged: the
 * telegraph ring, the charge lane and the acid pool a bloater's blast leaves behind. The engine owns
 * the arrays and the scene group, so they arrive as one small context instead of off `this`.
 */
export interface HazardWorld {
  combatGroup: THREE.Group;
  hazards: HazardEntity[];
  acidPools: AcidPoolEntity[];
  /** The player's z, which is where a lane hazard is anchored. */
  playerZ: number;
}

export function spawnCircleHazard(
  world: HazardWorld,
  x: number,
  z: number,
  radius: number,
  damage: number,
  color: number,
  leavesAcidPool: boolean
): void {
  const mesh = createCircleWarning(radius, color);
  mesh.position.set(x, 0.08, z);
  world.combatGroup.add(mesh);
  world.hazards.push({
    mesh,
    shape: 'circle',
    x,
    z,
    radius,
    timer: 1.2,
    maxTimer: 1.2,
    damage,
    leavesAcidPool,
    detonated: false,
  });
}

export function spawnLaneHazard(
  world: HazardWorld,
  x: number,
  halfWidth: number,
  damage: number,
  duration: number,
  label = 'BOSS SMASH!'
): void {
  const mesh = createLaneWarning(halfWidth, 26);
  mesh.position.set(x, 0.09, world.playerZ - 10);
  world.combatGroup.add(mesh);
  world.hazards.push({
    mesh,
    shape: 'lane',
    x,
    z: world.playerZ,
    radius: halfWidth,
    timer: duration,
    maxTimer: duration,
    damage,
    label,
    detonated: false,
  });
}

export function spawnAcidPool(world: HazardWorld, x: number, z: number, radius: number): void {
  const mesh = createAcidPuddle(radius);
  mesh.position.set(x, 0.07, z);
  world.combatGroup.add(mesh);
  world.acidPools.push({
    mesh,
    x,
    z,
    radius,
    life: 4.0,
    tickTimer: 0.15,
  });
}
