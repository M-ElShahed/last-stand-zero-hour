/**
 * The light each city is fought under: its hour, its weather, and the numbers behind them.
 *
 * Fifteen cities under one sun looked like one city with fifteen signs. The camera looks down the road
 * from above, so most of the frame is ground, and the ground takes its character from the light on it.
 * So each city gets an hour of its own, and only three of the fifteen are dark.
 *
 * The numbers live here, away from the renderer, so a test can hold what keeps the frame playable: a key
 * light that gives bodies a shape, fog that never hides a zombie walking in, and no two cities alike.
 */

import type { CityId } from './cities';
import { FILL_LIGHT, TONE, type LightSpec } from './renderLook';

export type WeatherKind = 'rain' | 'drizzle' | 'dust' | 'mist' | 'petals' | 'embers';

export interface TorchSpec {
  color: number;
  intensity: number;
  distance: number;
  angle: number;
  penumbra: number;
  decay: number;
}

export interface CityLook {
  /** Dark cities light their lamps and windows, and give the hero a torch. */
  dark: boolean;
  weather: WeatherKind | null;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  ambient: { color: number; intensity: number };
  hemi: { sky: number; ground: number; intensity: number };
  /** The sun or the moon. Casts the shadows. */
  key: LightSpec;
  rim: LightSpec;
  /** Daylight only: the torch takes its place in the dark, so the number of lights never changes. */
  fill: LightSpec;
  torch: TorchSpec | null;
  /** What wet ground, armour and glass reflect. */
  reflection: { sky: number; horizon: number; ground: number; source: number; power: number };
  environmentIntensity: number;
  exposure: number;
}

const RIM_AT: [number, number, number] = [-5, 5.5, -20];
const FILL_AT: [number, number, number] = [-10, 10, -10];

const TORCH: TorchSpec = {
  color: 0xfff0d6, intensity: 190, distance: 50, angle: 0.25, penumbra: 0.85, decay: 1.15,
};

export const CITY_LOOKS: Record<CityId, CityLook> = {
  /** Night. Sodium lamps on a wet street. */
  cairo: {
    dark: true, weather: null,
    skyHex: 0x0a1120, fogHex: 0x0d1522, fogDensity: 0.021,
    ambient: { color: 0xa9b4c8, intensity: 0.42 },
    hemi: { sky: 0x7f9cca, ground: 0x2a1d14, intensity: 0.5 },
    key: { color: 0xc3d2ee, intensity: 1.15, position: [-7, 14, 16] },
    rim: { color: 0xbfdcff, intensity: 2.6, position: RIM_AT },
    fill: { color: 0x7dd3fc, intensity: 0, position: FILL_AT },
    torch: TORCH,
    reflection: { sky: 0x0b1322, horizon: 0x3a2a22, ground: 0x0b1322, source: 0xb8d0ff, power: 5 },
    environmentIntensity: 0.38, exposure: 1.24,
  },
  /** A grey morning by the sea, the rain just stopped. */
  alexandria: {
    dark: false, weather: 'drizzle',
    skyHex: 0xa9bac4, fogHex: 0xa3b5bf, fogDensity: 0.0115,
    ambient: { color: 0xdfe9ef, intensity: 0.62 },
    hemi: { sky: 0xd3e2ea, ground: 0x59626a, intensity: 0.95 },
    key: { color: 0xeef4f8, intensity: 1.7, position: [-9, 20, 8] },
    rim: { color: 0xe6f3ff, intensity: 1.5, position: RIM_AT },
    fill: { color: 0x9fc4d8, intensity: 0.5, position: FILL_AT },
    torch: null,
    reflection: { sky: 0xb4c6d0, horizon: 0xe2ebee, ground: 0x4c555c, source: 0xffffff, power: 2.5 },
    environmentIntensity: 0.85, exposure: 1.02,
  },
  /** A sandstorm in the afternoon: everything goes the colour of the sky. */
  khartoum: {
    dark: false, weather: 'dust',
    skyHex: 0xc98b4e, fogHex: 0xc68d54, fogDensity: 0.0195,
    ambient: { color: 0xffdcae, intensity: 0.6 },
    hemi: { sky: 0xf0b878, ground: 0x7a5534, intensity: 0.85 },
    key: { color: 0xffc27a, intensity: 2.0, position: [12, 15, 4] },
    rim: { color: 0xffd9a0, intensity: 1.7, position: RIM_AT },
    fill: { color: 0xe2a565, intensity: 0.4, position: FILL_AT },
    torch: null,
    reflection: { sky: 0xc98b4e, horizon: 0xe5b070, ground: 0x6b4a2e, source: 0xffe0b0, power: 2 },
    environmentIntensity: 0.5, exposure: 1.02,
  },
  /** A thunderstorm: slate and green, and water everywhere. */
  nairobi: {
    dark: false, weather: 'rain',
    skyHex: 0x5b6b70, fogHex: 0x5a6b6e, fogDensity: 0.0165,
    ambient: { color: 0xc6d6d6, intensity: 0.5 },
    hemi: { sky: 0xa9c0c4, ground: 0x36423a, intensity: 0.8 },
    key: { color: 0xd4e4ea, intensity: 1.55, position: [-6, 20, 12] },
    rim: { color: 0xdaf0ff, intensity: 2.0, position: RIM_AT },
    fill: { color: 0x7fa3a8, intensity: 0.45, position: FILL_AT },
    torch: null,
    reflection: { sky: 0x6f8288, horizon: 0xa9b9ba, ground: 0x2c3634, source: 0xe8f6ff, power: 3 },
    environmentIntensity: 0.85, exposure: 1.06,
  },
  /** The last minutes before dawn, a violet sky over a city under curfew. */
  johannesburg: {
    dark: true, weather: null,
    skyHex: 0x3a3556, fogHex: 0x3b3452, fogDensity: 0.0165,
    ambient: { color: 0xc0b6dc, intensity: 0.52 },
    hemi: { sky: 0x9a8fcf, ground: 0x3b2a2c, intensity: 0.7 },
    key: { color: 0xb9b6ee, intensity: 1.45, position: [-8, 15, 15] },
    rim: { color: 0xffb59a, intensity: 2.4, position: RIM_AT },
    fill: { color: 0x7dd3fc, intensity: 0, position: FILL_AT },
    torch: { ...TORCH, color: 0xe8f0ff, intensity: 120 },
    reflection: { sky: 0x35304f, horizon: 0xb0685e, ground: 0x1d1a26, source: 0xd6dcff, power: 4 },
    environmentIntensity: 0.55, exposure: 1.16,
  },
  /** Early sun through green after a night of rain, on red earth. */
  kampala: {
    dark: false, weather: null,
    skyHex: 0xf0d6a0, fogHex: 0xdccb9c, fogDensity: 0.0095,
    ambient: { color: 0xfff0d2, intensity: 0.5 },
    hemi: { sky: 0xffeec6, ground: 0x6d4a30, intensity: 0.8 },
    key: { color: 0xffd792, intensity: 2.7, position: [13, 14, 6] },
    rim: { color: 0xfff0c8, intensity: 1.7, position: RIM_AT },
    fill: { color: 0xa8d0b8, intensity: 0.5, position: FILL_AT },
    torch: null,
    reflection: { sky: 0xd8dcc0, horizon: 0xffe6b0, ground: 0x6b4a34, source: 0xffe6b0, power: 4 },
    environmentIntensity: 0.6, exposure: 1.02,
  },
  /** Mist lying in green hills. */
  kigali: {
    dark: false, weather: 'mist',
    skyHex: 0xd5e2dc, fogHex: 0xc4d8cc, fogDensity: 0.0145,
    ambient: { color: 0xeaf5ee, intensity: 0.6 },
    hemi: { sky: 0xe6f4ec, ground: 0x556b50, intensity: 0.95 },
    key: { color: 0xfff6e0, intensity: 1.75, position: [8, 20, 10] },
    rim: { color: 0xffffff, intensity: 1.4, position: RIM_AT },
    fill: { color: 0xb6d8cc, intensity: 0.5, position: FILL_AT },
    torch: null,
    reflection: { sky: 0xcfe0da, horizon: 0xf2f8f4, ground: 0x5b6d58, source: 0xffffff, power: 2 },
    environmentIntensity: 0.6, exposure: 0.98,
  },
  /** Hard noon sun on a tropical port. */
  dar_es_salaam: {
    dark: false, weather: null,
    skyHex: 0x6fc3e6, fogHex: 0xb4dde8, fogDensity: 0.0075,
    ambient: { color: 0xf2fbff, intensity: 0.52 },
    hemi: { sky: 0xc9efff, ground: 0x8f8a78, intensity: 0.85 },
    key: { color: 0xfff6e2, intensity: 3.0, position: [6, 25, 7] },
    rim: { color: 0xffffff, intensity: 1.3, position: RIM_AT },
    fill: { color: 0x9adcf2, intensity: 0.6, position: FILL_AT },
    torch: null,
    reflection: { sky: 0x5fb8e2, horizon: 0xdff4fa, ground: 0x8c8674, source: 0xffffff, power: 5 },
    environmentIntensity: 0.6, exposure: 0.98,
  },
  /** Dry season on a red dirt haul road. */
  lusaka: {
    dark: false, weather: 'dust',
    skyHex: 0xbfcfd6, fogHex: 0xd6b592, fogDensity: 0.0105,
    ambient: { color: 0xfff0dc, intensity: 0.52 },
    hemi: { sky: 0xe6eef2, ground: 0x8a4a2c, intensity: 0.85 },
    key: { color: 0xfff0d0, intensity: 2.7, position: [-11, 19, 6] },
    rim: { color: 0xffe9cc, intensity: 1.4, position: RIM_AT },
    fill: { color: 0xc9b8a4, intensity: 0.45, position: FILL_AT },
    torch: null,
    reflection: { sky: 0xb4c8d2, horizon: 0xecd2b0, ground: 0x8a4a2c, source: 0xffffff, power: 3 },
    environmentIntensity: 0.5, exposure: 0.98,
  },
  /** Sunset under jacarandas in flower. */
  harare: {
    dark: false, weather: 'petals',
    skyHex: 0xe0a8a8, fogHex: 0xd0a6ac, fogDensity: 0.0115,
    ambient: { color: 0xfbe6e6, intensity: 0.55 },
    hemi: { sky: 0xf0d0d8, ground: 0x5a4a48, intensity: 0.85 },
    key: { color: 0xffb98a, intensity: 2.3, position: [13, 11, 5] },
    rim: { color: 0xffc9dc, intensity: 2.0, position: RIM_AT },
    fill: { color: 0xb0a0dc, intensity: 0.5, position: FILL_AT },
    torch: null,
    reflection: { sky: 0xb58ec8, horizon: 0xffc09a, ground: 0x54404a, source: 0xffd0a0, power: 4 },
    environmentIntensity: 0.6, exposure: 1.04,
  },
  /** White glare on a salt pan. */
  gaborone: {
    dark: false, weather: 'dust',
    skyHex: 0xbcd8e6, fogHex: 0xe6e4d8, fogDensity: 0.0085,
    ambient: { color: 0xffffff, intensity: 0.48 },
    hemi: { sky: 0xe0f0f8, ground: 0xb8ad98, intensity: 0.8 },
    key: { color: 0xfffaf0, intensity: 2.7, position: [-5, 25, 9] },
    rim: { color: 0xffffff, intensity: 1.2, position: RIM_AT },
    fill: { color: 0xbfd9e6, intensity: 0.45, position: FILL_AT },
    torch: null,
    reflection: { sky: 0xa8cfe2, horizon: 0xffffff, ground: 0xcfc6b2, source: 0xffffff, power: 3 },
    environmentIntensity: 0.5, exposure: 0.88,
  },
  /** The sun going down at the end of a red canyon. */
  windhoek: {
    dark: false, weather: null,
    skyHex: 0xf0985a, fogHex: 0xd98a58, fogDensity: 0.0105,
    ambient: { color: 0xffe2cc, intensity: 0.62 },
    hemi: { sky: 0xffc08a, ground: 0x6c4436, intensity: 0.95 },
    key: { color: 0xff9d54, intensity: 2.7, position: [14, 9, 3] },
    rim: { color: 0xffc27e, intensity: 2.3, position: RIM_AT },
    fill: { color: 0x8a78b8, intensity: 0.7, position: FILL_AT },
    torch: null,
    reflection: { sky: 0xb06a6a, horizon: 0xffb066, ground: 0x5c3226, source: 0xffd08a, power: 5 },
    environmentIntensity: 0.5, exposure: 1.04,
  },
  /** Late, clear light on painted fronts and a warm sea. */
  maputo: {
    dark: false, weather: null,
    skyHex: 0x9cc8dc, fogHex: 0xf0d8ba, fogDensity: 0.008,
    ambient: { color: 0xfff2e6, intensity: 0.5 },
    hemi: { sky: 0xd6ecf4, ground: 0x9a7a5e, intensity: 0.85 },
    key: { color: 0xffdcaa, intensity: 2.8, position: [-13, 14, 7] },
    rim: { color: 0xfff0d8, intensity: 1.5, position: RIM_AT },
    fill: { color: 0x9fd0e0, intensity: 0.6, position: FILL_AT },
    torch: null,
    reflection: { sky: 0x86bfdc, horizon: 0xffe6c4, ground: 0x94785e, source: 0xfff0d0, power: 4 },
    environmentIntensity: 0.6, exposure: 1.0,
  },
  /** Dusk under refinery smoke, lit by what is burning. */
  luanda: {
    dark: true, weather: 'embers',
    skyHex: 0x5a3f34, fogHex: 0x4a372f, fogDensity: 0.0175,
    ambient: { color: 0xe0c2a4, intensity: 0.48 },
    hemi: { sky: 0xc99a70, ground: 0x2c2a26, intensity: 0.65 },
    key: { color: 0xffc592, intensity: 1.4, position: [9, 14, 14] },
    rim: { color: 0xff9a4a, intensity: 3.0, position: RIM_AT },
    fill: { color: 0x7dd3fc, intensity: 0, position: FILL_AT },
    torch: { ...TORCH, intensity: 110 },
    reflection: { sky: 0x4a3830, horizon: 0xe07a30, ground: 0x1e1c1a, source: 0xffa050, power: 6 },
    environmentIntensity: 0.6, exposure: 1.14,
  },
  /** A cold bright morning under the mountain. */
  cape_town: {
    dark: false, weather: null,
    skyHex: 0x86b4d8, fogHex: 0xb9cfe0, fogDensity: 0.0085,
    ambient: { color: 0xe8f1fb, intensity: 0.5 },
    hemi: { sky: 0xc4def4, ground: 0x6c6a6c, intensity: 0.85 },
    key: { color: 0xfff0dc, intensity: 2.6, position: [12, 17, 8] },
    rim: { color: 0xf0f8ff, intensity: 1.6, position: RIM_AT },
    fill: { color: 0x8ab8e4, intensity: 0.65, position: FILL_AT },
    torch: null,
    reflection: { sky: 0x6fa6d4, horizon: 0xe4f0f8, ground: 0x6a6a6e, source: 0xffffff, power: 4 },
    environmentIntensity: 0.6, exposure: 1.0,
  },
};

/** Endless runs have no city, and keep the older street and its act-based light. */
export function cityLookFor(cityId?: CityId | null): CityLook | null {
  return (cityId && CITY_LOOKS[cityId]) || null;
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

export interface LightRig {
  ambient: Pick<LightTarget, 'intensity' | 'color'>;
  hemi: Pick<LightTarget, 'intensity' | 'color'> & { groundColor: { setHex(hex: number): unknown } };
  sun: LightTarget;
  fill: LightTarget;
  rim: LightTarget;
  scene: { environmentIntensity: number };
  renderer: { toneMappingExposure: number };
}

function writeLight(target: LightTarget, spec: LightSpec): void {
  target.color.setHex(spec.color);
  target.intensity = spec.intensity;
  target.position.set(...spec.position);
}

/**
 * Writes a city's light onto the engine, or with `null` puts back what only a city changes.
 *
 * The lobby and the endless road set ambient, hemisphere, sun colour and rim themselves every time. The
 * rest - the fill, where the sun stands, the environment's weight, the exposure - is set once when the
 * engine is built and by nothing after it, so without the reset the last city fought would still be on
 * the hero in the lobby.
 */
export function applyCityLook(rig: LightRig, look: CityLook | null, daySun: LightSpec): void {
  writeLight(rig.fill, look ? look.fill : FILL_LIGHT);
  rig.fill.visible = !look?.torch;
  rig.sun.position.set(...(look ? look.key.position : daySun.position));
  rig.scene.environmentIntensity = look ? look.environmentIntensity : 1;
  rig.renderer.toneMappingExposure = look ? look.exposure : TONE.exposure;
  if (!look) return;
  rig.ambient.color.setHex(look.ambient.color);
  rig.ambient.intensity = look.ambient.intensity;
  rig.hemi.color.setHex(look.hemi.sky);
  rig.hemi.groundColor.setHex(look.hemi.ground);
  rig.hemi.intensity = look.hemi.intensity;
  writeLight(rig.sun, look.key);
  writeLight(rig.rim, look.rim);
}
