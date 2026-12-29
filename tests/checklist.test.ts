import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  bulkMoveOrCopy,
  bulkUpdatePriority,
  bulkUpdateStatus,
  deleteItemsWithSnapshot,
  duplicateChecklist,
  formatChecklistAsText,
  loadPreset,
  pruneSelectedIds,
  reorderChecklistItems,
  restoreDeleted,
  selectRange,
  toggleSelectAllVisible,
} from '../src/core/checklist/bulk.ts';
import {
  computeListScorecard,
  createCustomList,
  CUSTOM_LIST_TEMPLATES,
  deleteCustomList,
  getAllChecklistDefinitions,
  getLocalizedListName,
} from '../src/core/checklist/lists.ts';
import {
  addInventoryToHospitalBag,
  adjustItemQuantity,
  computeScorecards,
  createChecklistItem,
  cycleItemStatus,
  filterAndSortItems,
  getLocalizedItemName,
  promoteInventoryToMissing,
  promoteMissingToInventory,
} from '../src/core/checklist/logic.ts';
import {
  autoMapCsvColumns,
  exportChecklistCsv,
  exportChecklistJson,
  mergeChecklistItems,
  parseChecklistJson,
  parseCsvText,
  UTF8_BOM,
  validateCsvRows,
} from '../src/core/checklist/importExport.ts';
import { buildUkWinterNewbornSeed } from '../src/core/checklist/seed.ts';

describe('Checklist status transitions & quantity stepping', () => {
  it('auto-updates inventory status when stepping qtyOwned', () => {
    const item = createChecklistItem({
      listType: 'inventory',
      name: 'First Size Sleepsuits',
      qtyOwned: 2,
      qtyTarget: 2,
      status: 'owned',
    });

    const low = adjustItemQuantity(item, -1);
    assert.equal(low.qtyOwned, 1);
    assert.equal(low.status, 'low_stock');

    const out = adjustItemQuantity(low, -1);
    assert.equal(out.qtyOwned, 0);
    assert.equal(out.status, 'out_of_stock');

    // Never drops below 0
    const clamped = adjustItemQuantity(out, -5);
    assert.equal(clamped.qtyOwned, 0);

    // Stepping back up to target restores owned
    const restocked = adjustItemQuantity(adjustItemQuantity(clamped, 1), 1);
    assert.equal(restocked.qtyOwned, 2);
    assert.equal(restocked.status, 'owned');
  });

  it('cycles statuses strictly within each list type', () => {
    const bag = createChecklistItem({
      listType: 'hospital_bag',
      name: 'Maternity Pads',
      category: 'mum',
      status: 'not_packed',
    });
    const prepared = cycleItemStatus(bag);
    assert.equal(prepared.status, 'prepared');
    const packed = cycleItemStatus(prepared);
    assert.equal(packed.status, 'packed');
    const wrapped = cycleItemStatus(packed);
    assert.equal(wrapped.status, 'not_packed');
  });
});

describe('One-click move / promote workflows', () => {
  it('copies or moves a low_stock/out_of_stock inventory item to Missing / To Buy', () => {
    const inv = createChecklistItem({
      listType: 'inventory',
      name: 'Fitted Crib Sheets',
      category: 'bedding',
      stage: '0–6m',
      qtyOwned: 0,
      qtyTarget: 4,
      status: 'out_of_stock',
      priority: 'medium',
    });

    // Copy keeps inventory record and creates high-priority Missing item
    const copied = promoteInventoryToMissing([inv], inv.id, 'copy');
    assert.equal(copied.items.length, 2);
    assert.ok(copied.targetItem);
    assert.equal(copied.targetItem.listType, 'missing');
    assert.equal(copied.targetItem.status, 'to_buy');
    assert.equal(copied.targetItem.priority, 'high');
    assert.equal(copied.targetItem.qtyTarget, 4);

    // Move converts the inventory item to Missing
    const moved = promoteInventoryToMissing([inv], inv.id, 'move');
    assert.equal(moved.items.length, 1);
    assert.equal(moved.items[0]?.listType, 'missing');
    assert.equal(moved.items[0]?.status, 'to_buy');
  });

  it('marks Missing item purchased and auto-increments matching Inventory qtyOwned', () => {
    const inv = createChecklistItem({
      listType: 'inventory',
      name: 'Cotton Bibs',
      category: 'feeding',
      stage: '0–6m',
      qtyOwned: 5,
      qtyTarget: 8,
      status: 'low_stock',
    });
    const missing = createChecklistItem({
      listType: 'missing',
      name: 'Cotton Bibs',
      category: 'feeding',
      stage: '0–6m',
      qtyOwned: 0,
      qtyTarget: 3,
      status: 'to_buy',
    });

    const res = promoteMissingToInventory([inv, missing], missing.id);
    const updatedMissing = res.items.find((i) => i.id === missing.id);
    const updatedInv = res.items.find((i) => i.id === inv.id);

    assert.equal(updatedMissing?.status, 'purchased');
    assert.equal(updatedInv?.qtyOwned, 8);
    assert.equal(updatedInv?.status, 'owned');
  });

  it('adds an Inventory item to Hospital Bag without losing the inventory record', () => {
    const inv = createChecklistItem({
      listType: 'inventory',
      name: 'Cotton Muslin Cloths',
      nameEn: 'Cotton Muslin Cloths',
      nameZh: '純棉莎巾',
      category: 'feeding',
      stage: 'General',
      qtyOwned: 12,
      qtyTarget: 12,
      status: 'owned',
    });

    const first = addInventoryToHospitalBag([inv], inv.id, 'baby');
    assert.equal(first.alreadyExists, false);
    assert.equal(first.items.length, 2);
    assert.ok(first.items.some((i) => i.id === inv.id && i.listType === 'inventory'));
    assert.equal(first.bagItem?.listType, 'hospital_bag');
    assert.equal(first.bagItem?.category, 'baby');
    assert.equal(first.bagItem?.status, 'not_packed');

    // Second tap detects duplicate cleanly
    const second = addInventoryToHospitalBag(first.items, inv.id, 'baby');
    assert.equal(second.alreadyExists, true);
    assert.equal(second.items.length, 2);
  });
});

describe('Localization & custom user name preservation', () => {
  it('switches seeded item labels between en and zh-HK while preserving custom names', () => {
    const seed = buildUkWinterNewbornSeed('en');
    const sleepsuit = seed.find((i) => i.nameEn === 'First Size Zip Sleepsuits');
    assert.ok(sleepsuit);
    assert.equal(getLocalizedItemName(sleepsuit, 'en'), 'First Size Zip Sleepsuits');
    assert.equal(getLocalizedItemName(sleepsuit, 'zh-HK'), '初生碼拉鍊連身衫');

    // User customizes the name -> preserved across both locales
    const edited = { ...sleepsuit, name: 'Next 2-Way Zip Sleepsuit (Blue)' };
    assert.equal(getLocalizedItemName(edited, 'en'), 'Next 2-Way Zip Sleepsuit (Blue)');
    assert.equal(getLocalizedItemName(edited, 'zh-HK'), 'Next 2-Way Zip Sleepsuit (Blue)');
  });

  it('computes accurate scorecards and filters across seed data', () => {
    const seed = buildUkWinterNewbornSeed('zh-HK');
    const scores = computeScorecards(seed);
    assert.ok(scores.inventory.total > 0);
    assert.ok(scores.missing.highPriority > 0);
    assert.ok(scores.hospitalBag.total > 0);
    assert.ok(scores.hospitalBag.bySection.documents.total > 0);
    assert.ok(scores.hospitalBag.bySection.mum.total > 0);
    assert.ok(scores.hospitalBag.bySection.baby.total > 0);
    assert.ok(scores.hospitalBag.bySection.partner.total > 0);

    const filtered = filterAndSortItems(
      seed,
      { listType: 'inventory', query: '莎巾' },
      'zh-HK'
    );
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]?.nameEn, 'Cotton Muslin Cloths');
  });
});

describe('JSON Import & Export (schemaVersion: 1)', () => {
  it('round-trips JSON export/import and parses the sample JSON fixture', () => {
    const seed = buildUkWinterNewbornSeed('zh-HK');
    const json = exportChecklistJson(seed, {
      language: 'zh-HK',
      customCategories: ['postpartum'],
    });
    const parsed = parseChecklistJson(json);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.data.schemaVersion, 2);
    assert.equal(parsed.data.items.length, seed.length);
    assert.deepEqual(parsed.data.customCategories, ['postpartum']);

    // Verify backward-compatible sample v1 fixture file
    const fixturePath = resolve('fixtures/sample-checklist-export.json');
    const fixtureParsed = parseChecklistJson(readFileSync(fixturePath, 'utf8'));
    assert.equal(fixtureParsed.ok, true);
    if (!fixtureParsed.ok) return;
    assert.equal(fixtureParsed.data.schemaVersion, 1);
    assert.equal(fixtureParsed.data.items.length, 7);
  });

  it('rejects unsupported schemaVersion and invalid JSON', () => {
    const badJson = parseChecklistJson('{not-valid');
    assert.equal(badJson.ok, false);
    if (!badJson.ok) assert.equal(badJson.error, 'parse');

    const badVer = parseChecklistJson(
      JSON.stringify({ format: 'babywise-checklist', schemaVersion: 99, items: [] })
    );
    assert.equal(badVer.ok, false);
    if (!badVer.ok) assert.equal(badVer.error, 'unsupported_version');
  });

  it('supports Merge vs Replace modes', () => {
    const a = createChecklistItem({
      id: 'id-1',
      listType: 'inventory',
      name: 'Muslin Cloths',
      qtyOwned: 4,
      qtyTarget: 8,
    });
    const aUpdated = { ...a, qtyOwned: 8, status: 'owned' as const };
    const b = createChecklistItem({
      id: 'id-2',
      listType: 'missing',
      name: 'Nappies',
      qtyOwned: 0,
      qtyTarget: 2,
    });

    const merged = mergeChecklistItems([a], [aUpdated, b], 'merge');
    assert.equal(merged.items.length, 2);
    assert.equal(merged.updated, 1);
    assert.equal(merged.added, 1);
    assert.equal(merged.items.find((i) => i.id === 'id-1')?.qtyOwned, 8);

    const replaced = mergeChecklistItems([a], [b], 'replace');
    assert.equal(replaced.items.length, 1);
    assert.equal(replaced.items[0]?.id, 'id-2');
  });
});

describe('CSV Export (UTF-8 BOM) & CSV Import validation', () => {
  it('exports UTF-8 with BOM and escapes commas/quotes cleanly', () => {
    const item = createChecklistItem({
      listType: 'inventory',
      name: '連身衫, "Winter" Pack',
      notes: 'Line 1, "quoted"',
      qtyOwned: 3,
      qtyTarget: 5,
    });
    const csv = exportChecklistCsv([item], { includeBom: true });
    assert.ok(csv.startsWith(UTF8_BOM));

    const table = parseCsvText(csv);
    const mapping = autoMapCsvColumns(table.headers);
    const validated = validateCsvRows(table.rows, mapping);
    assert.equal(validated.errors.length, 0);
    assert.equal(validated.validItems.length, 1);
    assert.equal(validated.validItems[0]?.name, '連身衫, "Winter" Pack');
    assert.equal(validated.validItems[0]?.notes, 'Line 1, "quoted"');
  });

  it('parses the sample CSV fixture with zero errors', () => {
    const fixturePath = resolve('fixtures/sample-checklist-export.csv');
    const raw = readFileSync(fixturePath, 'utf8');
    assert.ok(raw.startsWith(UTF8_BOM));
    const table = parseCsvText(raw);
    const mapping = autoMapCsvColumns(table.headers);
    const validated = validateCsvRows(table.rows, mapping);
    assert.equal(validated.errors.length, 0);
    assert.equal(validated.validItems.length, 5);
  });

  it('reports clear validation errors for malformed CSV rows', () => {
    const malformedCsv = [
      'listType,name,qtyOwned,qtyTarget,status,priority',
      'inventory,Good Item,2,4,low_stock,high',
      'inventory,,1,2,owned,medium',
      'unknown_list,Bad List,1,2,owned,medium',
      'inventory,Bad Qty,-3,2,owned,medium',
      'inventory,Bad Status,1,2,not_a_real_status,medium',
      'inventory,Bad Priority,1,2,owned,urgent',
    ].join('\n');

    const table = parseCsvText(malformedCsv);
    const mapping = autoMapCsvColumns(table.headers);
    const validated = validateCsvRows(table.rows, mapping);

    assert.equal(validated.validItems.length, 1);
    assert.equal(validated.errors.length, 5);
    assert.deepEqual(
      validated.errors.map((e) => e.field),
      ['name', 'listType', 'qtyOwned', 'status', 'priority']
    );
  });
});

describe('Phase 2: Default List Presets & Duplicate Prevention', () => {
  it('appends only new items and skips duplicates in append mode (even across en / zh-HK)', () => {
    const first = loadPreset([], 'inventory', 'append', 'en');
    assert.ok(first.added > 0);
    assert.equal(first.skipped, 0);

    // Re-loading the same tab in zh-HK must skip all existing items (0 duplicates added)
    const second = loadPreset(first.items, 'inventory', 'append', 'zh-HK');
    assert.equal(second.added, 0);
    assert.equal(second.skipped, first.added);
    assert.equal(second.items.length, first.items.length);

    // Deleting 2 items then re-loading in append mode adds back only those 2
    const trimmed = first.items.slice(2);
    const third = loadPreset(trimmed, 'inventory', 'append', 'en');
    assert.equal(third.added, 2);
    assert.equal(third.skipped, first.added - 2);
    assert.equal(third.items.length, first.items.length);
  });

  it('replace_tab clears only the active tab while preserving other tabs', () => {
    const customInv = createChecklistItem({
      listType: 'inventory',
      name: 'My Custom Inventory Item',
    });
    const customBag = createChecklistItem({
      listType: 'hospital_bag',
      name: 'My Custom Bag Item',
      category: 'mum',
    });

    const res = loadPreset([customInv, customBag], 'inventory', 'replace_tab', 'en');
    // Custom inventory item replaced by preset
    assert.equal(
      res.items.some((i) => i.id === customInv.id),
      false
    );
    // Hospital bag item untouched
    assert.equal(
      res.items.some((i) => i.id === customBag.id),
      true
    );
  });
});

describe('Phase 2: Multi-Select & Select All with Active Filters', () => {
  it('Select All selects only currently filtered/visible items and prunes hidden IDs', () => {
    const seed = buildUkWinterNewbornSeed('en');
    const allInv = filterAndSortItems(seed, { listType: 'inventory' }, 'en');
    const winterFiltered = filterAndSortItems(
      seed,
      { listType: 'inventory', query: 'sleepsuit' },
      'en'
    );
    assert.ok(winterFiltered.length > 0 && winterFiltered.length < allInv.length);

    const visibleIds = winterFiltered.map((i) => i.id);
    const selected = toggleSelectAllVisible(new Set(), visibleIds);
    assert.equal(selected.size, visibleIds.length);
    for (const id of visibleIds) {
      assert.equal(selected.has(id), true);
    }

    // Narrowing filter prunes stale IDs so hidden items cannot be accidentally deleted
    const narrower = visibleIds.slice(0, 1);
    const pruned = pruneSelectedIds(selected, narrower);
    assert.equal(pruned.size, 1);
    assert.equal(pruned.has(narrower[0]!), true);

    // Toggling Select All again deselects all visible items
    const deselected = toggleSelectAllVisible(pruned, narrower);
    assert.equal(deselected.size, 0);
  });

  it('supports Shift-click range selection across visible items', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const ranged = selectRange(new Set(['b']), ids, 'b', 'd');
    assert.deepEqual([...ranged].toSorted(), ['b', 'c', 'd']);
  });
});

describe('Phase 2: Bulk Actions, Safe Delete & Exact Undo', () => {
  it('bulk updates status, priority, and cross-list move/copy', () => {
    const a = createChecklistItem({
      id: 'm1',
      listType: 'missing',
      name: 'Nappies',
      priority: 'low',
      status: 'to_buy',
      qtyTarget: 2,
    });
    const b = createChecklistItem({
      id: 'm2',
      listType: 'missing',
      name: 'Wipes',
      priority: 'low',
      status: 'to_buy',
      qtyTarget: 3,
    });
    const ids = new Set(['m1', 'm2']);

    const hi = bulkUpdatePriority([a, b], ids, 'high');
    assert.ok(hi.every((i) => i.priority === 'high'));

    const later = bulkUpdateStatus(hi, ids, 'buy_later');
    assert.ok(later.every((i) => i.status === 'buy_later'));

    const movedToInv = bulkMoveOrCopy(later, new Set(['m1']), 'inventory', 'move');
    assert.equal(movedToInv.some((i) => i.id === 'm1'), false);
    assert.equal(
      movedToInv.some((i) => i.listType === 'inventory' && i.name === 'Nappies'),
      true
    );
  });

  it('bulk delete + Undo restores exact deleted items with original IDs, order, and metadata', () => {
    const items = [
      createChecklistItem({ id: 'i1', listType: 'inventory', name: 'Item 1', notes: 'n1' }),
      createChecklistItem({ id: 'i2', listType: 'inventory', name: 'Item 2', notes: 'n2' }),
      createChecklistItem({ id: 'i3', listType: 'inventory', name: 'Item 3', notes: 'n3' }),
      createChecklistItem({ id: 'i4', listType: 'inventory', name: 'Item 4', notes: 'n4' }),
    ];

    const toDelete = new Set(['i2', 'i4']);
    const { items: remaining, snapshot } = deleteItemsWithSnapshot(items, toDelete);

    assert.deepEqual(
      remaining.map((i) => i.id),
      ['i1', 'i3']
    );
    assert.equal(snapshot.count, 2);

    const restored = restoreDeleted(remaining, snapshot);
    assert.deepEqual(
      restored.map((i) => i.id),
      ['i1', 'i2', 'i3', 'i4']
    );
    assert.equal(restored[1]?.notes, 'n2');
    assert.equal(restored[3]?.notes, 'n4');
  });
});

describe('Phase 3: Generalized ChecklistDefinition, Custom Lists & Wizard', () => {
  it('creates custom lists from wizard templates with localized names & starter items', () => {
    const travelTpl = CUSTOM_LIST_TEMPLATES.find((t) => t.id === 'travel_bag');
    assert.ok(travelTpl);

    const { list, starterItems } = createCustomList({
      name: travelTpl.nameEn,
      nameEn: travelTpl.nameEn,
      nameZh: travelTpl.nameZh,
      icon: travelTpl.icon,
      behavior: travelTpl.behavior,
      sections: travelTpl.sections,
      starterItems: travelTpl.starterItems,
      locale: 'zh-HK',
    });

    assert.equal(list.behavior, 'packing');
    assert.equal(list.isBuiltIn, false);
    assert.equal(getLocalizedListName(list, 'en'), 'Travel / Weekend Bag');
    assert.equal(getLocalizedListName(list, 'zh-HK'), 'BB 外出／旅行袋');
    assert.equal(starterItems.length, travelTpl.starterItems.length);
    assert.ok(starterItems.every((i) => i.listType === list.id));

    const allDefs = getAllChecklistDefinitions([list]);
    assert.equal(allDefs.length, 4);

    const sc = computeListScorecard(starterItems, list);
    assert.equal(sc.total, starterItems.length);
    assert.equal(sc.primary, 0);
    assert.ok(sc.bySection.documents && sc.bySection.documents.total > 0);
  });

  it('cycles todo/done statuses on simple checklist custom lists and protects built-in lists from deletion', () => {
    const { list } = createCustomList({
      name: 'Nursery Tasks',
      icon: 'home',
      behavior: 'checklist',
    });
    const task = createChecklistItem({
      listType: list.id,
      name: 'Assemble Cot',
      status: 'todo',
    });

    const doneTask = cycleItemStatus(task, undefined, 'checklist');
    assert.equal(doneTask.status, 'done');
    const reopened = cycleItemStatus(doneTask, undefined, 'checklist');
    assert.equal(reopened.status, 'todo');

    // Built-in list cannot be deleted
    const protectedRes = deleteCustomList([list], [task], 'inventory');
    assert.equal(protectedRes.deleted, false);

    // Custom list deletes cleanly along with its items
    const delRes = deleteCustomList([list], [task], list.id);
    assert.equal(delRes.deleted, true);
    assert.equal(delRes.customLists.length, 0);
    assert.equal(delRes.items.length, 0);
    assert.equal(delRes.removedCount, 1);
  });

  it('round-trips customLists in schemaVersion 2 JSON export/import', () => {
    const { list, starterItems } = createCustomList({
      name: 'Daycare Bag',
      icon: 'baby',
      behavior: 'packing',
      sections: ['clothes', 'feeding'],
      starterItems: [
        { name: 'Spare Outfit', category: 'clothes', status: 'not_packed' },
      ],
    });

    const json = exportChecklistJson(starterItems, {
      language: 'en',
      customLists: [list],
    });
    const parsed = parseChecklistJson(json);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.data.schemaVersion, 2);
    assert.equal(parsed.data.customLists?.length, 1);
    assert.equal(parsed.data.customLists?.[0]?.name, 'Daycare Bag');
    assert.deepEqual(parsed.data.customLists?.[0]?.sections, ['clothes', 'feeding']);
  });
});

describe('Phase 4: Custom Sort Reorder, Duplicate List & Copy as Text', () => {
  it('reorders items via drag-and-drop and preserves custom sort order', () => {
    const a = createChecklistItem({ id: 'a', listType: 'inventory', name: 'A' });
    const b = createChecklistItem({ id: 'b', listType: 'inventory', name: 'B' });
    const c = createChecklistItem({ id: 'c', listType: 'inventory', name: 'C' });

    const reordered = reorderChecklistItems([a, b, c], ['a', 'b', 'c'], 'c', 'a');
    const sorted = filterAndSortItems(
      reordered,
      { listType: 'inventory', sortBy: 'custom' },
      'en'
    );
    assert.deepEqual(
      sorted.map((i) => i.id),
      ['c', 'a', 'b']
    );
  });

  it('duplicates a list with all items and formats a shareable plain-text checklist', () => {
    const seed = buildUkWinterNewbornSeed('zh-HK');
    const bagDef = getAllChecklistDefinitions([]).find((l) => l.id === 'hospital_bag');
    assert.ok(bagDef);

    const { list: copyDef, clonedItems } = duplicateChecklist(bagDef, seed, {
      locale: 'zh-HK',
      copySuffix: '（副本）',
    });
    assert.equal(copyDef.name, '走佬袋清單（副本）');
    assert.equal(copyDef.behavior, 'packing');
    assert.ok(clonedItems.length > 0);
    assert.ok(clonedItems.every((i) => i.listType === copyDef.id));

    const text = formatChecklistAsText(bagDef, seed, { locale: 'zh-HK' });
    assert.ok(text.includes('走佬袋清單'));
    assert.ok(text.includes('[x]') || text.includes('[ ]'));
    assert.ok(text.includes('## documents'));
  });
});
