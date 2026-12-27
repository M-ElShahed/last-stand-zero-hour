import * as THREE from 'three';
import { sound } from '../sound';
import { explosionHits } from '../combatMath';
import type { ParticleEntity, ZombieEntity } from './entityTypes';

/**
 * Explosion and hit visuals, and the damage an explosion does.
 *
 * Moved out of GameEngine.ts by PR 1B with every number, colour, count and lifetime unchanged. The
 * engine owns the particle pool, the shared geometries and the damage entry point, so they arrive as
 * one context object.
 */
export interface CombatWorld {
  combatGroup: THREE.Group;
  particles: ParticleEntity[];
  particleGeo: THREE.BufferGeometry;
  shockwaveGeo: THREE.BufferGeometry;
  zombies: ZombieEntity[];
  /** Whether the graphics tier's particle budget has room for another particle. */
  particleRoom: () => boolean;
  /** Raises the screen shake to at least this much. */
  addShake: (amount: number) => void;
  damageZombie: (
    z: ZombieEntity,
    dmg: number,
    crit: boolean,
    knockback: number,
    ignoreShield: boolean,
    fromBarrel: boolean
  ) => void;
}

export function spawnExplosion(
  world: CombatWorld,
  pos: THREE.Vector3,
  radius: number,
  damage: number,
  color = 0xff6b2b,
  fromBarrel = false
): void {
  sound.playExplosion();
  sound.haptic(28);
  world.addShake(0.35);

  // Visuals only when the tier's particle budget has room. Nothing is constructed when it does
  // not: no material, no mesh, no leak. The damage loop below always runs, because a full particle
  // budget silently disarming grenades, barrels and the air strike is a bug a player feels and
  // cannot explain.
  if (world.particleRoom()) {
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(world.shockwaveGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.15, pos.z);
    world.combatGroup.add(ring);
    world.particles.push({
      mesh: ring,
      vel: new THREE.Vector3(0, 0, 0),
      life: 0.32,
      maxLife: 0.32,
      scaleRate: radius * 3.4,
      gravity: 0,
    });

    for (let i = 0; i < 16; i++) {
      if (!world.particleRoom()) break;
      const pMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? color : 0xfef08a,
      });
      const pMesh = new THREE.Mesh(world.particleGeo, pMat);
      pMesh.position.set(pos.x, 0.8, pos.z);
      pMesh.scale.setScalar(1.1 + Math.random() * 1.1);
      world.combatGroup.add(pMesh);
      const angle = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 8;
      world.particles.push({
        mesh: pMesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 4 + Math.random() * 6, Math.sin(angle) * spd),
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        scaleRate: -1.8,
        gravity: 16,
      });
    }
  }

  // Explosions ignore Riot Shields completely. This loop sits outside every particle guard on
  // purpose: the particle budget is a rendering decision and must never decide damage.
  for (const z of world.zombies) {
    if (z.dying) continue;
    const target = { x: z.rig.root.position.x, z: z.rig.root.position.z, radius: z.radius };
    if (explosionHits(target, pos, radius)) {
      world.damageZombie(z, damage, true, 1.1, true, fromBarrel);
    }
  }
}

export function spawnHitParticles(
  world: CombatWorld,
  pos: THREE.Vector3,
  color: number,
  count = 5
): void {
  for (let i = 0; i < count; i++) {
    if (!world.particleRoom()) break;
    const mesh = new THREE.Mesh(world.particleGeo, new THREE.MeshBasicMaterial({ color }));
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.55 + Math.random() * 0.45);
    world.combatGroup.add(mesh);
    world.particles.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 5,
        2.2 + Math.random() * 3.5,
        (Math.random() - 0.5) * 4
      ),
      life: 0.28 + Math.random() * 0.16,
      maxLife: 0.44,
      scaleRate: -1.4,
      gravity: 14,
    });
  }
}
