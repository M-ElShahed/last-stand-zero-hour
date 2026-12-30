/**
 * The words on a gate panel, in the player's language.
 *
 * #110 fixed the hero perk line and the squad label, but the rest of the panel was still English:
 * `FIRE RATE`, `DAMAGE`, `READY`, `LOCKED · SHOOT`, and the floating `LOCKED · SHOOT IT` a player sees
 * when they walk into a locked gate. Mahmoud plays in Arabic, so an Arabic run read Arabic on the HUD
 * and English on the thing he was choosing between - the same defect as #110, one layer down.
 *
 * The panel is a canvas texture, so these strings are drawn with `fillText` and cannot be translated by
 * React. They live here, keyed, so a new label cannot be added in one language only: the test walks
 * every key and fails if either language is missing or the two are identical.
 *
 * Arabic on canvas is fine here - #110 already draws Arabic perk lines through the same call - but the
 * font falls back for Arabic glyphs, so these stay short: a panel is 256px and the fitter shrinks the
 * line rather than letting it run past the border.
 */

const COPY = {
  fireRate: { en: 'FIRE RATE', ar: 'معدل النار' },
  damage: { en: 'DAMAGE', ar: 'ضرر' },
  medkit: { en: 'MEDKIT', ar: 'إسعاف' },
  blastAmmo: { en: 'BLAST AMMO', ar: 'ذخيرة انفجارية' },
  active: { en: 'ACTIVE', ar: 'مفعّل' },
  jackpot: { en: 'JACKPOT!', ar: 'جاكبوت!' },
  jam: { en: 'JAM + -35HP', ar: 'تعطّل -35 صحة' },
  trap: { en: 'TRAP', ar: 'فخ' },
  trapDamage: { en: '+30% DMG', ar: '+30% ضرر' },
  lockedShoot: { en: 'LOCKED · SHOOT', ar: 'مقفول · اطلق' },
  ready: { en: 'READY', ar: 'جاهز' },
  lockedShootIt: { en: 'LOCKED · SHOOT IT', ar: 'مقفول · اطلق عليه' },
} as const;

export type GateCopyKey = keyof typeof COPY;

/** The panel text for one key, in the language the engine is drawing in. */
export function gateText(key: GateCopyKey, isAr: boolean): string {
  return isAr ? COPY[key].ar : COPY[key].en;
}

/** Every key, so a test can hold both languages to the same standard. */
export function gateCopyKeys(): GateCopyKey[] {
  return Object.keys(COPY) as GateCopyKey[];
}
