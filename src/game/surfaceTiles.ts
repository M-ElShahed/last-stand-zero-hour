/**
 * The generated tiles for the surfaces that were a single flat colour.
 *
 * The road, the facades, the barriers and the signs already have generated textures. What did not:
 * the sidewalk, the poles and the outpost props - and a flat albedo on a box is the whole of "it
 * still looks like coloured primitives". A tile costs no draw calls, and it is the difference
 * between a surface and a colour.
 *
 * These tiles carry detail only, not hue. three multiplies `map` by `material.color`, so a tile with
 * its own dark base would darken every surface it is applied to by that base as well - the sidewalk
 * would come out at roughly a third of its intended brightness. The tiles are therefore near-white,
 * and the material colour keeps doing the tinting (including the per-act tints).
 *
 * Everything is generated once and shared: `tileTexture()` caches by key, so every prop on the same
 * apron shares one texture object and one upload. That is also what the test asserts - the cache is
 * the mechanism, not an optimisation nobody checks.
 */

import * as THREE from 'three';

const CACHE = new Map<string, THREE.CanvasTexture>();

/** Grain sizes are in pixels of a 256 tile; the tile repeats across the surface, not stretches. */
export const TILE_SIZE = 256;

/**
 * The road already has a generated asphalt texture with tyre tracks and markings; there is no
 * asphalt kind here on purpose, so nobody applies this over it.
 */
export type TileKind = 'concrete' | 'metal';

export interface TileSpec {
  /** Near-white: this multiplies the material colour, so it must not carry a tint of its own. */
  base: string;
  /** Per-pixel grain: how far each channel may wander from the base, 0..1. */
  grain: number;
  /** Long scratches or seams, drawn as faint lines. */
  seams: number;
  /** Repeat count across the surface; a tile that repeats once reads as a decal, not a material. */
  repeat: [number, number];
}

const SPECS: Record<TileKind, TileSpec> = {
  // Sidewalk concrete: coarse grain, expansion joints every quarter.
  concrete: { base: '#f2f2f2', grain: 0.10, seams: 4, repeat: [2, 2] },
  // Painted steel: almost no grain, a couple of long streaks where the paint has worn.
  metal: { base: '#f7f7f7', grain: 0.04, seams: 2, repeat: [2, 2] },
};

/**
 * The one function that draws a tile. Deterministic: the same key always gives the same pixels, so a
 * capture taken twice shows the same surface.
 */
function drawTile(kind: TileKind): HTMLCanvasElement {
  const spec = SPECS[kind];
  const canvas = document.createElement('canvas');
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = spec.base;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

  // A deterministic generator with a fixed seed, not a random source: two runs must produce the same
  // surface, or a before/after capture is a comparison of two different materials.
  let seed = 0x9e3779b9;
  const next = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const pixels = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const delta = (next() - 0.5) * 2 * spec.grain * 255;
    data[i] = Math.max(0, Math.min(255, data[i] + delta));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + delta));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + delta));
  }
  ctx.putImageData(pixels, 0, 0);

  for (let seam = 0; seam < spec.seams; seam += 1) {
    const y = Math.round(((seam + 1) * TILE_SIZE) / (spec.seams + 1));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(0, y, TILE_SIZE, 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(0, y + 2, TILE_SIZE, 1);
  }

  return canvas;
}

/** The tile for a surface, created once and shared by every material that asks for it. */
export function tileTexture(kind: TileKind): THREE.CanvasTexture {
  const cached = CACHE.get(kind);
  if (cached) return cached;
  const texture = new THREE.CanvasTexture(drawTile(kind));
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(SPECS[kind].repeat[0], SPECS[kind].repeat[1]);
  texture.colorSpace = THREE.SRGBColorSpace;
  CACHE.set(kind, texture);
  return texture;
}

/** Test hooks: what has been asked for, and the numbers a test can assert without a canvas. */
export function tileCacheSize(): number {
  return CACHE.size;
}

export function tileRepeat(kind: TileKind): [number, number] {
  return SPECS[kind].repeat;
}

export function tileSpec(kind: TileKind): TileSpec {
  return SPECS[kind];
}
