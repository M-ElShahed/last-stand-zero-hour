import type { HeroId } from './data';

/**
 * Each hero's card picture, rendered from the same model the player fights as. The roster, the recruit
 * gate and the card that lands when a teammate joins all use this one picture.
 */
export const heroCardUrl = (id: HeroId | string): string => `/assets/heroes/${id}.webp`;

const SHORT_NAMES: Record<HeroId, { en: string; ar: string }> = {
  marcus: { en: 'Marcus', ar: 'ماركوس' },
  elena: { en: 'Elena', ar: 'إيلينا' },
  tarek: { en: 'Tarek', ar: 'طارق' },
  sara: { en: 'Sara', ar: 'سارة' },
  nour: { en: 'Nour', ar: 'نور' },
};

/** The name that fits on a card. */
export const heroShortName = (id: HeroId, isAr: boolean): string => SHORT_NAMES[id][isAr ? 'ar' : 'en'];

const images = new Map<string, HTMLImageElement>();

/** The picture once it has arrived, else null. `onReady` runs if it arrives after this call. */
export function heroCardImage(id: string, onReady?: () => void): HTMLImageElement | null {
  let image = images.get(id);
  if (!image) {
    image = new Image();
    image.src = heroCardUrl(id);
    images.set(id, image);
  }
  if (image.complete && image.naturalWidth > 0) return image;
  if (onReady) image.addEventListener('load', onReady, { once: true });
  return null;
}
