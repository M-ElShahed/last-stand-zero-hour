/**
 * What a hero's own page says, in numbers the game itself computes.
 *
 * The hero's perk used to be one line under a card in a strip, next to three badges, in a dock that is
 * already competing with the 3D hero above it. The owner's decision was a page per hero: his picture,
 * his perk with its numbers, and every stat that actually moves when you level him.
 *
 * The values come from the same functions the run uses - getEffectiveHeroHp and
 * getEffectiveHeroDamageMult - so the page cannot advertise a number the fight does not honour. That
 * is the failure this module exists to prevent: a card that promises +12% and an engine that applies 8.
 */
import type { HeroDef } from './data';
import { getEffectiveHeroDamageMult, getEffectiveHeroHp } from './data';

export interface HeroStatLine {
  /** Stable key for the row, so a test can find the stat without matching a translated label. */
  key: 'hp' | 'damage' | 'crit' | 'speed';
  ar: string;
  en: string;
  value: string;
}

export function heroPageStats(hero: HeroDef, level: number): HeroStatLine[] {
  return [
    { key: 'hp', ar: 'الصحة', en: 'Health', value: `${getEffectiveHeroHp(hero, level)}` },
    { key: 'damage', ar: 'الضرر', en: 'Damage', value: `×${getEffectiveHeroDamageMult(hero, level)}` },
    { key: 'crit', ar: 'فرصة الضربة القاتلة', en: 'Crit chance', value: `+${Math.round(hero.critBonus * 100)}%` },
    { key: 'speed', ar: 'السرعة', en: 'Speed', value: `${hero.moveSpeed}` },
  ];
}

/** What the next level buys, so the upgrade button is not a blind spend. */
export function heroLevelGain(hero: HeroDef, level: number): { hp: number; damage: string } {
  const hp = getEffectiveHeroHp(hero, level + 1) - getEffectiveHeroHp(hero, level);
  const now = getEffectiveHeroDamageMult(hero, level);
  const next = getEffectiveHeroDamageMult(hero, level + 1);
  // Unsigned on purpose: the screen writes the '+', and a sign in both places shipped as '++0.08'.
  return { hp, damage: (next - now).toFixed(2) };
}
