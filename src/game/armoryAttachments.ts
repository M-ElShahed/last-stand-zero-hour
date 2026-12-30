/**
 * Buying an attachment tier in the Armory.
 *
 * `purchaseAttachmentTier` in `attachments.ts` owns the rules - consecutive tiers only, clamped at
 * three, gold checked against the cost table. This module is the one path the Armory screen uses to
 * reach it, so the screen and a test go through the same function: what the button shows and what
 * the purchase does cannot drift apart, because both read `attachmentOffer`.
 */
import {
  nextAttachmentCost,
  normalizeAttachmentTier,
  purchaseAttachmentTier,
  type AttachmentLevels,
  type AttachmentSlot,
} from './attachments';

export interface AttachmentOffer {
  slot: AttachmentSlot;
  /** The tier the player owns now. */
  tier: number;
  /** Cost of the next tier, or null when the slot is maxed. */
  nextCost: number | null;
  maxed: boolean;
  affordable: boolean;
}

export function attachmentOffer(
  slot: AttachmentSlot,
  levels: AttachmentLevels | undefined = {},
  gold = 0
): AttachmentOffer {
  const tier = normalizeAttachmentTier(slot === 'magazine' ? levels?.magazine : levels?.tactical);
  const nextCost = nextAttachmentCost(slot, tier);
  return {
    slot,
    tier,
    nextCost,
    maxed: nextCost === null,
    affordable: nextCost !== null && gold >= nextCost,
  };
}

export interface AttachmentPurchase {
  ok: boolean;
  gold: number;
  levels: AttachmentLevels;
  reason?: string;
}

/** Buy the next tier of one slot, at the price the button is showing. */
export function buyNextAttachmentTier(
  gold: number,
  levels: AttachmentLevels | undefined,
  slot: AttachmentSlot
): AttachmentPurchase {
  const offer = attachmentOffer(slot, levels, gold);
  if (offer.maxed) return { ok: false, gold, levels: levels ?? {}, reason: 'maxed' };
  if (!offer.affordable) return { ok: false, gold, levels: levels ?? {}, reason: 'insufficient_gold' };
  const result = purchaseAttachmentTier(gold, levels, slot, offer.tier + 1);
  return { ok: result.ok, gold: result.gold, levels: result.levels, reason: result.reason };
}

export interface PurchasableProfile {
  gold: number;
  attachmentLevels?: AttachmentLevels;
}

export interface LocalPurchase<T> {
  ok: boolean;
  reason?: string;
  /** The profile after the purchase, or the one that came in when it could not happen. */
  profile: T;
}

/** One tier purchase applied to a profile object, without saving it. */
export function applyAttachmentPurchase<T extends PurchasableProfile>(
  base: T,
  slot: AttachmentSlot
): LocalPurchase<T> {
  const res = buyNextAttachmentTier(base.gold, base.attachmentLevels, slot);
  if (!res.ok) return { ok: false, reason: res.reason, profile: base };
  return {
    ok: true,
    profile: { ...base, gold: res.gold, attachmentLevels: res.levels } as T,
  };
}

export interface SavedPurchase<T> {
  ok: boolean;
  reason?: string;
  /** What the player has to end up with. */
  profile: T;
  rolledBack: boolean;
}

/**
 * Buy, then save. If the save fails the purchase is undone: the player keeps the gold and the tier
 * they had, rather than paying for something that never reached the account. A screen that takes the
 * money and does not deliver is worse than a screen that refuses the sale.
 *
 * Nothing is applied to the caller's state here - the returned profile is the one the player must
 * end up with, and the caller applies it only once this settles. That is what keeps a purchase from
 * ever existing locally without having been written.
 */
export async function purchaseAttachmentWithSave<T extends PurchasableProfile>(
  base: T,
  slot: AttachmentSlot,
  save: (next: T) => Promise<boolean>
): Promise<SavedPurchase<T>> {
  const local = applyAttachmentPurchase(base, slot);
  if (!local.ok) return { ok: false, reason: local.reason, profile: base, rolledBack: false };
  const saved = await save(local.profile);
  if (saved) return { ok: true, profile: local.profile, rolledBack: false };
  return { ok: false, reason: 'save_failed', profile: base, rolledBack: true };
}
