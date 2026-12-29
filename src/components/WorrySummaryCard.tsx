import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  Droplets,
  HeartPulse,
  Plus,
} from 'lucide-react';
import { eventTimeLabel } from '../core/calendar/meta';
import { localeTag, type TFunction } from '../core/i18n';
import {
  addDays,
  formatIsoDate,
  todayIso,
} from '../core/pregnancy/engine';
import {
  MOVEMENT_QUICK_IDS,
  WORRY_PERIODS,
  groupWorryItemsByDay,
  lastMovement,
  worryPeriodSummary,
  type WorryPeriodDays,
  type WorryQuickId,
} from '../core/pregnancy/worries';
import { worryQuickIcon } from './eventIcons';
import { FoldCard } from './FoldCard';
import type { CalendarEvent, Locale } from '../core/types';

type Props = {
  events: CalendarEvent[];
  t: TFunction;
  locale: Locale;
  onEdit: (e: CalendarEvent) => void;
  onLog?: () => void;
  onInstantLog?: (preset: WorryQuickId) => void;
  /** Optional cap on displayed history rows (e.g. on Home). */
  maxItems?: number;
  onViewAll?: () => void;
  foldId?: string;
};

function dayHeading(
  day: string,
  today: string,
  locale: Locale,
  t: TFunction
): string {
  if (day === today) return t('calendar.today');
  if (day === addDays(today, -1)) return t('calendar.worry.yesterday');
  return formatIsoDate(day, localeTag(locale));
}

function agoLabel(iso: string, t: TFunction): string {
  const start = Date.parse(iso);
  if (!Number.isFinite(start)) return '';
  const mins = Math.max(0, Math.round((Date.now() - start) / 60_000));
  if (mins < 1) return t('baby.justNow');
  if (mins < 60) return t('baby.minutesAgo', { n: mins });
  return t('baby.hoursAgo', { n: Math.floor(mins / 60) });
}

export function LoggedToast({
  text,
  undoLabel,
  onUndo,
  onGone,
}: {
  text: string;
  undoLabel: string;
  onUndo: () => void;
  onGone: () => void;
}) {
  useEffect(() => {
    const id = window.setTimeout(onGone, 4000);
    return () => window.clearTimeout(id);
    // Restart the hide timer when a new log lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onGone is a setState wrapper
  }, [text]);
  return (
    <div className="toast worry-toast" role="status">
      <span>{text}</span>
      <button type="button" onClick={onUndo}>
        {undoLabel}
      </button>
    </div>
  );
}

export function WorrySummaryCard({
  events,
  t,
  locale,
  onEdit,
  onLog,
  onInstantLog,
  maxItems,
  onViewAll,
  foldId = 'preg-worries',
}: Props) {
  const [period, setPeriod] = useState<WorryPeriodDays>(7);
  const stats = useMemo(
    () => worryPeriodSummary(events, period),
    [events, period]
  );
  const displayedItems = useMemo(
    () => (maxItems ? stats.items.slice(0, maxItems) : stats.items),
    [stats.items, maxItems]
  );
  const hasMore = Boolean(maxItems && stats.items.length > maxItems);
  const groups = useMemo(
    () => groupWorryItemsByDay(displayedItems),
    [displayedItems]
  );
  const last = useMemo(() => lastMovement(events), [events]);
  const today = todayIso();
  const lastWhen = last
    ? agoLabel(last.takenAt ?? last.createdAt, t)
    : '';

  return (
    <FoldCard
      foldId={foldId}
      title={t('home.worriesTitle')}
      t={t}
      className="card span-2 baby-summary-card worry-summary-card"
      headerExtra={
        <div className="chip-row baby-period-row" role="tablist">
          {WORRY_PERIODS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={period === id}
              className={`chip ${period === id ? 'active' : ''}`}
              onClick={() => setPeriod(id)}
            >
              {t(`calendar.worry.period.${id}`)}
            </button>
          ))}
        </div>
      }
    >
      {onInstantLog ? (
        <div className="worry-move-block">
          <div className="worry-move-kicker">{t('calendar.quickMovement')}</div>
          <div className="worry-move-taps">
            {MOVEMENT_QUICK_IDS.map((id) => {
              const Icon = worryQuickIcon(id);
              return (
                <button
                  key={id}
                  type="button"
                  className={`worry-move-tap is-${id}`}
                  onClick={() => onInstantLog(id)}
                >
                  <span className={`quick-log-icon is-worry is-${id}`} aria-hidden>
                    <Icon size={20} strokeWidth={2.1} />
                  </span>
                  <span>{t(`calendar.worry.quick.${id}`)}</span>
                </button>
              );
            })}
          </div>
          <p className="muted worry-move-last">
            {last && lastWhen
              ? t('calendar.worry.lastMoved', { when: lastWhen })
              : t('calendar.worry.noneMoved')}
            {' · '}
            {t('calendar.worry.tapHint')}
          </p>
        </div>
      ) : null}

      <div className="baby-stat-grid worry-stat-grid">
        <div className="baby-stat">
          <Droplets size={14} />
          <span className="muted">{t('calendar.worry.statSpotting')}</span>
          <strong>{stats.spotting}</strong>
        </div>
        <div className="baby-stat">
          <AlertTriangle size={14} />
          <span className="muted">{t('calendar.worry.statPain')}</span>
          <strong>{stats.pain}</strong>
        </div>
        <div className="baby-stat">
          <Baby size={14} />
          <span className="muted">{t('calendar.worry.statMoved')}</span>
          <strong>{stats.movementFelt + stats.movementActive}</strong>
        </div>
        <div className="baby-stat">
          <HeartPulse size={14} />
          <span className="muted">{t('calendar.worry.statQuiet')}</span>
          <strong>{stats.movementQuiet}</strong>
        </div>
      </div>

      {stats.total === 0 ? (
        <p className="muted baby-feed-hint">{t('home.worriesEmpty')}</p>
      ) : (
        <ol className="worry-timeline">
          {groups.map((g) => (
            <li key={g.day} className="worry-day-group">
              <div className="worry-day-label">
                {dayHeading(g.day, today, locale, t)}
              </div>
              <ul className="worry-day-items">
                {g.items.map((e) => {
                  const clock = eventTimeLabel(e);
                  const kind = e.worry?.kind ?? 'other';
                  return (
                    <li key={e.id}>
                      <button
                        type="button"
                        className={`worry-log-row is-${kind}`}
                        onClick={() => onEdit(e)}
                      >
                        <span className="worry-log-time">{clock || '—'}</span>
                        <span className="worry-log-title">{e.title}</span>
                        {e.notes ? (
                          <span className="muted worry-log-note">{e.notes}</span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}

      {hasMore && onViewAll ? (
        <button
          type="button"
          className="btn btn-ghost btn-block"
          style={{ marginTop: 6 }}
          onClick={onViewAll}
        >
          {t('home.worriesViewAll', { n: stats.items.length })}
        </button>
      ) : null}

      <p className="muted baby-feed-hint">{t('home.worriesHint')}</p>

      {onLog ? (
        <button type="button" className="btn btn-ghost btn-block" onClick={onLog}>
          <Plus size={16} />
          {t('home.worriesLog')}
        </button>
      ) : null}
    </FoldCard>
  );
}
