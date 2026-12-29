import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw, Sparkles, X } from 'lucide-react';
import type { PresetLoadMode } from '../../core/checklist/bulk';
import { buildTabPreset } from '../../core/checklist/seed';
import type { ChecklistListType } from '../../core/checklist/types';
import type { TFunction } from '../../core/i18n';

type Props = {
  t: TFunction;
  locale: string;
  activeList: ChecklistListType;
  currentTabCount: number;
  onClose: () => void;
  onConfirmLoad: (mode: PresetLoadMode) => void;
};

export function ChecklistPresetSheet({
  t,
  locale,
  activeList,
  currentTabCount,
  onClose,
  onConfirmLoad,
}: Props) {
  const [mode, setMode] = useState<'append' | 'replace_tab'>('append');
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const presetCount = useMemo(
    () => buildTabPreset(activeList, locale).length,
    [activeList, locale]
  );

  const presetMeta =
    activeList === 'inventory'
      ? {
          title: t('checklist.presets.inventoryTitle'),
          desc: t('checklist.presets.inventoryDesc'),
        }
      : activeList === 'missing'
        ? {
            title: t('checklist.presets.missingTitle'),
            desc: t('checklist.presets.missingDesc'),
          }
        : {
            title: t('checklist.presets.hospitalBagTitle'),
            desc: t('checklist.presets.hospitalBagDesc'),
          };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checklist-preset-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet checklist-sheet">
        <div className="sheet-handle" />
        <div className="checklist-sheet-header">
          <h2 id="checklist-preset-title">
            <Sparkles size={18} style={{ verticalAlign: -3, marginRight: 6 }} aria-hidden />
            {t('checklist.presets.title')}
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

        <p className="muted" style={{ fontSize: '0.84rem' }}>
          {t('checklist.presets.subtitle')}
        </p>

        <section className="card-soft checklist-preset-card">
          <strong>{presetMeta.title}</strong>
          <p className="muted" style={{ fontSize: '0.82rem', marginTop: 4 }}>
            {presetMeta.desc}
          </p>
        </section>

        <section className="checklist-io-mode">
          <span className="muted checklist-io-label">
            {t('checklist.presets.modeLabel')}
          </span>
          <div className="checklist-preset-modes">
            <button
              type="button"
              className={`checklist-preset-mode-btn ${mode === 'append' ? 'active' : ''}`}
              onClick={() => setMode('append')}
            >
              <strong>{t('checklist.presets.appendOnly')}</strong>
              <span className="muted">{t('checklist.presets.appendOnlyHint')}</span>
            </button>
            <button
              type="button"
              className={`checklist-preset-mode-btn ${
                mode === 'replace_tab' ? 'active is-warn' : ''
              }`}
              onClick={() => setMode('replace_tab')}
            >
              <strong>{t('checklist.presets.replaceTab')}</strong>
              <span className="muted">{t('checklist.presets.replaceTabHint')}</span>
            </button>
          </div>
          {mode === 'replace_tab' && currentTabCount > 0 && (
            <p className="checklist-warn-text">
              <AlertTriangle size={14} />{' '}
              {t('checklist.bulk.confirmClearTabBody', {
                count: currentTabCount,
                tab: t(`checklist.tabs.${activeList}`),
              })}
            </p>
          )}
        </section>

        <div className="row-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('checklist.actions.cancel')}
          </button>
          <button
            type="button"
            className={mode === 'replace_tab' ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={() => {
              onConfirmLoad(mode);
              onClose();
            }}
          >
            <Sparkles size={15} />
            {t('checklist.presets.applyBtn', { count: presetCount })}
          </button>
        </div>

        {/* Reset all 3 tabs to default */}
        <div className="checklist-preset-reset">
          {!confirmResetAll ? (
            <button
              type="button"
              className="checklist-mini-btn"
              onClick={() => setConfirmResetAll(true)}
            >
              <RotateCcw size={13} />
              {t('checklist.presets.resetToDefault')}
            </button>
          ) : (
            <div className="checklist-confirm-banner">
              <p className="muted">{t('checklist.presets.resetConfirmBody')}</p>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setConfirmResetAll(false)}
                >
                  {t('checklist.actions.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    onConfirmLoad('reset_all');
                    onClose();
                  }}
                >
                  <RotateCcw size={14} />
                  {t('checklist.presets.resetToDefault')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
