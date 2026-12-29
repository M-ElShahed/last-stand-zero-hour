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

/** Rough box for an SVG label at the map's label size; used only to avoid collisions. */
export const LABEL_CHAR_W = 5.5;
/** Arabic glyphs run wider than Latin ones at the same size; a shared width under-measures them. */
export const LABEL_CHAR_W_AR = 4.8;
export const LABEL_H = 12;

export interface LabelSlot {
  dx: number;
  dy: number;
  anchor: 'start' | 'end';
  /** The box the label occupies in map units, so a test can check what it covers. */
  box: { x: number; y: number; w: number; h: number };
}

/**
 * Choose which city names can be drawn without landing on each other or on a checkpoint.
 *
 * Two names on one continent, or a name across a neighbouring node, is what the map looked like
 * before: every city in the region was labelled because the region was focused, and the names
 * piled up. This places the selected city and the bosses first, tries four slots around each node,
 * and simply does not draw a name that fits nowhere. Numbers always stay, so nothing is lost.
 */
export function placeCityLabels(
  cities: CityCheckpointDef[],
  radius: (city: CityCheckpointDef) => number,
  selectedId: string | null | undefined,
  labelOf: (city: CityCheckpointDef) => string,
  placeOnly?: Set<string>,
  centerX?: number,
  boundsX?: { left: number; right: number },
  boundsY?: { top: number; bottom: number },
  charWidth: number = LABEL_CHAR_W,
  rtl: boolean = false,
  lineHeight: number = LABEL_H
): Map<string, LabelSlot> {
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  const nodes = cities.map((city) => {
    const r = radius(city);
    return { id: city.id, x: city.x - r, y: city.y - r, w: r * 2, h: r * 2 };
  });
  const overlaps = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number }
  ) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);

  const order = [...cities].sort((a, b) => {
    if (a.id === selectedId) return -1;
    if (b.id === selectedId) return 1;
    if (Boolean(a.isBoss) !== Boolean(b.isBoss)) return a.isBoss ? -1 : 1;
    return a.order - b.order;
  });

  const placed = new Map<string, LabelSlot>();
  for (const city of order) {
    // Every checkpoint on screen is an obstacle, including the ones outside the band: a label
    // that lands on a neighbouring checkpoint is the same defect as a label on a label.
    if (placeOnly && !placeOnly.has(city.id) && city.id !== selectedId) continue;
    const r = radius(city);
    // Painted labels carry a 3px stroke halo, so the box the eye sees is wider than the glyphs.
    const w = labelOf(city).length * charWidth + 6;
    // A label sits beside its own checkpoint, never on it. In an RTL run `text-anchor: start`
    // grows leftwards, so a name anchored on the right of the dot would run back across it: the
    // anchor flips with the direction, and the box is measured from the same rule the render uses.
    const span = (x: number, anchor: 'start' | 'end') => {
      const growsRight = rtl ? anchor === 'end' : anchor === 'start';
      return growsRight ? { x, w } : { x: x - w, w };
    };
    const slots: (LabelSlot & { box: { x: number; y: number; w: number; h: number } })[] = [
      {
        dx: r + 3,
        dy: -r - 4,
        anchor: rtl ? 'end' : 'start',
        box: { ...span(city.x + r + 3, rtl ? 'end' : 'start'), y: city.y - r - 4 - lineHeight - 3, h: lineHeight + 6 },
      },
      {
        dx: -r - 3,
        dy: -r - 4,
        anchor: rtl ? 'start' : 'end',
        box: { ...span(city.x - r - 3, rtl ? 'start' : 'end'), y: city.y - r - 4 - lineHeight - 3, h: lineHeight + 6 },
      },
      {
        dx: r + 3,
        dy: r + 12,
        anchor: rtl ? 'end' : 'start',
        box: { ...span(city.x + r + 3, rtl ? 'end' : 'start'), y: city.y + r + 3, h: lineHeight + 6 },
      },
      {
        dx: -r - 3,
        dy: r + 12,
        anchor: rtl ? 'start' : 'end',
        box: { ...span(city.x - r - 3, rtl ? 'start' : 'end'), y: city.y + r + 3, h: lineHeight + 6 },
      },
    ];
    // A name near the right edge runs off the map, so the slots that point inward come first.
    if (centerX !== undefined) {
      const wantsLeft = city.x > centerX;
      const inward = slots.filter((s) => (wantsLeft ? s.anchor === 'end' : s.anchor === 'start'));
      const outward = slots.filter((s) => (wantsLeft ? s.anchor === 'start' : s.anchor === 'end'));
      slots.length = 0;
      slots.push(...inward, ...outward);
    }
    // The checkpoint the player picked is always named, but it still looks for a slot that covers
    // no neighbour's dot: a name on top of the next checkpoint reads as that checkpoint's name.
    const isSelected = city.id === selectedId;
    const fits = (slot: (typeof slots)[number]) => {
      if (boundsX && (slot.box.x < boundsX.left || slot.box.x + slot.box.w > boundsX.right)) return false;
      if (boundsY && (slot.box.y < boundsY.top || slot.box.y + slot.box.h > boundsY.bottom)) return false;
      if (boxes.some((b) => overlaps(slot.box, b))) return false;
      if (nodes.some((n) => n.id !== city.id && overlaps(slot.box, n))) return false;
      // A name has to read as belonging to the checkpoint it sits next to. If its centre ends up
      // nearer another checkpoint's centre than its own, it reads as that one's name.
      const cx = slot.box.x + slot.box.w / 2;
      const cy = slot.box.y + slot.box.h / 2;
      const dist = (n: { x: number; y: number; w: number; h: number }) =>
        Math.hypot(cx - (n.x + n.w / 2), cy - (n.y + n.h / 2));
      const own = nodes.find((n) => n.id === city.id);
      if (own && nodes.some((n) => n.id !== city.id && dist(n) < dist(own))) return false;
      return true;
    };
    const chosen = slots.find(fits) ?? (isSelected ? slots.find((slot) => {
      if (boundsX && (slot.box.x < boundsX.left || slot.box.x + slot.box.w > boundsX.right)) return false;
      if (boundsY && (slot.box.y < boundsY.top || slot.box.y + slot.box.h > boundsY.bottom)) return false;
      return !boxes.some((b) => overlaps(slot.box, b));
    }) : undefined);
    if (chosen) {
      boxes.push(chosen.box);
      placed.set(city.id, { dx: chosen.dx, dy: chosen.dy, anchor: chosen.anchor, box: chosen.box });
    }
  }
  return placed;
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
