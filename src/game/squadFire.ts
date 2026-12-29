/**
 * Where a squadmate's bullets go.
 *
 * The hero and every squadmate fired along the same aim angle, so a full squad put four or five
 * bullets on the same line and the shots read as one thick bullet rather than as a squad. The
 * bullets also arrived together, which made the squad's damage a multiplier on the hero's aim
 * instead of covering the lane.
 *
 * A squad bullet is offset from the hero's aim by a small angle, spread symmetrically, so the squad
 * covers the lane around where the player is aiming without any of them shooting where the player
 * is not.
 */

/** Total spread a full squad covers, in radians, at four squadmates. */
export const SQUAD_SPREAD_RAD = 0.14;
/** The hero's own bullet is never offset. */
export const SQUAD_MAX_OFFSET_RAD = 0.12;

/**
 * The angle offset for squadmate `index` of `count`, symmetric around the hero's aim.
 *
 * One squadmate fires slightly left, two fire either side, four cover the lane evenly. The offset
 * never exceeds SQUAD_MAX_OFFSET_RAD however large the squad gets, so a wide squad still shoots
 * roughly where the player points.
 */
export function squadAimOffset(index: number, count: number, spreadRad: number = SQUAD_SPREAD_RAD): number {
  const total = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (total <= 0) return 0;
  // A slot we cannot read aims straight: a squadmate with a broken index must not pull the shot
  // somewhere the player is not pointing.
  if (!Number.isFinite(index) || index < 0) return 0;
  const slot = Math.floor(index);
  const spread = Number.isFinite(spreadRad) && spreadRad > 0 ? spreadRad : SQUAD_SPREAD_RAD;
  // Positions from -0.5 to +0.5 across the squad, so the middle of the squad is the hero's line.
  const position = (slot + 0.5) / total - 0.5;
  const offset = position * 2 * spread;
  return Math.max(-SQUAD_MAX_OFFSET_RAD, Math.min(SQUAD_MAX_OFFSET_RAD, offset));
}

/** The offsets for a whole squad, in slot order, which is what the engine asks for each frame. */
export function squadAimOffsets(count: number, spreadRad: number = SQUAD_SPREAD_RAD): number[] {
  const total = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return Array.from({ length: total }, (_, i) => squadAimOffset(i, total, spreadRad));
}
