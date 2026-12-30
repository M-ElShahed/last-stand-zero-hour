/**
 * What each hero's ultimate looks like, and how much of it the frame can afford.
 *
 * The ultimates already did their jobs - an airstrike, bullet time, a shield, a drone and a heal, a
 * thermobaric wave - but five of them announced themselves with the same floating text and nothing
 * else, so from the player's seat the five buttons felt like one. This is the visual half as data:
 * a colour, a ring and a burst per hero, clamped by the graphics tier and by the particle room the
 * frame actually has left.
 */
import type { HeroId } from './data';
/**
 * The particle kinds the VFX pool can draw. Mirrors `ParticleKind` in `shared/three/vfx`, which
 * cannot be imported here without dragging three into the test graph; a test reads that file and
 * checks the two lists agree.
 */
export type ParticleKindName = 'spark' | 'blood' | 'acid' | 'armor' | 'muzzle';
type ParticleKind = ParticleKindName;

export type GraphicsTier = 'low' | 'medium' | 'high';

/**
 * Only fields the engine actually reads live here. A spec full of values nobody consumes is worse
 * than a small one: it reads like the feature does more than it does, and the next person trusts it.
 */
/**
 * The ring is the part of a cast the budget cannot take away: one mesh (or two), full size, on screen
 * in every cast at every quality. So the ring carries the identity, and the five are different
 * shapes rather than five radii of the same circle.
 */
export type RingShape = 'flat_shock' | 'pillar' | 'contract_pair' | 'drop_heavy' | 'two_step';

export interface RingSpec {
  shape: RingShape;
  /** How many ring meshes the shape uses. */
  rings: number;
  /** Vertical extent. Zero means flat on the ground. */
  height: number;
  /** Starting height above the ground. */
  lift: number;
  /** How fast it grows, as a multiple of the radius. */
  growth: number;
  /** How thick the rim reads. */
  thickness: number;
  /** Seconds it lives. */
  durationSec: number;
  /** Distinct fade steps, so a shape can read as two beats rather than one. */
  steps: number;
}

export interface UltimateVfxSpec {
  /** The label's colour, as the string the HUD takes. */
  labelColor: string;
  particleKind: ParticleKind;
  /** What a full-strength cast wants, before the tier and the budget cut it down. */
  burstParticles: number;
  /** How many bursts the cast spreads around the player. */
  bursts: number;
  ringRadius: number;
  ringColor: number;
  ring: RingSpec;
  shake: number;
}

export const ULTIMATE_VFX: Record<HeroId, UltimateVfxSpec> = {
  marcus: {
    labelColor: '#f59e0b',
    particleKind: 'spark',
    burstParticles: 16,
    bursts: 3,
    ringRadius: 4.6,
    ringColor: 0xfbbf24,
    shake: 0.32,
    ring: {
      shape: 'flat_shock',
      rings: 1,
      height: 0,
      lift: 0.0,
      growth: 5.2,
      thickness: 0.9,
      durationSec: 0.46,
      steps: 1,
    },
  },
  elena: {
    labelColor: '#38bdf8',
    particleKind: 'muzzle',
    burstParticles: 12,
    bursts: 2,
    ringRadius: 5.4,
    ringColor: 0x7dd3fc,
    shake: 0.16,
    ring: {
      shape: 'contract_pair',
      rings: 2,
      height: 0,
      lift: 0.0,
      growth: 3.4,
      thickness: 0.7,
      durationSec: 0.7,
      steps: 2,
    },
  },
  tarek: {
    labelColor: '#ef4444',
    particleKind: 'armor',
    burstParticles: 14,
    bursts: 2,
    ringRadius: 3.6,
    ringColor: 0xfca5a5,
    shake: 0.24,
    ring: {
      shape: 'pillar',
      rings: 1,
      height: 4.2,
      lift: 0.05,
      growth: 2.6,
      thickness: 1.2,
      durationSec: 0.55,
      steps: 1,
    },
  },
  sara: {
    labelColor: '#10b981',
    particleKind: 'acid',
    burstParticles: 10,
    bursts: 2,
    ringRadius: 3.2,
    ringColor: 0x6ee7b7,
    shake: 0.1,
    ring: {
      shape: 'two_step',
      rings: 2,
      height: 0,
      lift: 0.0,
      growth: 3.8,
      thickness: 0.8,
      durationSec: 0.8,
      steps: 2,
    },
  },
  nour: {
    labelColor: '#f97316',
    particleKind: 'muzzle',
    burstParticles: 18,
    bursts: 3,
    ringRadius: 5.0,
    ringColor: 0xfdba74,
    shake: 0.28,
    ring: {
      shape: 'drop_heavy',
      rings: 1,
      height: 0,
      lift: 3.2,
      growth: 3.0,
      thickness: 1.6,
      durationSec: 0.6,
      steps: 1,
    },
  },
};

/** How much of the ask a tier is willing to pay for. */
const TIER_SCALE: Record<GraphicsTier, number> = { low: 0.55, medium: 0.8, high: 1 };
/**
 * And how much of the ring. The particle count alone is not a difference a player can see: at low
 * quality the burst is thinner but the ring was identical, which made "low" look like the same effect
 * with less confetti. The ring is the part that reads at a glance, so it shrinks too.
 */
const RING_SCALE: Record<GraphicsTier, number> = { low: 0.62, medium: 0.82, high: 1 };

export interface UltimateBurst {
  kind: ParticleKind;
  count: number;
}

export interface UltimateBurstPlan {
  bursts: UltimateBurst[];
  /** The ring, scaled for the tier. Its shape never changes with quality: identity must survive low. */
  ring: RingSpec;
  /** Sum of the bursts, for the caller that wants to know what it is about to spawn. */
  particles: number;
  ringRadius: number;
  ringColor: number;
  shake: number;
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
    ringRadius: Math.round(spec.ringRadius * (RING_SCALE[tier] ?? 1) * 100) / 100,
    ring: {
      ...spec.ring,
      height: Math.round(spec.ring.height * (RING_SCALE[tier] ?? 1) * 100) / 100,
    },
    ringColor: spec.ringColor,
    shake: spec.shake,
    trimmed: count < want,
  };
}
