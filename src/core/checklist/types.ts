export type BuiltInListType = 'inventory' | 'missing' | 'hospital_bag';

/**
 * List identifier: one of the 3 built-in lists or any user-created custom list ID.
 */
export type ChecklistListType = BuiltInListType | (string & {});

export const CHECKLIST_LIST_TYPES: readonly BuiltInListType[] = [
  'inventory',
  'missing',
  'hospital_bag',
] as const;

export type ListBehavior = 'inventory' | 'shopping' | 'packing' | 'checklist';

export const LIST_BEHAVIORS: readonly ListBehavior[] = [
  'inventory',
  'shopping',
  'packing',
  'checklist',
] as const;

export type ChecklistIconKey =
  | 'package'
  | 'shopping-cart'
  | 'backpack'
  | 'check-square'
  | 'plane'
  | 'home'
  | 'baby'
  | 'gift'
  | 'heart';

export const CHECKLIST_ICON_KEYS: readonly ChecklistIconKey[] = [
  'package',
  'shopping-cart',
  'backpack',
  'check-square',
  'plane',
  'home',
  'baby',
  'gift',
  'heart',
] as const;

export type ChecklistDefinition = {
  id: string;
  name: string;
  nameEn?: string;
  nameZh?: string;
  icon: ChecklistIconKey;
  behavior: ListBehavior;
  /** Optional grouping sections (e.g. Hospital Bag's documents/mum/baby/partner). */
  sections?: string[];
  isBuiltIn?: boolean;
  order: number;
  createdAt: string;
};

export type ChecklistStatus =
  | 'owned'
  | 'low_stock'
  | 'out_of_stock'
  | 'missing'
  | 'to_buy'
  | 'buy_later'
  | 'not_packed'
  | 'prepared'
  | 'packed'
  | 'purchased'
  | 'todo'
  | 'done';

export const CHECKLIST_STATUSES: readonly ChecklistStatus[] = [
  'owned',
  'low_stock',
  'out_of_stock',
  'missing',
  'to_buy',
  'buy_later',
  'not_packed',
  'prepared',
  'packed',
  'purchased',
  'todo',
  'done',
] as const;

export const STATUSES_BY_BEHAVIOR: Record<ListBehavior, readonly ChecklistStatus[]> = {
  inventory: ['owned', 'low_stock', 'out_of_stock'],
  shopping: ['missing', 'to_buy', 'buy_later', 'purchased'],
  packing: ['not_packed', 'prepared', 'packed'],
  checklist: ['todo', 'done'],
};

export const STATUSES_BY_LIST: Record<BuiltInListType, readonly ChecklistStatus[]> = {
  inventory: STATUSES_BY_BEHAVIOR.inventory,
  missing: STATUSES_BY_BEHAVIOR.shopping,
  hospital_bag: STATUSES_BY_BEHAVIOR.packing,
};

export type ChecklistPriority = 'high' | 'medium' | 'low' | 'conditional';

export const CHECKLIST_PRIORITIES: readonly ChecklistPriority[] = [
  'high',
  'medium',
  'low',
  'conditional',
] as const;

export type HospitalBagSection = 'documents' | 'mum' | 'baby' | 'partner';

export const HOSPITAL_BAG_SECTIONS: readonly HospitalBagSection[] = [
  'documents',
  'mum',
  'baby',
  'partner',
] as const;

export const DEFAULT_INVENTORY_CATEGORIES = [
  'sleepsuit',
  'bodysuit',
  'bedding',
  'feeding',
  'outerwear',
  'hygiene',
  'gear',
  'other',
] as const;

export const CHECKLIST_STAGES = [
  'Newborn / First Size',
  '0–3m',
  '3–6m',
  '6–9m',
  '9–12m',
  '0–6m',
  'General',
] as const;

export const CHECKLIST_SEASONS = [
  'All-Season',
  'Winter',
  'Spring',
  'Summer',
  'Autumn',
] as const;

export const CHECKLIST_UNITS = [
  'pcs',
  'pairs',
  'packs',
  'sets',
  'bottles',
  'tubs',
] as const;

export type ChecklistItem = {
  id: string;
  listType: ChecklistListType;
  /** Primary display name (user-editable; preserved across language switches). */
  name: string;
  /** Optional bilingual English name (used by seed templates when name is not customized). */
  nameEn?: string;
  /** Optional bilingual zh-HK name (used by seed templates when name is not customized). */
  nameZh?: string;
  category: string;
  stage: string;
  qtyOwned: number;
  qtyTarget: number;
  unit?: string;
  status: ChecklistStatus;
  priority: ChecklistPriority;
  season?: string;
  notes?: string;
  /** Optional manual sort order (used when sortBy === 'custom'). */
  order?: number;
  updatedAt: string;
};

export type ChecklistItemInput = {
  id?: string;
  listType: ChecklistListType;
  name: string;
  nameEn?: string;
  nameZh?: string;
  category?: string;
  stage?: string;
  qtyOwned?: number;
  qtyTarget?: number;
  unit?: string;
  status?: ChecklistStatus;
  priority?: ChecklistPriority;
  season?: string;
  notes?: string;
  order?: number;
  updatedAt?: string;
};

export type ChecklistSortBy = 'custom' | 'priority' | 'status' | 'name' | 'updatedAt';

export type ChecklistFilter = {
  listType: ChecklistListType;
  query?: string;
  stage?: string;
  category?: string;
  status?: string;
  priority?: string;
  sortBy?: ChecklistSortBy;
};

export const CHECKLIST_SCHEMA_VERSION = 2 as const;
export const SUPPORTED_CHECKLIST_SCHEMA_VERSIONS = [1, 2] as const;
export const CHECKLIST_EXPORT_FORMAT = 'babywise-checklist' as const;

export type ChecklistExportJson = {
  format: typeof CHECKLIST_EXPORT_FORMAT;
  schemaVersion: 1 | 2;
  exportedAt: string;
  language: string;
  customCategories: string[];
  customLists?: ChecklistDefinition[];
  items: ChecklistItem[];
};
