import {
  clampQty,
  createChecklistItem,
  defaultCategoryForList,
  defaultStatusForList,
  isValidListType,
  isValidPriority,
  isValidStatus,
} from './logic.ts';
import {
  CHECKLIST_EXPORT_FORMAT,
  CHECKLIST_SCHEMA_VERSION,
  LIST_BEHAVIORS,
  SUPPORTED_CHECKLIST_SCHEMA_VERSIONS,
  type ChecklistDefinition,
  type ChecklistExportJson,
  type ChecklistIconKey,
  type ChecklistItem,
  type ChecklistListType,
  type ChecklistPriority,
  type ChecklistStatus,
  type ListBehavior,
} from './types.ts';

export const UTF8_BOM = '\uFEFF';

export const CSV_COLUMNS = [
  'id',
  'listType',
  'name',
  'nameEn',
  'nameZh',
  'category',
  'stage',
  'qtyOwned',
  'qtyTarget',
  'unit',
  'status',
  'priority',
  'season',
  'notes',
  'updatedAt',
] as const;

export type CsvColumnKey = (typeof CSV_COLUMNS)[number];

export type ChecklistImportMode = 'merge' | 'replace';

export type JsonImportValidation =
  | {
      ok: true;
      data: ChecklistExportJson;
      warnings: string[];
    }
  | {
      ok: false;
      error: 'parse' | 'invalid_format' | 'unsupported_version' | 'empty';
      message: string;
    };

export function buildChecklistExportJson(
  items: ChecklistItem[],
  opts: {
    language?: string;
    customCategories?: string[];
    customLists?: ChecklistDefinition[];
    exportedAt?: string;
  } = {}
): ChecklistExportJson {
  return {
    format: CHECKLIST_EXPORT_FORMAT,
    schemaVersion: CHECKLIST_SCHEMA_VERSION,
    exportedAt: opts.exportedAt ?? new Date().toISOString(),
    language: opts.language ?? 'en',
    customCategories: opts.customCategories ?? [],
    ...(opts.customLists && opts.customLists.length > 0
      ? { customLists: opts.customLists }
      : {}),
    items,
  };
}

export function exportChecklistJson(
  items: ChecklistItem[],
  opts: {
    language?: string;
    customCategories?: string[];
    customLists?: ChecklistDefinition[];
    exportedAt?: string;
  } = {}
): string {
  return `${JSON.stringify(buildChecklistExportJson(items, opts), null, 2)}\n`;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function parseChecklistJson(raw: unknown): JsonImportValidation {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {
        ok: false,
        error: 'parse',
        message: 'File is not valid JSON.',
      };
    }
  }

  if (!isObject(obj)) {
    return {
      ok: false,
      error: 'invalid_format',
      message: 'Expected a JSON object.',
    };
  }

  if (
    obj.schemaVersion !== undefined &&
    !(SUPPORTED_CHECKLIST_SCHEMA_VERSIONS as readonly unknown[]).includes(
      obj.schemaVersion
    )
  ) {
    return {
      ok: false,
      error: 'unsupported_version',
      message: `Unsupported schemaVersion: ${String(obj.schemaVersion)}. Expected 1 or ${CHECKLIST_SCHEMA_VERSION}.`,
    };
  }

  if (
    obj.format !== undefined &&
    obj.format !== CHECKLIST_EXPORT_FORMAT
  ) {
    return {
      ok: false,
      error: 'invalid_format',
      message: `Unexpected format: ${String(obj.format)}.`,
    };
  }

  if (!Array.isArray(obj.items)) {
    return {
      ok: false,
      error: 'invalid_format',
      message: 'Missing items array.',
    };
  }

  const warnings: string[] = [];
  const validItems: ChecklistItem[] = [];

  for (let i = 0; i < obj.items.length; i++) {
    const entry = obj.items[i];
    if (!isObject(entry)) {
      warnings.push(`Row ${i + 1}: skipped non-object item.`);
      continue;
    }
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (!name) {
      warnings.push(`Row ${i + 1}: skipped item without a name.`);
      continue;
    }
    const listType: ChecklistListType = isValidListType(entry.listType)
      ? entry.listType
      : 'inventory';
    if (entry.listType !== undefined && !isValidListType(entry.listType)) {
      warnings.push(`Row ${i + 1} (${name}): unknown listType, defaulted to inventory.`);
    }

    const status: ChecklistStatus = isValidStatus(entry.status)
      ? entry.status
      : defaultStatusForList(listType);
    const priority: ChecklistPriority = isValidPriority(entry.priority)
      ? entry.priority
      : 'medium';

    validItems.push(
      createChecklistItem({
        id: typeof entry.id === 'string' ? entry.id : undefined,
        listType,
        name,
        nameEn: typeof entry.nameEn === 'string' ? entry.nameEn : undefined,
        nameZh: typeof entry.nameZh === 'string' ? entry.nameZh : undefined,
        category:
          typeof entry.category === 'string' && entry.category.trim()
            ? entry.category
            : defaultCategoryForList(listType),
        stage: typeof entry.stage === 'string' ? entry.stage : 'General',
        qtyOwned: clampQty(entry.qtyOwned, listType === 'inventory' ? 1 : 0),
        qtyTarget: Math.max(1, clampQty(entry.qtyTarget, 1)),
        unit: typeof entry.unit === 'string' ? entry.unit : undefined,
        status,
        priority,
        season: typeof entry.season === 'string' ? entry.season : undefined,
        notes: typeof entry.notes === 'string' ? entry.notes : undefined,
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : undefined,
      })
    );
  }

  if (validItems.length === 0) {
    return {
      ok: false,
      error: 'empty',
      message: 'No valid checklist items found in JSON.',
    };
  }

  const customCategories = Array.isArray(obj.customCategories)
    ? obj.customCategories
        .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        .map((c) => c.trim())
    : [];

  const customLists: ChecklistDefinition[] = Array.isArray(obj.customLists)
    ? obj.customLists
        .filter(
          (l): l is Record<string, unknown> =>
            isObject(l) &&
            typeof l.id === 'string' &&
            l.id.trim().length > 0 &&
            typeof l.name === 'string' &&
            l.name.trim().length > 0
        )
        .map((l, idx) => ({
          id: String(l.id).trim(),
          name: String(l.name).trim(),
          ...(typeof l.nameEn === 'string' ? { nameEn: l.nameEn } : {}),
          ...(typeof l.nameZh === 'string' ? { nameZh: l.nameZh } : {}),
          icon: (typeof l.icon === 'string' ? l.icon : 'check-square') as ChecklistIconKey,
          behavior: (LIST_BEHAVIORS as readonly string[]).includes(String(l.behavior))
            ? (l.behavior as ListBehavior)
            : 'checklist',
          ...(Array.isArray(l.sections)
            ? {
                sections: l.sections.filter(
                  (s): s is string => typeof s === 'string' && s.trim().length > 0
                ),
              }
            : {}),
          isBuiltIn: false,
          order: typeof l.order === 'number' ? l.order : 3 + idx,
          createdAt:
            typeof l.createdAt === 'string' ? l.createdAt : new Date().toISOString(),
        }))
    : [];

  return {
    ok: true,
    data: {
      format: CHECKLIST_EXPORT_FORMAT,
      schemaVersion: obj.schemaVersion === 1 ? 1 : CHECKLIST_SCHEMA_VERSION,
      exportedAt:
        typeof obj.exportedAt === 'string'
          ? obj.exportedAt
          : new Date().toISOString(),
      language: typeof obj.language === 'string' ? obj.language : 'en',
      customCategories,
      ...(customLists.length > 0 ? { customLists } : {}),
      items: validItems,
    },
    warnings,
  };
}

function itemNaturalKey(i: ChecklistItem): string {
  return `${i.listType}::${i.name.trim().toLowerCase()}::${i.stage.trim().toLowerCase()}`;
}

/**
 * Merge or replace checklist items.
 * - `replace`: returns `incoming`.
 * - `merge`: matches by `id` first, then by `(listType, lower(name), lower(stage))`;
 *   updates matched entries and appends new ones.
 */
export function mergeChecklistItems(
  existing: ChecklistItem[],
  incoming: ChecklistItem[],
  mode: ChecklistImportMode
): { items: ChecklistItem[]; added: number; updated: number } {
  if (mode === 'replace') {
    return { items: [...incoming], added: incoming.length, updated: 0 };
  }

  const next = [...existing];
  let added = 0;
  let updated = 0;

  for (const inc of incoming) {
    let idx = next.findIndex((x) => x.id === inc.id);
    if (idx < 0) {
      const nk = itemNaturalKey(inc);
      idx = next.findIndex((x) => itemNaturalKey(x) === nk);
    }
    if (idx >= 0) {
      next[idx] = { ...next[idx], ...inc, id: next[idx].id };
      updated += 1;
    } else {
      next.push(inc);
      added += 1;
    }
  }

  return { items: next, added, updated };
}

// ── CSV Export (RFC-4180 + UTF-8 BOM) ────────────────────────────────────────

function escapeCsvCell(value: string | number | undefined): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function exportChecklistCsv(
  items: ChecklistItem[],
  opts: { listType?: ChecklistListType; includeBom?: boolean } = {}
): string {
  const rows = opts.listType
    ? items.filter((i) => i.listType === opts.listType)
    : items;

  const lines: string[] = [CSV_COLUMNS.join(',')];
  for (const item of rows) {
    lines.push(
      [
        escapeCsvCell(item.id),
        escapeCsvCell(item.listType),
        escapeCsvCell(item.name),
        escapeCsvCell(item.nameEn),
        escapeCsvCell(item.nameZh),
        escapeCsvCell(item.category),
        escapeCsvCell(item.stage),
        escapeCsvCell(item.qtyOwned),
        escapeCsvCell(item.qtyTarget),
        escapeCsvCell(item.unit),
        escapeCsvCell(item.status),
        escapeCsvCell(item.priority),
        escapeCsvCell(item.season),
        escapeCsvCell(item.notes),
        escapeCsvCell(item.updatedAt),
      ].join(',')
    );
  }

  const body = `${lines.join('\r\n')}\r\n`;
  return opts.includeBom === false ? body : `${UTF8_BOM}${body}`;
}

// ── CSV Import & Column Mapping ──────────────────────────────────────────────

export type CsvParsedTable = {
  headers: string[];
  rows: string[][];
};

/** RFC-4180 CSV parser supporting quoted fields, escaped quotes, and multiline cells. */
export function parseCsvText(raw: string): CsvParsedTable {
  const text = raw.startsWith(UTF8_BOM) ? raw.slice(1) : raw;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };
  const [headers, ...dataRows] = nonEmpty;
  return {
    headers: headers.map((h) => h.trim()),
    rows: dataRows,
  };
}

export type CsvColumnMapping = Partial<Record<CsvColumnKey, number>>;

const HEADER_ALIASES: Record<CsvColumnKey, string[]> = {
  id: ['id', 'uuid', '編號'],
  listType: ['listtype', 'list_type', 'list', '清單', '清單類型'],
  name: ['name', 'item', 'title', 'item name', '名稱', '物品', '項目'],
  nameEn: ['nameen', 'name_en', 'english', '英文名稱'],
  nameZh: ['namezh', 'name_zh', 'chinese', '中文名稱'],
  category: ['category', 'section', 'group', '分類', '類別'],
  stage: ['stage', 'size', 'age', '階段', '尺碼'],
  qtyOwned: ['qtyowned', 'qty_owned', 'owned', 'qty', 'quantity', '現有數量', '數量'],
  qtyTarget: ['qtytarget', 'qty_target', 'target', 'needed', '目標數量', '需要數量'],
  unit: ['unit', '單位'],
  status: ['status', 'state', '狀態'],
  priority: ['priority', '優先度', '優先級'],
  season: ['season', '季節'],
  notes: ['notes', 'note', 'remark', 'remarks', '備註'],
  updatedAt: ['updatedat', 'updated_at', 'updated', '更新時間'],
};

export function autoMapCsvColumns(headers: string[]): CsvColumnMapping {
  const mapping: CsvColumnMapping = {};
  const normalized = headers.map((h) => h.trim().toLowerCase());

  for (const key of CSV_COLUMNS) {
    const aliases = HEADER_ALIASES[key];
    const idx = normalized.findIndex((h) => aliases.includes(h));
    if (idx >= 0) mapping[key] = idx;
  }

  return mapping;
}

export type CsvRowError = {
  /** 1-based data row number (excluding header; row 2 in spreadsheet = data row 1). */
  row: number;
  field: string;
  message: string;
};

export type CsvValidationResult = {
  validItems: ChecklistItem[];
  errors: CsvRowError[];
};

const LIST_TYPE_ALIASES: Record<string, ChecklistListType> = {
  inventory: 'inventory',
  'current inventory': 'inventory',
  現有清單: 'inventory',
  missing: 'missing',
  'to buy': 'missing',
  'out of stock': 'missing',
  缺貨: 'missing',
  待購: 'missing',
  '缺貨／待購清單': 'missing',
  hospital_bag: 'hospital_bag',
  'hospital bag': 'hospital_bag',
  走佬袋: 'hospital_bag',
  走佬袋清單: 'hospital_bag',
};

export function validateCsvRows(
  rows: string[][],
  mapping: CsvColumnMapping,
  defaultListType: ChecklistListType = 'inventory'
): CsvValidationResult {
  const validItems: ChecklistItem[] = [];
  const errors: CsvRowError[] = [];

  const cell = (row: string[], key: CsvColumnKey): string => {
    const idx = mapping[key];
    if (idx === undefined || idx < 0 || idx >= row.length) return '';
    return (row[idx] ?? '').trim();
  };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2; // spreadsheet line number (header = 1)
    const name = cell(row, 'name');
    if (!name) {
      errors.push({
        row: rowNum,
        field: 'name',
        message: 'Missing required item name.',
      });
      continue;
    }

    const rawListType = cell(row, 'listType');
    let listType: ChecklistListType = defaultListType;
    if (rawListType) {
      const mapped = LIST_TYPE_ALIASES[rawListType.toLowerCase()];
      if (!mapped) {
        errors.push({
          row: rowNum,
          field: 'listType',
          message: `Invalid listType "${rawListType}". Expected inventory, missing, or hospital_bag.`,
        });
        continue;
      }
      listType = mapped;
    }

    const rawOwned = cell(row, 'qtyOwned');
    let qtyOwned = listType === 'inventory' ? 1 : 0;
    if (rawOwned !== '') {
      const n = Number(rawOwned);
      if (!Number.isFinite(n) || n < 0) {
        errors.push({
          row: rowNum,
          field: 'qtyOwned',
          message: `Invalid qtyOwned "${rawOwned}". Must be a non-negative number.`,
        });
        continue;
      }
      qtyOwned = Math.floor(n);
    }

    const rawTarget = cell(row, 'qtyTarget');
    let qtyTarget = Math.max(1, qtyOwned || 1);
    if (rawTarget !== '') {
      const n = Number(rawTarget);
      if (!Number.isFinite(n) || n < 1) {
        errors.push({
          row: rowNum,
          field: 'qtyTarget',
          message: `Invalid qtyTarget "${rawTarget}". Must be >= 1.`,
        });
        continue;
      }
      qtyTarget = Math.floor(n);
    }

    const rawStatus = cell(row, 'status').toLowerCase();
    let status: ChecklistStatus = defaultStatusForList(listType);
    if (rawStatus) {
      if (!isValidStatus(rawStatus)) {
        errors.push({
          row: rowNum,
          field: 'status',
          message: `Invalid status "${rawStatus}".`,
        });
        continue;
      }
      status = rawStatus;
    }

    const rawPriority = cell(row, 'priority').toLowerCase();
    let priority: ChecklistPriority = 'medium';
    if (rawPriority) {
      if (!isValidPriority(rawPriority)) {
        errors.push({
          row: rowNum,
          field: 'priority',
          message: `Invalid priority "${rawPriority}". Expected high, medium, low, or conditional.`,
        });
        continue;
      }
      priority = rawPriority;
    }

    validItems.push(
      createChecklistItem({
        id: cell(row, 'id') || undefined,
        listType,
        name,
        nameEn: cell(row, 'nameEn') || undefined,
        nameZh: cell(row, 'nameZh') || undefined,
        category: cell(row, 'category') || defaultCategoryForList(listType),
        stage: cell(row, 'stage') || 'General',
        qtyOwned,
        qtyTarget,
        unit: cell(row, 'unit') || undefined,
        status,
        priority,
        season: cell(row, 'season') || undefined,
        notes: cell(row, 'notes') || undefined,
        updatedAt: cell(row, 'updatedAt') || undefined,
      })
    );
  }

  return { validItems, errors };
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function defaultChecklistFilename(ext: 'json' | 'csv', suffix = 'all'): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `babywise-checklist-${suffix}-${y}${m}${day}.${ext}`;
}
