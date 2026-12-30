/**
 * What each hero's ultimate looks like, and how much of it the frame can afford.
 *
 * The ultimates already did their jobs - an airstrike, bullet time, a shield, a drone and a heal, a
 * thermobaric wave - but five of them announced themselves with the same floating text and nothing
 * else, so from the player's seat the five buttons felt like one. This is the visual half as data:
 * an element, a colour, a ring and a burst per hero, clamped by the graphics tier and by the
 * particle budget the frame actually has left.
 */
import type { HeroId } from './data';
/**
 * The particle kinds the VFX pool can draw. Mirrors `ParticleKind` in `shared/three/vfx`, which
 * cannot be imported here without dragging three into the test graph; a test reads that file and
 * checks the two lists agree.
 */
export type ParticleKindName = 'spark' | 'blood' | 'acid' | 'armor' | 'muzzle';
type ParticleKind = ParticleKindName;

export type UltimateElement = 'explosive' | 'time' | 'kinetic' | 'bio' | 'thermal';
export type GraphicsTier = 'low' | 'medium' | 'high';

export interface UltimateVfxSpec {
  heroId: HeroId;
  element: UltimateElement;
  /** Burst colour, as a hex number for Three.js. */
  color: number;
  /** The label's colour, as the string the HUD takes. */
  labelColor: string;
  particleKind: ParticleKind;
  /** What a full-strength cast wants, before the tier and the budget cut it down. */
  burstParticles: number;
  /** How many bursts the cast spreads around the player. */
  bursts: number;
  ringRadius: number;
  ringColor: number;
  shake: number;
}

export const ULTIMATE_VFX: Record<HeroId, UltimateVfxSpec> = {
  marcus: {
    heroId: 'marcus',
    element: 'explosive',
    color: 0xf59e0b,
    labelColor: '#f59e0b',
    particleKind: 'spark',
    burstParticles: 16,
    bursts: 3,
    ringRadius: 4.6,
    ringColor: 0xfbbf24,
    shake: 0.32,
  },
  elena: {
    heroId: 'elena',
    element: 'time',
    color: 0x38bdf8,
    labelColor: '#38bdf8',
    particleKind: 'muzzle',
    burstParticles: 12,
    bursts: 2,
    ringRadius: 5.4,
    ringColor: 0x7dd3fc,
    shake: 0.16,
  },
  tarek: {
    heroId: 'tarek',
    element: 'kinetic',
    color: 0xef4444,
    labelColor: '#ef4444',
    particleKind: 'armor',
    burstParticles: 14,
    bursts: 2,
    ringRadius: 3.6,
    ringColor: 0xfca5a5,
    shake: 0.24,
  },
  sara: {
    heroId: 'sara',
    element: 'bio',
    color: 0x10b981,
    labelColor: '#10b981',
    particleKind: 'acid',
    burstParticles: 10,
    bursts: 2,
    ringRadius: 3.2,
    ringColor: 0x6ee7b7,
    shake: 0.1,
  },
  nour: {
    heroId: 'nour',
    element: 'thermal',
    color: 0xf97316,
    labelColor: '#f97316',
    particleKind: 'spark',
    burstParticles: 18,
    bursts: 3,
    ringRadius: 5.0,
    ringColor: 0xfdba74,
    shake: 0.28,
  },
};

/** How much of the ask a tier is willing to pay for. */
const TIER_SCALE: Record<GraphicsTier, number> = { low: 0.55, medium: 0.8, high: 1 };

export interface UltimateBurst {
  kind: ParticleKind;
  count: number;
}

export interface UltimateBurstPlan {
  bursts: UltimateBurst[];
  particles: number;
  ringRadius: number;
  ringColor: number;
  shake: number;
  color: number;
  element: UltimateElement;
  /** True when the budget cut the cast down; the ring still plays, the confetti does not. */
  trimmed: boolean;
}

/**
 * The cast, clamped to the room the frame has. Never asks for more particles than there is room
 * for, and never returns a burst of zero particles - a burst that spawns nothing is a lie in the
 * plan, so it is dropped and `trimmed` says so.
 */
export function ultimateBurstPlan(
  heroId: HeroId,
  room: number,
  tier: GraphicsTier = 'high'
): UltimateBurstPlan {
  const spec = ULTIMATE_VFX[heroId] ?? ULTIMATE_VFX.marcus;
  const scale = TIER_SCALE[tier] ?? 1;
  const safeRoom = Math.max(0, Math.floor(Number.isFinite(room) ? room : 0));
  const want = Math.max(0, Math.round(spec.burstParticles * scale));
  const perBurst = Math.floor(safeRoom / Math.max(1, spec.bursts));
  const count = Math.min(want, perBurst);
  const bursts: UltimateBurst[] =
    count >= 1
      ? Array.from({ length: spec.bursts }, () => ({ kind: spec.particleKind, count }))
      : [];
  return {
    bursts,
    particles: count * bursts.length,
    ringRadius: spec.ringRadius,
    ringColor: spec.ringColor,
    shake: spec.shake,
    color: spec.color,
    element: spec.element,
    trimmed: count < want,
  };
}
