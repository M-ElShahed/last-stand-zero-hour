export interface GateCandidate {
  id: number;
  pairId?: number;
  x: number;
  z: number;
  width: number;
  triggered: boolean;
}

/**
 * Gates in a pair sit at x = -1.75 and +1.75 with width = 3.25. Using 0.56 * width (1.82u half-span)
 * eliminates the dead zone down the center of the road so walking at x = 0 still collects a gate,
 * while picking the closest gate in X and locking the sibling pairId prevents double collection.
 */
export const GATE_TRIGGER_Z_MARGIN = 0.85;
export const GATE_TRIGGER_WIDTH_FACTOR = 0.56;

export function pickTriggeredGate<T extends GateCandidate>(
  gates: readonly T[],
  playerX: number,
  playerZ: number
): T | null {
  let best: T | null = null;
  let bestDistX = Infinity;

  for (const gate of gates) {
    if (gate.triggered) continue;
    if (Math.abs(gate.z - playerZ) >= GATE_TRIGGER_Z_MARGIN) continue;
    const distX = Math.abs(playerX - gate.x);
    if (distX >= gate.width * GATE_TRIGGER_WIDTH_FACTOR) continue;
    if (distX < bestDistX) {
      best = gate;
      bestDistX = distX;
    }
  }

  return best;
}
