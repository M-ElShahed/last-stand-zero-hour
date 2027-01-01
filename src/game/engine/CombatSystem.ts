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
  zombies: ZombieEntity[];
  /** Whether the graphics tier's particle budget has room for another particle. */
  particleRoom: () => boolean;
  /** Draws the fire and smoke. Purely visual. */
  blast: (x: number, z: number, radius: number, color: number) => void;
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
  if (world.particleRoom()) world.blast(pos.x, pos.z, radius, color);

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
