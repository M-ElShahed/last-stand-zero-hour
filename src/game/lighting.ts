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

export interface ContactShadowStyle {
  visible: boolean;
  /** Multiplier on the disc's own opacity. */
  opacity: number;
  /** Multiplier on the disc's footprint. */
  scale: number;
}

/**
 * The painted contact shadow, as a rule that knows what time it is.
 *
 * It used to be absolute: with real shadows on, the painted one hid, because two shadows under one
 * body stacked into a black smear. That was right at night, where the sun's shadow is the one doing
 * the work. It is wrong in daylight, and the reason is geometry rather than taste: a daylight city's
 * key light sits on the CAMERA side of the hero (Cape Town's is at z +8 while the lobby camera is at
 * positive z), so the shadow it casts falls away from the camera and lands behind him, hidden by his
 * own body. The frame has almost no shadow under him not because the sun is weak but because its
 * shadow points the wrong way.
 *
 * So: no real shadows at all - the painted disc is all there is, full strength. Real shadows at night
 * - still hidden, the smear was real. Real shadows in daylight - a tight, half-strength disc, which
 * anchors him without pretending to be the sun.
 */
export function contactShadowFor(shadowsEnabled: boolean, daylight: boolean): ContactShadowStyle {
  if (!shadowsEnabled) return { visible: true, opacity: 1, scale: 1 };
  if (daylight) return { visible: true, opacity: 0.5, scale: 0.6 };
  return { visible: false, opacity: 0, scale: 1 };
}
