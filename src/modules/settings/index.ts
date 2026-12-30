import type { AppSettings, AppSpace, Direction, Language } from '../../shared/types/domain';
import { getDatabase, type SmartRevisionDB } from '../database';

const META_KEYS = {
  language: 'language',
  activeChildId: 'activeChildId',
  activeSpace: 'activeSpace',
  parentPinHash: 'parentPinHash',
  lastBackupAt: 'lastBackupAt',
} as const;

const LANG_STORAGE_KEY = 'smart-revision-lang';

export function getDirectionForLanguage(language: Language): Direction {
  return language === 'ar' ? 'rtl' : 'ltr';
}

export function applyDocumentLanguage(language: Language): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
    document.documentElement.dir = getDirectionForLanguage(language);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LANG_STORAGE_KEY, language);
    }
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export async function loadAppSettings(db: SmartRevisionDB = getDatabase()): Promise<AppSettings> {
  const entries = await db.appMeta.toArray();
  const map = new Map(entries.map((e) => [e.key, e.value]));

  const rawLang = map.get(META_KEYS.language);
  const language: Language = rawLang === 'ar' || rawLang === 'en' || rawLang === 'fr' ? rawLang : 'fr';

  const rawSpace = map.get(META_KEYS.activeSpace);
  const activeSpace: AppSpace = rawSpace === 'child' ? 'child' : 'parent';

  return {
    language,
    activeChildId: map.get(META_KEYS.activeChildId) || null,
    activeSpace,
    parentPinHash: map.get(META_KEYS.parentPinHash) || null,
    lastBackupAt: map.get(META_KEYS.lastBackupAt) || null,
  };
}

export async function saveMetaValue(
  key: keyof typeof META_KEYS,
  value: string | null,
  db: SmartRevisionDB = getDatabase(),
): Promise<void> {
  if (value === null) {
    await db.appMeta.delete(META_KEYS[key]);
  } else {
    await db.appMeta.put({ key: META_KEYS[key], value });
  }
}

export async function setLanguageSetting(
  language: Language,
  db: SmartRevisionDB = getDatabase(),
): Promise<void> {
  applyDocumentLanguage(language);
  await saveMetaValue('language', language, db);
}

export async function setActiveChildSetting(
  childId: string | null,
  db: SmartRevisionDB = getDatabase(),
): Promise<void> {
  await saveMetaValue('activeChildId', childId, db);
}

export async function setActiveSpaceSetting(
  space: AppSpace,
  db: SmartRevisionDB = getDatabase(),
): Promise<void> {
  await saveMetaValue('activeSpace', space, db);
}

export async function setParentPinHashSetting(
  pinHash: string | null,
  db: SmartRevisionDB = getDatabase(),
): Promise<void> {
  await saveMetaValue('parentPinHash', pinHash, db);
}
