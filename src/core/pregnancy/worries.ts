/**
 * Pregnancy worry / symptom logs — kinds, titles, and period summaries.
 */
import { eventDayIso } from '../baby/logs';
import { localHm } from '../calendar/meta';
import type { TFunction } from '../i18n';
import { addDays, todayIso } from './engine';
import type {
  CalendarEvent,
  MovementLevel,
  PainLocation,
  SpottingColor,
  SpottingSeenIn,
  WorryDetails,
  WorryKind,
  WorrySeverity,
} from '../types';

export const WORRY_KINDS: readonly WorryKind[] = [
  'spotting',
  'pain',
  'movement',
  'swelling',
  'dizziness',
  'fluid',
  'contraction',
  'nausea',
  'other',
] as const;

export const SPOTTING_COLORS: readonly SpottingColor[] = [
  'very_light_pink',
  'pink',
  'brown',
  'red',
  'heavy',
] as const;

export const SPOTTING_SEEN_IN: readonly SpottingSeenIn[] = [
  'urine',
  'pad',
  'wipe',
  'other',
] as const;

export const PAIN_LOCATIONS: readonly PainLocation[] = [
  'stomach',
  'pelvic',
  'back',
  'head',
  'cramp',
  'other',
] as const;

export const MOVEMENT_LEVELS: readonly MovementLevel[] = [
  'too_active',
  'normal',
  'reduced',
  'none',
] as const;

export const WORRY_SEVERITIES: readonly WorrySeverity[] = [
  'mild',
  'moderate',
  'strong',
] as const;

export type WorryPeriodDays = 7 | 14 | 30;

export const WORRY_PERIODS: readonly WorryPeriodDays[] = [7, 14, 30];

export type WorryQuickId =
  | 'spotting_very_light_pink'
  | 'spotting_pink'
  | 'pain_stomach'
  | 'pain_other'
  | 'movement_felt'
  | 'movement_too_active'
  | 'movement_reduced'
  | 'movement_none'
  | 'more';

export const WORRY_QUICK_IDS: readonly WorryQuickId[] = [
  'spotting_very_light_pink',
  'spotting_pink',
  'pain_stomach',
  'pain_other',
  'more',
] as const;

export const MOVEMENT_QUICK_IDS: readonly WorryQuickId[] = [
  'movement_felt',
  'movement_too_active',
  'movement_reduced',
  'movement_none',
] as const;

export function isInstantWorryQuick(id: WorryQuickId): boolean {
  return (MOVEMENT_QUICK_IDS as readonly string[]).includes(id);
}

export function isWorryLogType(type: string): type is 'worry' {
  return type === 'worry';
}

export function detailsFromQuick(id: WorryQuickId): Partial<WorryDetails> {
  switch (id) {
    case 'spotting_very_light_pink':
      return {
        kind: 'spotting',
        spottingColor: 'very_light_pink',
        spottingSeenIn: 'urine',
      };
    case 'spotting_pink':
      return {
        kind: 'spotting',
        spottingColor: 'pink',
        spottingSeenIn: 'urine',
      };
    case 'pain_stomach':
      return { kind: 'pain', painLocation: 'stomach' };
    case 'pain_other':
      return { kind: 'pain', painLocation: 'other' };
    case 'movement_felt':
      return { kind: 'movement', movement: 'normal' };
    case 'movement_too_active':
      return { kind: 'movement', movement: 'too_active' };
    case 'movement_reduced':
      return { kind: 'movement', movement: 'reduced' };
    case 'movement_none':
      return { kind: 'movement', movement: 'none' };
    default:
      return { kind: 'spotting' };
  }
}

/** One-shot diary stamp for a tap (now). */
export function stampWorryLog(
  details: WorryDetails,
  t: TFunction
): Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt'> {
  const day = todayIso();
  const hm = localHm();
  return {
    type: 'worry',
    title: worryTitle(details, t),
    worry: details,
    startAt: day,
    timesOfDay: [hm],
    takenAt: `${day}T${hm}:00`,
    allDay: false,
    recurrence: 'none',
  };
}

export function worryTitle(details: WorryDetails, t: TFunction): string {
  const sev = details.severity
    ? t(`calendar.worry.severity.${details.severity}`)
    : '';

  if (details.kind === 'spotting') {
    const color = details.spottingColor
      ? t(`calendar.worry.spotting.${details.spottingColor}`)
      : t('calendar.worry.kinds.spotting');
    if (details.spottingSeenIn === 'urine') {
      const base = t('calendar.worry.titleSpottingUrine', { color });
      return sev ? `${base} · ${sev}` : base;
    }
    const seen = details.spottingSeenIn
      ? t(`calendar.worry.seenIn.${details.spottingSeenIn}`)
      : '';
    const parts = [color];
    if (seen) parts.push(seen);
    if (sev) parts.push(sev);
    return parts.join(' · ');
  }

  if (details.kind === 'pain') {
    const loc = details.painLocation
      ? t(`calendar.worry.pain.${details.painLocation}`)
      : t('calendar.worry.kinds.pain');
    const parts = [loc];
    if (sev) parts.push(sev);
    return parts.join(' · ');
  }

  if (details.kind === 'movement') {
    const level = details.movement
      ? t(`calendar.worry.movement.${details.movement}`)
      : t('calendar.worry.kinds.movement');
    return sev ? `${level} · ${sev}` : level;
  }

  const kind = t(`calendar.worry.kinds.${details.kind}`);
  return sev ? `${kind} · ${sev}` : kind;
}

export function eventsForWorry(
  events: CalendarEvent[],
  fromIso: string,
  toIso: string
): CalendarEvent[] {
  return events
    .filter((e) => e.type === 'worry' && !e.babyId)
    .filter((e) => {
      const day = eventDayIso(e);
      return day >= fromIso && day <= toIso;
    })
    .toSorted((a, b) =>
      (b.takenAt ?? b.createdAt).localeCompare(a.takenAt ?? a.createdAt)
    );
}

export type WorryPeriodSummary = {
  from: string;
  to: string;
  total: number;
  spotting: number;
  pain: number;
  movementFelt: number;
  movementActive: number;
  movementQuiet: number;
  other: number;
  items: CalendarEvent[];
};

export function worryPeriodSummary(
  events: CalendarEvent[],
  days: WorryPeriodDays,
  today = todayIso()
): WorryPeriodSummary {
  const from = addDays(today, -(days - 1));
  const items = eventsForWorry(events, from, today);
  let spotting = 0;
  let pain = 0;
  let movementFelt = 0;
  let movementActive = 0;
  let movementQuiet = 0;
  let other = 0;
  for (const e of items) {
    const kind = e.worry?.kind;
    if (kind === 'spotting') spotting += 1;
    else if (kind === 'pain') pain += 1;
    else if (kind === 'movement') {
      const m = e.worry?.movement;
      if (m === 'too_active') movementActive += 1;
      else if (m === 'reduced' || m === 'none') movementQuiet += 1;
      else movementFelt += 1;
    } else other += 1;
  }
  return {
    from,
    to: today,
    total: items.length,
    spotting,
    pain,
    movementFelt,
    movementActive,
    movementQuiet,
    other,
    items,
  };
}

export function lastMovement(
  events: CalendarEvent[]
): CalendarEvent | null {
  const list = events
    .filter((e) => e.type === 'worry' && e.worry?.kind === 'movement' && !e.babyId)
    .toSorted((a, b) =>
      (b.takenAt ?? b.createdAt).localeCompare(a.takenAt ?? a.createdAt)
    );
  return list[0] ?? null;
}

export function groupWorryItemsByDay(
  items: CalendarEvent[]
): Array<{ day: string; items: CalendarEvent[] }> {
  const map = new Map<string, CalendarEvent[]>();
  for (const e of items) {
    const day = eventDayIso(e);
    const arr = map.get(day) ?? [];
    arr.push(e);
    map.set(day, arr);
  }
  return [...map.entries()].map(([day, list]) => ({ day, items: list }));
}
