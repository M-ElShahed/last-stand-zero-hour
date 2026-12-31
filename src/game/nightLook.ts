/**
 * Which cities are fought at night, and the light rig they are fought under.
 *
 * The daylight rig is one sun strong enough that nothing else matters. Night is the opposite: the frame
 * is dark, and what the player reads is made of a few separate sources. A cool moon gives bodies a
 * shape, a torch at the hero's shoulder shows the lane he is standing in, sodium lamps mark the road
 * ahead, and a strong rim draws the edge of anything walking in from the dark.
 *
 * The numbers live here, away from the renderer, so a test can hold the properties that keep the frame
 * playable: darker than day, still directional, and never so foggy that a zombie cannot be seen coming.
 */

import type { CityId } from './cities';
import { TONE, FILL_LIGHT, type LightSpec } from './renderLook';

export interface NightLook {
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  ambient: { color: number; intensity: number };
  hemi: { sky: number; ground: number; intensity: number };
  /** Casts the shadows. Cool, and from behind the camera so the hero's back is not a black shape. */
  moon: LightSpec;
  rim: LightSpec;
  /** The hero's torch. The only extra light, and it takes the place of the daylight fill. */
  torch: { color: number; intensity: number; distance: number; angle: number; penumbra: number; decay: number };
  /** How much of the night environment map reaches wet asphalt, armour and car glass. */
  environmentIntensity: number;
  exposure: number;
}

const CAIRO_NIGHT: NightLook = {
  skyHex: 0x0a1120,
  fogHex: 0x0d1522,
  fogDensity: 0.021,
  ambient: { color: 0xa9b4c8, intensity: 0.34 },
  hemi: { sky: 0x6f8fc0, ground: 0x2a1d14, intensity: 0.4 },
  moon: { color: 0xc3d2ee, intensity: 0.85, position: [-9, 21, 11] },
  rim: { color: 0xbfdcff, intensity: 2.4, position: [-5, 5.5, -20] },
  torch: { color: 0xfff0d6, intensity: 190, distance: 50, angle: 0.25, penumbra: 0.85, decay: 1.15 },
  environmentIntensity: 0.38,
  exposure: 1.24,
};

const NIGHT_LOOKS: Partial<Record<CityId, NightLook>> = { cairo: CAIRO_NIGHT };

export function nightLookFor(cityId?: CityId | null): NightLook | null {
  return (cityId && NIGHT_LOOKS[cityId]) || null;
}

/** How much of a surface's own colour is left at a distance, under exponential-squared fog. */
export function visibilityAt(density: number, distance: number): number {
  return Math.exp(-((density * distance) ** 2));
}

interface LightTarget {
  intensity: number;
  visible: boolean;
  color: { setHex(hex: number): unknown };
  position: { set(x: number, y: number, z: number): unknown };
}

export interface NightRig {
  ambient: Pick<LightTarget, 'intensity' | 'color'>;
  hemi: Pick<LightTarget, 'intensity' | 'color'> & { groundColor: { setHex(hex: number): unknown } };
  sun: LightTarget;
  fill: LightTarget;
  rim: LightTarget;
  scene: { environmentIntensity: number };
  renderer: { toneMappingExposure: number };
}

/**
 * Writes a night onto the engine's lights, or with `null` puts back what only a night changes.
 *
 * The day path sets ambient, hemisphere and sun colour itself on every run and every lobby, so those are
 * left alone here. The rest - the fill, where the sun stands, the environment's weight, the exposure - is
 * set once when the engine is built and by nothing after it, so without the reset the first night a
 * player fought would still be in the lobby and in the next city.
 */
export function applyNightTo(rig: NightRig, night: NightLook | null, daySun: LightSpec): void {
  rig.fill.visible = !night;
  rig.fill.intensity = FILL_LIGHT.intensity;
  rig.sun.position.set(...(night ? night.moon.position : daySun.position));
  rig.scene.environmentIntensity = night ? night.environmentIntensity : 1;
  rig.renderer.toneMappingExposure = night ? night.exposure : TONE.exposure;
  if (!night) return;
  rig.ambient.color.setHex(night.ambient.color);
  rig.ambient.intensity = night.ambient.intensity;
  rig.hemi.color.setHex(night.hemi.sky);
  rig.hemi.groundColor.setHex(night.hemi.ground);
  rig.hemi.intensity = night.hemi.intensity;
  rig.sun.color.setHex(night.moon.color);
  rig.sun.intensity = night.moon.intensity;
  rig.rim.color.setHex(night.rim.color);
  rig.rim.intensity = night.rim.intensity;
  rig.rim.position.set(...night.rim.position);
}
