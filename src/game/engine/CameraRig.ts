import * as THREE from 'three';

/**
 * Combat camera. One source of truth for the opening frame and the per-frame follow, so the framing
 * set in startRun can never be silently overwritten by the render loop.
 * High enough to see the whole lane ahead and far enough back that the full 5-hero squad
 * (lead plus staggered rows behind) stays completely framed above the bottom mobile controls.
 */
export const COMBAT_CAMERA = {
  fov: 48,
  height: 8.0,
  distanceBehind: 10.6,
  lookAtY: 0.45,
  lookAhead: 6.4,
} as const;

export interface CombatCameraState {
  playerX: number;
  playerZ: number;
  /** Frame delta in seconds. */
  dt: number;
  /** Screen shake offsets for this frame, already scaled by the shake intensity. */
  shakeX: number;
  shakeY: number;
}

/** The frame a run starts on: behind the player, looking down the lane. */
export function placeCombatCamera(camera: THREE.PerspectiveCamera, playerZ: number): void {
  camera.position.set(0, COMBAT_CAMERA.height, playerZ + COMBAT_CAMERA.distanceBehind);
  camera.lookAt(0, COMBAT_CAMERA.lookAtY, playerZ - COMBAT_CAMERA.lookAhead);
}

/** The per-frame follow: eases toward the player's lane and adds the shake. */
export function frameCombatCamera(camera: THREE.PerspectiveCamera, state: CombatCameraState): void {
  const { playerX, playerZ, dt, shakeX, shakeY } = state;
  camera.position.x = THREE.MathUtils.lerp(camera.position.x, playerX * 0.36, Math.min(1, dt * 6)) + shakeX;
  camera.position.y = COMBAT_CAMERA.height + shakeY;
  camera.position.z = playerZ + COMBAT_CAMERA.distanceBehind;
  camera.lookAt(playerX * 0.22, COMBAT_CAMERA.lookAtY, playerZ - COMBAT_CAMERA.lookAhead);
}
