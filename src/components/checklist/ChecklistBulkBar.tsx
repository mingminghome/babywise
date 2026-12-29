import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Copy,
  Flag,
  Trash2,
  X,
} from 'lucide-react';
import {
  getLocalizedListName,
  statusesForListDef,
} from '../../core/checklist/lists';
import {
  CHECKLIST_PRIORITIES,
  type ChecklistDefinition,
  type ChecklistListType,
  type ChecklistPriority,
  type ChecklistStatus,
} from '../../core/checklist/types';
import type { TFunction } from '../../core/i18n';

type ActivePicker = 'status' | 'priority' | 'move' | 'copy' | 'delete' | null;

type Props = {
  t: TFunction;
  locale: string;
  activeListDef: ChecklistDefinition;
  allLists: readonly ChecklistDefinition[];
  selectedCount: number;
  onChangeStatus: (status: ChecklistStatus) => void;
  onChangePriority: (priority: ChecklistPriority) => void;
  onMoveTo: (targetList: ChecklistListType) => void;
  onCopyTo: (targetList: ChecklistListType) => void;
  onConfirmDelete: () => void;
  onCancel: () => void;
};

export function ChecklistBulkBar({
  t,
  locale,
  activeListDef,
  allLists,
  selectedCount,
  onChangeStatus,
  onChangePriority,
  onMoveTo,
  onCopyTo,
  onConfirmDelete,
  onCancel,
}: Props) {
  const [picker, setPicker] = useState<ActivePicker>(null);

  useEffect(() => {
    if (!picker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicker(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picker]);

  if (selectedCount === 0) return null;

  const otherLists = allLists.filter((l) => l.id !== activeListDef.id);
  const allowedStatuses = statusesForListDef(activeListDef);
  const togglePicker = (next: ActivePicker) =>
    setPicker((curr) => (curr === next ? null : next));

  return (
    <div
      className="checklist-bulk-bar"
      role="region"
      aria-label={t('checklist.selection.selectedCount', { count: selectedCount })}
    >
      {picker === 'status' && (
        <div className="checklist-bulk-popover">
          <div className="checklist-bulk-popover-head">
            <span>{t('checklist.bulk.changeStatus')}</span>
            <button
              type="button"
              className="checklist-icon-btn"
              onClick={() => setPicker(null)}
              aria-label={t('checklist.actions.cancel')}
            >
              <X size={15} />
            </button>
          </div>
          <div className="chip-row">
            {allowedStatuses.map((st) => (
              <button
                key={st}
                type="button"
                className="chip"
                onClick={() => {
                  onChangeStatus(st);
                  setPicker(null);
                }}
              >
                {t(`checklist.statuses.${st}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {picker === 'priority' && (
        <div className="checklist-bulk-popover">
          <div className="checklist-bulk-popover-head">
            <span>{t('checklist.bulk.changePriority')}</span>
            <button
              type="button"
              className="checklist-icon-btn"
              onClick={() => setPicker(null)}
              aria-label={t('checklist.actions.cancel')}
            >
              <X size={15} />
            </button>
          </div>
          <div className="chip-row">
            {CHECKLIST_PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                className="chip"
                onClick={() => {
                  onChangePriority(p);
                  setPicker(null);
                }}
              >
                {t(`checklist.priorities.${p}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {(picker === 'move' || picker === 'copy') && (
        <div className="checklist-bulk-popover">
          <div className="checklist-bulk-popover-head">
            <span>
              {picker === 'move'
                ? t('checklist.bulk.moveTo')
                : t('checklist.bulk.copyTo')}
            </span>
            <button
              type="button"
              className="checklist-icon-btn"
              onClick={() => setPicker(null)}
              aria-label={t('checklist.actions.cancel')}
            >
              <X size={15} />
            </button>
          </div>
          <div className="chip-row">
            {otherLists.map((listDef) => (
              <button
                key={listDef.id}
                type="button"
                className="chip"
                onClick={() => {
                  if (picker === 'move') onMoveTo(listDef.id);
                  else onCopyTo(listDef.id);
                  setPicker(null);
                }}
              >
                {getLocalizedListName(listDef, locale)}
              </button>
            ))}
          </div>
        </div>
      )}

      {picker === 'delete' && (
        <div className="checklist-bulk-popover is-danger">
          <strong>
            {t('checklist.bulk.confirmDeleteTitle', { count: selectedCount })}
          </strong>
          <p className="muted" style={{ fontSize: '0.82rem' }}>
            {t('checklist.bulk.confirmDeleteBody', { count: selectedCount })}
          </p>
          <div className="row-actions" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPicker(null)}
            >
              {t('checklist.actions.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setPicker(null);
                onConfirmDelete();
              }}
            >
              <Trash2 size={14} />
              {t('checklist.bulk.deleteSelected')}
            </button>
          </div>
        </div>
      )}

      <div className="checklist-bulk-bar-inner">
        <div className="checklist-bulk-summary">
          <strong>
            {t('checklist.selection.selectedCount', { count: selectedCount })}
          </strong>
          <button
            type="button"
            className="checklist-bulk-cancel"
            onClick={onCancel}
          >
            {t('checklist.selection.cancel')}
          </button>
        </div>

        <div className="checklist-bulk-actions">
          <button
            type="button"
            className={`checklist-bulk-btn ${picker === 'status' ? 'active' : ''}`}
            onClick={() => togglePicker('status')}
          >
            <CheckCircle2 size={15} />
            <span>{t('checklist.bulk.changeStatus')}</span>
          </button>

          {(activeListDef.behavior === 'shopping' ||
            activeListDef.behavior === 'checklist') && (
            <button
              type="button"
              className={`checklist-bulk-btn ${picker === 'priority' ? 'active' : ''}`}
              onClick={() => togglePicker('priority')}
            >
              <Flag size={15} />
              <span>{t('checklist.bulk.changePriority')}</span>
            </button>
          )}

          <button
            type="button"
            className={`checklist-bulk-btn ${picker === 'move' ? 'active' : ''}`}
            onClick={() => togglePicker('move')}
          >
            <ArrowRightLeft size={15} />
            <span>{t('checklist.bulk.moveTo')}</span>
          </button>

          <button
            type="button"
            className={`checklist-bulk-btn ${picker === 'copy' ? 'active' : ''}`}
            onClick={() => togglePicker('copy')}
          >
            <Copy size={15} />
            <span>{t('checklist.bulk.copyTo')}</span>
          </button>

          <button
            type="button"
            className={`checklist-bulk-btn is-danger ${
              picker === 'delete' ? 'active' : ''
            }`}
            onClick={() => togglePicker('delete')}
          >
            <Trash2 size={15} />
            <span>{t('checklist.bulk.deleteSelected')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
