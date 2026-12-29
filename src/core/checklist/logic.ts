import {
  CHECKLIST_PRIORITIES,
  CHECKLIST_STATUSES,
  HOSPITAL_BAG_SECTIONS,
  STATUSES_BY_BEHAVIOR,
  STATUSES_BY_LIST,
  type ChecklistFilter,
  type ChecklistItem,
  type ChecklistItemInput,
  type ChecklistListType,
  type ChecklistPriority,
  type ChecklistStatus,
  type HospitalBagSection,
  type ListBehavior,
} from './types.ts';

function genId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultStatusForList(
  listType: ChecklistListType,
  behavior?: ListBehavior
): ChecklistStatus {
  if (behavior === 'inventory' || listType === 'inventory') return 'owned';
  if (behavior === 'shopping' || listType === 'missing') return 'to_buy';
  if (behavior === 'packing' || listType === 'hospital_bag') return 'not_packed';
  if (behavior === 'checklist') return 'todo';
  return 'todo';
}

export function defaultCategoryForList(listType: ChecklistListType): string {
  if (listType === 'hospital_bag') return 'baby';
  return 'sleepsuit';
}

export function isValidListType(v: unknown): v is ChecklistListType {
  return typeof v === 'string' && v.trim().length > 0;
}

export function isValidStatus(v: unknown): v is ChecklistStatus {
  return typeof v === 'string' && (CHECKLIST_STATUSES as readonly string[]).includes(v);
}

export function isValidPriority(v: unknown): v is ChecklistPriority {
  return typeof v === 'string' && (CHECKLIST_PRIORITIES as readonly string[]).includes(v);
}

export function clampQty(n: unknown, fallback = 0): number {
  const num = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
}

export function createChecklistItem(input: ChecklistItemInput): ChecklistItem {
  const listType = isValidListType(input.listType) ? input.listType : 'inventory';
  const qtyOwned = clampQty(input.qtyOwned, listType === 'inventory' ? 1 : 0);
  const qtyTarget = Math.max(
    1,
    clampQty(input.qtyTarget, Math.max(1, qtyOwned || 1))
  );
  const status = isValidStatus(input.status)
    ? input.status
    : defaultStatusForList(listType);
  const priority = isValidPriority(input.priority) ? input.priority : 'medium';

  return {
    id: input.id && input.id.trim() ? input.id.trim() : genId(),
    listType,
    name: input.name.trim(),
    ...(input.nameEn?.trim() ? { nameEn: input.nameEn.trim() } : {}),
    ...(input.nameZh?.trim() ? { nameZh: input.nameZh.trim() } : {}),
    category: (input.category?.trim() || defaultCategoryForList(listType)),
    stage: input.stage?.trim() || 'General',
    qtyOwned,
    qtyTarget,
    ...(input.unit?.trim() ? { unit: input.unit.trim() } : {}),
    status,
    priority,
    ...(input.season?.trim() ? { season: input.season.trim() } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(typeof input.order === 'number' ? { order: input.order } : {}),
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  };
}

/**
 * Resolve item display name for the active locale.
 * - If the user entered a custom name (or edited a seeded item so `name` no
 *   longer matches either `nameEn` or `nameZh`), always show `item.name` verbatim
 *   so custom edits are preserved across language switches.
 * - For untouched bilingual seed items, switch cleanly between `nameZh` and `nameEn`.
 */
export function getLocalizedItemName(item: ChecklistItem, locale: string): string {
  const isZh = locale === 'zh-HK' || locale === 'zh-Hant' || locale.startsWith('zh');
  if (item.nameEn || item.nameZh) {
    const matchesSeed =
      item.name === item.nameEn ||
      item.name === item.nameZh ||
      item.name.trim() === '';
    if (matchesSeed) {
      if (isZh && item.nameZh) return item.nameZh;
      if (!isZh && item.nameEn) return item.nameEn;
    }
  }
  return item.name;
}

/**
 * Step `qtyOwned` by `delta` (clamped at 0).
 * For inventory items, automatically reflects stock level (`out_of_stock` / `low_stock` / `owned`).
 */
export function adjustItemQuantity(
  item: ChecklistItem,
  delta: number,
  now = new Date().toISOString()
): ChecklistItem {
  const nextOwned = Math.max(0, item.qtyOwned + delta);
  let nextStatus = item.status;

  if (item.listType === 'inventory') {
    if (nextOwned === 0) {
      nextStatus = 'out_of_stock';
    } else if (nextOwned < item.qtyTarget) {
      nextStatus = 'low_stock';
    } else {
      nextStatus = 'owned';
    }
  } else if (item.listType === 'hospital_bag') {
    if (nextOwned >= item.qtyTarget && item.status === 'not_packed') {
      nextStatus = 'packed';
    } else if (nextOwned === 0 && item.status === 'packed') {
      nextStatus = 'not_packed';
    }
  }

  return {
    ...item,
    qtyOwned: nextOwned,
    status: nextStatus,
    updatedAt: now,
  };
}

/** Cycle an item's status through the valid statuses for its list/behavior. */
export function cycleItemStatus(
  item: ChecklistItem,
  now = new Date().toISOString(),
  behavior?: ListBehavior
): ChecklistItem {
  const allowed = behavior
    ? STATUSES_BY_BEHAVIOR[behavior]
    : item.listType === 'inventory'
      ? STATUSES_BY_LIST.inventory
      : item.listType === 'missing'
        ? STATUSES_BY_LIST.missing
        : item.listType === 'hospital_bag'
          ? STATUSES_BY_LIST.hospital_bag
          : STATUSES_BY_BEHAVIOR.checklist;
  const idx = allowed.indexOf(item.status);
  const nextStatus =
    allowed[(idx + 1) % allowed.length] ??
    defaultStatusForList(item.listType, behavior);
  return {
    ...item,
    status: nextStatus,
    updatedAt: now,
  };
}

function normalizedKey(item: Pick<ChecklistItem, 'name' | 'nameEn' | 'category' | 'stage'>): string {
  const label = (item.nameEn ?? item.name).trim().toLowerCase();
  return `${label}::${item.category.trim().toLowerCase()}::${item.stage.trim().toLowerCase()}`;
}

/**
 * Promote an inventory item (typically `low_stock` or `out_of_stock`) to the Missing / To Buy list.
 * - `mode === 'copy'`: keeps the inventory item and creates/updates a corresponding Missing item.
 * - `mode === 'move'`: removes the inventory item and moves it to Missing.
 */
export function promoteInventoryToMissing(
  items: ChecklistItem[],
  itemId: string,
  mode: 'copy' | 'move' = 'copy',
  now = new Date().toISOString()
): { items: ChecklistItem[]; targetItem: ChecklistItem | null } {
  const src = items.find((i) => i.id === itemId);
  if (!src) return { items, targetItem: null };

  const shortfall = Math.max(1, src.qtyTarget - src.qtyOwned);
  const nextPriority: ChecklistPriority =
    src.status === 'out_of_stock' || src.qtyOwned === 0 ? 'high' : src.priority;

  if (mode === 'move') {
    const moved: ChecklistItem = {
      ...src,
      listType: 'missing',
      status: 'to_buy',
      priority: nextPriority,
      qtyTarget: shortfall,
      qtyOwned: 0,
      updatedAt: now,
    };
    return {
      items: items.map((i) => (i.id === itemId ? moved : i)),
      targetItem: moved,
    };
  }

  const key = normalizedKey(src);
  const existingMissing = items.find(
    (i) => i.listType === 'missing' && normalizedKey(i) === key
  );

  if (existingMissing) {
    const updated: ChecklistItem = {
      ...existingMissing,
      status: existingMissing.status === 'purchased' ? 'to_buy' : existingMissing.status,
      priority: nextPriority,
      qtyTarget: Math.max(existingMissing.qtyTarget, shortfall),
      updatedAt: now,
    };
    return {
      items: items.map((i) => (i.id === existingMissing.id ? updated : i)),
      targetItem: updated,
    };
  }

  const created = createChecklistItem({
    listType: 'missing',
    name: src.name,
    nameEn: src.nameEn,
    nameZh: src.nameZh,
    category: src.category,
    stage: src.stage,
    qtyOwned: 0,
    qtyTarget: shortfall,
    unit: src.unit,
    status: 'to_buy',
    priority: nextPriority,
    season: src.season,
    notes: src.notes,
    updatedAt: now,
  });

  return {
    items: [created, ...items],
    targetItem: created,
  };
}

/**
 * Mark a Missing / To Buy item as `purchased` and add/increment `qtyOwned` in Current Inventory.
 * - If an inventory item with the same name/category/stage exists, increments its `qtyOwned`
 *   and updates its status (`owned` when target met, `low_stock` otherwise).
 * - Otherwise creates a new Inventory item with `qtyOwned = purchasedQty`.
 * - If `removeFromMissing` is true, removes the Missing item; otherwise marks it `purchased`.
 */
export function promoteMissingToInventory(
  items: ChecklistItem[],
  itemId: string,
  opts: { addQty?: number; removeFromMissing?: boolean; now?: string } = {}
): { items: ChecklistItem[]; inventoryItem: ChecklistItem | null } {
  const now = opts.now ?? new Date().toISOString();
  const src = items.find((i) => i.id === itemId);
  if (!src) return { items, inventoryItem: null };

  const addQty = Math.max(1, clampQty(opts.addQty, src.qtyTarget || 1));
  const key = normalizedKey(src);
  const existingInv = items.find(
    (i) => i.listType === 'inventory' && normalizedKey(i) === key
  );

  let nextItems = opts.removeFromMissing
    ? items.filter((i) => i.id !== itemId)
    : items.map((i) =>
        i.id === itemId
          ? {
              ...i,
              status: 'purchased' as ChecklistStatus,
              qtyOwned: Math.max(i.qtyOwned, addQty),
              updatedAt: now,
            }
          : i
      );

  let inventoryItem: ChecklistItem;
  if (existingInv) {
    const nextOwned = existingInv.qtyOwned + addQty;
    const nextStatus: ChecklistStatus =
      nextOwned >= existingInv.qtyTarget ? 'owned' : 'low_stock';
    inventoryItem = {
      ...existingInv,
      qtyOwned: nextOwned,
      status: nextStatus,
      updatedAt: now,
    };
    nextItems = nextItems.map((i) => (i.id === existingInv.id ? inventoryItem : i));
  } else {
    inventoryItem = createChecklistItem({
      listType: 'inventory',
      name: src.name,
      nameEn: src.nameEn,
      nameZh: src.nameZh,
      category: src.category,
      stage: src.stage,
      qtyOwned: addQty,
      qtyTarget: Math.max(src.qtyTarget, addQty),
      unit: src.unit,
      status: 'owned',
      priority: src.priority,
      season: src.season,
      notes: src.notes,
      updatedAt: now,
    });
    nextItems = [inventoryItem, ...nextItems];
  }

  return { items: nextItems, inventoryItem };
}

/**
 * Add an item from Current Inventory directly to Hospital Bag without removing
 * or modifying the inventory record.
 */
export function addInventoryToHospitalBag(
  items: ChecklistItem[],
  itemId: string,
  section: HospitalBagSection = 'baby',
  now = new Date().toISOString()
): { items: ChecklistItem[]; bagItem: ChecklistItem | null; alreadyExists: boolean } {
  const src = items.find((i) => i.id === itemId);
  if (!src) return { items, bagItem: null, alreadyExists: false };

  const targetSection: HospitalBagSection = (
    HOSPITAL_BAG_SECTIONS as readonly string[]
  ).includes(section)
    ? section
    : 'baby';

  const existingBag = items.find(
    (i) =>
      i.listType === 'hospital_bag' &&
      (i.nameEn ?? i.name).trim().toLowerCase() ===
        (src.nameEn ?? src.name).trim().toLowerCase() &&
      i.category === targetSection
  );

  if (existingBag) {
    return { items, bagItem: existingBag, alreadyExists: true };
  }

  const bagItem = createChecklistItem({
    listType: 'hospital_bag',
    name: src.name,
    nameEn: src.nameEn,
    nameZh: src.nameZh,
    category: targetSection,
    stage: src.stage,
    qtyOwned: 0,
    qtyTarget: Math.min(Math.max(1, src.qtyOwned || 1), Math.max(1, src.qtyTarget || 1)),
    unit: src.unit,
    status: 'not_packed',
    priority: src.priority,
    season: src.season,
    notes: src.notes,
    updatedAt: now,
  });

  return {
    items: [bagItem, ...items],
    bagItem,
    alreadyExists: false,
  };
}

export type ChecklistScorecards = {
  inventory: {
    total: number;
    fullyStocked: number;
    lowOrOut: number;
  };
  missing: {
    total: number;
    highPriority: number;
    toBuy: number;
    purchased: number;
  };
  hospitalBag: {
    total: number;
    packed: number;
    prepared: number;
    notPacked: number;
    bySection: Record<HospitalBagSection, { total: number; packed: number }>;
  };
};

export function computeScorecards(items: ChecklistItem[]): ChecklistScorecards {
  const inv = items.filter((i) => i.listType === 'inventory');
  const mis = items.filter((i) => i.listType === 'missing');
  const bag = items.filter((i) => i.listType === 'hospital_bag');

  const bySection: Record<HospitalBagSection, { total: number; packed: number }> = {
    documents: { total: 0, packed: 0 },
    mum: { total: 0, packed: 0 },
    baby: { total: 0, packed: 0 },
    partner: { total: 0, packed: 0 },
  };

  for (const item of bag) {
    const sec: HospitalBagSection = (
      HOSPITAL_BAG_SECTIONS as readonly string[]
    ).includes(item.category)
      ? (item.category as HospitalBagSection)
      : 'baby';
    bySection[sec].total += 1;
    if (item.status === 'packed') bySection[sec].packed += 1;
  }

  return {
    inventory: {
      total: inv.length,
      fullyStocked: inv.filter(
        (i) => i.status === 'owned' && i.qtyOwned >= i.qtyTarget
      ).length,
      lowOrOut: inv.filter(
        (i) =>
          i.status === 'low_stock' ||
          i.status === 'out_of_stock' ||
          i.qtyOwned < i.qtyTarget
      ).length,
    },
    missing: {
      total: mis.length,
      highPriority: mis.filter(
        (i) => i.priority === 'high' && i.status !== 'purchased'
      ).length,
      toBuy: mis.filter((i) => i.status !== 'purchased').length,
      purchased: mis.filter((i) => i.status === 'purchased').length,
    },
    hospitalBag: {
      total: bag.length,
      packed: bag.filter((i) => i.status === 'packed').length,
      prepared: bag.filter((i) => i.status === 'prepared').length,
      notPacked: bag.filter((i) => i.status === 'not_packed').length,
      bySection,
    },
  };
}

const PRIORITY_RANK: Record<ChecklistPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
  conditional: 3,
};

const STATUS_RANK: Record<ChecklistStatus, number> = {
  out_of_stock: 0,
  missing: 1,
  to_buy: 2,
  low_stock: 3,
  not_packed: 4,
  todo: 5,
  prepared: 6,
  buy_later: 7,
  owned: 8,
  packed: 9,
  done: 10,
  purchased: 11,
};

export function filterAndSortItems(
  items: ChecklistItem[],
  filter: ChecklistFilter,
  locale = 'en'
): ChecklistItem[] {
  const q = (filter.query ?? '').trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (item.listType !== filter.listType) return false;
    if (filter.stage && filter.stage !== 'all' && item.stage !== filter.stage) {
      return false;
    }
    if (
      filter.category &&
      filter.category !== 'all' &&
      item.category !== filter.category
    ) {
      return false;
    }
    if (filter.status && filter.status !== 'all' && item.status !== filter.status) {
      return false;
    }
    if (
      filter.priority &&
      filter.priority !== 'all' &&
      item.priority !== filter.priority
    ) {
      return false;
    }
    if (q) {
      const hay = [
        item.name,
        item.nameEn ?? '',
        item.nameZh ?? '',
        item.category,
        item.stage,
        item.notes ?? '',
        item.season ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sortBy = filter.sortBy ?? 'priority';
  return filtered.toSorted((a, b) => {
    if (sortBy === 'custom') {
      const ao = a.order ?? Number.MAX_SAFE_INTEGER;
      const bo = b.order ?? Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
      return b.updatedAt.localeCompare(a.updatedAt);
    }
    if (sortBy === 'priority') {
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      const sDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      if (sDiff !== 0) return sDiff;
      return getLocalizedItemName(a, locale).localeCompare(
        getLocalizedItemName(b, locale)
      );
    }
    if (sortBy === 'status') {
      const sDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      if (sDiff !== 0) return sDiff;
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    }
    if (sortBy === 'name') {
      return getLocalizedItemName(a, locale).localeCompare(
        getLocalizedItemName(b, locale)
      );
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}
