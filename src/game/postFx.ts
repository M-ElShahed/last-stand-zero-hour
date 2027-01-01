/**
 * The post-processing pass: bloom, and a vignette that stays out of the middle of the frame.
 *
 * There was none at all before this. Everything rendered straight to the canvas, so the emissive lamp
 * heads, the visors, the muzzle flash, the gold numbers and the sun all sat at whatever value the tone
 * curve gave them with nothing spilling light. Bloom is what makes those read as light sources instead
 * of bright paint, and it is the cheapest large step towards the way the game's own ads look.
 *
 * Two rules shape the numbers here, both of them the owner's:
 *
 * 1. The frame must not get darker. A vignette that reaches the middle of the frame, or a grade that
 *    dims everything so the bloom reads, would be the global darkening he rejected, in a new costume.
 *    So the vignette is a smoothstep that is exactly zero inside `inner`, and the grade is bloom only:
 *    additive light, never a multiplied-down frame.
 * 2. A phone that cannot afford it gets today's frame, not a cheaper version of this one. The low tier
 *    is off, and POST_FX_ENABLED turns the whole thing off without touching any other code.
 */
import type { GraphicsTier } from '../platform/graphicsSettings';

/** The one switch. False renders exactly what the game rendered before this file existed. */
export const POST_FX_ENABLED = true;

/**
 * The vignette, off by default and behind its own flag.
 *
 * It was measured and it failed the owner's rule: on the high tier at 390 it took the frame mean from
 * 131.66 to 129.46, with 8.86% of the viewport more than 12 levels darker against 2.78% more than 12
 * levels brighter. A vignette that dims a tenth of the frame to make the pass read is the darkening he
 * rejected, and bloom alone is additive by construction and cannot fail that gate.
 *
 * So it stays here, off, for the day someone wants it with a brightness measurement attached.
 */
export const VIGNETTE_ENABLED = false;

export interface PostFxSettings {
  enabled: boolean;
  /** How much light the bright end spills. 0 is none. */
  bloomStrength: number;
  /** How far it spreads. */
  bloomRadius: number;
  /** What counts as bright enough to bloom, in linear-ish luminance. */
  bloomThreshold: number;
  /** Vignette strength at the very corner. */
  vignette: number;
  /** Fraction of the half-diagonal that is untouched. The hero is inside this. */
  vignetteInner: number;
}

const OFF: PostFxSettings = {
  enabled: false,
  bloomStrength: 0,
  bloomRadius: 0,
  bloomThreshold: 1,
  vignette: 0,
  vignetteInner: 1,
};

export function postFxFor(tier: GraphicsTier): PostFxSettings {
  if (!POST_FX_ENABLED || tier === 'low') return OFF;
  // Bloom only, and the threshold is above 1.0 on purpose.
  //
  // UnrealBloomPass thresholds on the linear HDR luminance of the composer's input, before OutputPass
  // tone-maps it. Everything in this game used to sit at or below 1.0 there: the muzzle flash is a
  // basic material capped at its own colour, the visor is emissive at 0.45, and only the lamp heads
  // cleared 1.0, at 1.25. So a threshold under 1 selected the top of an LDR frame - which is a veil,
  // not a spill - and a threshold over 1 had nothing to catch. Both of those were measured.
  //
  // Measured, not guessed: the Cairo sky's linear luminance is 0.40 to 0.50, the brightest facade carries
  // its emissive map at 1.25, the lamp heads' own material sits at about 3.3, and the muzzle flash at 3.4.
  // So 2.0 sits cleanly between the world and the lights - the first threshold that has had anything to
  // separate, because before this the buildings and the lamps shared one material. That makes the veil impossible by construction instead of
  // one number away, which is the property worth having: a pass that breaks the next time someone
  // touches exposure is not a pass.
  if (tier === 'high') {
    return { enabled: true, bloomStrength: 1.15, bloomRadius: 0.7, bloomThreshold: 2, vignette: VIGNETTE_ENABLED ? 0.3 : 0, vignetteInner: 0.62 };
  }
  return { enabled: true, bloomStrength: 0.8, bloomRadius: 0.6, bloomThreshold: 2.1, vignette: VIGNETTE_ENABLED ? 0.22 : 0, vignetteInner: 0.62 };
}

/**
 * The vignette, as arithmetic, so the one property that matters can be tested without a renderer:
 * inside `inner` the factor is exactly zero, so nothing in the middle of the frame is darkened.
 */
export function vignetteFactor(radius: number, strength: number, inner: number): number {
  if (strength <= 0 || radius <= inner) return 0;
  const t = Math.min(1, (radius - inner) / Math.max(1e-6, 1 - inner));
  return strength * t * t * (3 - 2 * t);
}

/** The fragment shader the pass uses. Kept here so the numbers and the shader cannot drift apart. */
export const VIGNETTE_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float strength;
  uniform float inner;
  varying vec2 vUv;

  void main() {
    vec4 colour = texture2D(tDiffuse, vUv);
    // Distance from the centre, normalised so the corner is 1.
    float radius = length(vUv - vec2(0.5)) * 1.41421356;
    float t = clamp((radius - inner) / max(1e-6, 1.0 - inner), 0.0, 1.0);
    float fade = strength * t * t * (3.0 - 2.0 * t);
    // Multiplied only outside the inner circle, and never below 0, so the middle of the frame is
    // untouched and the pass can only remove light at the edges of the phone screen.
    gl_FragColor = vec4(colour.rgb * (1.0 - fade), colour.a);
  }
`;
