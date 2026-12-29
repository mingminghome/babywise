import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpDown,
  Backpack,
  Check,
  CheckCircle2,
  CheckSquare,
  Circle,
  ClipboardList,
  Clock,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  Flag,
  GripVertical,
  LayoutGrid,
  Minus,
  MoreVertical,
  Package,
  Plus,
  RotateCcw,
  Rows3,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  bulkMoveOrCopy,
  bulkUpdatePriority,
  bulkUpdateStatus,
  deleteItemsWithSnapshot,
  duplicateChecklist,
  formatChecklistAsText,
  loadPreset,
  reorderChecklistItems,
  restoreDeleted,
  type PresetLoadMode,
} from '../../core/checklist/bulk';
import { copyText } from '../../core/util/clipboard';
import {
  computeListScorecard,
  defaultCategoryForListDef,
  deleteCustomList,
  getAllChecklistDefinitions,
  getLocalizedListName,
  resolveListDefinition,
  statusesForListDef,
} from '../../core/checklist/lists';
import {
  addInventoryToHospitalBag,
  adjustItemQuantity,
  cycleItemStatus,
  filterAndSortItems,
  getLocalizedItemName,
  promoteInventoryToMissing,
  promoteMissingToInventory,
} from '../../core/checklist/logic';
import {
  CHECKLIST_PRIORITIES,
  CHECKLIST_STAGES,
  DEFAULT_INVENTORY_CATEGORIES,
  type ChecklistDefinition,
  type ChecklistItem,
  type ChecklistListType,
  type ChecklistPriority,
  type ChecklistSortBy,
  type ChecklistStatus,
} from '../../core/checklist/types';
import type { AppState } from '../../hooks/useAppState';
import { useChecklistSelection } from '../../hooks/useChecklistSelection';
import { FloatingAddMenu } from '../ui/FloatingAddMenu';
import { ChecklistBulkBar } from './ChecklistBulkBar';
import { ChecklistImportExportSheet } from './ChecklistImportExportSheet';
import { ChecklistItemSheet } from './ChecklistItemSheet';
import { ChecklistPresetSheet } from './ChecklistPresetSheet';
import { ChecklistWizardSheet } from './ChecklistWizardSheet';
import { ListIcon } from './listIcons';

type Props = { state: AppState };

type ClearConfirmKind =
  | 'clear_tab'
  | 'clear_purchased'
  | 'clear_packed'
  | 'clear_done'
  | 'reset_all'
  | 'delete_custom_list'
  | null;

function statusTone(status: ChecklistStatus): 'green' | 'amber' | 'red' | 'neutral' {
  if (
    status === 'owned' ||
    status === 'packed' ||
    status === 'purchased' ||
    status === 'done'
  ) {
    return 'green';
  }
  if (status === 'low_stock' || status === 'prepared' || status === 'to_buy') {
    return 'amber';
  }
  if (status === 'out_of_stock' || status === 'missing') {
    return 'red';
  }
  return 'neutral';
}

function priorityTone(priority: ChecklistPriority): 'red' | 'amber' | 'neutral' {
  if (priority === 'high') return 'red';
  if (priority === 'medium') return 'amber';
  return 'neutral';
}

function StatusGlyph({ status }: { status: ChecklistStatus }) {
  if (
    status === 'owned' ||
    status === 'packed' ||
    status === 'purchased' ||
    status === 'done'
  ) {
    return <Check size={12} strokeWidth={2.6} aria-hidden />;
  }
  if (status === 'out_of_stock' || status === 'missing') {
    return <AlertCircle size={12} strokeWidth={2.4} aria-hidden />;
  }
  if (status === 'low_stock') {
    return <AlertTriangle size={12} strokeWidth={2.4} aria-hidden />;
  }
  if (status === 'prepared' || status === 'to_buy' || status === 'buy_later') {
    return <Clock size={12} strokeWidth={2.3} aria-hidden />;
  }
  return <Circle size={11} strokeWidth={2.3} aria-hidden />;
}

export function ChecklistScreen({ state }: Props) {
  const {
    t,
    setTab,
    settings,
    updateSettings,
    checklistItems,
    replaceChecklistItems,
    checklistCategories,
    addChecklistCategory,
    replaceChecklistCategories,
    checklistCustomLists,
    replaceChecklistCustomLists,
  } = state;

  const isCompact = settings.checklistViewMode === 'compact';

  const toggleViewMode = () => {
    updateSettings({
      ...settings,
      checklistViewMode: isCompact ? 'detailed' : 'compact',
    });
  };

  const allLists = useMemo(
    () => getAllChecklistDefinitions(checklistCustomLists),
    [checklistCustomLists]
  );

  const [activeList, setActiveList] = useState<ChecklistListType>('inventory');
  const activeListDef = useMemo(
    () => resolveListDefinition(allLists, activeList),
    [allLists, activeList]
  );

  const [showFilters, setShowFilters] = useState(false);
  const [showIO, setShowIO] = useState(false);
  const [showPresetSheet, setShowPresetSheet] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [clearConfirm, setClearConfirm] = useState<ClearConfirmKind>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Add / Edit Bottom Sheet state (matches CalendarScreen pattern)
  const [itemSheetOpen, setItemSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ChecklistItem | null>(null);

  // Search, filter & sort state
  const [query, setQuery] = useState('');
  const [filterStage, setFilterStage] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');
  const [sortBy, setSortBy] = useState<ChecklistSortBy>('priority');

  // Single-row delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Drag & drop state
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetItemId, setDropTargetItemId] = useState<string | null>(null);
  const [dropTargetTabId, setDropTargetTabId] = useState<string | null>(null);

  // Touch swipe-to-remove state
  const [swipeId, setSwipeId] = useState<string | null>(null);
  const [swipeX, setSwipeX] = useState(0);
  const swipeRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    locked: 'h' | 'v' | null;
  } | null>(null);

  const selectAllRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const tabsScrollRef = useRef<HTMLDivElement>(null);

  // Close overflow menu on outside click or Escape
  useEffect(() => {
    if (!showMoreMenu) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreMenu(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showMoreMenu]);

  // Keep active tab scrolled into view inside horizontal strip
  useEffect(() => {
    const activeEl = tabsScrollRef.current?.querySelector<HTMLElement>(
      '[aria-selected="true"]'
    );
    activeEl?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [activeListDef.id]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const switchList = (nextId: ChecklistListType) => {
    const nextDef = resolveListDefinition(allLists, nextId);
    setActiveList(nextDef.id);
    setFilterCategory('all');
    setFilterStatus('all');
    setItemSheetOpen(false);
    setEditingItem(null);
    setConfirmDeleteId(null);
    setShowMoreMenu(false);
    setClearConfirm(null);
  };

  const activeScorecard = useMemo(
    () => computeListScorecard(checklistItems, activeListDef),
    [checklistItems, activeListDef]
  );

  const tabCounts = useMemo(() => {
    const map: Record<string, string> = {};
    for (const def of allLists) {
      const sc = computeListScorecard(checklistItems, def);
      if (def.behavior === 'packing' || def.behavior === 'checklist') {
        map[def.id] = `${sc.primary}/${sc.total}`;
      } else if (def.behavior === 'shopping') {
        map[def.id] = String(sc.primary);
      } else {
        map[def.id] = String(sc.total);
      }
    }
    return map;
  }, [allLists, checklistItems]);

  const hasSections =
    Array.isArray(activeListDef.sections) && activeListDef.sections.length > 0;

  const availableCategories = useMemo(() => {
    if (hasSections && activeListDef.sections) {
      return [...activeListDef.sections];
    }
    const fromItems = checklistItems
      .filter((i) => i.listType === activeListDef.id)
      .map((i) => i.category);
    return Array.from(
      new Set([
        ...DEFAULT_INVENTORY_CATEGORIES,
        ...checklistCategories,
        ...fromItems,
      ])
    );
  }, [activeListDef, hasSections, checklistCategories, checklistItems]);

  const allowedStatuses = useMemo(
    () => statusesForListDef(activeListDef),
    [activeListDef]
  );

  const categoryLabel = (cat: string): string => {
    const key = `checklist.categories.${cat}`;
    const translated = t(key);
    return translated === key ? cat : translated;
  };

  const stageLabel = (stage: string): string => {
    const key = `checklist.stages.${stage}`;
    const translated = t(key);
    return translated === key ? stage : translated;
  };

  const unitLabel = (unit?: string): string => {
    if (!unit) return '';
    const key = `checklist.units.${unit}`;
    const translated = t(key);
    return translated === key ? unit : translated;
  };

  const listItemsTotal = activeScorecard.total;

  const filteredItems = useMemo(
    () =>
      filterAndSortItems(
        checklistItems,
        {
          listType: activeListDef.id,
          query,
          stage: filterStage,
          category: filterCategory,
          status: filterStatus,
          priority: filterPriority,
          sortBy,
        },
        settings.locale
      ),
    [
      checklistItems,
      activeListDef.id,
      query,
      filterStage,
      filterCategory,
      filterStatus,
      filterPriority,
      sortBy,
      settings.locale,
    ]
  );

  const visibleIds = useMemo(() => {
    if (!hasSections || !activeListDef.sections) {
      return filteredItems.map((i) => i.id);
    }
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const sec of activeListDef.sections) {
      for (const item of filteredItems) {
        if (item.category === sec) {
          ids.push(item.id);
          seen.add(item.id);
        }
      }
    }
    for (const item of filteredItems) {
      if (!seen.has(item.id)) ids.push(item.id);
    }
    return ids;
  }, [hasSections, activeListDef.sections, filteredItems]);

  const selection = useChecklistSelection(activeListDef.id, visibleIds);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = selection.someVisibleSelected;
    }
  }, [selection.someVisibleSelected]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    filterStage !== 'all' ||
    filterCategory !== 'all' ||
    filterStatus !== 'all' ||
    filterPriority !== 'all';

  const clearFilters = () => {
    setQuery('');
    setFilterStage('all');
    setFilterCategory('all');
    setFilterStatus('all');
    setFilterPriority('all');
  };

  const openAddSheet = () => {
    setEditingItem(null);
    setItemSheetOpen(true);
  };

  const startEdit = (item: ChecklistItem) => {
    setEditingItem(item);
    setItemSheetOpen(true);
    setConfirmDeleteId(null);
  };

  const handleSaveSheetItem = (saved: ChecklistItem) => {
    const exists = checklistItems.some((i) => i.id === saved.id);
    if (exists) {
      replaceChecklistItems(
        checklistItems.map((i) => (i.id === saved.id ? saved : i))
      );
    } else {
      replaceChecklistItems([saved, ...checklistItems]);
    }
  };

  const handleStepQty = (id: string, delta: number) => {
    replaceChecklistItems(
      checklistItems.map((i) => (i.id === id ? adjustItemQuantity(i, delta) : i))
    );
  };

  const handleCycleStatus = (id: string) => {
    replaceChecklistItems(
      checklistItems.map((i) =>
        i.id === id
          ? cycleItemStatus(i, new Date().toISOString(), activeListDef.behavior)
          : i
      )
    );
  };

  const handleCyclePriority = (id: string) => {
    replaceChecklistItems(
      checklistItems.map((i) => {
        if (i.id !== id) return i;
        const idx = CHECKLIST_PRIORITIES.indexOf(i.priority);
        const nextPriority =
          CHECKLIST_PRIORITIES[(idx + 1) % CHECKLIST_PRIORITIES.length] ?? 'medium';
        return { ...i, priority: nextPriority, updatedAt: new Date().toISOString() };
      })
    );
  };

  const handleTogglePacked = (item: ChecklistItem) => {
    const nextStatus: ChecklistStatus =
      item.status === 'packed' ? 'not_packed' : 'packed';
    const nextOwned =
      nextStatus === 'packed' ? Math.max(item.qtyOwned, item.qtyTarget) : 0;
    replaceChecklistItems(
      checklistItems.map((i) =>
        i.id === item.id
          ? {
              ...i,
              status: nextStatus,
              qtyOwned: nextOwned,
              updatedAt: new Date().toISOString(),
            }
          : i
      )
    );
  };

  const handleToggleDone = (item: ChecklistItem) => {
    const nextStatus: ChecklistStatus = item.status === 'done' ? 'todo' : 'done';
    replaceChecklistItems(
      checklistItems.map((i) =>
        i.id === item.id
          ? { ...i, status: nextStatus, updatedAt: new Date().toISOString() }
          : i
      )
    );
  };

  const handlePromoteToMissing = (item: ChecklistItem, mode: 'copy' | 'move') => {
    const res = promoteInventoryToMissing(checklistItems, item.id, mode);
    replaceChecklistItems(res.items);
    const label = getLocalizedItemName(item, settings.locale);
    flash(
      mode === 'move'
        ? t('checklist.feedback.movedToMissing', { name: label })
        : t('checklist.feedback.copiedToMissing', { name: label })
    );
  };

  const handlePurchasedToInventory = (item: ChecklistItem) => {
    const res = promoteMissingToInventory(checklistItems, item.id);
    replaceChecklistItems(res.items);
    const label = getLocalizedItemName(item, settings.locale);
    flash(t('checklist.feedback.purchasedToInventory', { name: label }));
  };

  const handleAddToHospitalBag = (item: ChecklistItem) => {
    const res = addInventoryToHospitalBag(checklistItems, item.id, 'baby');
    replaceChecklistItems(res.items);
    const label = getLocalizedItemName(item, settings.locale);
    flash(
      res.alreadyExists
        ? t('checklist.feedback.alreadyInBag', { name: label })
        : t('checklist.feedback.addedToBag', { name: label })
    );
  };

  const performDeleteIds = (ids: ReadonlySet<string>) => {
    const { items: remaining, snapshot } = deleteItemsWithSnapshot(
      checklistItems,
      ids
    );
    if (snapshot.count === 0) return;
    replaceChecklistItems(remaining);
    selection.recordDeleted(snapshot);
    selection.exitSelectionMode();
    setConfirmDeleteId(null);
    if (editingItem && ids.has(editingItem.id)) {
      setItemSheetOpen(false);
      setEditingItem(null);
    }
  };

  const handleUndoDelete = () => {
    const snap = selection.undoSnapshot;
    if (!snap) return;
    const restored = restoreDeleted(checklistItems, snap);
    replaceChecklistItems(restored);
    selection.dismissUndo();
    flash(t('checklist.bulk.restoredToast', { count: snap.count }));
  };

  const handleLoadPreset = (mode: PresetLoadMode) => {
    const res = loadPreset(checklistItems, activeListDef.id, mode, settings.locale);
    replaceChecklistItems(res.items);
    selection.exitSelectionMode();
    if (mode === 'append') {
      flash(
        t('checklist.presets.loadedAppendToast', {
          added: res.added,
          skipped: res.skipped,
        })
      );
    } else if (mode === 'replace_tab') {
      flash(t('checklist.presets.loadedReplaceToast', { added: res.added }));
    } else {
      flash(t('checklist.presets.resetDoneToast', { added: res.added }));
    }
  };

  const handleWizardCreated = (
    list: ChecklistDefinition,
    starterItems: ChecklistItem[]
  ) => {
    replaceChecklistCustomLists([...checklistCustomLists, list]);
    if (starterItems.length > 0) {
      replaceChecklistItems([...starterItems, ...checklistItems]);
    }
    setActiveList(list.id);
    setFilterCategory('all');
    setFilterStatus('all');
    flash(
      t('checklist.wizard.createdToast', {
        name: getLocalizedListName(list, settings.locale),
      })
    );
  };

  const handleBulkStatus = (status: ChecklistStatus) => {
    const count = selection.selectedCount;
    replaceChecklistItems(
      bulkUpdateStatus(checklistItems, selection.selectedIds, status)
    );
    selection.exitSelectionMode();
    flash(t('checklist.bulk.statusUpdated', { count }));
  };

  const handleBulkPriority = (priority: ChecklistPriority) => {
    const count = selection.selectedCount;
    replaceChecklistItems(
      bulkUpdatePriority(checklistItems, selection.selectedIds, priority)
    );
    selection.exitSelectionMode();
    flash(t('checklist.bulk.priorityUpdated', { count }));
  };

  const handleBulkMoveOrCopy = (
    targetListId: ChecklistListType,
    action: 'move' | 'copy'
  ) => {
    const count = selection.selectedCount;
    const targetDef = resolveListDefinition(allLists, targetListId);
    replaceChecklistItems(
      bulkMoveOrCopy(
        checklistItems,
        selection.selectedIds,
        targetListId,
        action,
        new Date().toISOString(),
        targetDef.behavior,
        defaultCategoryForListDef(targetDef)
      )
    );
    selection.exitSelectionMode();
    const tabName = getLocalizedListName(targetDef, settings.locale);
    flash(
      action === 'move'
        ? t('checklist.bulk.movedToast', { count, tab: tabName })
        : t('checklist.bulk.copiedToast', { count, tab: tabName })
    );
  };

  const handleConfirmClearAction = () => {
    if (clearConfirm === 'reset_all') {
      handleLoadPreset('reset_all');
      setClearConfirm(null);
      return;
    }
    if (clearConfirm === 'delete_custom_list') {
      const listName = getLocalizedListName(activeListDef, settings.locale);
      const res = deleteCustomList(
        checklistCustomLists,
        checklistItems,
        activeListDef.id
      );
      if (res.deleted) {
        replaceChecklistCustomLists(res.customLists);
        replaceChecklistItems(res.items);
        switchList('inventory');
        flash(t('checklist.wizard.deletedListToast', { name: listName }));
      }
      setClearConfirm(null);
      return;
    }
    if (clearConfirm === 'clear_tab') {
      const ids = new Set(
        checklistItems
          .filter((i) => i.listType === activeListDef.id)
          .map((i) => i.id)
      );
      performDeleteIds(ids);
      setClearConfirm(null);
      return;
    }
    if (clearConfirm === 'clear_purchased') {
      const ids = new Set(
        checklistItems
          .filter(
            (i) => i.listType === activeListDef.id && i.status === 'purchased'
          )
          .map((i) => i.id)
      );
      performDeleteIds(ids);
      setClearConfirm(null);
      return;
    }
    if (clearConfirm === 'clear_packed') {
      const ids = new Set(
        checklistItems
          .filter((i) => i.listType === activeListDef.id && i.status === 'packed')
          .map((i) => i.id)
      );
      performDeleteIds(ids);
      setClearConfirm(null);
      return;
    }
    if (clearConfirm === 'clear_done') {
      const ids = new Set(
        checklistItems
          .filter((i) => i.listType === activeListDef.id && i.status === 'done')
          .map((i) => i.id)
      );
      performDeleteIds(ids);
      setClearConfirm(null);
    }
  };

  const activeListDisplayName = getLocalizedListName(activeListDef, settings.locale);

  const handleCopyListAsText = async () => {
    const text = formatChecklistAsText(activeListDef, checklistItems, {
      locale: settings.locale,
      categoryLabel,
    });
    await copyText(text);
    flash(
      t('checklist.view.copiedListText', { name: activeListDisplayName })
    );
  };

  const handleDuplicateList = () => {
    const { list, clonedItems } = duplicateChecklist(
      activeListDef,
      checklistItems,
      {
        locale: settings.locale,
        copySuffix: t('checklist.view.copySuffix'),
        existingCustomCount: checklistCustomLists.length,
      }
    );
    replaceChecklistCustomLists([...checklistCustomLists, list]);
    if (clonedItems.length > 0) {
      replaceChecklistItems([...clonedItems, ...checklistItems]);
    }
    setActiveList(list.id);
    flash(
      t('checklist.view.duplicatedList', {
        name: getLocalizedListName(list, settings.locale),
      })
    );
  };

  const handleDropOnItem = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDropTargetItemId(null);
      return;
    }
    const next = reorderChecklistItems(
      checklistItems,
      visibleIds,
      draggedId,
      targetId
    );
    replaceChecklistItems(next);
    setSortBy('custom');
    setDraggedId(null);
    setDropTargetItemId(null);
  };

  const handleDropOnTab = (targetListId: ChecklistListType) => {
    if (!draggedId || targetListId === activeListDef.id) {
      setDraggedId(null);
      setDropTargetTabId(null);
      return;
    }
    const draggedItem = checklistItems.find((i) => i.id === draggedId);
    const targetDef = resolveListDefinition(allLists, targetListId);
    replaceChecklistItems(
      bulkMoveOrCopy(
        checklistItems,
        new Set([draggedId]),
        targetListId,
        'move',
        new Date().toISOString(),
        targetDef.behavior,
        defaultCategoryForListDef(targetDef)
      )
    );
    if (draggedItem) {
      flash(
        t('checklist.view.movedItemToTab', {
          name: getLocalizedItemName(draggedItem, settings.locale),
          tab: getLocalizedListName(targetDef, settings.locale),
        })
      );
    }
    setDraggedId(null);
    setDropTargetTabId(null);
  };

  const onSwipeTouchStart = (id: string, e: React.TouchEvent) => {
    if (selection.selectionMode) return;
    const touch = e.touches[0];
    if (!touch) return;
    swipeRef.current = {
      id,
      startX: touch.clientX,
      startY: touch.clientY,
      locked: null,
    };
  };

  const onSwipeTouchMove = (id: string, e: React.TouchEvent) => {
    const st = swipeRef.current;
    if (!st || st.id !== id) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - st.startX;
    const dy = touch.clientY - st.startY;
    if (!st.locked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        st.locked = 'v';
        return;
      }
      if (dx < -10 && Math.abs(dx) > Math.abs(dy)) {
        st.locked = 'h';
      } else {
        return;
      }
    }
    if (st.locked !== 'h') return;
    setSwipeId(id);
    setSwipeX(Math.max(-116, Math.min(0, dx)));
  };

  const onSwipeTouchEnd = (id: string) => {
    const st = swipeRef.current;
    swipeRef.current = null;
    if (!st || st.id !== id) return;
    if (swipeId === id && swipeX <= -84) {
      setSwipeId(null);
      setSwipeX(0);
      performDeleteIds(new Set([id]));
      return;
    }
    setSwipeId(null);
    setSwipeX(0);
  };

  const handleCompactQuickToggle = (item: ChecklistItem) => {
    if (activeListDef.behavior === 'packing') {
      handleTogglePacked(item);
      return;
    }
    if (activeListDef.behavior === 'checklist') {
      handleToggleDone(item);
      return;
    }
    if (activeListDef.behavior === 'shopping') {
      if (item.status !== 'purchased') {
        handlePurchasedToInventory(item);
      } else {
        handleCycleStatus(item.id);
      }
      return;
    }
    handleCycleStatus(item.id);
  };

  const renderItemCard = (item: ChecklistItem) => {
    const displayName = getLocalizedItemName(item, settings.locale);
    const isSelected = selection.selectedIds.has(item.id);

    const sTone = statusTone(item.status);
    const pTone = priorityTone(item.priority);
    const isLowOrOut =
      item.status === 'low_stock' ||
      item.status === 'out_of_stock' ||
      item.qtyOwned < item.qtyTarget;
    const isCompletedItem =
      item.status === 'packed' ||
      item.status === 'purchased' ||
      item.status === 'done';

    const rowStateClass = isCompletedItem
      ? 'is-done'
      : item.status === 'out_of_stock' || item.status === 'missing'
        ? 'is-alert'
        : item.status === 'low_stock'
          ? 'is-warn'
          : '';

    const isDraggingThis = draggedId === item.id;
    const isDropTarget = dropTargetItemId === item.id && draggedId !== item.id;
    const isSwipingThis = swipeId === item.id;
    const dragProps = !selection.selectionMode
      ? {
            draggable: true,
            onDragStart: (e: React.DragEvent) => {
              setDraggedId(item.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', item.id);
            },
            onDragOver: (e: React.DragEvent) => {
              if (!draggedId || draggedId === item.id) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              setDropTargetItemId(item.id);
            },
            onDragLeave: () => {
              setDropTargetItemId((curr) => (curr === item.id ? null : curr));
            },
            onDrop: (e: React.DragEvent) => {
              e.preventDefault();
              handleDropOnItem(item.id);
            },
            onDragEnd: () => {
              setDraggedId(null);
              setDropTargetItemId(null);
              setDropTargetTabId(null);
            },
          }
        : {};

    const wrapWithSwipe = (node: React.ReactNode) => (
      <div
        key={item.id}
        className={`checklist-swipe-wrap ${isDraggingThis ? 'is-dragging' : ''} ${
          isDropTarget ? 'is-drop-target' : ''
        }`}
        {...dragProps}
        onTouchStart={(e) => onSwipeTouchStart(item.id, e)}
        onTouchMove={(e) => onSwipeTouchMove(item.id, e)}
        onTouchEnd={() => onSwipeTouchEnd(item.id)}
      >
        <div className="checklist-swipe-bg" aria-hidden>
          <Trash2 size={16} />
          <span>{t('checklist.actions.delete')}</span>
        </div>
        <div
          className="checklist-swipe-fg"
          style={
            isSwipingThis
              ? { transform: `translateX(${swipeX}px)`, transition: 'none' }
              : undefined
          }
        >
          {node}
        </div>
      </div>
    );

    if (isCompact) {
      return wrapWithSwipe(
        <article
          className={`checklist-compact-row ${rowStateClass} ${
            isSelected ? 'is-selected' : ''
          }`}
        >
          {!selection.selectionMode && (
            <span
              className="checklist-drag-handle"
              title={t('checklist.view.dragHandle')}
              aria-hidden
            >
              <GripVertical size={14} />
            </span>
          )}
          {selection.selectionMode ? (
            <label
              className="checklist-select-check"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                selection.toggleItem(item.id, e.shiftKey);
              }}
            >
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => {}}
                aria-label={displayName}
              />
            </label>
          ) : (
            <button
              type="button"
              className={`checklist-compact-check ${isCompletedItem ? 'is-checked' : ''}`}
              aria-label={displayName}
              aria-pressed={isCompletedItem}
              onClick={(e) => {
                e.stopPropagation();
                handleCompactQuickToggle(item);
              }}
            >
              {isCompletedItem ? (
                <CheckCircle2 size={20} aria-hidden />
              ) : (
                <Circle size={20} aria-hidden />
              )}
            </button>
          )}

          <button
            type="button"
            className="checklist-compact-main"
            onClick={(e) => {
              if (selection.selectionMode) {
                selection.toggleItem(item.id, e.shiftKey);
              } else {
                startEdit(item);
              }
            }}
          >
            <span className="checklist-compact-name">{displayName}</span>
            <span className="checklist-compact-sub">
              {stageLabel(item.stage)} · {categoryLabel(item.category)}
            </span>
          </button>

          {activeListDef.behavior !== 'checklist' && (
            <div
              className="checklist-compact-qty"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="checklist-compact-step"
                aria-label="-1"
                disabled={item.qtyOwned <= 0}
                onClick={(e) => {
                  e.stopPropagation();
                  handleStepQty(item.id, -1);
                }}
              >
                <Minus size={14} aria-hidden />
              </button>
              <span className="checklist-compact-qty-val">
                {item.qtyOwned}/{item.qtyTarget}
              </span>
              <button
                type="button"
                className="checklist-compact-step"
                aria-label="+1"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStepQty(item.id, 1);
                }}
              >
                <Plus size={14} aria-hidden />
              </button>
            </div>
          )}

          <button
            type="button"
            className={`checklist-badge checklist-compact-badge tone-${sTone}`}
            onClick={(e) => {
              e.stopPropagation();
              handleCycleStatus(item.id);
            }}
          >
            <StatusGlyph status={item.status} />
            <span>{t(`checklist.statuses.${item.status}`)}</span>
          </button>
        </article>
      );
    }

    return wrapWithSwipe(
      <article
        className={`card checklist-item-card ${rowStateClass} ${
          isSelected ? 'is-selected' : ''
        }`}
      >
        <div className="checklist-item-top">
          {!selection.selectionMode && (
            <span
              className="checklist-drag-handle"
              title={t('checklist.view.dragHandle')}
              aria-hidden
            >
              <GripVertical size={15} />
            </span>
          )}
          {selection.selectionMode && (
            <label
              className="checklist-select-check"
              onClick={(e) => {
                e.preventDefault();
                selection.toggleItem(item.id, e.shiftKey);
              }}
            >
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => {}}
                aria-label={displayName}
              />
            </label>
          )}

          <div className="checklist-item-main">
            <div className="checklist-item-title-row">
              <h3
                className="checklist-item-name"
                onClick={
                  selection.selectionMode
                    ? (e) => selection.toggleItem(item.id, e.shiftKey)
                    : undefined
                }
                style={selection.selectionMode ? { cursor: 'pointer' } : undefined}
              >
                {displayName}
              </h3>
              {!selection.selectionMode && (
                <div className="checklist-item-tools">
                  <button
                    type="button"
                    className="checklist-icon-btn"
                    aria-label={t('checklist.actions.edit')}
                    title={t('checklist.actions.edit')}
                    onClick={() => startEdit(item)}
                  >
                    <Edit3 size={15} />
                  </button>
                  {confirmDeleteId === item.id ? (
                    <div className="checklist-delete-confirm">
                      <button
                        type="button"
                        className="checklist-mini-btn is-danger"
                        onClick={() => performDeleteIds(new Set([item.id]))}
                      >
                        {t('checklist.actions.confirmDelete')}
                      </button>
                      <button
                        type="button"
                        className="checklist-icon-btn"
                        aria-label={t('checklist.actions.cancel')}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="checklist-icon-btn"
                      aria-label={t('checklist.actions.delete')}
                      title={t('checklist.actions.delete')}
                      onClick={() => setConfirmDeleteId(item.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="checklist-meta-row">
              <span className="checklist-meta-tag">
                {categoryLabel(item.category)}
              </span>
              <span className="checklist-meta-tag">{stageLabel(item.stage)}</span>
              {item.season && item.season !== 'All-Season' && (
                <span className="checklist-meta-tag">
                  {t(`checklist.seasons.${item.season}`)}
                </span>
              )}
            </div>

            {item.notes && <p className="checklist-item-notes">{item.notes}</p>}
          </div>
        </div>

        {/* Controls row: quantity stepper + status & priority badges */}
        <div className="checklist-controls-row">
          {activeListDef.behavior !== 'checklist' && (
            <div className="checklist-stepper" aria-label={t('checklist.fields.qtyOwned')}>
              <button
                type="button"
                className="checklist-step-btn"
                aria-label="-1"
                disabled={item.qtyOwned <= 0}
                onClick={() => handleStepQty(item.id, -1)}
              >
                <Minus size={14} />
              </button>
              <span className="checklist-qty-readout">
                <strong>{item.qtyOwned}</strong> / {item.qtyTarget}
                {item.unit ? ` ${unitLabel(item.unit)}` : ''}
              </span>
              <button
                type="button"
                className="checklist-step-btn"
                aria-label="+1"
                onClick={() => handleStepQty(item.id, 1)}
              >
                <Plus size={14} />
              </button>
            </div>
          )}

          <div className="checklist-badges">
            <button
              type="button"
              className={`checklist-badge tone-${sTone}`}
              onClick={() => handleCycleStatus(item.id)}
              title={t('checklist.fields.status')}
            >
              <StatusGlyph status={item.status} />
              <span>{t(`checklist.statuses.${item.status}`)}</span>
            </button>
            <button
              type="button"
              className={`checklist-badge tone-${pTone}`}
              onClick={() => handleCyclePriority(item.id)}
              title={t('checklist.fields.priority')}
            >
              <Flag size={11} strokeWidth={2.3} aria-hidden />
              <span>{t(`checklist.priorities.${item.priority}`)}</span>
            </button>
          </div>
        </div>

        {/* Behavior-driven one-click move / promote actions */}
        {!selection.selectionMode && (
          <div className="checklist-promote-row">
            {activeListDef.behavior === 'inventory' && (
              <>
                <button
                  type="button"
                  className={`checklist-mini-btn ${isLowOrOut ? 'is-accent' : ''}`}
                  onClick={() => handlePromoteToMissing(item, 'copy')}
                >
                  <ShoppingCart size={13} />
                  {t('checklist.actions.copyToMissing')}
                </button>
                {isLowOrOut && (
                  <button
                    type="button"
                    className="checklist-mini-btn"
                    onClick={() => handlePromoteToMissing(item, 'move')}
                  >
                    <ArrowRightLeft size={13} />
                    {t('checklist.actions.moveToMissing')}
                  </button>
                )}
                <button
                  type="button"
                  className="checklist-mini-btn"
                  onClick={() => handleAddToHospitalBag(item)}
                >
                  <Backpack size={13} />
                  {t('checklist.actions.addToBag')}
                </button>
              </>
            )}

            {activeListDef.behavior === 'shopping' && item.status !== 'purchased' && (
              <button
                type="button"
                className="checklist-mini-btn is-success"
                onClick={() => handlePurchasedToInventory(item)}
              >
                <CheckCircle2 size={13} />
                {t('checklist.actions.markPurchased')}
              </button>
            )}

            {activeListDef.behavior === 'packing' && (
              <button
                type="button"
                className={`checklist-mini-btn ${
                  item.status === 'packed' ? '' : 'is-success'
                }`}
                onClick={() => handleTogglePacked(item)}
              >
                <CheckCircle2 size={13} />
                {item.status === 'packed'
                  ? t('checklist.actions.markUnpacked')
                  : t('checklist.actions.markPacked')}
              </button>
            )}

            {activeListDef.behavior === 'checklist' && (
              <button
                type="button"
                className={`checklist-mini-btn ${
                  item.status === 'done' ? '' : 'is-success'
                }`}
                onClick={() => handleToggleDone(item)}
              >
                <CheckCircle2 size={13} />
                {item.status === 'done'
                  ? t('checklist.wizard.markTodo')
                  : t('checklist.wizard.markDone')}
              </button>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div
      className={`checklist-screen ${
        selection.selectedCount > 0 ? 'has-bulk-bar' : ''
      }`}
    >
      <header className="page-heading checklist-page-heading">
        <div className="checklist-header-top">
          <div className="checklist-header-copy">
            <h1>{t('checklist.title')}</h1>
            <p className="subtitle">{t('checklist.subtitle')}</p>
          </div>

          <div className="checklist-corner-actions">
            <button
              type="button"
              className={`checklist-corner-btn ${isCompact ? 'active' : ''}`}
              onClick={toggleViewMode}
              aria-label={
                isCompact
                  ? t('checklist.view.toggleToDetailed')
                  : t('checklist.view.toggleToCompact')
              }
              title={
                isCompact
                  ? t('checklist.view.toggleToDetailed')
                  : t('checklist.view.toggleToCompact')
              }
            >
              {isCompact ? <LayoutGrid size={17} /> : <Rows3 size={17} />}
            </button>

            <div className="checklist-more-wrap" ref={moreMenuRef}>
              <button
                type="button"
                className={`checklist-corner-btn ${showMoreMenu ? 'active' : ''}`}
                aria-expanded={showMoreMenu}
                aria-label={t('checklist.selection.more')}
                title={t('checklist.selection.more')}
                onClick={() => setShowMoreMenu((v) => !v)}
              >
                <MoreVertical size={17} />
              </button>

              {showMoreMenu && (
                <div className="checklist-more-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={filteredItems.length === 0 && !selection.selectionMode}
                    onClick={() => {
                      setShowMoreMenu(false);
                      selection.toggleSelectionMode();
                    }}
                  >
                    <CheckSquare size={14} />
                    {selection.selectionMode
                      ? t('checklist.selection.done')
                      : t('checklist.selection.select')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowWizard(true);
                    }}
                  >
                    <Plus size={14} />
                    {t('checklist.wizard.newList')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={listItemsTotal === 0}
                    onClick={() => {
                      setShowMoreMenu(false);
                      void handleCopyListAsText();
                    }}
                  >
                    <Copy size={14} />
                    {t('checklist.view.copyListText')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMoreMenu(false);
                      handleDuplicateList();
                    }}
                  >
                    <CopyPlus size={14} />
                    {t('checklist.view.duplicateList')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMoreMenu(false);
                      toggleViewMode();
                    }}
                  >
                    {isCompact ? <LayoutGrid size={14} /> : <Rows3 size={14} />}
                    {isCompact
                      ? t('checklist.view.detailed')
                      : t('checklist.view.compact')}
                  </button>

                  <div className="checklist-menu-divider" />

                  {activeListDef.isBuiltIn && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setShowPresetSheet(true);
                      }}
                    >
                      <Sparkles size={14} />
                      {t('checklist.presets.loadDefaultList')}
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowIO(true);
                    }}
                  >
                    <Download size={14} />
                    {t('checklist.actions.importExport')}
                  </button>
                  {state.homeMode !== 'baby' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setTab('tools');
                      }}
                    >
                      <Timer size={14} />
                      {t('home.contractionTimerShortcut')}
                    </button>
                  )}
                  {(activeListDef.isBuiltIn || listItemsTotal > 0 || !activeListDef.isBuiltIn) && (
                    <div className="checklist-menu-divider" />
                  )}

                  {activeListDef.behavior === 'shopping' &&
                    activeScorecard.tertiary > 0 && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowMoreMenu(false);
                          setClearConfirm('clear_purchased');
                        }}
                      >
                        <CheckCircle2 size={14} />
                        {t('checklist.bulk.clearPurchased')} ({activeScorecard.tertiary})
                      </button>
                    )}
                  {activeListDef.behavior === 'packing' &&
                    activeScorecard.primary > 0 && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowMoreMenu(false);
                          setClearConfirm('clear_packed');
                        }}
                      >
                        <CheckCircle2 size={14} />
                        {t('checklist.bulk.clearPacked')} ({activeScorecard.primary})
                      </button>
                    )}
                  {activeListDef.behavior === 'checklist' &&
                    activeScorecard.primary > 0 && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowMoreMenu(false);
                          setClearConfirm('clear_done');
                        }}
                      >
                        <CheckCircle2 size={14} />
                        {t('checklist.wizard.clearDone')} ({activeScorecard.primary})
                      </button>
                    )}
                  {activeListDef.isBuiltIn && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setClearConfirm('reset_all');
                      }}
                    >
                      <RotateCcw size={14} />
                      {t('checklist.presets.resetToDefault')}
                    </button>
                  )}
                  {listItemsTotal > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setClearConfirm('clear_tab');
                      }}
                    >
                      <Trash2 size={14} />
                      {t('checklist.bulk.clearAllTab')} ({listItemsTotal})
                    </button>
                  )}
                  {!activeListDef.isBuiltIn && (
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setClearConfirm('delete_custom_list');
                      }}
                    >
                      <Trash2 size={14} />
                      {t('checklist.wizard.deleteList')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {clearConfirm && (
          <div className="card checklist-confirm-banner">
            <p className="muted">
              {clearConfirm === 'reset_all'
                ? t('checklist.presets.resetConfirmBody')
                : clearConfirm === 'delete_custom_list'
                  ? t('checklist.wizard.confirmDeleteList', {
                      name: activeListDisplayName,
                      count: listItemsTotal,
                    })
                  : clearConfirm === 'clear_purchased'
                    ? t('checklist.bulk.confirmClearPurchasedBody', {
                        count: activeScorecard.tertiary,
                      })
                    : clearConfirm === 'clear_packed'
                      ? t('checklist.bulk.confirmClearPackedBody', {
                          count: activeScorecard.primary,
                        })
                      : clearConfirm === 'clear_done'
                        ? t('checklist.wizard.confirmClearDoneBody', {
                            count: activeScorecard.primary,
                          })
                        : t('checklist.bulk.confirmClearTabBody', {
                            count: listItemsTotal,
                            tab: activeListDisplayName,
                          })}
            </p>
            <div className="row-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setClearConfirm(null)}
              >
                {t('checklist.actions.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmClearAction}
              >
                {clearConfirm === 'reset_all'
                  ? t('checklist.presets.resetToDefault')
                  : t('checklist.actions.delete')}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Scrollable Multi-List Tab Strip (also acts as Drag-and-Drop targets) */}
      <div className="checklist-tabs-shell">
        <div
          className="checklist-tabs-strip"
          role="tablist"
          ref={tabsScrollRef}
        >
          {allLists.map((listDef) => {
            const isActive = listDef.id === activeListDef.id;
            const isTabDrop =
              dropTargetTabId === listDef.id &&
              Boolean(draggedId) &&
              listDef.id !== activeListDef.id;
            return (
              <button
                key={listDef.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`checklist-tab ${isActive ? 'active' : ''} ${
                  isTabDrop ? 'is-drop-target' : ''
                }`}
                onClick={() => switchList(listDef.id)}
                onDragOver={(e) => {
                  if (!draggedId || listDef.id === activeListDef.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDropTargetTabId(listDef.id);
                }}
                onDragLeave={() => {
                  setDropTargetTabId((curr) =>
                    curr === listDef.id ? null : curr
                  );
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnTab(listDef.id);
                }}
              >
                <ListIcon icon={listDef.icon} size={16} />
                <span className="checklist-tab-name">
                  {getLocalizedListName(listDef, settings.locale)}
                </span>
                <span className="checklist-tab-count">
                  {tabCounts[listDef.id] ?? '0'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Behavior-Driven Live Summary Scorecards (aligned with Home/Baby stat cards) */}
      <section className="checklist-scorecards">
        {activeListDef.behavior === 'inventory' && (
          <>
            <div className="checklist-scorecard">
              <div className="checklist-scorecard-head">
                <Package size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.totalItems')}
                </span>
              </div>
              <span className="checklist-score-value">{activeScorecard.total}</span>
            </div>
            <div className="checklist-scorecard tone-green">
              <div className="checklist-scorecard-head">
                <CheckCircle2 size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.fullyStocked')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.secondary}
              </span>
            </div>
            <div className="checklist-scorecard tone-amber">
              <div className="checklist-scorecard-head">
                <AlertTriangle size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.lowOrOut')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.tertiary}
              </span>
            </div>
          </>
        )}

        {activeListDef.behavior === 'shopping' && (
          <>
            <div className="checklist-scorecard">
              <div className="checklist-scorecard-head">
                <ShoppingCart size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.toBuy')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.primary}
              </span>
            </div>
            <div className="checklist-scorecard tone-red">
              <div className="checklist-scorecard-head">
                <Flag size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.highPriority')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.secondary}
              </span>
            </div>
            <div className="checklist-scorecard tone-green">
              <div className="checklist-scorecard-head">
                <CheckCircle2 size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.purchased')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.tertiary}
              </span>
            </div>
          </>
        )}

        {activeListDef.behavior === 'packing' && (
          <>
            <div className="checklist-scorecard tone-green">
              <div className="checklist-scorecard-head">
                <Backpack size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.packedProgress')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.primary}/{activeScorecard.total}
              </span>
            </div>
            <div className="checklist-scorecard tone-amber">
              <div className="checklist-scorecard-head">
                <Clock size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.prepared')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.secondary}
              </span>
            </div>
            <div className="checklist-scorecard">
              <div className="checklist-scorecard-head">
                <Circle size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.notPacked')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.tertiary}
              </span>
            </div>
          </>
        )}

        {activeListDef.behavior === 'checklist' && (
          <>
            <div className="checklist-scorecard tone-green">
              <div className="checklist-scorecard-head">
                <CheckCircle2 size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.doneProgress')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.primary}/{activeScorecard.total}
              </span>
            </div>
            <div className="checklist-scorecard">
              <div className="checklist-scorecard-head">
                <Clock size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.remaining')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.secondary}
              </span>
            </div>
            <div className="checklist-scorecard tone-red">
              <div className="checklist-scorecard-head">
                <Flag size={14} aria-hidden />
                <span className="checklist-score-label">
                  {t('checklist.scorecards.highPriority')}
                </span>
              </div>
              <span className="checklist-score-value">
                {activeScorecard.tertiary}
              </span>
            </div>
          </>
        )}
      </section>

      {/* General Toast Feedback */}
      {toast && !selection.undoSnapshot && (
        <div className="clean-result checklist-toast" role="status" aria-atomic="true">
          {toast}
        </div>
      )}

      {/* Search, Sort & Filter Bar */}
      <section className="checklist-filter-bar">
        <div className="checklist-search-row">
          <div className="checklist-search-wrap">
            <Search size={15} className="muted" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('checklist.filters.searchPlaceholder')}
              aria-label={t('checklist.filters.searchPlaceholder')}
            />
          </div>

          <div className="checklist-sort-wrap">
            <ArrowUpDown size={14} className="muted" aria-hidden />
            <select
              className="checklist-sort-select"
              aria-label={t('checklist.filters.sortPriority')}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ChecklistSortBy)}
            >
              <option value="custom">{t('checklist.filters.sortCustom')}</option>
              <option value="priority">{t('checklist.filters.sortPriority')}</option>
              <option value="status">{t('checklist.filters.sortStatus')}</option>
              <option value="name">{t('checklist.filters.sortName')}</option>
              <option value="updatedAt">{t('checklist.filters.sortUpdated')}</option>
            </select>
          </div>

          <button
            type="button"
            className={`chip ${showFilters || hasActiveFilters ? 'active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
            aria-label="Filters"
          >
            <SlidersHorizontal size={14} aria-hidden />
          </button>
        </div>

        {showFilters && (
          <div className="card-soft checklist-filters-panel">
            <div className="checklist-filters-grid">
              <select
                className="checklist-native-select"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                aria-label={t('checklist.filters.allCategories')}
              >
                <option value="all">{t('checklist.filters.allCategories')}</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {categoryLabel(cat)}
                  </option>
                ))}
              </select>

              <select
                className="checklist-native-select"
                value={filterStage}
                onChange={(e) => setFilterStage(e.target.value)}
                aria-label={t('checklist.filters.allStages')}
              >
                <option value="all">{t('checklist.filters.allStages')}</option>
                {CHECKLIST_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {stageLabel(st)}
                  </option>
                ))}
              </select>

              <select
                className="checklist-native-select"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                aria-label={t('checklist.filters.allStatuses')}
              >
                <option value="all">{t('checklist.filters.allStatuses')}</option>
                {allowedStatuses.map((st) => (
                  <option key={st} value={st}>
                    {t(`checklist.statuses.${st}`)}
                  </option>
                ))}
              </select>

              <select
                className="checklist-native-select"
                value={filterPriority}
                onChange={(e) => setFilterPriority(e.target.value)}
                aria-label={t('checklist.filters.allPriorities')}
              >
                <option value="all">{t('checklist.filters.allPriorities')}</option>
                {CHECKLIST_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t(`checklist.priorities.${p}`)}
                  </option>
                ))}
              </select>

              <select
                className="checklist-native-select span-2"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ChecklistSortBy)}
              >
                <option value="custom">{t('checklist.filters.sortCustom')}</option>
                <option value="priority">{t('checklist.filters.sortPriority')}</option>
                <option value="status">{t('checklist.filters.sortStatus')}</option>
                <option value="name">{t('checklist.filters.sortName')}</option>
                <option value="updatedAt">{t('checklist.filters.sortUpdated')}</option>
              </select>
            </div>

            {hasActiveFilters && (
              <div className="checklist-filters-footer">
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  {t('checklist.filters.showingCount', {
                    shown: filteredItems.length,
                    total: listItemsTotal,
                  })}
                </span>
                <button
                  type="button"
                  className="checklist-mini-btn"
                  onClick={clearFilters}
                >
                  {t('checklist.filters.clearFilters')}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Select All / Deselect All Header Bar */}
      {selection.selectionMode && filteredItems.length > 0 && (
        <div className="checklist-select-header" role="region">
          <label className="checklist-select-all-label">
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={selection.allVisibleSelected}
              onChange={selection.toggleSelectAll}
            />
            <span>
              {selection.allVisibleSelected
                ? t('checklist.selection.deselectAll')
                : t('checklist.selection.selectAll')}
            </span>
          </label>

          <div className="checklist-select-header-right">
            <span className="checklist-select-count">
              {t('checklist.selection.selectedCount', {
                count: selection.selectedCount,
              })}
            </span>
            <button
              type="button"
              className="checklist-mini-btn"
              onClick={selection.exitSelectionMode}
            >
              {t('checklist.selection.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Item List / Empty State */}
      {listItemsTotal === 0 ? (
        <section className="card checklist-empty">
          <Sparkles size={28} className="checklist-empty-icon" />
          <h2>{t('checklist.empty.title')}</h2>
          <p className="muted">{t('checklist.empty.hint')}</p>
          {activeListDef.isBuiltIn && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowPresetSheet(true)}
            >
              <Sparkles size={16} />
              {t('checklist.presets.loadDefaultList')}
            </button>
          )}
        </section>
      ) : filteredItems.length === 0 ? (
        <section className="card checklist-empty">
          <h2>{t('checklist.empty.filteredTitle')}</h2>
          <p className="muted">{t('checklist.empty.filteredHint')}</p>
          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={clearFilters}
            >
              {t('checklist.filters.clearFilters')}
            </button>
          )}
        </section>
      ) : hasSections && activeListDef.sections ? (
        <div className="checklist-bag-sections">
          {activeListDef.sections.map((sec) => {
            const secItems = filteredItems.filter((i) => i.category === sec);
            if (secItems.length === 0 && hasActiveFilters) return null;
            const secStats = activeScorecard.bySection[sec] ?? {
              total: secItems.length,
              packed: 0,
            };
            return (
              <section key={sec} className="checklist-bag-group">
                <div className="checklist-bag-group-header">
                  <h2>{categoryLabel(sec)}</h2>
                  <span className="checklist-bag-pill">
                    {secStats.packed}/{secStats.total}
                  </span>
                </div>
                <div className={isCompact ? 'checklist-compact-list' : 'checklist-list'}>
                  {secItems.map(renderItemCard)}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className={isCompact ? 'checklist-compact-list' : 'checklist-list'}>
          {filteredItems.map(renderItemCard)}
        </div>
      )}

      {/* Floating Undo Snackbar (always visible above BottomNav) */}
      {selection.undoSnapshot && (
        <div
          className="checklist-undo-snackbar"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <span>
            {t('checklist.bulk.deletedToast', {
              count: selection.undoSnapshot.count,
            })}
          </span>
          <div className="checklist-undo-actions">
            <button
              type="button"
              className="checklist-undo-btn"
              onClick={handleUndoDelete}
            >
              <Undo2 size={14} aria-hidden />
              {t('checklist.bulk.undo')}
            </button>
            <button
              type="button"
              className="checklist-icon-btn"
              aria-label={t('checklist.actions.cancel')}
              onClick={selection.dismissUndo}
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        </div>
      )}

      {/* Shared Speed-Dial Floating Add Menu (Add Item / New List / Load Default) */}
      <FloatingAddMenu
        ariaLabel={t('fab.add')}
        closeLabel={t('fab.close')}
        hidden={
          selection.selectedCount > 0 ||
          itemSheetOpen ||
          showWizard ||
          showPresetSheet ||
          showIO
        }
        hasBottomOffset={Boolean(selection.undoSnapshot)}
        actions={[
          {
            id: 'add-item',
            label: t('checklist.quickAdd.addTitle'),
            icon: <Plus size={18} />,
            onSelect: openAddSheet,
            primary: true,
          },
          {
            id: 'new-list',
            label: t('checklist.wizard.newList'),
            icon: <ClipboardList size={17} />,
            onSelect: () => setShowWizard(true),
          },
          ...(activeListDef.isBuiltIn
            ? [
                {
                  id: 'load-default',
                  label: t('checklist.presets.loadDefaultList'),
                  icon: <Sparkles size={17} />,
                  onSelect: () => setShowPresetSheet(true),
                },
              ]
            : []),
        ]}
      />

      {/* Unified Add / Edit Item Bottom Sheet */}
      {itemSheetOpen && (
        <ChecklistItemSheet
          t={t}
          locale={settings.locale}
          listDef={activeListDef}
          availableCategories={availableCategories}
          item={editingItem}
          onClose={() => {
            setItemSheetOpen(false);
            setEditingItem(null);
          }}
          onSave={(saved) => handleSaveSheetItem(saved)}
          onDelete={(id) => performDeleteIds(new Set([id]))}
          onAddCustomCategory={addChecklistCategory}
        />
      )}

      {/* Sticky Bottom Bulk Actions Bar */}
      <ChecklistBulkBar
        t={t}
        locale={settings.locale}
        activeListDef={activeListDef}
        allLists={allLists}
        selectedCount={selection.selectedCount}
        onChangeStatus={handleBulkStatus}
        onChangePriority={handleBulkPriority}
        onMoveTo={(target) => handleBulkMoveOrCopy(target, 'move')}
        onCopyTo={(target) => handleBulkMoveOrCopy(target, 'copy')}
        onConfirmDelete={() => performDeleteIds(selection.selectedIds)}
        onCancel={selection.exitSelectionMode}
      />

      {/* 2-Step Custom List Wizard */}
      {showWizard && (
        <ChecklistWizardSheet
          t={t}
          locale={settings.locale}
          existingCustomCount={checklistCustomLists.length}
          onClose={() => setShowWizard(false)}
          onCreated={handleWizardCreated}
        />
      )}

      {/* Load Default List / Preset Modal */}
      {showPresetSheet && activeListDef.isBuiltIn && (
        <ChecklistPresetSheet
          t={t}
          locale={settings.locale}
          activeList={activeListDef.id}
          currentTabCount={listItemsTotal}
          onClose={() => setShowPresetSheet(false)}
          onConfirmLoad={handleLoadPreset}
        />
      )}

      {/* Import / Export Modal */}
      {showIO && (
        <ChecklistImportExportSheet
          t={t}
          locale={settings.locale}
          activeList={activeListDef.id}
          items={checklistItems}
          customCategories={checklistCategories}
          customLists={checklistCustomLists}
          allLists={allLists}
          onClose={() => setShowIO(false)}
          onApplyImport={(nextItems, nextCats, nextLists, summary) => {
            replaceChecklistItems(nextItems);
            replaceChecklistCategories(nextCats);
            replaceChecklistCustomLists(nextLists);
            flash(
              t('checklist.importExport.importSuccess', {
                n: summary.total,
                added: summary.added,
                updated: summary.updated,
              })
            );
          }}
        />
      )}
    </div>
  );
}
