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
/**
 * Asphalt, wet or dry, which the road builder already keys off the act and the city theme.
 *
 * Lowered from 0.82/0.55 on the first look pass. At 0.82 the road returned no specular at all under
 * the sun, so it read as painted card from the bottom of the frame to the horizon. 0.62 is still
 * asphalt - a mirror would be 0.1 - but it now takes a streak, and the wet variant is glossier still.
 */
export const ROAD_PROFILE: SurfaceProfile = { roughness: 0.62, metalness: 0.18 };
export const ROAD_PROFILE_WET: SurfaceProfile = { roughness: 0.44, metalness: 0.3 };
