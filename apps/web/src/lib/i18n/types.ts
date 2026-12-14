export type Locale = 'en' | 'vi';

export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'aegislife_lang';
export const LOCALE_STORAGE_KEY = 'aegislife_lang';

export function normalizeLocale(value: string | null | undefined): Locale {
  return value === 'vi' ? 'vi' : 'en';
}

