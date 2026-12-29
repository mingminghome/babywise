import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  pruneSelectedIds,
  selectRange,
  toggleSelectAllVisible,
  type DeletedSnapshot,
} from '../core/checklist/bulk';
import type { ChecklistListType } from '../core/checklist/types';

const UNDO_TIMEOUT_MS = 6500;

export function useChecklistSelection(
  activeList: ChecklistListType,
  visibleIds: readonly string[]
) {
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<DeletedSnapshot | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  // Clear selection whenever user switches tabs
  useEffect(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setLastSelectedId(null);
  }, [activeList]);

  // Prune stale IDs whenever active search/filter changes the visible list
  const visibleKey = visibleIds.join('|');
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const pruned = pruneSelectedIds(prev, visibleIds);
      return pruned.size === prev.size ? prev : pruned;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setLastSelectedId(null);
  }, []);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setLastSelectedId(null);
  }, []);

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((prev) => {
      if (prev) {
        setSelectedIds(new Set());
        setLastSelectedId(null);
      }
      return !prev;
    });
  }, []);

  const toggleItem = useCallback(
    (id: string, shiftKey = false) => {
      setSelectedIds((prev) => {
        if (shiftKey && lastSelectedId) {
          return selectRange(prev, visibleIds, lastSelectedId, id);
        }
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      setLastSelectedId(id);
    },
    [lastSelectedId, visibleIds]
  );

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => toggleSelectAllVisible(prev, visibleIds));
    setLastSelectedId(null);
  }, [visibleIds]);

  const recordDeleted = useCallback((snapshot: DeletedSnapshot) => {
    if (snapshot.count === 0) return;
    setUndoSnapshot(snapshot);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(() => {
      setUndoSnapshot(null);
      undoTimerRef.current = null;
    }, UNDO_TIMEOUT_MS);
  }, []);

  const dismissUndo = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoSnapshot(null);
  }, []);

  const allVisibleSelected = useMemo(
    () =>
      visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id)),
    [visibleIds, selectedIds]
  );

  const someVisibleSelected = useMemo(
    () =>
      visibleIds.some((id) => selectedIds.has(id)) && !allVisibleSelected,
    [visibleIds, selectedIds, allVisibleSelected]
  );

  return {
    selectionMode,
    selectedIds,
    selectedCount: selectedIds.size,
    allVisibleSelected,
    someVisibleSelected,
    toggleSelectionMode,
    exitSelectionMode,
    toggleItem,
    toggleSelectAll,
    clearSelection,
    undoSnapshot,
    recordDeleted,
    dismissUndo,
  };
}
