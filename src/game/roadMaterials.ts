/**
 * The PBR profiles for the road furniture, in one place so they can be tested without a renderer.
 *
 * Under the daylight sun the bridge read flat: a concrete kerb and a galvanised guardrail were both
 * `metalness 0.12, roughness 0.78`, so the rail had no highlight to catch and the kerb looked like
 * painted card. These are the profiles the road builder uses, and `test-road-materials.mjs` asserts
 * the properties that make them read as their material rather than the exact numbers.
 */

export interface SurfaceProfile {
  roughness: number;
  metalness: number;
}

/** Bare concrete: rough, and not a conductor. */
export const SIDEWALK_PROFILE: SurfaceProfile = { roughness: 0.84, metalness: 0 };
/** Galvanised steel guardrail: the highlight is the point. */
export const BARRIER_PROFILE: SurfaceProfile = { roughness: 0.58, metalness: 0.35 };
/** Painted steel lamp posts and sign poles. */
export const POLE_PROFILE: SurfaceProfile = { roughness: 0.3, metalness: 0.82 };
/** Asphalt, wet or dry, which the road builder already keys off the act and the city theme. */
export const ROAD_PROFILE: SurfaceProfile = { roughness: 0.82, metalness: 0.1 };
export const ROAD_PROFILE_WET: SurfaceProfile = { roughness: 0.55, metalness: 0.22 };
