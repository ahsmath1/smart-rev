import type { Direction, Language } from '../../shared/types/domain';
import { ar } from './ar';
import { en } from './en';
import { fr } from './fr';
import type { TranslationDict } from './types';

export type TranslationKey = keyof TranslationDict;

const DICTS: Record<Language, TranslationDict> = { fr, ar, en };

export const SUPPORTED_LANGUAGES: ReadonlyArray<{ code: Language; label: string; dir: Direction }> = [
  { code: 'fr', label: 'Français', dir: 'ltr' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'en', label: 'English', dir: 'ltr' },
];

export function getDictionary(language: Language): TranslationDict {
  return DICTS[language] ?? fr;
}

export function translate(
  language: Language,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  const dict = getDictionary(language);
  let text = dict[key];
  if (!vars) return text;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replaceAll(`{${k}}`, String(v));
  }
  return text;
}

export type Translator = (key: TranslationKey, vars?: Record<string, string | number>) => string;
