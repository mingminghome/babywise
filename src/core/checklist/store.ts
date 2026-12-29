import { STORAGE_KEYS } from '../storage/keys';
import type { ChecklistDefinition, ChecklistItem } from './types';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('BabyWise checklist storage write failed:', e);
  }
}

export function getChecklistItems(): ChecklistItem[] {
  const raw = readJson<ChecklistItem[]>(STORAGE_KEYS.checklist, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item) =>
      item &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.listType === 'string' &&
      item.listType.trim().length > 0
  );
}

export function saveChecklistItems(items: ChecklistItem[]): void {
  writeJson(STORAGE_KEYS.checklist, items);
}

export function getChecklistCustomCategories(): string[] {
  const raw = readJson<string[]>(STORAGE_KEYS.checklistCategories, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((c) => typeof c === 'string' && c.trim().length > 0);
}

export function saveChecklistCustomCategories(categories: string[]): void {
  const unique = Array.from(
    new Set(categories.map((c) => c.trim()).filter(Boolean))
  );
  writeJson(STORAGE_KEYS.checklistCategories, unique);
}

export function getChecklistCustomLists(): ChecklistDefinition[] {
  const raw = readJson<ChecklistDefinition[]>(STORAGE_KEYS.checklistLists, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (l) =>
      l &&
      typeof l.id === 'string' &&
      l.id.trim().length > 0 &&
      typeof l.name === 'string' &&
      l.name.trim().length > 0
  );
}

export function saveChecklistCustomLists(lists: ChecklistDefinition[]): void {
  writeJson(STORAGE_KEYS.checklistLists, lists);
}
