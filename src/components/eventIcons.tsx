import {
  Activity,
  AlertTriangle,
  Baby,
  Bell,
  CalendarClock,
  CheckCircle2,
  CloudDrizzle,
  Droplet,
  Droplets,
  HeartPulse,
  Milk,
  Moon,
  Pause,
  PersonStanding,
  Pill,
  StickyNote,
  type LucideIcon,
} from 'lucide-react';
import type { EventType } from '../core/types';
import type { WorryQuickId } from '../core/pregnancy/worries';

const ICONS: Record<EventType, LucideIcon> = {
  medicine: Pill,
  medicine_log: CheckCircle2,
  appointment: CalendarClock,
  reminder: Bell,
  indicator: Activity,
  note: StickyNote,
  feed: Milk,
  diaper: Droplets,
  sleep: Moon,
  pump: Droplet,
  tummy: PersonStanding,
  spitup: CloudDrizzle,
  worry: HeartPulse,
};

const WORRY_QUICK_ICONS: Record<WorryQuickId, LucideIcon> = {
  spotting_very_light_pink: Droplet,
  spotting_pink: Droplets,
  pain_stomach: HeartPulse,
  pain_other: AlertTriangle,
  movement_felt: Baby,
  movement_too_active: Activity,
  movement_reduced: Moon,
  movement_none: Pause,
  more: HeartPulse,
};

export function worryQuickIcon(id: WorryQuickId): LucideIcon {
  return WORRY_QUICK_ICONS[id] ?? HeartPulse;
}

export function eventTypeIcon(type: EventType): LucideIcon {
  return ICONS[type] ?? StickyNote;
}

/** Quick-log glyph: appointment is today’s date; others are a larger lucide icon, no chip frame. */
export function QuickLogGlyph({ type }: { type: EventType }) {
  if (type === 'appointment') {
    return (
      <span className="quick-log-icon is-appointment is-date" aria-hidden>
        {new Date().getDate()}
      </span>
    );
  }
  const Icon = eventTypeIcon(type);
  return (
    <span className={`quick-log-icon is-${type}`} aria-hidden>
      <Icon size={26} strokeWidth={2.05} />
    </span>
  );
}
