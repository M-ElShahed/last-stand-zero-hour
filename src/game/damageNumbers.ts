/**
 * The colour of a damage number.
 *
 * Every landed hit used to print white, with crits amber. That is readable but flat: a burning
 * zombie, an acid hit and a thermobaric blast all looked the same. The number now carries the
 * element that caused it, which is the only place a player learns what their weapon is doing
 * without a tutorial.
 *
 * The gold toast is not part of this and must not become part of it: it is merged on a 0.5 s
 * interval in the engine, and colouring it here would tempt someone to print one per kill.
 */
export type DamageElement = 'physical' | 'crit' | 'fire' | 'acid' | 'explosive' | 'shield' | 'phase';

export interface DamageNumberStyle {
  color: string;
  big: boolean;
  suffix: string;
}

export const DAMAGE_NUMBER_STYLES: Record<DamageElement, DamageNumberStyle> = {
  physical: { color: '#f8fafc', big: false, suffix: '' },
  crit: { color: '#fbbf24', big: true, suffix: '!' },
  fire: { color: '#fb923c', big: false, suffix: '' },
  acid: { color: '#a3e635', big: false, suffix: '' },
  explosive: { color: '#f97316', big: false, suffix: '' },
  shield: { color: '#38bdf8', big: false, suffix: '' },
  phase: { color: '#fbbf24', big: false, suffix: '' },
};

/**
 * The style for a hit. The colour is always the element's - what caused the damage is the thing the
 * player is learning - and a crit is shown by size and its bang, not by repainting an acid hit amber
 * so the player never finds out it was acid.
 */
export function damageNumberStyle(element: DamageElement, crit = false): DamageNumberStyle {
  const base = DAMAGE_NUMBER_STYLES[element] ?? DAMAGE_NUMBER_STYLES.physical;
  if (!crit) return base;
  // A crit on plain damage keeps the crit colour. A crit on elemental damage keeps the element's
  // colour, because "it was acid" is the more useful thing to know, and shows the crit by size and
  // the bang.
  if (element === 'physical' || element === 'crit') return DAMAGE_NUMBER_STYLES.crit;
  return { color: base.color, big: true, suffix: DAMAGE_NUMBER_STYLES.crit.suffix };
}

export interface DamageContext {
  /**
   * Not read here on purpose: a crit is how hard the hit landed, not what caused it. Passing it in
   * used to make every crit print amber and hide the element, which meant Elena's Bullet Time - where
   * critChance is 1.0 - painted every number in the game one colour.
   */
  /** Absorbed by a shield rather than the body. */
  blocked?: boolean;
  /** A hit that phases through armour. */
  phased?: boolean;
  /** Damage over time from the incendiary perk or a burn. */
  burning?: boolean;
  /** Came from an acid source. */
  acid?: boolean;
  /** Came from an explosion: grenade, airstrike, thermobaric. */
  explosive?: boolean;
}

/**
 * Which element a hit belongs to. The order matters: what the player needs to know first is
 * whether the hit landed at all (shield), then whether it was special (crit, phase), then what
 * caused it.
 */
export function damageElementFor(context: DamageContext): DamageElement {
  if (context.blocked) return 'shield';
  if (context.phased) return 'phase';
  if (context.burning) return 'fire';
  if (context.acid) return 'acid';
  if (context.explosive) return 'explosive';
  return 'physical';
}
