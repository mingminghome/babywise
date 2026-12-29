import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileJson,
  FileSpreadsheet,
  FileUp,
  X,
} from 'lucide-react';
import {
  autoMapCsvColumns,
  CSV_COLUMNS,
  defaultChecklistFilename,
  downloadTextFile,
  exportChecklistCsv,
  exportChecklistJson,
  mergeChecklistItems,
  parseChecklistJson,
  parseCsvText,
  validateCsvRows,
  type ChecklistImportMode,
  type CsvColumnKey,
  type CsvColumnMapping,
  type CsvParsedTable,
} from '../../core/checklist/importExport';
import { getLocalizedListName } from '../../core/checklist/lists';
import type {
  ChecklistDefinition,
  ChecklistExportJson,
  ChecklistItem,
  ChecklistListType,
} from '../../core/checklist/types';
import type { TFunction } from '../../core/i18n';

type Props = {
  t: TFunction;
  locale: string;
  activeList: ChecklistListType;
  items: ChecklistItem[];
  customCategories: string[];
  customLists: ChecklistDefinition[];
  allLists: readonly ChecklistDefinition[];
  onClose: () => void;
  onApplyImport: (
    nextItems: ChecklistItem[],
    nextCategories: string[],
    nextCustomLists: ChecklistDefinition[],
    summary: { total: number; added: number; updated: number }
  ) => void;
};

const MAPPABLE_FIELDS: Array<{ key: CsvColumnKey; labelKey: string }> = [
  { key: 'name', labelKey: 'checklist.fields.name' },
  { key: 'listType', labelKey: 'checklist.tabs.inventory' },
  { key: 'category', labelKey: 'checklist.fields.category' },
  { key: 'stage', labelKey: 'checklist.fields.stage' },
  { key: 'qtyOwned', labelKey: 'checklist.fields.qtyOwned' },
  { key: 'qtyTarget', labelKey: 'checklist.fields.qtyTarget' },
  { key: 'unit', labelKey: 'checklist.fields.unit' },
  { key: 'status', labelKey: 'checklist.fields.status' },
  { key: 'priority', labelKey: 'checklist.fields.priority' },
  { key: 'season', labelKey: 'checklist.fields.season' },
  { key: 'notes', labelKey: 'checklist.fields.notes' },
  { key: 'nameEn', labelKey: 'checklist.fields.name' },
  { key: 'nameZh', labelKey: 'checklist.fields.name' },
];

export function ChecklistImportExportSheet({
  t,
  locale,
  activeList,
  items,
  customCategories,
  customLists,
  allLists,
  onClose,
  onApplyImport,
}: Props) {
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<ChecklistImportMode>('merge');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // JSON preview state
  const [jsonPreview, setJsonPreview] = useState<{
    data: ChecklistExportJson;
    warnings: string[];
  } | null>(null);

  // CSV preview & mapping state
  const [csvTable, setCsvTable] = useState<CsvParsedTable | null>(null);
  const [csvMapping, setCsvMapping] = useState<CsvColumnMapping>({});
  const [csvDefaultList, setCsvDefaultList] = useState<ChecklistListType>(activeList);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const csvValidation = useMemo(() => {
    if (!csvTable) return null;
    return validateCsvRows(csvTable.rows, csvMapping, csvDefaultList);
  }, [csvTable, csvMapping, csvDefaultList]);

  const handleExportJson = () => {
    const json = exportChecklistJson(items, {
      language: locale,
      customCategories,
      customLists,
    });
    downloadTextFile(
      defaultChecklistFilename('json', 'all'),
      json,
      'application/json;charset=utf-8'
    );
    setErrorMsg(null);
    setStatusMsg(t('checklist.importExport.exportSuccess'));
  };

  const handleExportCsv = (listType?: ChecklistListType) => {
    const csv = exportChecklistCsv(items, { listType, includeBom: true });
    downloadTextFile(
      defaultChecklistFilename('csv', listType ?? 'all'),
      csv,
      'text/csv;charset=utf-8'
    );
    setErrorMsg(null);
    setStatusMsg(t('checklist.importExport.exportSuccess'));
  };

  const onPickJson = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setCsvTable(null);
    try {
      const text = await file.text();
      const parsed = parseChecklistJson(text);
      if (!parsed.ok) {
        setJsonPreview(null);
        setErrorMsg(
          t('checklist.importExport.invalidFile', { message: parsed.message })
        );
        return;
      }
      setJsonPreview({ data: parsed.data, warnings: parsed.warnings });
    } catch {
      setErrorMsg(
        t('checklist.importExport.invalidFile', { message: 'Unreadable file' })
      );
    } finally {
      if (jsonInputRef.current) jsonInputRef.current.value = '';
    }
  };

  const onPickCsv = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setJsonPreview(null);
    try {
      const text = await file.text();
      const table = parseCsvText(text);
      if (table.headers.length === 0 || table.rows.length === 0) {
        setCsvTable(null);
        setErrorMsg(
          t('checklist.importExport.invalidFile', {
            message: 'CSV file is empty or has no data rows.',
          })
        );
        return;
      }
      setCsvTable(table);
      setCsvMapping(autoMapCsvColumns(table.headers));
    } catch {
      setErrorMsg(
        t('checklist.importExport.invalidFile', { message: 'Unreadable CSV file' })
      );
    } finally {
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  const confirmJsonImport = () => {
    if (!jsonPreview) return;
    const merged = mergeChecklistItems(items, jsonPreview.data.items, mode);
    const nextCats =
      mode === 'replace'
        ? jsonPreview.data.customCategories
        : Array.from(
            new Set([...customCategories, ...jsonPreview.data.customCategories])
          );
    const incomingLists = jsonPreview.data.customLists ?? [];
    const nextLists =
      mode === 'replace'
        ? incomingLists
        : (() => {
            const map = new Map(customLists.map((l) => [l.id, l]));
            for (const l of incomingLists) map.set(l.id, l);
            return [...map.values()];
          })();
    onApplyImport(merged.items, nextCats, nextLists, {
      total: jsonPreview.data.items.length,
      added: merged.added,
      updated: merged.updated,
    });
    onClose();
  };

  const confirmCsvImport = () => {
    if (!csvValidation || csvValidation.validItems.length === 0) return;
    const merged = mergeChecklistItems(items, csvValidation.validItems, mode);
    onApplyImport(merged.items, customCategories, customLists, {
      total: csvValidation.validItems.length,
      added: merged.added,
      updated: merged.updated,
    });
    onClose();
  };

  const updateMapping = (key: CsvColumnKey, val: string) => {
    setCsvMapping((prev) => {
      const next = { ...prev };
      if (val === '') {
        delete next[key];
      } else {
        next[key] = Number(val);
      }
      return next;
    });
  };

  const fieldDisplayLabel = (key: CsvColumnKey, labelKey: string) => {
    if (key === 'listType') return 'listType';
    if (key === 'nameEn') return 'nameEn (EN)';
    if (key === 'nameZh') return 'nameZh (繁中)';
    return `${t(labelKey)} (${key})`;
  };

  const jsonCounts = useMemo(() => {
    if (!jsonPreview) return null;
    const list = jsonPreview.data.items;
    return {
      total: list.length,
      inventory: list.filter((i) => i.listType === 'inventory').length,
      missing: list.filter((i) => i.listType === 'missing').length,
      bag: list.filter((i) => i.listType === 'hospital_bag').length,
    };
  }, [jsonPreview]);

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checklist-io-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet checklist-sheet">
        <div className="sheet-handle" />
        <div className="checklist-sheet-header">
          <h2 id="checklist-io-title">{t('checklist.importExport.title')}</h2>
          <button
            type="button"
            className="checklist-icon-btn"
            aria-label={t('checklist.actions.cancel')}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {/* Export Section */}
        <section className="card-soft checklist-io-section">
          <h3>
            <Download size={16} /> {t('checklist.importExport.exportSection')}
          </h3>
          <div className="checklist-io-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleExportJson}
            >
              <FileJson size={16} />
              {t('checklist.importExport.exportJson')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleExportCsv(undefined)}
            >
              <FileSpreadsheet size={16} />
              {t('checklist.importExport.exportCsvAll')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => handleExportCsv(activeList)}
            >
              <FileSpreadsheet size={16} />
              {t('checklist.importExport.exportCsvCurrent')}
            </button>
          </div>
          <p className="muted checklist-io-hint">
            {t('checklist.importExport.exportJsonHint')}
          </p>
          <p className="muted checklist-io-hint">
            {t('checklist.importExport.exportCsvHint')}
          </p>
        </section>

        {/* Import Section */}
        <section className="card-soft checklist-io-section">
          <h3>
            <FileUp size={16} /> {t('checklist.importExport.importSection')}
          </h3>

          <div className="checklist-io-mode">
            <span className="muted checklist-io-label">
              {t('checklist.importExport.modeLabel')}
            </span>
            <div className="chip-row">
              <button
                type="button"
                className={`chip ${mode === 'merge' ? 'active' : ''}`}
                onClick={() => setMode('merge')}
              >
                {t('checklist.importExport.modeMerge')}
              </button>
              <button
                type="button"
                className={`chip ${mode === 'replace' ? 'active' : ''}`}
                onClick={() => setMode('replace')}
              >
                {t('checklist.importExport.modeReplace')}
              </button>
            </div>
            {mode === 'replace' && (
              <p className="checklist-warn-text">
                <AlertTriangle size={14} />{' '}
                {t('checklist.importExport.replaceWarning')}
              </p>
            )}
          </div>

          <div className="checklist-io-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => jsonInputRef.current?.click()}
            >
              <FileJson size={16} />
              {t('checklist.importExport.importJsonBtn')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => csvInputRef.current?.click()}
            >
              <FileSpreadsheet size={16} />
              {t('checklist.importExport.importCsvBtn')}
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => void onPickJson(e.target.files?.[0])}
            />
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => void onPickCsv(e.target.files?.[0])}
            />
          </div>

          {errorMsg && (
            <div className="checklist-error-box" role="alert">
              <AlertTriangle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="clean-result" role="status">
              {statusMsg}
            </div>
          )}

          {/* JSON Import Preview */}
          {jsonPreview && jsonCounts && (
            <div className="checklist-preview-box">
              <h4>{t('checklist.importExport.previewTitle')}</h4>
              <p className="checklist-preview-summary">
                {t('checklist.importExport.previewSummary', jsonCounts)}
              </p>
              <p className="muted" style={{ fontSize: '0.82rem' }}>
                {t('checklist.importExport.previewSchema', {
                  v: jsonPreview.data.schemaVersion,
                  lang: jsonPreview.data.language,
                })}
              </p>
              {jsonPreview.warnings.length > 0 && (
                <ul className="checklist-error-list">
                  {jsonPreview.warnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              )}
              <div className="row-actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setJsonPreview(null)}
                >
                  {t('checklist.actions.cancel')}
                </button>
                <button
                  type="button"
                  className={mode === 'replace' ? 'btn btn-danger' : 'btn btn-primary'}
                  onClick={confirmJsonImport}
                >
                  {t('checklist.importExport.applyImport', { n: jsonCounts.total })}
                </button>
              </div>
            </div>
          )}

          {/* CSV Column Mapping & Validation Preview */}
          {csvTable && csvValidation && (
            <div className="checklist-preview-box">
              <h4>{t('checklist.importExport.mappingTitle')}</h4>
              <p className="muted" style={{ fontSize: '0.82rem' }}>
                {t('checklist.importExport.mappingHint')}
              </p>

              <div className="checklist-mapping-default">
                <label htmlFor="csv-default-list">
                  {t('checklist.importExport.defaultListLabel')}
                </label>
                <select
                  id="csv-default-list"
                  className="checklist-native-select"
                  value={csvDefaultList}
                  onChange={(e) =>
                    setCsvDefaultList(e.target.value as ChecklistListType)
                  }
                >
                  {allLists.map((listDef) => (
                    <option key={listDef.id} value={listDef.id}>
                      {getLocalizedListName(listDef, locale)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="checklist-mapping-grid">
                {MAPPABLE_FIELDS.filter((f) =>
                  (CSV_COLUMNS as readonly string[]).includes(f.key)
                ).map((f) => (
                  <label key={f.key} className="checklist-mapping-row">
                    <span>{fieldDisplayLabel(f.key, f.labelKey)}</span>
                    <select
                      className="checklist-native-select"
                      value={
                        csvMapping[f.key] !== undefined
                          ? String(csvMapping[f.key])
                          : ''
                      }
                      onChange={(e) => updateMapping(f.key, e.target.value)}
                    >
                      <option value="">{t('checklist.importExport.unmapped')}</option>
                      {csvTable.headers.map((h, idx) => (
                        <option key={`${h}-${idx}`} value={String(idx)}>
                          {h || `Column ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>

              <p className="checklist-preview-summary" style={{ marginTop: 10 }}>
                {t('checklist.importExport.validRowsCount', {
                  n: csvValidation.validItems.length,
                })}
              </p>

              {csvValidation.errors.length > 0 && (
                <div className="checklist-error-box" role="alert">
                  <div>
                    <strong>
                      {t('checklist.importExport.validationErrors', {
                        n: csvValidation.errors.length,
                      })}
                    </strong>
                    <ul className="checklist-error-list">
                      {csvValidation.errors.slice(0, 6).map((err, idx) => (
                        <li key={idx}>
                          Row {err.row} ({err.field}): {err.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              <div className="row-actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setCsvTable(null)}
                >
                  {t('checklist.actions.cancel')}
                </button>
                <button
                  type="button"
                  className={mode === 'replace' ? 'btn btn-danger' : 'btn btn-primary'}
                  disabled={csvValidation.validItems.length === 0}
                  onClick={confirmCsvImport}
                >
                  {t('checklist.importExport.applyImport', {
                    n: csvValidation.validItems.length,
                  })}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
