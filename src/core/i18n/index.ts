import type { Locale } from '../types';
import { LOCALES } from '../types';
import { en, type MessageTree } from './en';
import { zhHant } from './zh-Hant';
import { europe } from './europe';
import checklistEn from '../../locales/en.json';
import checklistZhHK from '../../locales/zh-HK.json';

const enWithChecklist: MessageTree = {
  ...en,
  checklist: checklistEn as unknown as MessageTree,
};

const zhHKTree: MessageTree = {
  ...zhHant,
  tabs: {
    ...(zhHant.tabs as MessageTree),
    checklist: '清單',
  },
  about: {
    ...(zhHant.about as MessageTree),
    intro:
      'BabyWise 幫你追蹤孕期週數、宮縮計時、記錄已出生 BB（餵奶、換片、睡眠、成長）、管理 BB 用品存貨、缺貨待購及走佬袋清單（支援自訂清單）、共用一本日記日曆、拍攝標籤，並詢問食物、藥物或症狀——所有個人資料都只留喺呢部裝置上。',
    privacyBullet1:
      '日期、BB 檔案、日曆、宮縮紀錄、用品及走佬袋清單、用藥、詢問歷史與設定，只會儲存喺呢部裝置嘅瀏覽器內。',
    designLocalBody:
      'App 載入後，日期、BB 檔案、日曆、宮縮紀錄、用品及自訂清單、語言與主題只存在此瀏覽器。關閉分頁唔會將資料傳送俾我哋；隨時可用「清除本機資料」移除。',
  },
  checklist: checklistZhHK as unknown as MessageTree,
};

const zhHantWithChecklist: MessageTree = {
  ...zhHant,
  checklist: checklistZhHK as unknown as MessageTree,
};

const catalogs: Record<Locale, MessageTree> = {
  en: enWithChecklist,
  'zh-HK': zhHKTree,
  'zh-Hant': zhHantWithChecklist,
  ...europe,
};

export const LOCALE_LABELS: Record<Locale, string> = {
  en: 'English',
  'zh-HK': '繁體中文（香港）',
  'zh-Hant': '繁體中文（台灣）',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
  pt: 'Português',
  nl: 'Nederlands',
  pl: 'Polski',
  sv: 'Svenska',
};

const BCP47: Record<Locale, string> = {
  en: 'en',
  'zh-HK': 'zh-HK',
  'zh-Hant': 'zh-Hant',
  de: 'de',
  fr: 'fr',
  es: 'es',
  it: 'it',
  pt: 'pt',
  nl: 'nl',
  pl: 'pl',
  sv: 'sv',
};

export const LOCALE_OPTIONS: Array<{ id: Locale; label: string }> = LOCALES.map(
  (id) => ({ id, label: LOCALE_LABELS[id] })
);

type Path = string;

function getPath(obj: unknown, path: string): unknown {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

export function createT(locale: Locale) {
  const tree = catalogs[locale] ?? enWithChecklist;
  return (key: Path, vars?: Record<string, string | number>): string => {
    const raw = getPath(tree, key) ?? getPath(enWithChecklist, key) ?? key;
    if (typeof raw !== 'string') return key;
    if (!vars) return raw;
    return raw.replace(/\{(\w+)\}/g, (_, name: string) =>
      vars[name] !== undefined ? String(vars[name]) : `{${name}}`
    );
  };
}

export type TFunction = ReturnType<typeof createT>;

export function localeTag(locale: Locale): string {
  return BCP47[locale] ?? 'en';
}

export function promptLanguageName(locale: Locale): string {
  switch (locale) {
    case 'zh-HK':
      return 'Traditional Chinese (Hong Kong / 繁體中文（香港）)';
    case 'zh-Hant':
      return 'Traditional Chinese (Taiwan / 繁體中文（台灣）)';
    case 'de':
      return 'German';
    case 'fr':
      return 'French';
    case 'es':
      return 'Spanish';
    case 'it':
      return 'Italian';
    case 'pt':
      return 'Portuguese';
    case 'nl':
      return 'Dutch';
    case 'pl':
      return 'Polish';
    case 'sv':
      return 'Swedish';
    default:
      return 'English';
  }
}

export { en, zhHant };
