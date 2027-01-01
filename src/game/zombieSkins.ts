/** The clothes and skin of each kind of infected, repainted from the texture its body ships with. */
import * as THREE from 'three';
import type { ZombieArchetype } from './characterMesh';
import { repaintedMap, type Paint } from './repaint';

type Rgb = [number, number, number];

const light = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b;

/** The officer's body: near-black cloth, with the vest and cap in the upper right of the sheet. */
const uniform =
  (vest: Rgb, trousers: Rgb, skin: Rgb = [1, 1, 1]): Paint =>
  (r, g, b, u, v, out) => {
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    const l = light(r, g, b);
    if (l < 95 && spread < 26) {
      const cloth = v < 0.5 && u > 0.42 ? vest : trousers;
      const k = 0.42 + l / 62;
      for (let i = 0; i < 3; i++) out[i] = cloth[i] * k;
    } else for (let i = 0; i < 3; i++) out[i] *= skin[i];
  };

const tinted =
  (mul: Rgb, add = 0): Paint =>
  (r, g, b, _u, _v, out) => {
    // Pulled towards grey first, so the tint reads as the colour of dead skin and not as a filter.
    const l = light(r, g, b);
    out[0] = (r * 0.65 + l * 0.35) * mul[0] + add;
    out[1] = (g * 0.65 + l * 0.35) * mul[1] + add;
    out[2] = (b * 0.65 + l * 0.35) * mul[2] + add;
  };

/** The walkers' files are painted already. */
const SKINS: Partial<Record<ZombieArchetype, Paint>> = {
  runner: tinted([1.08, 1.02, 0.98], 6),
  shielder: uniform([38, 50, 70], [36, 42, 54]),
  spitter: tinted([0.84, 0.94, 0.62], 4),
  bloater: uniform([118, 116, 84], [70, 66, 52], [0.88, 0.98, 0.72]),
  charger: tinted([1.12, 0.9, 0.84]),
  brute: uniform([68, 72, 54], [58, 60, 48], [0.86, 0.92, 0.84]),
  boss: tinted([0.98, 0.9, 0.84]),
};

export function zombieSkin(type: ZombieArchetype, base: THREE.Texture): THREE.Texture {
  const paint = SKINS[type];
  return paint ? repaintedMap(base, new Map(), paint) : base;
}
