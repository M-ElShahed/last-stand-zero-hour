/**
 * When a combat perk is offered, and which three are offered.
 *
 * The picker was never missing: `PerkPickerModal`, `GameEngine.selectPerk()` and a private
 * `offerPerkChoices()` all existed. What a refactor removed was the two lines that called the last
 * one, so every perk in Last Stand and Crownfall became unreachable and the suite stayed green,
 * because no test asserted that a player can reach the screen.
 *
 * Restoring those two calls would drop a modal over live combat, which is what the refactor was
 * reacting to. So the offer is a HUD affordance the player opens when it suits them: the engine
 * decides *when* a drop is owed (this module), the HUD shows a chip, and the game only pauses when
 * the player taps it. The decision lives here so it can be tested without a canvas or a GPU.
 */

/** First drop, in kills. Low enough to land inside a first Endless minute. */
export const PERK_FIRST_OFFER_KILLS = 15;
/** Kills between drops after that. At ~25 kills/minute this is a second drop most runs. */
export const PERK_OFFER_EVERY_KILLS = 20;
/** Cards on the table. Three is what the modal is laid out for. */
export const PERK_CHOICE_COUNT = 3;

/**
 * Is a drop owed at this kill count?
 *
 * Counted from drops already taken, not from a milestone list, so a player who ignores the chip
 * keeps exactly one drop waiting instead of stacking several.
 */
export function perkOfferDue(kills: number, offersTaken: number): boolean {
  if (!Number.isFinite(kills) || kills < 0) return false;
  const taken = Math.max(0, Math.floor(Number.isFinite(offersTaken) ? offersTaken : 0));
  return kills >= PERK_FIRST_OFFER_KILLS + PERK_OFFER_EVERY_KILLS * taken;
}

/** How many drops a full run of `kills` earns, used to check the ladder against a real run. */
export function perkDropsEarned(kills: number): number {
  if (!Number.isFinite(kills) || kills < PERK_FIRST_OFFER_KILLS) return 0;
  return 1 + Math.floor((kills - PERK_FIRST_OFFER_KILLS) / PERK_OFFER_EVERY_KILLS);
}

/**
 * The cards for one drop: perks the player does not already own, shuffled, `count` of them.
 *
 * `roll` is injected so the shuffle is testable. A comparator shuffle is not uniform, which is the
 * usual way a roguelike ends up offering the same card first every run.
 */
export function pickPerkChoices<T extends { id: string }>(
  pool: readonly T[],
  activeIds: Iterable<string>,
  roll: () => number = Math.random,
  count: number = PERK_CHOICE_COUNT
): T[] {
  const active = new Set(activeIds);
  const shuffled = pool.filter((perk) => !active.has(perk.id));
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const raw = roll();
    const j = Math.min(i, Math.max(0, Math.floor((Number.isFinite(raw) ? raw : 0) * (i + 1))));
    const swap = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = swap;
  }
  return shuffled.slice(0, Math.max(0, Math.min(count, shuffled.length)));
}

/**
 * The hand for a drop that is already open.
 *
 * The engine raises the flag once and the player opens the chip when they like, so the hand must not
 * be re-rolled on every open: a player who opens it, closes it and opens it again would otherwise be
 * running a reroll machine, and the choice stops being a choice. `previous` is the hand already dealt
 * for this drop; it is returned unchanged unless one of its cards has since been taken.
 */
export function offerHand<T extends { id: string }>(
  previous: readonly T[] | null,
  pool: readonly T[],
  activeIds: Iterable<string>,
  roll: () => number = Math.random,
  count: number = PERK_CHOICE_COUNT
): T[] {
  if (previous && previous.length > 0) {
    const active = new Set(activeIds);
    if (previous.every((card) => !active.has(card.id))) return [...previous];
  }
  return pickPerkChoices(pool, activeIds, roll, count);
}

/**
 * Are there any cards left to deal?
 *
 * The bug this exists for: once a player owns every perk, `pickPerkChoices` returns an empty hand, the
 * chip is opened, nothing is inside, and it closes. Nothing recorded that the pool was empty, so the
 * next kill raised the flag again and the chip came back - empty - for the rest of the run. Mahmoud saw
 * it as a supply drop that "sometimes does not appear": it appeared, and there was nothing in it.
 */
export function perksExhausted<T extends { id: string }>(pool: readonly T[], activeIds: Iterable<string>): boolean {
  const active = new Set(activeIds);
  return pool.every((perk) => active.has(perk.id));
}
