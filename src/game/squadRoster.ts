/**
 * Squad roster rules for Last Stand.
 *
 * The squad used to grow and shrink through a gate and through damage, which meant its size was a
 * run-long accident rather than a choice. Now the player picks up to five heroes in the lobby and
 * those are the squad for the whole run: this module holds the pure rules - formation, who a breach
 * hits, who comes back when a wave clears - so they can be tested without a renderer.
 */

/** Five slots, four heroes exist today; slot five stays locked until a fifth model lands. */
export const MAX_SQUAD_SLOTS = 5;

export interface SlotOffset {
  x: number;
  z: number;
}

/** Formation across the lane, relative to the player. Two rows so five heroes never stack. */
const FORMATION_X = [-1.5, -0.75, 0, 0.75, 1.5];
const FORMATION_Z = [1.2, 1.9];

export function formationOffsets(count: number): SlotOffset[] {
  const n = Math.max(0, Math.min(MAX_SQUAD_SLOTS, Math.floor(count)));
  // Centre the group: with an odd count the middle slot sits behind the player, with an even count
  // the pair straddles him, so the squad never leans to one side of the lane.
  const start = Math.floor((FORMATION_X.length - n) / 2);
  const offsets: SlotOffset[] = [];
  for (let i = 0; i < n; i++) {
    offsets.push({ x: FORMATION_X[start + i], z: FORMATION_Z[i % FORMATION_Z.length] });
  }
  return offsets;
}

/** Rigs beyond the player himself. One hero means no extra rigs. */
export function extraRigCount(count: number): number {
  return Math.max(0, Math.min(MAX_SQUAD_SLOTS, Math.floor(count)) - 1);
}

export interface PositionedMate {
  x: number;
  z: number;
  downed: boolean;
}

/**
 * Who a breach hits: the nearest standing squadmate inside range, or null for the player. The
 * player is never in this list, so null is the fallback the engine turns into player damage.
 */
export function squadDamageTarget<T extends PositionedMate>(
  breach: { x: number; z: number },
  mates: T[],
  range = 1.2
): T | null {
  let best: T | null = null;
  let bestD2 = range * range;
  for (const mate of mates) {
    if (mate.downed) continue;
    const dx = mate.x - breach.x;
    const dz = mate.z - breach.z;
    const d2 = dx * dx + dz * dz;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = mate;
    }
  }
  return best;
}

export interface RevivableMate {
  hp: number;
  maxHp: number;
  downed: boolean;
}

/** Exactly one downed hero comes back on a wave clear, at half health. */
export function reviveOnWaveClear<T extends RevivableMate>(mates: T[]): T | null {
  const downed = mates.find((mate) => mate.downed);
  if (!downed) return null;
  downed.downed = false;
  downed.hp = Math.max(1, Math.round(downed.maxHp * 0.5));
  return downed;
}

/** The squad the run actually spawns: chosen slots, limited to unlocked heroes, never empty. */
export function resolveSquad(chosen: string[], unlocked: string[], fallback: string): string[] {
  const seen = new Set<string>();
  const squad: string[] = [];
  for (const hero of chosen) {
    if (!unlocked.includes(hero) || seen.has(hero)) continue;
    seen.add(hero);
    squad.push(hero);
    if (squad.length === MAX_SQUAD_SLOTS) break;
  }
  if (squad.length === 0) squad.push(unlocked.includes(fallback) ? fallback : unlocked[0] || fallback);
  return squad;
}

/** Total HP the squad brings, for the lobby readout. */
export function squadHealthTotal(playerMaxHp: number, squadSize: number): number {
  return Math.round(playerMaxHp + Math.max(0, squadSize - 1) * playerMaxHp * 0.6);
}
