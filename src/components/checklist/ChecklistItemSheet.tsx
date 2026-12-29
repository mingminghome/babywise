import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, Plus, Trash2, X } from 'lucide-react';
import {
  defaultCategoryForListDef,
  defaultStatusForBehavior,
  getLocalizedListName,
  statusesForListDef,
} from '../../core/checklist/lists';
import {
  createChecklistItem,
  getLocalizedItemName,
} from '../../core/checklist/logic';
import {
  CHECKLIST_PRIORITIES,
  CHECKLIST_SEASONS,
  CHECKLIST_STAGES,
  CHECKLIST_UNITS,
  type ChecklistDefinition,
  type ChecklistItem,
  type ChecklistPriority,
  type ChecklistStatus,
} from '../../core/checklist/types';
import type { TFunction } from '../../core/i18n';

type Props = {
  t: TFunction;
  locale: string;
  listDef: ChecklistDefinition;
  availableCategories: string[];
  /** Existing item when editing; null when adding a new item. */
  item: ChecklistItem | null;
  onClose: () => void;
  onSave: (saved: ChecklistItem, keepOpen: boolean) => void;
  onDelete?: (id: string) => void;
  onAddCustomCategory: (category: string) => void;
};

export function ChecklistItemSheet({
  t,
  locale,
  listDef,
  availableCategories,
  item,
  onClose,
  onSave,
  onDelete,
  onAddCustomCategory,
}: Props) {
  const isEdit = item !== null;
  const hasSections = Array.isArray(listDef.sections) && listDef.sections.length > 0;
  const allowedStatuses = statusesForListDef(listDef);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(() =>
    item ? getLocalizedItemName(item, locale) : ''
  );
  const [category, setCategory] = useState(
    () => item?.category ?? defaultCategoryForListDef(listDef)
  );
  const [stage, setStage] = useState(() => item?.stage ?? 'Newborn / First Size');
  const [qtyOwned, setQtyOwned] = useState(() =>
    item ? item.qtyOwned : listDef.behavior === 'inventory' ? 1 : 0
  );
  const [qtyTarget, setQtyTarget] = useState(() => item?.qtyTarget ?? 1);
  const [unit, setUnit] = useState(() => item?.unit ?? 'pcs');
  const [season, setSeason] = useState(() => item?.season ?? 'All-Season');
  const [status, setStatus] = useState<ChecklistStatus>(
    () => item?.status ?? defaultStatusForBehavior(listDef.behavior)
  );
  const [priority, setPriority] = useState<ChecklistPriority>(
    () => item?.priority ?? (listDef.behavior === 'shopping' ? 'high' : 'medium')
  );
  const [notes, setNotes] = useState(() => item?.notes ?? '');

  const [addingCustomCat, setAddingCustomCat] = useState(false);
  const [customCatDraft, setCustomCatDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const categoryLabel = (cat: string): string => {
    const key = `checklist.categories.${cat}`;
    const translated = t(key);
    return translated === key ? cat : translated;
  };

  const stageLabel = (st: string): string => {
    const key = `checklist.stages.${st}`;
    const translated = t(key);
    return translated === key ? st : translated;
  };

  const unitLabel = (u: string): string => {
    const key = `checklist.units.${u}`;
    const translated = t(key);
    return translated === key ? u : translated;
  };

  const commitSave = (keepOpen: boolean) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();

    if (item) {
      const updated: ChecklistItem = {
        ...item,
        name: trimmed,
        category,
        stage,
        qtyOwned: Math.max(0, qtyOwned),
        qtyTarget: Math.max(1, qtyTarget),
        unit,
        season,
        status,
        priority,
        notes: notes.trim() || undefined,
        updatedAt: now,
      };
      onSave(updated, false);
      onClose();
      return;
    }

    const created = createChecklistItem({
      listType: listDef.id,
      name: trimmed,
      category,
      stage,
      qtyOwned: listDef.behavior === 'inventory' ? Math.max(0, qtyOwned) : Math.max(0, qtyOwned),
      qtyTarget: Math.max(1, qtyTarget),
      unit,
      season,
      status,
      priority,
      notes: notes.trim() || undefined,
      updatedAt: now,
    });

    onSave(created, keepOpen);
    if (keepOpen) {
      setName('');
      setNotes('');
      setQtyTarget(1);
      setQtyOwned(listDef.behavior === 'inventory' ? 1 : 0);
      nameInputRef.current?.focus();
    } else {
      onClose();
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    commitSave(false);
  };

  const handleSaveCustomCategory = () => {
    const trimmed = customCatDraft.trim();
    if (!trimmed) return;
    onAddCustomCategory(trimmed);
    setCategory(trimmed);
    setCustomCatDraft('');
    setAddingCustomCat(false);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checklist-item-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet checklist-sheet">
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div className="sheet-header-copy">
            <h2 id="checklist-item-sheet-title" className="sheet-title">
              {isEdit
                ? t('checklist.quickAdd.editTitle')
                : t('checklist.quickAdd.addTitle')}
            </h2>
            <p className="sheet-subtitle">
              {getLocalizedListName(listDef, locale)}
            </p>
          </div>
          <button
            type="button"
            className="checklist-icon-btn"
            aria-label={t('checklist.actions.cancel')}
            onClick={onClose}
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        <form className="checklist-sheet-form" onSubmit={handleSubmit}>
          <div className="checklist-edit-grid">
            <label className="checklist-edit-field span-2">
              <span>{t('checklist.fields.name')}</span>
              <input
                ref={nameInputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('checklist.quickAdd.placeholder')}
                autoFocus
              />
            </label>

            <label className="checklist-edit-field">
              <span>
                {hasSections
                  ? t('checklist.quickAdd.section')
                  : t('checklist.fields.category')}
              </span>
              <select
                className="checklist-native-select"
                value={category}
                onChange={(e) => {
                  if (e.target.value === '__add_custom__') {
                    setAddingCustomCat(true);
                  } else {
                    setCategory(e.target.value);
                  }
                }}
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {categoryLabel(cat)}
                  </option>
                ))}
                {!hasSections && (
                  <option value="__add_custom__">
                    {t('checklist.quickAdd.addCategory')}
                  </option>
                )}
              </select>
            </label>

            <label className="checklist-edit-field">
              <span>{t('checklist.fields.stage')}</span>
              <select
                className="checklist-native-select"
                value={stage}
                onChange={(e) => setStage(e.target.value)}
              >
                {CHECKLIST_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {stageLabel(st)}
                  </option>
                ))}
              </select>
            </label>

            {addingCustomCat && (
              <div className="checklist-quick-row span-2">
                <input
                  type="text"
                  className="checklist-quick-input"
                  value={customCatDraft}
                  onChange={(e) => setCustomCatDraft(e.target.value)}
                  placeholder={t('checklist.quickAdd.customCategoryPlaceholder')}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleSaveCustomCategory}
                >
                  {t('checklist.actions.save')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setAddingCustomCat(false)}
                >
                  {t('checklist.actions.cancel')}
                </button>
              </div>
            )}

            {listDef.behavior !== 'checklist' && (
              <>
                <label className="checklist-edit-field">
                  <span>{t('checklist.fields.qtyOwned')}</span>
                  <input
                    type="number"
                    min={0}
                    value={qtyOwned}
                    onChange={(e) =>
                      setQtyOwned(Math.max(0, Number(e.target.value) || 0))
                    }
                  />
                </label>

                <label className="checklist-edit-field">
                  <span>{t('checklist.fields.qtyTarget')}</span>
                  <input
                    type="number"
                    min={1}
                    value={qtyTarget}
                    onChange={(e) => {
                      const nextTarget = Math.max(1, Number(e.target.value) || 1);
                      setQtyTarget(nextTarget);
                      if (!isEdit && listDef.behavior === 'inventory') {
                        setQtyOwned(nextTarget);
                      }
                    }}
                  />
                </label>

                <label className="checklist-edit-field">
                  <span>{t('checklist.fields.unit')}</span>
                  <select
                    className="checklist-native-select"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  >
                    {CHECKLIST_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {unitLabel(u)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="checklist-edit-field">
                  <span>{t('checklist.fields.season')}</span>
                  <select
                    className="checklist-native-select"
                    value={season}
                    onChange={(e) => setSeason(e.target.value)}
                  >
                    {CHECKLIST_SEASONS.map((s) => (
                      <option key={s} value={s}>
                        {t(`checklist.seasons.${s}`)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            <label className="checklist-edit-field">
              <span>{t('checklist.fields.status')}</span>
              <select
                className="checklist-native-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as ChecklistStatus)}
              >
                {allowedStatuses.map((st) => (
                  <option key={st} value={st}>
                    {t(`checklist.statuses.${st}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="checklist-edit-field">
              <span>{t('checklist.fields.priority')}</span>
              <select
                className="checklist-native-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as ChecklistPriority)}
              >
                {CHECKLIST_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t(`checklist.priorities.${p}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="checklist-edit-field span-2">
              <span>{t('checklist.fields.notes')}</span>
              <textarea
                rows={2}
                value={notes}
                placeholder={t('checklist.fields.notesPlaceholder')}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>

          <div className="checklist-sheet-actions">
            {isEdit && onDelete && (
              <div>
                {!confirmDelete ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={15} aria-hidden />
                    {t('checklist.actions.delete')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      onDelete(item.id);
                      onClose();
                    }}
                  >
                    {t('checklist.actions.confirmDelete')}
                  </button>
                )}
              </div>
            )}

            <div className="row-actions" style={{ marginLeft: 'auto' }}>
              {!isEdit && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!name.trim()}
                  onClick={() => commitSave(true)}
                >
                  <Plus size={15} aria-hidden />
                  {t('checklist.quickAdd.saveAndAddAnother')}
                </button>
              )}
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!name.trim()}
              >
                <Check size={16} aria-hidden />
                {t('checklist.actions.save')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
