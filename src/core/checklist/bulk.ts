import {
  addInventoryToHospitalBag,
  createChecklistItem,
  defaultCategoryForList,
  defaultStatusForList,
  getLocalizedItemName,
  promoteInventoryToMissing,
  promoteMissingToInventory,
} from './logic.ts';
import { createCustomList, getLocalizedListName } from './lists.ts';
import { buildTabPreset, buildUkWinterNewbornSeed } from './seed.ts';
import type {
  ChecklistDefinition,
  ChecklistItem,
  ChecklistListType,
  ChecklistPriority,
  ChecklistStatus,
  ListBehavior,
} from './types.ts';

export type PresetLoadMode = 'append' | 'replace_tab' | 'reset_all';

export type PresetLoadResult = {
  items: ChecklistItem[];
  added: number;
  skipped: number;
};

function itemDedupKeys(item: ChecklistItem): string[] {
  const stage = item.stage.trim().toLowerCase();
  const names = [item.name, item.nameEn, item.nameZh]
    .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
    .map((n) => n.trim().toLowerCase());
  const uniqueNames = Array.from(new Set(names));
  return uniqueNames.map((n) => `${item.listType}::${stage}::${n}`);
}

export function loadPreset(
  existing: ChecklistItem[],
  listType: ChecklistListType,
  mode: PresetLoadMode,
  locale = 'en'
): PresetLoadResult {
  if (mode === 'reset_all') {
    const presetAll = buildUkWinterNewbornSeed(locale);
    return { items: presetAll, added: presetAll.length, skipped: 0 };
  }

  const preset = buildTabPreset(listType, locale);

  if (mode === 'replace_tab') {
    const keptOtherTabs = existing.filter((i) => i.listType !== listType);
    return {
      items: [...preset, ...keptOtherTabs],
      added: preset.length,
      skipped: 0,
    };
  }

  const existingKeys = new Set<string>();
  for (const item of existing) {
    if (item.listType !== listType) continue;
    for (const k of itemDedupKeys(item)) {
      existingKeys.add(k);
    }
  }

  const toAdd: ChecklistItem[] = [];
  let skipped = 0;
  for (const candidate of preset) {
    const keys = itemDedupKeys(candidate);
    if (keys.some((k) => existingKeys.has(k))) {
      skipped += 1;
    } else {
      toAdd.push(candidate);
      for (const k of keys) existingKeys.add(k);
    }
  }

  return {
    items: [...toAdd, ...existing],
    added: toAdd.length,
    skipped,
  };
}

// ── Multi-Select Helpers ─────────────────────────────────────────────────────

export function toggleSelectAllVisible(
  selectedIds: ReadonlySet<string>,
  visibleIds: readonly string[]
): Set<string> {
  if (visibleIds.length === 0) return new Set();
  const allSelected = visibleIds.every((id) => selectedIds.has(id));
  if (allSelected) {
    const next = new Set(selectedIds);
    for (const id of visibleIds) next.delete(id);
    return next;
  }
  const next = new Set(selectedIds);
  for (const id of visibleIds) next.add(id);
  return next;
}

export function pruneSelectedIds(
  selectedIds: ReadonlySet<string>,
  visibleIds: readonly string[]
): Set<string> {
  if (selectedIds.size === 0) return new Set();
  const visibleSet = new Set(visibleIds);
  const next = new Set<string>();
  for (const id of selectedIds) {
    if (visibleSet.has(id)) next.add(id);
  }
  return next;
}

export function selectRange(
  selectedIds: ReadonlySet<string>,
  visibleIds: readonly string[],
  anchorId: string | null,
  targetId: string
): Set<string> {
  const next = new Set(selectedIds);
  if (!anchorId) {
    next.add(targetId);
    return next;
  }
  const a = visibleIds.indexOf(anchorId);
  const b = visibleIds.indexOf(targetId);
  if (a < 0 || b < 0) {
    next.add(targetId);
    return next;
  }
  const [start, end] = a <= b ? [a, b] : [b, a];
  for (let i = start; i <= end; i++) {
    const id = visibleIds[i];
    if (id) next.add(id);
  }
  return next;
}

// ── Bulk Updates & Move / Copy ───────────────────────────────────────────────

export function bulkUpdateStatus(
  items: ChecklistItem[],
  ids: ReadonlySet<string>,
  status: ChecklistStatus,
  now = new Date().toISOString()
): ChecklistItem[] {
  if (ids.size === 0) return items;
  return items.map((item) => {
    if (!ids.has(item.id)) return item;
    let qtyOwned = item.qtyOwned;
    if (status === 'packed') qtyOwned = Math.max(item.qtyOwned, item.qtyTarget);
    if (status === 'not_packed') qtyOwned = 0;
    if (status === 'out_of_stock') qtyOwned = 0;
    return { ...item, status, qtyOwned, updatedAt: now };
  });
}

export function bulkUpdatePriority(
  items: ChecklistItem[],
  ids: ReadonlySet<string>,
  priority: ChecklistPriority,
  now = new Date().toISOString()
): ChecklistItem[] {
  if (ids.size === 0) return items;
  return items.map((item) =>
    ids.has(item.id) ? { ...item, priority, updatedAt: now } : item
  );
}

export function bulkMoveOrCopy(
  items: ChecklistItem[],
  ids: ReadonlySet<string>,
  targetList: ChecklistListType,
  action: 'move' | 'copy',
  now = new Date().toISOString(),
  targetBehavior?: ListBehavior,
  targetDefaultCategory?: string
): ChecklistItem[] {
  if (ids.size === 0) return items;
  const selectedList = items.filter((i) => ids.has(i.id));
  let next = [...items];

  for (const src of selectedList) {
    if (src.listType === targetList) continue;

    if (src.listType === 'inventory' && targetList === 'missing') {
      next = promoteInventoryToMissing(next, src.id, action, now).items;
    } else if (src.listType === 'missing' && targetList === 'inventory') {
      next = promoteMissingToInventory(next, src.id, {
        removeFromMissing: action === 'move',
        now,
      }).items;
    } else if (src.listType === 'inventory' && targetList === 'hospital_bag') {
      next = addInventoryToHospitalBag(next, src.id, 'baby', now).items;
      if (action === 'move') {
        next = next.filter((i) => i.id !== src.id);
      }
    } else {
      const targetCategory =
        targetDefaultCategory ??
        (targetList === 'hospital_bag'
          ? 'baby'
          : src.listType === 'hospital_bag'
            ? defaultCategoryForList(targetList)
            : src.category);
      const targetStatus = defaultStatusForList(targetList, targetBehavior);
      if (action === 'move') {
        next = next.map((i) =>
          i.id === src.id
            ? {
                ...i,
                listType: targetList,
                category: targetCategory,
                status: targetStatus,
                updatedAt: now,
              }
            : i
        );
      } else {
        const clone = createChecklistItem({
          listType: targetList,
          name: src.name,
          nameEn: src.nameEn,
          nameZh: src.nameZh,
          category: targetCategory,
          stage: src.stage,
          qtyOwned:
            targetBehavior === 'inventory' || targetList === 'inventory'
              ? Math.max(1, src.qtyOwned)
              : 0,
          qtyTarget: src.qtyTarget,
          unit: src.unit,
          status: targetStatus,
          priority: src.priority,
          season: src.season,
          notes: src.notes,
          updatedAt: now,
        });
        next = [clone, ...next];
      }
    }
  }

  return next;
}

// ── Safe Delete & Exact Undo Snapshot ────────────────────────────────────────

export type DeletedEntry = {
  item: ChecklistItem;
  index: number;
};

export type DeletedSnapshot = {
  entries: DeletedEntry[];
  count: number;
};

export function deleteItemsWithSnapshot(
  items: ChecklistItem[],
  ids: ReadonlySet<string>
): { items: ChecklistItem[]; snapshot: DeletedSnapshot } {
  const entries: DeletedEntry[] = [];
  const remaining: ChecklistItem[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    if (ids.has(item.id)) {
      entries.push({ item, index: i });
    } else {
      remaining.push(item);
    }
  }

  return {
    items: remaining,
    snapshot: { entries, count: entries.length },
  };
}

export function restoreDeleted(
  currentItems: ChecklistItem[],
  snapshot: DeletedSnapshot | null
): ChecklistItem[] {
  if (!snapshot || snapshot.entries.length === 0) return currentItems;
  const existingIds = new Set(currentItems.map((i) => i.id));
  const next = [...currentItems];

  const sorted = snapshot.entries.toSorted((a, b) => a.index - b.index);
  for (const { item, index } of sorted) {
    if (existingIds.has(item.id)) continue;
    const clampedIdx = Math.min(Math.max(0, index), next.length);
    next.splice(clampedIdx, 0, item);
    existingIds.add(item.id);
  }

  return next;
}

// ── Drag-and-Drop Reorder, Duplicate List & Copy List as Text ────────────────

export function reorderChecklistItems(
  items: ChecklistItem[],
  visibleIds: readonly string[],
  draggedId: string,
  targetId: string,
  now = new Date().toISOString()
): ChecklistItem[] {
  if (draggedId === targetId) return items;
  const fromIdx = visibleIds.indexOf(draggedId);
  const toIdx = visibleIds.indexOf(targetId);
  if (fromIdx < 0 || toIdx < 0) return items;

  const reorderedIds = [...visibleIds];
  const [moved] = reorderedIds.splice(fromIdx, 1);
  if (!moved) return items;
  reorderedIds.splice(toIdx, 0, moved);

  const orderMap = new Map<string, number>();
  reorderedIds.forEach((id, idx) => orderMap.set(id, idx));

  return items.map((item) => {
    const ord = orderMap.get(item.id);
    if (ord === undefined) return item;
    return {
      ...item,
      order: ord,
      updatedAt: item.id === draggedId ? now : item.updatedAt,
    };
  });
}

export function duplicateChecklist(
  sourceDef: ChecklistDefinition,
  allItems: readonly ChecklistItem[],
  opts: {
    locale?: string;
    copySuffix?: string;
    existingCustomCount?: number;
  } = {}
): { list: ChecklistDefinition; clonedItems: ChecklistItem[] } {
  const locale = opts.locale ?? 'en';
  const suffix = opts.copySuffix ?? ' (Copy)';
  const baseName = getLocalizedListName(sourceDef, locale);
  const sourceItems = allItems.filter((i) => i.listType === sourceDef.id);

  const { list, starterItems } = createCustomList({
    name: `${baseName}${suffix}`,
    icon: sourceDef.icon,
    behavior: sourceDef.behavior,
    sections: sourceDef.sections ? [...sourceDef.sections] : undefined,
    existingCount: opts.existingCustomCount ?? 0,
    locale,
    starterItems: sourceItems.map((item, idx) => ({
      name: item.name,
      nameEn: item.nameEn,
      nameZh: item.nameZh,
      category: item.category,
      stage: item.stage,
      qtyOwned: item.qtyOwned,
      qtyTarget: item.qtyTarget,
      unit: item.unit,
      status: item.status,
      priority: item.priority,
      season: item.season,
      notes: item.notes,
      order: item.order ?? idx,
    })),
  });

  return { list, clonedItems: starterItems };
}

export function formatChecklistAsText(
  def: ChecklistDefinition,
  items: readonly ChecklistItem[],
  opts: {
    locale?: string;
    categoryLabel?: (cat: string) => string;
  } = {}
): string {
  const locale = opts.locale ?? 'en';
  const title = getLocalizedListName(def, locale);
  const scoped = items.filter((i) => i.listType === def.id);
  const lines: string[] = [title];

  const formatRow = (item: ChecklistItem): string => {
    const done =
      item.status === 'packed' ||
      item.status === 'done' ||
      item.status === 'purchased' ||
      (def.behavior === 'inventory' &&
        item.status === 'owned' &&
        item.qtyOwned >= item.qtyTarget);
    const mark = done ? '[x]' : '[ ]';
    const label = getLocalizedItemName(item, locale);
    const qty =
      def.behavior === 'checklist'
        ? ''
        : ` (${item.qtyOwned}/${item.qtyTarget}${item.unit ? ` ${item.unit}` : ''})`;
    const note = item.notes ? ` — ${item.notes}` : '';
    return `${mark} ${label}${qty}${note}`;
  };

  if (def.sections && def.sections.length > 0) {
    for (const sec of def.sections) {
      const secItems = scoped.filter((i) => i.category === sec);
      if (secItems.length === 0) continue;
      lines.push('');
      lines.push(`## ${opts.categoryLabel ? opts.categoryLabel(sec) : sec}`);
      for (const item of secItems) lines.push(formatRow(item));
    }
  } else {
    lines.push('');
    for (const item of scoped) lines.push(formatRow(item));
  }

  return lines.join('\n').trim();
}
