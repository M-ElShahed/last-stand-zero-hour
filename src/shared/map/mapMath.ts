/** The map's maths, kept out of the component so it can be tested without a browser. */
import type { CityCheckpointDef } from './types';

type Point = Pick<CityCheckpointDef, 'x' | 'y'>;

/** A road through the cities that bends at each one instead of turning a corner. */
export function routePath(points: readonly Point[]): string {
  if (points.length < 2) return '';
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))];
  // A sixth would be a full Catmull-Rom curve; a tenth keeps the road from looping between close cities.
  const handle = (i: number, sign: number) =>
    `${at(i).x + (sign * (at(i + 1).x - at(i - 1).x)) / 10},${at(i).y + (sign * (at(i + 1).y - at(i - 1).y)) / 10}`;
  return points
    .map((p, i) => (i === 0 ? `M${p.x},${p.y}` : `C${handle(i - 1, 1)} ${handle(i, -1)} ${p.x},${p.y}`))
    .join(' ');
}

export const nodeRadius = (city: Pick<CityCheckpointDef, 'isBoss'>) => (city.isBoss ? 17 : 14);
export const LABEL_FONT = 12;

/** Where a name is centred: beside, above or below its own checkpoint. */
export function labelPoint(
  city: Pick<CityCheckpointDef, 'x' | 'y' | 'side' | 'isBoss'>,
  width: number
): Point {
  const gap = nodeRadius(city) + 5;
  if (city.side === 'left') return { x: city.x - gap - width / 2, y: city.y };
  if (city.side === 'right') return { x: city.x + gap + width / 2, y: city.y };
  return { x: city.x, y: city.y + (city.side === 'above' ? -1 : 1) * (gap + LABEL_FONT / 2) };
}

/** A name's width in map units, a little generous so that two names never touch. */
export function labelWidth(text: string, isAr: boolean): number {
  return text.length * LABEL_FONT * (isAr ? 0.5 : 0.56);
}

/**
 * The name drawn on the map. It is the city alone, because the checkpoint title is too wide to fit
 * beside a neighbour; the card underneath carries the full title.
 */
export function labelFor(
  city: Pick<CityCheckpointDef, 'shortEn' | 'shortAr'>,
  isAr: boolean
): string {
  return isAr ? city.shortAr : city.shortEn;
}

/**
 * The neighbour an arrow steps to. Both arrows and a node tap go through the same selection, so
 * the map cannot step to a city the launch guard would refuse for a different reason.
 */
export function neighbourOf<T extends { id: string }>(
  ordered: readonly T[],
  selectedId: string | null | undefined,
  delta: number
): T | null {
  const index = ordered.findIndex((city) => city.id === selectedId);
  if (index < 0) return null;
  return ordered[index + delta] ?? null;
}

/** The tap target's diameter on screen, in CSS pixels. 44 is the smallest comfortable touch. */
export const TAP_TARGET_PX = 44;

/**
 * The invisible tap circle's radius in map units, from the size the SVG is actually rendered at.
 *
 * preserveAspectRatio="meet" fits whichever side runs out first, so the scale is the smaller of the
 * two ratios. Taking the width alone over-sized the circle on a tall, narrow panel: the target read
 * 44px on a wide phone and about 37px once the panel was taller than it was wide, because the
 * height was the limiting side and the width-based scale thought the map was bigger than it was.
 */
export function tapRadiusFor(
  renderedWidth: number,
  renderedHeight: number,
  viewBoxWidth: number,
  viewBoxHeight: number,
  targetPx: number = TAP_TARGET_PX
): number {
  const measurable =
    renderedWidth > 0 && renderedHeight > 0 && viewBoxWidth > 0 && viewBoxHeight > 0;
  // Before the first measurement one map unit is one pixel, which keeps the circle finite.
  if (!measurable) return targetPx / 2;
  const scale = Math.min(renderedWidth / viewBoxWidth, renderedHeight / viewBoxHeight);
  return targetPx / 2 / scale;
}

/**
 * The target size a given scale produces, in CSS pixels. The test uses it to state the rule in the
 * units a player feels rather than in map units.
 */
export function tapTargetPx(radius: number, scale: number): number {
  return radius * 2 * scale;
}
