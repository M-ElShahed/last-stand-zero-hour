/**
 * The daylight shadow rig, in one place so the numbers can be tested without a renderer.
 *
 * Two things were wrong with it. The shadow camera was centred on z 0 while the fight happens in
 * front of the hero around z -8, so the frustum spent half its area behind the player and clipped
 * the squad and the zombies at the far edge. And the soft shadow filter was only on the `high`
 * tier, so a `medium` phone got hard, aliased edges under a sun that reads as daylight everywhere
 * else.
 */

/** The centre of the fight on the z axis: what the shadow camera should be aimed at. */
export const SHADOW_FOCUS_Z = -8;
/** Half-width of the shadow frustum, in world units, around that centre. */
export const SHADOW_FRUSTUM_HALF = 18;

/**
 * Which shadow filter a tier gets. Both tiers that draw shadows get the soft filter; only the tier
 * that draws none is left with the hard one, where the setting is unused anyway.
 */
export function shadowFilterFor(shadowsEnabled: boolean): 'soft' | 'hard' {
  return shadowsEnabled ? 'soft' : 'hard';
}

/**
 * A painted contact shadow under a body exists to replace a real one. With real shadows on, the two
 * stack into a black smear under every hero, so the painted one hides.
 */
export function contactShadowVisible(shadowsEnabled: boolean): boolean {
  return !shadowsEnabled;
}
