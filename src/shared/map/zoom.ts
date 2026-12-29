/**
 * The map's zoom maths, kept out of the component so it can be tested without a browser.
 *
 * A zoom level has to magnify: a slice that keeps the region's full width and only moves the
 * vertical window pans the map without bringing anything closer, which is exactly what the first
 * version did while the viewBox looked correct.
 */
import type { CityCheckpointDef } from './types';

export type ZoomLevel = 'all' | 'north' | 'center' | 'south';
export type ZoomSlice = Exclude<ZoomLevel, 'all'>;

export interface ZoomBand {
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

/** Fraction of the region's width a zoom level shows. */
export const ZOOM_WIDTH_FRACTION = 0.62;
/** Fraction of the region's height a zoom level shows. */
export const ZOOM_HEIGHT_FRACTION = 0.34;
/** Padding around the band, in map units, that still counts as "in view" for a label. */
const BAND_PAD = 4;

export function parseViewBox(viewBox: string): { x: number; y: number; w: number; h: number } | null {
  const [x, y, w, h] = viewBox.split(/\s+/).map(Number);
  if (![x, y, w, h].every((n) => Number.isFinite(n)) || w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

/**
 * The band a zoom level shows, centred on the cities inside it rather than on the region: a window
 * centred on the whole continent cuts off one side and leaves those cities no room to be named.
 */
export function zoomBand(
  regionViewBox: string,
  part: ZoomSlice,
  cities: Pick<CityCheckpointDef, 'x' | 'y'>[]
): ZoomBand | null {
  const region = parseViewBox(regionViewBox);
  if (!region) return null;
  const height = region.h * ZOOM_HEIGHT_FRACTION;
  const top = part === 'north' ? region.y : part === 'center' ? region.y + region.h * 0.33 : region.y + region.h * 0.66;
  const width = region.w * ZOOM_WIDTH_FRACTION;
  const inside = cities.filter((city) => city.y >= top - BAND_PAD && city.y <= top + height + BAND_PAD);
  const meanX = inside.length
    ? inside.reduce((sum, city) => sum + city.x, 0) / inside.length
    : region.x + region.w / 2;
  const left = Math.min(Math.max(meanX - width / 2, region.x), region.x + region.w - width);
  return {
    top: top - BAND_PAD,
    bottom: top + height + BAND_PAD,
    left,
    width,
    height,
  };
}

/** The viewBox the SVG should use. Every zoom level is narrower and shorter than the region. */
export function viewBoxFor(
  regionViewBox: string,
  part: ZoomLevel,
  cities: Pick<CityCheckpointDef, 'x' | 'y'>[]
): string {
  if (part === 'all') return regionViewBox;
  const band = zoomBand(regionViewBox, part, cities);
  if (!band) return regionViewBox;
  return `${band.left} ${band.top + BAND_PAD} ${band.width} ${band.height}`;
}

/**
 * The name drawn on the map. It is the city alone, because the checkpoint title is too wide to fit
 * beside a neighbour at a magnified zoom; the card underneath carries the full title.
 */
export function labelFor(
  city: Pick<CityCheckpointDef, 'nameEn' | 'nameAr' | 'shortEn' | 'shortAr'>,
  isAr: boolean
): string {
  return isAr ? city.shortAr ?? city.nameAr : city.shortEn ?? city.nameEn;
}

/**
 * The neighbour an arrow steps to. Both arrows and a node tap go through the same selection, so
 * the map cannot step to a city the launch guard would refuse for a different reason.
 */
export function neighbourOf<T extends { id: string }>(
  ordered: T[],
  selectedId: string | null | undefined,
  delta: number
): T | null {
  const index = ordered.findIndex((city) => city.id === selectedId);
  if (index < 0) return null;
  return ordered[index + delta] ?? null;
}
