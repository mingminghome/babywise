import { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Sparkles, X } from 'lucide-react';
import {
  createCustomList,
  CUSTOM_LIST_TEMPLATES,
  type CustomListTemplate,
} from '../../core/checklist/lists';
import {
  CHECKLIST_ICON_KEYS,
  type ChecklistDefinition,
  type ChecklistIconKey,
  type ChecklistItem,
  type ListBehavior,
} from '../../core/checklist/types';
import type { TFunction } from '../../core/i18n';
import { ListIcon } from './listIcons';

type Props = {
  t: TFunction;
  locale: string;
  existingCustomCount: number;
  onClose: () => void;
  onCreated: (list: ChecklistDefinition, starterItems: ChecklistItem[]) => void;
};

const BEHAVIOR_CARDS: Array<{
  behavior: ListBehavior;
  icon: ChecklistIconKey;
  titleKey: string;
  descKey: string;
}> = [
  {
    behavior: 'checklist',
    icon: 'check-square',
    titleKey: 'checklist.wizard.behaviorChecklist',
    descKey: 'checklist.wizard.behaviorChecklistDesc',
  },
  {
    behavior: 'packing',
    icon: 'backpack',
    titleKey: 'checklist.wizard.behaviorPacking',
    descKey: 'checklist.wizard.behaviorPackingDesc',
  },
  {
    behavior: 'shopping',
    icon: 'shopping-cart',
    titleKey: 'checklist.wizard.behaviorShopping',
    descKey: 'checklist.wizard.behaviorShoppingDesc',
  },
  {
    behavior: 'inventory',
    icon: 'package',
    titleKey: 'checklist.wizard.behaviorInventory',
    descKey: 'checklist.wizard.behaviorInventoryDesc',
  },
];

export function ChecklistWizardSheet({
  t,
  locale,
  existingCustomCount,
  onClose,
  onCreated,
}: Props) {
  const isZh = locale === 'zh-HK' || locale === 'zh-Hant' || locale.startsWith('zh');

  const [step, setStep] = useState<1 | 2>(1);
  const [selectedTemplate, setSelectedTemplate] =
    useState<CustomListTemplate | null>(null);
  const [behavior, setBehavior] = useState<ListBehavior>('checklist');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<ChecklistIconKey>('check-square');
  const [sections, setSections] = useState<string[]>([]);
  const [sectionDraft, setSectionDraft] = useState('');
  const [includeStarters, setIncludeStarters] = useState(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pickTemplate = (tpl: CustomListTemplate) => {
    setSelectedTemplate(tpl);
    setBehavior(tpl.behavior);
    setName(isZh ? tpl.nameZh : tpl.nameEn);
    setIcon(tpl.icon);
    setSections(tpl.sections ? [...tpl.sections] : []);
    setIncludeStarters(true);
    setStep(2);
  };

  const pickBlankBehavior = (b: ListBehavior, defaultIcon: ChecklistIconKey) => {
    setSelectedTemplate(null);
    setBehavior(b);
    setName('');
    setIcon(defaultIcon);
    setSections(b === 'packing' ? ['documents', 'baby', 'mum'] : []);
    setIncludeStarters(false);
    setStep(2);
  };

  const addSection = () => {
    const trimmed = sectionDraft.trim();
    if (!trimmed) return;
    if (!sections.includes(trimmed)) {
      setSections((prev) => [...prev, trimmed]);
    }
    setSectionDraft('');
  };

  const removeSection = (sec: string) => {
    setSections((prev) => prev.filter((s) => s !== sec));
  };

  const sectionLabel = (sec: string) => {
    const key = `checklist.categories.${sec}`;
    const tr = t(key);
    return tr === key ? sec : tr;
  };

  const handleCreate = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const isUnchangedTemplateName =
      selectedTemplate &&
      (trimmed === selectedTemplate.nameEn || trimmed === selectedTemplate.nameZh);

    const { list, starterItems } = createCustomList({
      name: trimmed,
      ...(isUnchangedTemplateName && selectedTemplate
        ? {
            nameEn: selectedTemplate.nameEn,
            nameZh: selectedTemplate.nameZh,
          }
        : {}),
      icon,
      behavior,
      sections: behavior === 'packing' ? sections : undefined,
      existingCount: existingCustomCount,
      starterItems:
        selectedTemplate && includeStarters ? selectedTemplate.starterItems : [],
      locale,
    });

    onCreated(list, starterItems);
    onClose();
  };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checklist-wizard-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet checklist-sheet">
        <div className="sheet-handle" />
        <div className="checklist-sheet-header">
          <h2 id="checklist-wizard-title">
            <Sparkles size={18} style={{ verticalAlign: -3, marginRight: 6 }} aria-hidden />
            {t('checklist.wizard.title')}
          </h2>
          <button
            type="button"
            className="checklist-icon-btn"
            aria-label={t('checklist.actions.cancel')}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <p className="muted" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
          {step === 1
            ? t('checklist.wizard.step1Title')
            : t('checklist.wizard.step2Title')}
        </p>

        {step === 1 ? (
          <div className="checklist-wizard-step">
            <div className="checklist-wizard-group">
              <span className="checklist-wizard-heading">
                {t('checklist.wizard.templatesHeading')}
              </span>
              <div className="checklist-wizard-grid">
                {CUSTOM_LIST_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="checklist-wizard-card"
                    onClick={() => pickTemplate(tpl)}
                  >
                    <div className="checklist-wizard-card-head">
                      <ListIcon icon={tpl.icon} size={18} />
                      <strong>{isZh ? tpl.nameZh : tpl.nameEn}</strong>
                    </div>
                    <span className="muted">
                      {isZh ? tpl.descZh : tpl.descEn}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="checklist-wizard-group">
              <span className="checklist-wizard-heading">
                {t('checklist.wizard.behaviorsHeading')}
              </span>
              <div className="checklist-wizard-grid">
                {BEHAVIOR_CARDS.map((b) => (
                  <button
                    key={b.behavior}
                    type="button"
                    className="checklist-wizard-card"
                    onClick={() => pickBlankBehavior(b.behavior, b.icon)}
                  >
                    <div className="checklist-wizard-card-head">
                      <ListIcon icon={b.icon} size={18} />
                      <strong>{t(b.titleKey)}</strong>
                    </div>
                    <span className="muted">{t(b.descKey)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="checklist-wizard-step">
            <label className="checklist-edit-field">
              <span>{t('checklist.wizard.nameLabel')}</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('checklist.wizard.namePlaceholder')}
                autoFocus
              />
            </label>

            <div className="checklist-edit-field">
              <span>{t('checklist.wizard.iconLabel')}</span>
              <div className="checklist-icon-picker">
                {CHECKLIST_ICON_KEYS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`checklist-icon-pick-btn ${icon === k ? 'active' : ''}`}
                    onClick={() => setIcon(k)}
                    aria-label={k}
                  >
                    <ListIcon icon={k} size={18} />
                  </button>
                ))}
              </div>
            </div>

            {behavior === 'packing' && (
              <div className="checklist-edit-field">
                <span>{t('checklist.wizard.sectionsLabel')}</span>
                <div className="chip-row">
                  {sections.map((sec) => (
                    <span key={sec} className="checklist-section-pill">
                      {sectionLabel(sec)}
                      <button
                        type="button"
                        onClick={() => removeSection(sec)}
                        aria-label={`Remove ${sec}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="checklist-quick-row" style={{ marginTop: 6 }}>
                  <input
                    type="text"
                    className="checklist-quick-input"
                    value={sectionDraft}
                    onChange={(e) => setSectionDraft(e.target.value)}
                    placeholder={t('checklist.wizard.sectionPlaceholder')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addSection();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={addSection}
                  >
                    <Plus size={14} /> {t('checklist.wizard.addSection')}
                  </button>
                </div>
              </div>
            )}

            {selectedTemplate && selectedTemplate.starterItems.length > 0 && (
              <label className="checklist-wizard-checkbox">
                <input
                  type="checkbox"
                  checked={includeStarters}
                  onChange={(e) => setIncludeStarters(e.target.checked)}
                />
                <span>
                  {t('checklist.wizard.includeStarters', {
                    count: selectedTemplate.starterItems.length,
                  })}
                </span>
              </label>
            )}

            <div className="row-actions" style={{ marginTop: 6 }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setStep(1)}
              >
                <ArrowLeft size={15} /> {t('checklist.wizard.back')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!name.trim()}
                onClick={handleCreate}
              >
                <Plus size={15} /> {t('checklist.wizard.create')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
