/**
 * The language choice, stored so a reload does not put an Arabic player back in English.
 *
 * The app held the language in component state only, which meant the switch worked until the page
 * was refreshed and then silently reverted - including the document direction, so the whole UI came
 * back in LTR. This is the one place that reads and writes it.
 */

export type Lang = 'ar' | 'en';

const STORAGE_KEY = 'ls-lang';

export function readStoredLang(fallback: Lang = 'en'): Lang {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === 'ar' || raw === 'en' ? raw : fallback;
  } catch {
    return fallback;
  }
}

export function storeLang(lang: Lang): Lang {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage can be blocked; the session still uses the language */
  }
  return lang;
}
