/**
 * The settings panel's content, as data.
 *
 * The panel itself is a thin renderer over this: three audio switches, two languages and three
 * graphics tiers. Keeping the copy and the order here means the Arabic and English panels cannot
 * drift apart, and a test can check both languages without a browser.
 */

import type { AudioChannel } from '../../game/audioPrefs';
import type { GraphicsTier } from '../../platform/graphicsSettings';

export type Language = 'ar' | 'en';

export const AUDIO_CHANNELS: readonly AudioChannel[] = ['master', 'music', 'sfx'];

export const GRAPHICS_TIERS: readonly GraphicsTier[] = ['low', 'medium', 'high'];

export const LANGUAGES: readonly Language[] = ['ar', 'en'];

export interface SettingsCopy {
  title: string;
  close: string;
  audio: string;
  master: string;
  music: string;
  sfx: string;
  language: string;
  arabic: string;
  english: string;
  graphics: string;
  postFx: string;
  on: string;
  off: string;
}

export const SETTINGS_COPY: Record<Language, SettingsCopy> = {
  ar: {
    title: 'الإعدادات',
    close: 'إغلاق',
    audio: 'الصوت',
    master: 'الصوت',
    music: 'موسيقى',
    sfx: 'مؤثرات',
    language: 'اللغة',
    arabic: 'العربية',
    english: 'English',
    graphics: 'الرسوميات',
    postFx: 'تأثيرات الضوء',
    on: 'مفتوح',
    off: 'مقفول',
  },
  en: {
    title: 'Settings',
    close: 'Close',
    audio: 'Audio',
    master: 'Master',
    music: 'Music',
    sfx: 'FX',
    language: 'Language',
    arabic: 'العربية',
    english: 'English',
    graphics: 'Graphics',
    postFx: 'Light effects',
    on: 'On',
    off: 'Off',
  },
};

export const TIER_LABELS: Record<Language, Record<GraphicsTier, string>> = {
  ar: { low: 'منخفضة', medium: 'متوسطة', high: 'عالية' },
  en: { low: 'LOW', medium: 'MEDIUM', high: 'HIGH' },
};

export function settingsCopy(lang: Language): SettingsCopy {
  return SETTINGS_COPY[lang];
}

/** The other language. A panel toggle flips between exactly two. */
export function otherLanguage(lang: Language): Language {
  return lang === 'ar' ? 'en' : 'ar';
}

export function channelLabel(channel: AudioChannel, lang: Language): string {
  const copy = settingsCopy(lang);
  return channel === 'master' ? copy.master : channel === 'music' ? copy.music : copy.sfx;
}

export function tierLabel(tier: GraphicsTier, lang: Language): string {
  return TIER_LABELS[lang][tier];
}
