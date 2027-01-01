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
  if (tier === 'high') {
    return { enabled: true, bloomStrength: 0.62, bloomRadius: 0.62, bloomThreshold: 0.78, vignette: 0.3, vignetteInner: 0.62 };
  }
  return { enabled: true, bloomStrength: 0.38, bloomRadius: 0.52, bloomThreshold: 0.84, vignette: 0.22, vignetteInner: 0.62 };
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
