/**
 * Small pure combat helpers, kept out of GameEngine so they can be tested without a renderer.
 */

export interface CircleTarget {
  x: number;
  z: number;
  radius: number;
}

/** Whether a circular blast at `origin` with `radius` reaches a target circle. */
export function explosionHits(target: CircleTarget, origin: { x: number; z: number }, radius: number): boolean {
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const reach = radius + target.radius;
  return dx * dx + dz * dz <= reach * reach;
}
