/**
 * What each hero does for the squad, in the player's words.
 *
 * Mahmoud: "we added the hero gates and we did not remove the +2, and we did not know the passive of
 * each hero." Both halves are the same gap. The gate offered a named teammate, but the panel still
 * printed the old squad-gate number, and the perk that teammate brings - the reason to spend a
 * magazine shooting a lock open - was never written anywhere a player could read it.
 *
 * The numbers come from `SQUAD_PERK_VALUES`, not from this file, so the label cannot drift away from
 * what the engine actually applies: retune the perk and the text follows.
 */

import { SQUAD_PERK_VALUES } from './squadRoles';

export interface HeroPassiveText {
  en: string;
  ar: string;
}

const pct = (share: number): number => Math.round(share * 100);

/**
 * The perk a hero adds to the squad, or null when the hero brings none.
 *
 * Marcus returns null on purpose: he has no squad perk in `aggregateSquadPerks`, and inventing a
 * line for him would be a lie the first time a player checked. The gate falls back to his ultimate,
 * which is real.
 */
export function heroPassive(heroId: string): HeroPassiveText | null {
  switch (heroId) {
    case 'sara':
      return {
        en: `+${pct(SQUAD_PERK_VALUES.saraHealShare)}% squad HP every ${SQUAD_PERK_VALUES.saraIntervalSec}s`,
        ar: `+${pct(SQUAD_PERK_VALUES.saraHealShare)}% صحة الفريق كل ${SQUAD_PERK_VALUES.saraIntervalSec} ث`,
      };
    case 'tarek':
      return {
        en: `-${pct(SQUAD_PERK_VALUES.tarekBreachReduction)}% breach damage`,
        ar: `-${pct(SQUAD_PERK_VALUES.tarekBreachReduction)}% ضرر الاقتحام`,
      };
    case 'nour':
      return {
        en: `+${pct(SQUAD_PERK_VALUES.nourArmorShred)}% damage vs armour`,
        ar: `+${pct(SQUAD_PERK_VALUES.nourArmorShred)}% ضرر على المدرّع`,
      };
    case 'elena':
      return {
        en: `+${pct(SQUAD_PERK_VALUES.elenaSpecialBonus)}% damage vs specialists`,
        ar: `+${pct(SQUAD_PERK_VALUES.elenaSpecialBonus)}% ضرر على المتخصصين`,
      };
    default:
      return null;
  }
}

/**
 * The one line a gate panel shows under the hero's name: their perk, or their ultimate when they
 * bring no perk. Never a bare number - the number was the thing that told a player nothing.
 */
export function heroGateTrait(heroId: string, ultimateEn: string, ultimateAr: string, isAr: boolean): string {
  const passive = heroPassive(heroId);
  if (passive) return isAr ? passive.ar : passive.en;
  return isAr ? ultimateAr : ultimateEn;
}

/**
 * What a squad gate without a named hero offers. The old panel printed `+2`, which is a count of
 * something the player had no name for; this says what it is.
 */
export function squadGateLabel(mates: number, isAr: boolean): { big: string; sub: string } {
  const count = Math.max(1, Math.floor(Number.isFinite(mates) ? mates : 1));
  return {
    big: isAr ? `${count} مقاتل` : `${count} MATE`,
    sub: isAr ? 'حد أقصى 5' : 'MAX 5',
  };
}
