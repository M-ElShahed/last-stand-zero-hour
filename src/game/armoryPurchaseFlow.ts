/**
 * The Armory purchase as a flow, not as a screen.
 *
 * `handleBuyAttachment` used to be the only place that knew the order of operations: read the live
 * profile, wait for an in-flight save, buy and save, then decide what the player ends up with. A
 * test could only read the screen's source and check that the order was still spelled there, which
 * passes for a screen that has the right words and the wrong behaviour.
 *
 * This module is that order as a function. A test drives it with a writer that actually fails, so
 * the promise the screen makes - nothing applied until the save settles, and a failed save gives the
 * gold and the tier back - is checked by running it rather than by matching text.
 */
import type { AttachmentSlot } from './attachments';
import { purchaseAttachmentWithSave, type PurchasableProfile } from './armoryAttachments';
import type { SerialQueue } from '../platform/saveQueue';

export type AttachmentNotice = 'busy' | 'save_failed';

export interface AttachmentPurchaseDeps<T extends PurchasableProfile> {
  queue: SerialQueue;
  /** The live profile, read at the moment the queued task runs. */
  readProfile: () => T;
  /** The ref the rest of the screen reads. Written only once the save has settled. */
  writeProfileRef: (profile: T) => void;
  /** The rendered state. */
  applyProfile: (profile: T) => void;
  waitForSaveIdle: () => Promise<boolean>;
  save: (next: T) => Promise<boolean>;
  onNotice: (notice: AttachmentNotice) => void;
  onPurchased?: () => void;
}

/**
 * Queue one attachment purchase. Resolves when the queued task has finished, so a caller can await
 * a purchase the way it awaits any other save.
 */
export function requestAttachmentPurchase<T extends PurchasableProfile>(
  slot: AttachmentSlot,
  deps: AttachmentPurchaseDeps<T>
): Promise<void> {
  return deps.queue.run(async () => {
    const base = deps.readProfile();
    if (!(await deps.waitForSaveIdle())) {
      deps.onNotice('busy');
      return;
    }
    let result;
    try {
      result = await purchaseAttachmentWithSave(base, slot, deps.save);
    } catch {
      // A writer that throws is a save that failed, not a purchase that vanished silently: the
      // player gets the same rollback and the same sentence as a writer that returned false.
      deps.writeProfileRef(base);
      deps.applyProfile(base);
      deps.onNotice('save_failed');
      return;
    }
    deps.writeProfileRef(result.profile);
    if (result.ok) {
      deps.onPurchased?.();
      return;
    }
    if (result.rolledBack) {
      deps.applyProfile(result.profile);
      deps.onNotice('save_failed');
    }
  });
}
