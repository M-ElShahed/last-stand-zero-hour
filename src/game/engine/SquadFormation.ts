import * as THREE from 'three';
import { animateHeroRig, type HumanoidRig } from '../characterMesh';

/**
 * Where the squadmates stand and how they animate.
 *
 * Moved out of GameEngine.ts by PR 1B with the offsets, the clamp, the lerp rate and the animation
 * phase unchanged: three lanes behind the player, staggered in z so the squad reads as a group
 * rather than a row of clones.
 */
export const SQUAD_FORMATION = [
  { x: -1.15, z: 1.2 },
  { x: 1.15, z: 1.2 },
  { x: 0, z: 2.2 },
] as const;

export interface SquadPlacementState {
  playerX: number;
  playerZ: number;
  elapsed: number;
  playerVelX: number;
  aimAngleY: number;
  running: boolean;
  dt: number;
  laneHalfWidth: number;
}

export function placeSquadRigs(rigs: HumanoidRig[], state: SquadPlacementState): void {
  const { playerX, playerZ, elapsed, playerVelX, aimAngleY, running, dt, laneHalfWidth } = state;
  rigs.forEach((sq, idx) => {
    const off = SQUAD_FORMATION[idx] || { x: 0, z: 2 };
    const tx = THREE.MathUtils.clamp(playerX + off.x, -laneHalfWidth, laneHalfWidth);
    sq.root.position.x = THREE.MathUtils.lerp(sq.root.position.x, tx, Math.min(1, dt * 10));
    sq.root.position.z = playerZ + off.z;
    animateHeroRig(sq, elapsed + idx * 0.4, playerVelX, aimAngleY, running, dt);
  });
}
