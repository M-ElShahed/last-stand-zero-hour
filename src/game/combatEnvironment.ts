/**
 * The static combat environment, assembled in one place so a budget can measure it.
 *
 * The budget test used to build its own scene by calling the builders directly, which meant it measured
 * a scene that only the test built: adding fifty meshes to the engine's real `combatGroup` moved the
 * number by nothing, because the number never looked at that group. A budget is worth what it measures.
 *
 * So the engine and the test now call this, on a `THREE.Group` the test can hold. Anything this function
 * adds is counted; anything the engine adds elsewhere - fighters, zombies, gates, barrels, projectiles -
 * is not, and the test says so rather than implying it covers the frame.
 */

import * as THREE from 'three';
import type { CityId } from './cities';
import { buildDetailedHighwaySegments, createSkyBackdrop } from './environment';
import { buildNightHighwaySegments, createNightSkyBackdrop } from './nightEnvironment';
import { nightLookFor } from './nightLook';

export interface CombatEnvironmentOptions {
  /** The act whose sky and road are drawn, from the run's current chapter. */
  actId: number;
  /** The city the stage is set in, when the run has one. */
  cityId?: CityId;
}

export interface CombatEnvironment {
  segments: THREE.Group[];
  skyBackdrop: THREE.Object3D;
}

/**
 * Adds the road and its sky to `target`, and hands back the pieces the engine needs to keep track of.
 *
 * Nothing here moves: a segment slides down the road and wraps as a whole, which is why each one can be
 * baked to one mesh per material in `buildDetailedHighwaySegments`.
 */
export function assembleRoadInto(target: THREE.Group, options: CombatEnvironmentOptions): CombatEnvironment {
  const nightCity = nightLookFor(options.cityId) ? options.cityId : undefined;
  const skyBackdrop = nightCity
    ? createNightSkyBackdrop(nightCity)
    : createSkyBackdrop(options.actId, options.cityId);
  target.add(skyBackdrop);

  const segments = nightCity
    ? buildNightHighwaySegments(24, nightCity)
    : buildDetailedHighwaySegments(options.actId, 24, options.cityId);
  for (const segment of segments) target.add(segment);

  return { segments, skyBackdrop };
}
