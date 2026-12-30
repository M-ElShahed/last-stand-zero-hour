/**
 * The lobby's horizon: a sky that carries the frame and three skyline distances under it.
 *
 * This file is the whole visual budget of the lobby backdrop, in numbers a test can read. Two
 * things went wrong before it settled:
 *
 * 1. A single painted plane at one depth had a visible cut edge and no depth at all.
 * 2. A dome with a texture gradient washed the top of the frame to near-white: the lobby camera
 *    looks slightly down at the hero, so the sky only occupies the band from the horizon up to
 *    about 12 degrees of elevation, and that band landed on the pale end of the ramp. The frame
 *    read as buildings under a white wall.
 *
 * So the sky is a gradient in elevation, not in texture coordinates: the horizon glow is a thin
 * band, the turquoise sits in the 4 to 12 degree band the camera actually shows, and the deep blue
 * is above the frame. `skyColorAt` is the same curve the shader runs, so the test can check what
 * the top of the frame will actually be.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface SkyStop {
  /** Elevation in degrees above the horizon. */
  elevation: number;
  color: Rgb;
}

const rgb = (hex: number): Rgb => ({ r: (hex >> 16) & 0xff, g: (hex >> 8) & 0xff, b: hex & 0xff });

/**
 * Elevation ladder. The camera shows roughly 0 to 12.4 degrees of sky, so the turquoise has to live
 * inside that band: a horizon glow only in the first couple of degrees, real colour from four up.
 */
export const LOBBY_SKY_STOPS: readonly SkyStop[] = [
  { elevation: 0, color: rgb(0xcfe8f6) },
  { elevation: 1.5, color: rgb(0x9ed8f4) },
  { elevation: 5, color: rgb(0x5cc2ea) },
  { elevation: 9, color: rgb(0x2f9fd4) },
  { elevation: 16, color: rgb(0x16719f) },
  { elevation: 40, color: rgb(0x0d557f) },
];

/** Below the horizon the dome is hidden by the deck; this keeps the seam from flashing. */
export const LOBBY_SKY_GROUND: Rgb = rgb(0x94a3b8);

export const LOBBY_SKY = { radius: 40, stops: LOBBY_SKY_STOPS } as const;

const smoothstep = (a: number, b: number, v: number) => {
  if (a === b) return v < a ? 0 : 1;
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => ({
  r: a.r + (b.r - a.r) * t,
  g: a.g + (b.g - a.g) * t,
  b: a.b + (b.b - a.b) * t,
});

/** The sky colour at an elevation in degrees. Mirrors the dome shader exactly. */
export function skyColorAt(elevationDeg: number): Rgb {
  if (elevationDeg <= 0) {
    const t = smoothstep(-6, 0, elevationDeg);
    return mixRgb(LOBBY_SKY_GROUND, LOBBY_SKY_STOPS[0].color, t);
  }
  for (let i = 1; i < LOBBY_SKY_STOPS.length; i++) {
    const lo = LOBBY_SKY_STOPS[i - 1];
    const hi = LOBBY_SKY_STOPS[i];
    if (elevationDeg <= hi.elevation) {
      return mixRgb(lo.color, hi.color, smoothstep(lo.elevation, hi.elevation, elevationDeg));
    }
  }
  return LOBBY_SKY_STOPS[LOBBY_SKY_STOPS.length - 1].color;
}

export const skyHexAt = (elevationDeg: number): number => {
  const c = skyColorAt(elevationDeg);
  return (Math.round(c.r) << 16) | (Math.round(c.g) << 8) | Math.round(c.b);
};

export interface HorizonLayer {
  name: 'far' | 'mid' | 'near';
  /** Depth of the layer. Farther is more negative. */
  z: number;
  /** Fill colour: farther layers are lighter, the way atmosphere does it, but all of them stay a
   * mass with colour in it rather than a haze. */
  color: number;
  heights: readonly number[];
  widths: readonly number[];
  /** How far past the widest portrait frame the layer runs, so its ends are never on screen. */
  overshoot: number;
  /** Windows: a grid of small panes, never one bright band. A band reads as glare. */
  windowColor: number;
  windowRows: number;
  windowCols: number;
}

export const HORIZON_LAYERS: readonly HorizonLayer[] = [
  {
    name: 'far',
    z: -18,
    color: 0x6d8ba8,
    heights: [2.2, 3.4, 2.8, 4.1, 3.0, 3.8],
    widths: [1.6, 2.1, 1.4, 1.9],
    overshoot: 3,
    windowColor: 0x9ec2da,
    windowRows: 3,
    windowCols: 3,
  },
  {
    name: 'mid',
    z: -13,
    color: 0x47617a,
    heights: [1.8, 2.6, 2.2, 3.1, 2.4, 2.9],
    widths: [1.3, 1.7, 1.1, 1.5],
    overshoot: 2.4,
    windowColor: 0x7fa8c4,
    windowRows: 3,
    windowCols: 3,
  },
  {
    name: 'near',
    z: -9.5,
    color: 0x2c4155,
    heights: [1.3, 1.9, 1.6, 2.2, 1.4, 1.8],
    widths: [1.0, 1.3, 0.9, 1.2],
    overshoot: 1.8,
    windowColor: 0x5f88a6,
    windowRows: 2,
    windowCols: 2,
  },
];

export interface HorizonBlock {
  x: number;
  width: number;
  height: number;
}

/**
 * Lay the layer's blocks out from the left overshoot to the right one. Deterministic: no random, so
 * the same skyline every load and a test can read the exact extent.
 */
export function horizonBlocks(layer: HorizonLayer, halfSpan: number): HorizonBlock[] {
  const blocks: HorizonBlock[] = [];
  const left = -(halfSpan + layer.overshoot);
  const right = halfSpan + layer.overshoot;
  let x = left;
  let i = 0;
  while (x < right) {
    const width = layer.widths[i % layer.widths.length];
    const height = layer.heights[i % layer.heights.length];
    blocks.push({ x: x + width / 2, width, height });
    x += width * 0.92;
    i++;
  }
  return blocks;
}

export interface WindowPane {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The panes on one block: a grid, inset from the edges so the building keeps its outline. */
export function blockWindows(layer: HorizonLayer, block: HorizonBlock): WindowPane[] {
  const panes: WindowPane[] = [];
  const inset = Math.min(0.16, block.width * 0.18);
  const usableW = Math.max(0, block.width - inset * 2);
  const usableH = Math.max(0, block.height - inset * 2);
  if (usableW <= 0.05 || usableH <= 0.05) return panes;
  const paneW = usableW / (layer.windowCols * 1.6);
  const paneH = usableH / (layer.windowRows * 2.6);
  for (let r = 0; r < layer.windowRows; r++) {
    for (let c = 0; c < layer.windowCols; c++) {
      const cx = block.x - usableW / 2 + (usableW * (c + 0.5)) / layer.windowCols;
      const cy = block.height - inset - usableH + (usableH * (r + 0.5)) / layer.windowRows;
      panes.push({ x: cx, y: cy, width: paneW, height: paneH });
    }
  }
  return panes;
}

/** The half-width the layers must clear at their own depth, given the widest portrait frame. */
export const WIDEST_PORTRAIT_HALF_WIDTH = 3.6;

/**
 * Clouds, on the dome, at elevations the lobby frame actually shows.
 *
 * The withheld render's fair complaint was that the dome had no cloud on screen while the painted
 * panel had two. The visible sky band is 0 to about 12.4 degrees, so a cloud has to sit inside it:
 * a cloud at 20 degrees is a cloud nobody sees. `cloudPosition` puts each one on the dome and the
 * test projects it into the frame at 360 and 390 before this ships again.
 */
export interface CloudDef {
  /** Degrees from straight ahead, positive toward +x. */
  azimuth: number;
  /** Degrees above the horizon. */
  elevation: number;
  /** World radius of the cloud disc. */
  size: number;
  opacity: number;
}

export const CLOUD_RADIUS = 30;

export const LOBBY_CLOUDS: readonly CloudDef[] = [
  { azimuth: -5, elevation: 8, size: 4.2, opacity: 0.62 },
  { azimuth: 5.5, elevation: 6, size: 3.4, opacity: 0.5 },
  { azimuth: 0.5, elevation: 10.5, size: 2.6, opacity: 0.38 },
];

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Where a cloud sits on the dome. */
export function cloudPosition(cloud: CloudDef, radius: number = CLOUD_RADIUS): Point3 {
  const az = (cloud.azimuth * Math.PI) / 180;
  const el = (cloud.elevation * Math.PI) / 180;
  return {
    x: radius * Math.cos(el) * Math.sin(az),
    y: radius * Math.sin(el),
    z: -radius * Math.cos(el) * Math.cos(az),
  };
}

/**
 * Rooftop detail for a block: a setback or a mast on top of some of them. A skyline of plain
 * rectangles with a stripe is what made the near layer read as a row of boxes.
 */
export interface RooftopDetail {
  kind: 'setback' | 'mast';
  width: number;
  height: number;
  x: number;
}

export function blockRooftop(layer: HorizonLayer, block: HorizonBlock, index: number): RooftopDetail | null {
  if (index % 3 === 0) {
    return { kind: 'setback', width: block.width * 0.52, height: block.height * 0.22, x: block.x };
  }
  if (index % 3 === 1) {
    return { kind: 'mast', width: 0.05, height: block.height * 0.3, x: block.x + block.width * 0.2 };
  }
  return null;
}
