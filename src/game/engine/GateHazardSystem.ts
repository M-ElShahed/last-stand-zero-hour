import * as THREE from 'three';
import { createTelegraphRing } from '../../shared/three/vfx';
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
  const mesh = createTelegraphRing(radius, color);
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
  const group = new THREE.Group();
  group.position.set(x, 0.09, world.playerZ - 10);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidth * 2, 26),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const railMat = new THREE.MeshBasicMaterial({ color: 0xfca5a5 });
  [-halfWidth, halfWidth].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 26), railMat);
    rail.position.set(rx, 0.08, 0);
    group.add(rail);
  });

  const impactZone = new THREE.Mesh(
    new THREE.RingGeometry(halfWidth * 0.55, halfWidth * 0.95, 24),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    })
  );
  impactZone.rotation.x = -Math.PI / 2;
  impactZone.position.set(0, 0.04, 10);
  group.add(impactZone);

  world.combatGroup.add(group);
  world.hazards.push({
    mesh: group as unknown as THREE.Mesh,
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
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 22),
    new THREE.MeshBasicMaterial({
      color: 0x65a30d,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const border = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.84, radius * 1.02, 24),
    new THREE.MeshBasicMaterial({
      color: 0xbef264,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  border.position.z = 0.01;
  mesh.add(border);
  mesh.rotation.x = -Math.PI / 2;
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
