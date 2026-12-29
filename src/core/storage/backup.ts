/**
 * Export / import BabyWise local data as a JSON backup file.
 * Complements day share/copy — full diary portable between devices/browsers.
 */

import { APP_VERSION } from '../../version';
import { mergeChecklistItems } from '../checklist/importExport';
import {
  getChecklistCustomCategories,
  getChecklistCustomLists,
  getChecklistItems,
  saveChecklistCustomCategories,
  saveChecklistCustomLists,
  saveChecklistItems,
} from '../checklist/store';
import type { ChecklistDefinition, ChecklistItem } from '../checklist/types';
import type {
  AppSettings,
  AskHistoryItem,
  BabyProfile,
  CalendarEvent,
  LaborSession,
  PregnancyProfile,
} from '../types';
import {
  getAskHistory,
  getBabies,
  getDefaultSettings,
  getEvents,
  getLaborSessions,
  getProfile,
  getSettings,
  hasDisclaimerAck,
  saveAskHistory,
  saveBabies,
  saveEvents,
  saveLaborSessions,
  saveProfile,
  saveSettings,
  STORAGE_KEYS,
} from './store';

export const BACKUP_FORMAT = 'babywise-backup' as const;
export const BACKUP_VERSION = 1 as const;

export type BackupData = {
  profile: PregnancyProfile | null;
  events: CalendarEvent[];
  settings: AppSettings | null;
  askHistory: AskHistoryItem[];
  babies: BabyProfile[];
  laborSessions: LaborSession[];
  checklist?: ChecklistItem[];
  checklistCategories?: string[];
  checklistLists?: ChecklistDefinition[];
  /** ISO string if disclaimer was accepted on source device */
  disclaimerAck: string | null;
};

export type BabywiseBackup = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  appVersion: string;
  data: BackupData;
};

export type BackupImportMode = 'replace' | 'mergeEvents';

export type BackupImportResult =
  | {
      ok: true;
      mode: BackupImportMode;
      profile: boolean;
      events: number;
      settings: boolean;
      askHistory: number;
      babies: number;
      laborSessions: number;
    }
  | { ok: false; reason: 'invalid' | 'unsupported' | 'empty' | 'parse' };

function readDisclaimerAck(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.disclaimerAck);
  } catch {
    return null;
  }
}

function writeDisclaimerAck(iso: string | null): void {
  try {
    if (iso) localStorage.setItem(STORAGE_KEYS.disclaimerAck, iso);
    else localStorage.removeItem(STORAGE_KEYS.disclaimerAck);
  } catch {
    /* ignore */
  }
}

/** Build a portable snapshot of all BabyWise local stores. */
export function buildBackup(): BabywiseBackup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    data: {
      profile: getProfile(),
      events: getEvents(),
      settings: getSettings(),
      askHistory: getAskHistory(),
      babies: getBabies(),
      laborSessions: getLaborSessions(),
      checklist: getChecklistItems(),
      checklistCategories: getChecklistCustomCategories(),
      checklistLists: getChecklistCustomLists(),
      disclaimerAck: readDisclaimerAck() ?? (hasDisclaimerAck() ? new Date().toISOString() : null),
    },
  };
}

export function backupToJson(backup: BabywiseBackup = buildBackup()): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

export function defaultBackupFilename(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `babywise-backup-${y}${m}${day}.json`;
}

/** Download JSON file via browser download. */
export function downloadBackupFile(
  filename = defaultBackupFilename(),
  backup: BabywiseBackup = buildBackup()
): void {
  const blob = new Blob([backupToJson(backup)], {
    type: 'application/json;charset=utf-8',
  });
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

/** Try OS share sheet with a file; falls back to download. */
export async function shareOrDownloadBackup(
  backup: BabywiseBackup = buildBackup()
): Promise<'share' | 'download'> {
  const filename = defaultBackupFilename();
  const json = backupToJson(backup);
  const file = new File([json], filename, {
    type: 'application/json',
  });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'BabyWise backup',
          text: 'BabyWise local data backup',
        });
        return 'share';
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        // User cancelled — still offer nothing further
        throw e;
      }
      // Fall through to download
    }
  }

  downloadBackupFile(filename, backup);
  return 'download';
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asEvents(raw: unknown): CalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is CalendarEvent =>
      isObject(e) && typeof e.id === 'string' && typeof e.title === 'string'
  ) as CalendarEvent[];
}

function asAskHistory(raw: unknown): AskHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is AskHistoryItem =>
      isObject(e) &&
      typeof e.id === 'string' &&
      typeof e.query === 'string' &&
      isObject(e.result)
  ) as AskHistoryItem[];
}

function asBabies(raw: unknown): BabyProfile[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (b): b is BabyProfile =>
      isObject(b) && typeof b.id === 'string' && typeof b.name === 'string'
  ) as BabyProfile[];
}

function asLaborSessions(raw: unknown): LaborSession[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (s): s is LaborSession =>
      isObject(s) && typeof s.id === 'string' && Array.isArray(s.contractions)
  ) as LaborSession[];
}

function asChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is ChecklistItem =>
      isObject(item) &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.listType === 'string' &&
      item.listType.trim().length > 0
  ) as ChecklistItem[];
}

function asChecklistLists(raw: unknown): ChecklistDefinition[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (l): l is ChecklistDefinition =>
      isObject(l) && typeof l.id === 'string' && typeof l.name === 'string'
  ) as ChecklistDefinition[];
}

function asStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
}

function asProfile(raw: unknown): PregnancyProfile | null {
  if (!isObject(raw)) return null;
  if (raw.method !== 'lmp' && raw.method !== 'due_date') return null;
  return raw as unknown as PregnancyProfile;
}

function asSettings(raw: unknown): AppSettings | null {
  if (!isObject(raw)) return null;
  // Route through getSettings merge path via save would re-normalize;
  // here we only shape the object; getSettings normalizes on next load.
  const base = getDefaultSettings();
  const partial = raw as Partial<AppSettings>;
  return {
    ...base,
    ...partial,
    gestationalDisplay: partial.gestationalDisplay ?? base.gestationalDisplay,
    showMascot: partial.showMascot ?? base.showMascot,
    ai: {
      ...base.ai,
      ...(isObject(raw.ai) ? (raw.ai as AppSettings['ai']) : {}),
    },
  };
}

/** Parse and validate a backup JSON string or object. */
export function parseBackup(raw: unknown): BabywiseBackup | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isObject(obj)) return null;
  if (obj.format !== BACKUP_FORMAT) return null;
  if (obj.version !== 1 && obj.version !== BACKUP_VERSION) return null;
  if (!isObject(obj.data)) return null;

  const data = obj.data;
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt:
      typeof obj.exportedAt === 'string'
        ? obj.exportedAt
        : new Date().toISOString(),
    appVersion:
      typeof obj.appVersion === 'string' ? obj.appVersion : APP_VERSION,
    data: {
      profile: asProfile(data.profile),
      events: asEvents(data.events),
      settings: asSettings(data.settings),
      askHistory: asAskHistory(data.askHistory),
      babies: asBabies(data.babies),
      laborSessions: asLaborSessions(data.laborSessions),
      checklist: asChecklist(data.checklist),
      checklistCategories: asStringList(data.checklistCategories),
      checklistLists: asChecklistLists(data.checklistLists),
      disclaimerAck:
        typeof data.disclaimerAck === 'string' ? data.disclaimerAck : null,
    },
  };
}

/**
 * Apply a validated backup into localStorage.
 * - replace: overwrite profile, events, settings, ask history
 * - mergeEvents: keep profile/settings; union events + ask history by id
 */
export function applyBackup(
  backup: BabywiseBackup,
  mode: BackupImportMode = 'replace'
): BackupImportResult {
  const { data } = backup;
  const hasAnything =
    data.profile ||
    data.events.length > 0 ||
    data.settings ||
    data.askHistory.length > 0 ||
    data.babies.length > 0 ||
    data.laborSessions.length > 0 ||
    (data.checklist?.length ?? 0) > 0;
  if (!hasAnything) {
    return { ok: false, reason: 'empty' };
  }

  if (mode === 'replace') {
    if (data.profile) saveProfile(data.profile);
    saveEvents(data.events);
    if (data.settings) saveSettings(data.settings);
    saveAskHistory(data.askHistory);
    saveBabies(data.babies);
    saveLaborSessions(data.laborSessions);
    if (data.checklist) saveChecklistItems(data.checklist);
    if (data.checklistCategories) saveChecklistCustomCategories(data.checklistCategories);
    if (data.checklistLists) saveChecklistCustomLists(data.checklistLists);
    if (data.disclaimerAck) writeDisclaimerAck(data.disclaimerAck);
  } else {
    // mergeEvents: append events / history that don't collide on id
    const existing = getEvents();
    const ids = new Set(existing.map((e) => e.id));
    const merged = [...existing];
    for (const e of data.events) {
      if (!ids.has(e.id)) {
        merged.push(e);
        ids.add(e.id);
      } else {
        // Same id — keep imported (newer backup often intended)
        const idx = merged.findIndex((x) => x.id === e.id);
        if (idx >= 0) merged[idx] = e;
      }
    }
    saveEvents(merged);

    const hist = getAskHistory();
    const hIds = new Set(hist.map((h) => h.id));
    const mergedHist = [...hist];
    for (const h of data.askHistory) {
      if (!hIds.has(h.id)) {
        mergedHist.push(h);
        hIds.add(h.id);
      }
    }
    saveAskHistory(mergedHist.slice(0, 30));

    const babies = getBabies();
    const bIds = new Set(babies.map((b) => b.id));
    const mergedBabies = [...babies];
    for (const b of data.babies) {
      const idx = mergedBabies.findIndex((x) => x.id === b.id);
      if (idx >= 0) mergedBabies[idx] = b;
      else if (!bIds.has(b.id)) {
        mergedBabies.push(b);
        bIds.add(b.id);
      }
    }
    saveBabies(mergedBabies);

    const labor = getLaborSessions();
    const lIds = new Set(labor.map((s) => s.id));
    const mergedLabor = [...labor];
    for (const s of data.laborSessions) {
      const idx = mergedLabor.findIndex((x) => x.id === s.id);
      if (idx >= 0) mergedLabor[idx] = s;
      else if (!lIds.has(s.id)) {
        mergedLabor.push(s);
        lIds.add(s.id);
      }
    }
    saveLaborSessions(mergedLabor);

    if (data.checklist && data.checklist.length > 0) {
      const mergedChecklist = mergeChecklistItems(
        getChecklistItems(),
        data.checklist,
        'merge'
      );
      saveChecklistItems(mergedChecklist.items);
    }
    if (data.checklistCategories && data.checklistCategories.length > 0) {
      saveChecklistCustomCategories([
        ...getChecklistCustomCategories(),
        ...data.checklistCategories,
      ]);
    }
    if (data.checklistLists && data.checklistLists.length > 0) {
      const existingLists = getChecklistCustomLists();
      const map = new Map(existingLists.map((l) => [l.id, l]));
      for (const l of data.checklistLists) map.set(l.id, l);
      saveChecklistCustomLists([...map.values()]);
    }

    // Optionally fill missing profile from backup
    if (data.profile && !getProfile()) {
      saveProfile(data.profile);
    }
  }

  return {
    ok: true,
    mode,
    profile: Boolean(data.profile),
    events: data.events.length,
    settings: Boolean(data.settings),
    askHistory: data.askHistory.length,
    babies: data.babies.length,
    laborSessions: data.laborSessions.length,
  };
}

export async function readBackupFile(file: File): Promise<BackupImportResult | { ok: false; reason: 'parse' } | { ok: true; preview: BabywiseBackup }> {
  try {
    const text = await file.text();
    const backup = parseBackup(text);
    if (!backup) return { ok: false, reason: 'parse' };
    return { ok: true, preview: backup };
  } catch {
    return { ok: false, reason: 'parse' };
  }
}
