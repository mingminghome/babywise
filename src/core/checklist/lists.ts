import { createChecklistItem } from './logic.ts';
import {
  HOSPITAL_BAG_SECTIONS,
  STATUSES_BY_BEHAVIOR,
  type ChecklistDefinition,
  type ChecklistIconKey,
  type ChecklistItem,
  type ChecklistItemInput,
  type ChecklistStatus,
  type ListBehavior,
} from './types.ts';

function genListId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `list-${crypto.randomUUID()}`;
  }
  return `list-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const BUILTIN_CHECKLIST_DEFINITIONS: readonly ChecklistDefinition[] = [
  {
    id: 'inventory',
    name: 'Current Inventory',
    nameEn: 'Current Inventory',
    nameZh: '現有清單',
    icon: 'package',
    behavior: 'inventory',
    isBuiltIn: true,
    order: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'missing',
    name: 'Missing / To Buy',
    nameEn: 'Missing / To Buy',
    nameZh: '缺貨／待購清單',
    icon: 'shopping-cart',
    behavior: 'shopping',
    isBuiltIn: true,
    order: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'hospital_bag',
    name: 'Hospital Bag',
    nameEn: 'Hospital Bag',
    nameZh: '走佬袋清單',
    icon: 'backpack',
    behavior: 'packing',
    sections: [...HOSPITAL_BAG_SECTIONS],
    isBuiltIn: true,
    order: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
] as const;

export function getAllChecklistDefinitions(
  customLists: readonly ChecklistDefinition[]
): ChecklistDefinition[] {
  const customOnly = customLists
    .filter((l) => !l.isBuiltIn && l.id !== 'inventory' && l.id !== 'missing' && l.id !== 'hospital_bag')
    .toSorted((a, b) => a.order - b.order);
  return [...BUILTIN_CHECKLIST_DEFINITIONS, ...customOnly];
}

export function resolveListDefinition(
  allLists: readonly ChecklistDefinition[],
  listId: string
): ChecklistDefinition {
  return (
    allLists.find((l) => l.id === listId) ?? BUILTIN_CHECKLIST_DEFINITIONS[0]!
  );
}

export function getLocalizedListName(
  def: ChecklistDefinition,
  locale: string
): string {
  const isZh = locale === 'zh-HK' || locale === 'zh-Hant' || locale.startsWith('zh');
  if (def.nameEn || def.nameZh) {
    const matchesTemplate =
      def.name === def.nameEn || def.name === def.nameZh || def.name.trim() === '';
    if (matchesTemplate) {
      if (isZh && def.nameZh) return def.nameZh;
      if (!isZh && def.nameEn) return def.nameEn;
    }
  }
  return def.name;
}

export function statusesForListDef(
  def: ChecklistDefinition
): readonly ChecklistStatus[] {
  return STATUSES_BY_BEHAVIOR[def.behavior] ?? STATUSES_BY_BEHAVIOR.checklist;
}

export function defaultStatusForBehavior(behavior: ListBehavior): ChecklistStatus {
  if (behavior === 'inventory') return 'owned';
  if (behavior === 'shopping') return 'to_buy';
  if (behavior === 'packing') return 'not_packed';
  return 'todo';
}

export function defaultCategoryForListDef(def: ChecklistDefinition): string {
  if (def.sections && def.sections.length > 0) return def.sections[0]!;
  if (def.behavior === 'packing') return 'baby';
  if (def.behavior === 'checklist') return 'other';
  return 'sleepsuit';
}

// ── Generic Scorecard for any ChecklistDefinition ────────────────────────────

export type GenericListScorecard = {
  total: number;
  primary: number;
  secondary: number;
  tertiary: number;
  bySection: Record<string, { total: number; packed: number }>;
};

export function computeListScorecard(
  items: readonly ChecklistItem[],
  def: ChecklistDefinition
): GenericListScorecard {
  const scoped = items.filter((i) => i.listType === def.id);
  const bySection: Record<string, { total: number; packed: number }> = {};

  if (def.sections && def.sections.length > 0) {
    for (const sec of def.sections) {
      bySection[sec] = { total: 0, packed: 0 };
    }
    for (const item of scoped) {
      const sec = bySection[item.category] ? item.category : def.sections[0]!;
      bySection[sec]!.total += 1;
      if (item.status === 'packed' || item.status === 'done') {
        bySection[sec]!.packed += 1;
      }
    }
  }

  if (def.behavior === 'inventory') {
    return {
      total: scoped.length,
      primary: scoped.length,
      secondary: scoped.filter(
        (i) => i.status === 'owned' && i.qtyOwned >= i.qtyTarget
      ).length,
      tertiary: scoped.filter(
        (i) =>
          i.status === 'low_stock' ||
          i.status === 'out_of_stock' ||
          i.qtyOwned < i.qtyTarget
      ).length,
      bySection,
    };
  }

  if (def.behavior === 'shopping') {
    return {
      total: scoped.length,
      primary: scoped.filter((i) => i.status !== 'purchased').length,
      secondary: scoped.filter(
        (i) => i.priority === 'high' && i.status !== 'purchased'
      ).length,
      tertiary: scoped.filter((i) => i.status === 'purchased').length,
      bySection,
    };
  }

  if (def.behavior === 'packing') {
    return {
      total: scoped.length,
      primary: scoped.filter((i) => i.status === 'packed').length,
      secondary: scoped.filter((i) => i.status === 'prepared').length,
      tertiary: scoped.filter((i) => i.status === 'not_packed').length,
      bySection,
    };
  }

  // behavior === 'checklist'
  const doneCount = scoped.filter(
    (i) => i.status === 'done' || i.status === 'packed' || i.status === 'purchased'
  ).length;
  return {
    total: scoped.length,
    primary: doneCount,
    secondary: scoped.length - doneCount,
    tertiary: scoped.filter(
      (i) => i.priority === 'high' && i.status !== 'done'
    ).length,
    bySection,
  };
}

// ── Custom List Wizard Templates ─────────────────────────────────────────────

export type CustomListTemplate = {
  id: string;
  nameEn: string;
  nameZh: string;
  descEn: string;
  descZh: string;
  icon: ChecklistIconKey;
  behavior: ListBehavior;
  sections?: string[];
  starterItems: Array<Omit<ChecklistItemInput, 'listType'>>;
};

export const CUSTOM_LIST_TEMPLATES: readonly CustomListTemplate[] = [
  {
    id: 'travel_bag',
    nameEn: 'Travel / Weekend Bag',
    nameZh: 'BB 外出／旅行袋',
    descEn: 'Packing checklist for trips & flights with baby.',
    descZh: '帶 BB 外遊或搭飛機嘅必備執袋清單。',
    icon: 'plane',
    behavior: 'packing',
    sections: ['documents', 'baby', 'feeding', 'mum'],
    starterItems: [
      {
        name: 'Baby Passport & Red Book / Health Card',
        nameEn: 'Baby Passport & Red Book / Health Card',
        nameZh: 'BB 護照及健康院針卡／Red Book',
        category: 'documents',
        stage: 'General',
        qtyOwned: 0,
        qtyTarget: 1,
        unit: 'sets',
        status: 'not_packed',
        priority: 'high',
      },
      {
        name: 'Travel Nappies, Wipes & Changing Mat',
        nameEn: 'Travel Nappies, Wipes & Changing Mat',
        nameZh: '外出尿片、濕紙巾及便攜換片墊',
        category: 'baby',
        stage: 'General',
        qtyOwned: 0,
        qtyTarget: 1,
        unit: 'sets',
        status: 'not_packed',
        priority: 'high',
      },
      {
        name: 'Spare Sleepsuits & Muslin Cloths',
        nameEn: 'Spare Sleepsuits & Muslin Cloths',
        nameZh: '後備連身衫及純棉莎巾',
        category: 'baby',
        stage: 'General',
        qtyOwned: 0,
        qtyTarget: 2,
        unit: 'sets',
        status: 'not_packed',
        priority: 'high',
      },
      {
        name: 'Bottles, Formula Dispenser & Snacks',
        nameEn: 'Bottles, Formula Dispenser & Snacks',
        nameZh: '奶樽、奶粉格及小食',
        category: 'feeding',
        stage: 'General',
        qtyOwned: 0,
        qtyTarget: 1,
        unit: 'sets',
        status: 'not_packed',
        priority: 'medium',
      },
    ],
  },
  {
    id: 'nursery_prep',
    nameEn: 'Nursery & Home Prep',
    nameZh: 'BB 房及家居準備',
    descEn: 'Pre-birth setup tasks for cot, changing station, and laundry.',
    descZh: '產前佈置 BB 床、換片區及洗衫準備待辦清單。',
    icon: 'home',
    behavior: 'checklist',
    starterItems: [
      {
        name: 'Assemble Cot / Next-to-Me Crib & Firm Mattress',
        nameEn: 'Assemble Cot / Next-to-Me Crib & Firm Mattress',
        nameZh: '組裝 BB 床／床邊床及透氣床褥',
        category: 'bedding',
        stage: 'Newborn / First Size',
        qtyOwned: 0,
        qtyTarget: 1,
        status: 'todo',
        priority: 'high',
      },
      {
        name: 'Pre-wash Newborn Clothes with Non-Bio Detergent',
        nameEn: 'Pre-wash Newborn Clothes with Non-Bio Detergent',
        nameZh: '用嬰兒專用洗衣液預洗初生衣物及莎巾',
        category: 'sleepsuit',
        stage: 'Newborn / First Size',
        qtyOwned: 0,
        qtyTarget: 1,
        status: 'todo',
        priority: 'high',
      },
      {
        name: 'Set Up Changing Station & Night Light',
        nameEn: 'Set Up Changing Station & Night Light',
        nameZh: '佈置換片區及暖光夜燈',
        category: 'gear',
        stage: 'General',
        qtyOwned: 0,
        qtyTarget: 1,
        status: 'todo',
        priority: 'medium',
      },
      {
        name: 'Install Rear-Facing Car Seat Base',
        nameEn: 'Install Rear-Facing Car Seat Base',
        nameZh: '安裝初生汽車安全座椅底座',
        category: 'gear',
        stage: 'Newborn / First Size',
        qtyOwned: 0,
        qtyTarget: 1,
        status: 'todo',
        priority: 'high',
      },
    ],
  },
  {
    id: 'daycare_bag',
    nameEn: 'Daycare / Nursery Bag',
    nameZh: '託兒所／返學日用袋',
    descEn: 'Daily pack list for nursery drop-off.',
    descZh: '每日返託兒所必備衣物、奶樽及用品。',
    icon: 'baby',
    behavior: 'packing',
    sections: ['baby', 'feeding', 'hygiene'],
    starterItems: [
      {
        name: 'Labelled Spare Outfits (2 Sets)',
        nameEn: 'Labelled Spare Outfits (2 Sets)',
        nameZh: '貼名牌後備衫褲（2套）',
        category: 'baby',
        stage: '6–9m',
        qtyOwned: 0,
        qtyTarget: 2,
        unit: 'sets',
        status: 'not_packed',
        priority: 'high',
      },
      {
        name: 'Labelled Milk Bottles / Sippy Cup',
        nameEn: 'Labelled Milk Bottles / Sippy Cup',
        nameZh: '貼名牌奶樽／學飲杯',
        category: 'feeding',
        stage: '6–9m',
        qtyOwned: 0,
        qtyTarget: 2,
        unit: 'bottles',
        status: 'not_packed',
        priority: 'high',
      },
      {
        name: 'Nappies, Barrier Cream & Wet Bag',
        nameEn: 'Nappies, Barrier Cream & Wet Bag',
        nameZh: '尿片、護臀膏及防水濕衣袋',
        category: 'hygiene',
        stage: '6–9m',
        qtyOwned: 0,
        qtyTarget: 1,
        unit: 'sets',
        status: 'not_packed',
        priority: 'high',
      },
    ],
  },
  {
    id: 'gift_registry',
    nameEn: 'Baby Shower / Gift Wishlist',
    nameZh: '百日宴／禮物願望清單',
    descEn: 'Track gifts to request or buy later.',
    descZh: '記錄親友送禮建議或遲啲再買嘅清單。',
    icon: 'gift',
    behavior: 'shopping',
    starterItems: [
      {
        name: 'Play Gym & Tummy Time Mat',
        nameEn: 'Play Gym & Tummy Time Mat',
        nameZh: '遊戲地墊及健力架',
        category: 'gear',
        stage: '0–6m',
        qtyOwned: 0,
        qtyTarget: 1,
        unit: 'pcs',
        status: 'to_buy',
        priority: 'medium',
      },
      {
        name: 'Baby Carrier / Ergonomic Sling',
        nameEn: 'Baby Carrier / Ergonomic Sling',
        nameZh: '人體工學嬰兒揹帶',
        category: 'gear',
        stage: '0–6m',
        qtyOwned: 0,
        qtyTarget: 1,
        unit: 'pcs',
        status: 'to_buy',
        priority: 'high',
      },
    ],
  },
];

export type CreateCustomListInput = {
  name: string;
  nameEn?: string;
  nameZh?: string;
  icon: ChecklistIconKey;
  behavior: ListBehavior;
  sections?: string[];
  existingCount?: number;
  starterItems?: Array<Omit<ChecklistItemInput, 'listType'>>;
  locale?: string;
};

export function createCustomList(input: CreateCustomListInput): {
  list: ChecklistDefinition;
  starterItems: ChecklistItem[];
} {
  const now = new Date().toISOString();
  const id = genListId();
  const cleanedSections =
    input.behavior === 'packing' && input.sections && input.sections.length > 0
      ? Array.from(new Set(input.sections.map((s) => s.trim()).filter(Boolean)))
      : undefined;

  const list: ChecklistDefinition = {
    id,
    name: input.name.trim(),
    ...(input.nameEn?.trim() ? { nameEn: input.nameEn.trim() } : {}),
    ...(input.nameZh?.trim() ? { nameZh: input.nameZh.trim() } : {}),
    icon: input.icon,
    behavior: input.behavior,
    ...(cleanedSections ? { sections: cleanedSections } : {}),
    isBuiltIn: false,
    order: 3 + (input.existingCount ?? 0),
    createdAt: now,
  };

  const isZh =
    input.locale === 'zh-HK' ||
    input.locale === 'zh-Hant' ||
    Boolean(input.locale?.startsWith('zh'));

  const starterItems = (input.starterItems ?? []).map((seed) =>
    createChecklistItem({
      ...seed,
      listType: id,
      name: isZh && seed.nameZh ? seed.nameZh : seed.nameEn ?? seed.name,
      status: seed.status ?? defaultStatusForBehavior(input.behavior),
      updatedAt: now,
    })
  );

  return { list, starterItems };
}

export function deleteCustomList(
  customLists: readonly ChecklistDefinition[],
  items: readonly ChecklistItem[],
  listId: string
): {
  deleted: boolean;
  customLists: ChecklistDefinition[];
  items: ChecklistItem[];
  removedCount: number;
} {
  if (listId === 'inventory' || listId === 'missing' || listId === 'hospital_bag') {
    return {
      deleted: false,
      customLists: [...customLists],
      items: [...items],
      removedCount: 0,
    };
  }
  const exists = customLists.some((l) => l.id === listId);
  if (!exists) {
    return {
      deleted: false,
      customLists: [...customLists],
      items: [...items],
      removedCount: 0,
    };
  }
  const nextLists = customLists.filter((l) => l.id !== listId);
  const nextItems = items.filter((i) => i.listType !== listId);
  return {
    deleted: true,
    customLists: nextLists,
    items: nextItems,
    removedCount: items.length - nextItems.length,
  };
}
