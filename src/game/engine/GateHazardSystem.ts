import * as THREE from 'three';
import type { AcidPoolEntity, HazardEntity } from './entityTypes';

/**
 * The hazard meshes a boss attack leaves on the road.
 *
 * Moved out of GameEngine.ts by PR 1B with every number, colour, timer and geometry unchanged: the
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
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.65, radius, 24),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.08, z);
  world.combatGroup.add(mesh);
  world.hazards.push({
    mesh,
    shape: 'circle',
    x,
    z,
    radius,
    timer: 1.15,
    maxTimer: 1.15,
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
  duration: number
): void {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidth * 2, 26),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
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
    detonated: false,
  });
}

export function spawnAcidPool(world: HazardWorld, x: number, z: number, radius: number): void {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 20),
    new THREE.MeshBasicMaterial({
      color: 0x84cc16,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.06, z);
  world.combatGroup.add(mesh);
  world.acidPools.push({
    mesh,
    x,
    z,
    radius,
    life: 4.0,
    tickTimer: 0.2,
  });
}
