/**
 * The lobby's horizon, in three distances.
 *
 * The painted panel this replaces was one plane with a sky, clouds and a skyline baked into a
 * texture. Its problem was not that it was painted: it was that everything sat at a single distance,
 * and its edges were visible as a cut where the plane ended. This builds the same idea as geometry:
 * a sky dome that has no edges at any angle, and three separate skyline layers at three depths, each
 * lighter the farther it is, so the eye reads distance instead of a wall.
 *
 * The numbers are here rather than inline so a test can check the two things that decide whether a
 * horizon reads as a place: the layers are at three distinct depths with the far one lightest, and
 * every layer is wide enough that its ends are outside the portrait frame instead of being a cut
 * edge on screen.
 */

export interface HorizonLayer {
  name: 'far' | 'mid' | 'near';
  /** Depth of the layer. Farther is more negative. */
  z: number;
  /** Fill colour: farther layers are lighter, the way atmosphere does it. */
  color: number;
  /** Skyline block heights, in world units, cycled across the layer. */
  heights: readonly number[];
  /** Block widths, cycled independently of the heights so the skyline never repeats on a beat. */
  widths: readonly number[];
  /** How far past the widest portrait frame the layer runs, so its ends are never on screen. */
  overshoot: number;
  /** Lit window bands on the blocks. */
  windowColor: number;
}

/** The sky dome. Big enough that its surface is outside the frame at every lobby depth. */
export const LOBBY_SKY = {
  radius: 40,
  /** Zenith to horizon to ground. The horizon is the lightest stop, which is what reads as depth. */
  stops: [
    [0.0, '#0284c7'],
    [0.45, '#0ea5e9'],
    [0.66, '#7dd3fc'],
    [0.84, '#e0f2fe'],
    [1.0, '#cbd5e1'],
  ] as ReadonlyArray<readonly [number, string]>,
} as const;

export const HORIZON_LAYERS: readonly HorizonLayer[] = [
  {
    name: 'far',
    z: -18,
    color: 0x93a9c0,
    heights: [2.2, 3.4, 2.8, 4.1, 3.0, 3.8],
    widths: [1.6, 2.1, 1.4, 1.9],
    overshoot: 3,
    windowColor: 0xdfeaf5,
  },
  {
    name: 'mid',
    z: -13,
    color: 0x6d8299,
    heights: [1.8, 2.6, 2.2, 3.1, 2.4, 2.9],
    widths: [1.3, 1.7, 1.1, 1.5],
    overshoot: 2.4,
    windowColor: 0xbcd3e6,
  },
  {
    name: 'near',
    z: -9.5,
    color: 0x4f6478,
    heights: [1.3, 1.9, 1.6, 2.2, 1.4, 1.8],
    widths: [1.0, 1.3, 0.9, 1.2],
    overshoot: 1.8,
    windowColor: 0x9fb8cd,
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

/** The half-width the layers must clear at their own depth, given the widest portrait frame. */
export const WIDEST_PORTRAIT_HALF_WIDTH = 3.6;
