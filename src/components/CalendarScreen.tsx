import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  CalendarHeart,
  ChevronUp,
  HeartPulse,
  Milk,
  Pill,
  StickyNote,
  X,
} from 'lucide-react';
import { DayAgenda } from './DayAgenda';
import { FloatingAddMenu, type FloatingAddAction } from './ui/FloatingAddMenu';
import { eventTypeIcon, QuickLogGlyph, worryQuickIcon } from './eventIcons';
import { MedicineAutocomplete } from './MedicineAutocomplete';
import { StyledCheckbox } from './ui/StyledCheckbox';
import { StyledDateField } from './ui/StyledDateField';
import { StyledSelect } from './ui/StyledSelect';
import { findDuplicateMedicinePlan } from '../core/calendar/duplicates';
import { activeBaby } from '../core/baby/logs';
import {
  BABY_LOG_TYPES,
  CALENDAR_VIEWS,
  completeActionKey,
  EVENT_TYPES,
  filterEventsForScope,
  isBabyLogType,
  isWorryLogType,
  localHm,
  parseTimesInput,
  preferredCompleteKind,
  statusLabelKey,
  type CalendarScope,
  type CalendarViewMode,
} from '../core/calendar/meta';
import { groupByBabyWeek, eventsForDate } from '../core/calendar/resolve';
import {
  daysInMonthGrid,
  formatMonthTitle,
  sameMonth,
  startOfWeekMonday,
  weekDaysFrom,
  weekdayLabelsFor,
  addMonths,
} from '../core/calendar/grid';
import { getCompletion } from '../core/calendar/store';
import {
  formatIndicatorDisplay,
  getIndicatorMeta,
  INDICATORS,
} from '../core/indicators/catalog';
import { localeTag } from '../core/i18n';
import { todayIso, addDays } from '../core/pregnancy/engine';
import { BabyLogSheet, type BabyLogMode } from './BabyLogSheet';
import { FoldCard } from './FoldCard';
import { WorryLogSheet } from './WorryLogSheet';
import { LoggedToast, WorrySummaryCard } from './WorrySummaryCard';
import {
  MOVEMENT_QUICK_IDS,
  WORRY_QUICK_IDS,
  detailsFromQuick,
  isInstantWorryQuick,
  stampWorryLog,
  worryTitle,
  type WorryQuickId,
} from '../core/pregnancy/worries';
import type { AppState } from '../hooks/useAppState';
import type {
  CalendarEvent,
  EventType,
  IndicatorKind,
  Recurrence,
  WorryDetails,
} from '../core/types';

type ScheduleMode = 'date' | 'week' | 'both';

const emptyForm = {
  title: '',
  type: 'medicine' as EventType,
  scheduleMode: 'both' as ScheduleMode,
  startAt: todayIso(),
  endAt: '',
  fromBabyWeek: '',
  toBabyWeek: '',
  timesOfDay: '',
  recurrence: 'daily' as Recurrence,
  notes: '',
  medicineKey: undefined as string | undefined,
  notify: false,
  indicatorKind: 'weight' as IndicatorKind,
  indicatorValue: '',
  indicatorValueSecondary: '',
  indicatorUnit: 'kg',
  indicatorCustomLabel: '',
  doseLabel: '',
  takenTime: '',
  babyId: '',
};

function getScrollMain(): HTMLElement | null {
  return document.querySelector('.app-main');
}

export function CalendarScreen({ state }: { state: AppState }) {
  const {
    events,
    saveEvent,
    removeEvent,
    markComplete,
    profile,
    settings,
    babies,
    t,
    pendingCalendarAdd,
    clearPendingCalendarAdd,
  } = state;
  const hidePreg = settings.hidePregnancy === true;
  const hasBabies = babies.length > 0 && settings.babyCareEnabled === true;
  const currentBaby = activeBaby(babies, settings.activeBabyId);
  const [babyLogEvent, setBabyLogEvent] = useState<CalendarEvent | null>(null);
  const [babyLogNew, setBabyLogNew] = useState<BabyLogMode | null>(null);
  const [worryEvent, setWorryEvent] = useState<CalendarEvent | null>(null);
  const [worryNew, setWorryNew] = useState<WorryQuickId | null>(null);
  const [worryToast, setWorryToast] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [scope, setScope] = useState<CalendarScope>('all');
  const [view, setView] = useState<CalendarViewMode>('month');
  const [anchor, setAnchor] = useState(todayIso());
  const [selectedDay, setSelectedDay] = useState(todayIso());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>();
  const [form, setForm] = useState(emptyForm);
  const [showBackTop, setShowBackTop] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [dupConfirmName, setDupConfirmName] = useState<string | null>(null);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [sheetOpen]);

  // Show back-to-top after scrolling down the list
  useEffect(() => {
    const main = getScrollMain();
    if (!main) return;
    const onScroll = () => {
      setShowBackTop(main.scrollTop > 220);
    };
    onScroll();
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, []);

  const weekDates = useMemo(() => weekDaysFrom(anchor), [anchor]);
  const monthCells = useMemo(() => daysInMonthGrid(anchor), [anchor]);
  const weekdayLabels = weekdayLabelsFor(localeTag(settings.locale));

  const scopedEvents = useMemo(
    () => filterEventsForScope(events, scope),
    [events, scope]
  );
  const dateProfile = hidePreg ? null : profile;
  const todayList = useMemo(
    () => eventsForDate(scopedEvents, todayIso(), dateProfile),
    [scopedEvents, dateProfile]
  );
  const selectedList = useMemo(
    () => eventsForDate(scopedEvents, selectedDay, dateProfile),
    [scopedEvents, selectedDay, dateProfile]
  );
  const calViews = hidePreg
    ? CALENDAR_VIEWS.filter((v) => v.id !== 'babyWeek')
    : CALENDAR_VIEWS;
  const logBabyId =
    (scope !== 'all' && scope !== 'mother' ? scope : undefined) ||
    currentBaby?.id;

  useEffect(() => {
    if (hidePreg && view === 'babyWeek') setView('month');
  }, [hidePreg, view]);

  const scrollToTop = () => {
    getScrollMain()?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const logMovementNow = (preset: WorryQuickId) => {
    const details = {
      kind: 'movement',
      ...detailsFromQuick(preset),
    } as WorryDetails;
    const id = crypto.randomUUID();
    saveEvent({ id, ...stampWorryLog(details, t) });
    setWorryToast({ id, title: worryTitle(details, t) });
  };

  const indicatorMeta = getIndicatorMeta(form.indicatorKind);

  type OpenPreset =
    | { type: 'medicine' }
    | { type: 'medicine_log' }
    | { type: 'indicator'; kind?: IndicatorKind }
    | { type: 'worry'; preset?: WorryQuickId }
    | { type: EventType };

  const openNew = (preset: OpenPreset | boolean = { type: 'medicine' }) => {
    // legacy: openNew(true) → indicator
    const p: OpenPreset =
      typeof preset === 'boolean'
        ? preset
          ? { type: 'indicator' }
          : { type: 'medicine' }
        : preset;

    if (isBabyLogType(p.type)) {
      if (!logBabyId) return;
      setBabyLogNew(p.type as BabyLogMode);
      return;
    }

    if (p.type === 'worry') {
      const preset = 'preset' in p && p.preset ? p.preset : 'more';
      if (isInstantWorryQuick(preset)) {
        logMovementNow(preset);
        return;
      }
      setWorryNew(preset);
      return;
    }

    setEditId(undefined);
    const isInd = p.type === 'indicator';
    const isMedLog = p.type === 'medicine_log';
    const kind =
      isInd && 'kind' in p && p.kind ? p.kind : ('weight' as IndicatorKind);
    const meta = getIndicatorMeta(kind);

    setForm({
      ...emptyForm,
      startAt: todayIso(),
      type: p.type,
      recurrence: isInd || isMedLog ? 'none' : 'daily',
      timesOfDay: '',
      scheduleMode: hidePreg || isInd || isMedLog ? 'date' : 'both',
      indicatorKind: kind,
      indicatorUnit: meta.defaultUnit,
      indicatorValue: '',
      takenTime: '',
      doseLabel: '',
      notify: false,
      babyId: hidePreg ? logBabyId ?? '' : '',
    });
    setSheetOpen(true);
  };

  useEffect(() => {
    if (!pendingCalendarAdd) return;
    const type = pendingCalendarAdd;
    clearPendingCalendarAdd();
    openNew({ type });
    // openNew is recreated each render; pendingCalendarAdd is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCalendarAdd]);

  const openEdit = (e: CalendarEvent) => {
    if (isBabyLogType(e.type) || (e.type === 'indicator' && e.babyId)) {
      setBabyLogEvent(e);
      return;
    }
    if (isWorryLogType(e.type)) {
      setWorryEvent(e);
      return;
    }
    setEditId(e.id);
    const hasWeek = e.fromBabyWeek != null || e.toBabyWeek != null;
    const hasDate = !!e.startAt || !!e.endAt;
    let scheduleMode: ScheduleMode = 'date';
    if (hasWeek && hasDate) scheduleMode = 'both';
    else if (hasWeek) scheduleMode = 'week';
    const ind = e.indicator;
    const taken =
      e.takenAt?.slice(11, 16) || e.timesOfDay?.[0] || '';
    const timesStr = e.timesOfDay?.join(', ') ?? '';
    const hasTimes = (e.timesOfDay?.length ?? 0) > 0;
    setForm({
      title: e.title,
      type: e.type,
      scheduleMode,
      startAt: e.startAt?.slice(0, 10) ?? todayIso(),
      endAt: e.endAt?.slice(0, 10) ?? '',
      fromBabyWeek: e.fromBabyWeek != null ? String(e.fromBabyWeek) : '',
      toBabyWeek: e.toBabyWeek != null ? String(e.toBabyWeek) : '',
      timesOfDay: timesStr,
      recurrence: e.recurrence ?? 'none',
      notes: e.notes ?? '',
      medicineKey: e.medicineKey,
      notify: hasTimes && (e.notifyMinutesBefore?.length ?? 0) > 0,
      indicatorKind: ind?.kind ?? 'weight',
      indicatorValue: ind != null ? String(ind.value) : '',
      indicatorValueSecondary:
        ind?.valueSecondary != null ? String(ind.valueSecondary) : '',
      indicatorUnit: ind?.unit ?? getIndicatorMeta(ind?.kind ?? 'weight').defaultUnit,
      indicatorCustomLabel: ind?.customLabel ?? '',
      doseLabel: e.doseLabel ?? '',
      takenTime: taken,
      babyId: e.babyId ?? '',
    });
    setSheetOpen(true);
  };

  const setIndicatorKind = (kind: IndicatorKind) => {
    const meta = getIndicatorMeta(kind);
    setForm((f) => ({
      ...f,
      indicatorKind: kind,
      indicatorUnit: meta.defaultUnit,
      type: 'indicator',
    }));
  };

  const handleSave = (opts?: { allowDuplicateMedicine?: boolean }) => {
    const isIndicator = form.type === 'indicator';
    const isMedLog = form.type === 'medicine_log';
    if (!isIndicator && !form.title.trim()) return;
    if (isIndicator && form.indicatorValue === '') return;

    const useDate =
      isIndicator ||
      isMedLog ||
      form.scheduleMode === 'date' ||
      form.scheduleMode === 'both';
    const useWeek =
      !hidePreg &&
      !isIndicator &&
      !isMedLog &&
      (form.scheduleMode === 'week' || form.scheduleMode === 'both');
    const times = parseTimesInput(form.timesOfDay);

    let title = form.title.trim();
    let indicator = undefined as CalendarEvent['indicator'];
    let doseLabel: string | undefined;
    let takenAt: string | undefined;

    if (isIndicator) {
      const value = Number(form.indicatorValue);
      if (Number.isNaN(value)) return;
      const valueSecondary =
        form.indicatorValueSecondary !== ''
          ? Number(form.indicatorValueSecondary)
          : undefined;
      indicator = {
        kind: form.indicatorKind,
        value,
        valueSecondary:
          valueSecondary != null && !Number.isNaN(valueSecondary)
            ? valueSecondary
            : undefined,
        unit: form.indicatorUnit.trim(),
        customLabel:
          form.indicatorKind === 'custom'
            ? form.indicatorCustomLabel.trim() || undefined
            : undefined,
      };
      title = formatIndicatorDisplay(
        indicator.kind,
        indicator.value,
        indicator.unit,
        settings.locale,
        indicator.valueSecondary,
        indicator.customLabel
      );
      // Auto clock stamp so multiple BP/weight same day stay ordered
      // (form time optional override; default = now).
      const day = form.startAt || todayIso();
      const hm = form.takenTime.trim() || localHm();
      times.length = 0;
      times.push(hm);
      takenAt = `${day}T${hm}:00`;
    }

    if (isMedLog) {
      doseLabel = form.doseLabel.trim() || undefined;
      const hm = form.takenTime.trim();
      times.length = 0;
      if (hm) {
        takenAt = `${form.startAt || todayIso()}T${hm}:00`;
        times.push(hm);
      } else {
        takenAt = undefined;
      }
      if (doseLabel) {
        title = `${title} (${doseLabel})`;
      }
    }

    // Reminders only when a clock time exists (not for pure date-only non-readings)
    const canNotify =
      !isIndicator && !isMedLog && form.notify && times.length > 0;

    if (form.type === 'medicine' && !opts?.allowDuplicateMedicine) {
      const dup = findDuplicateMedicinePlan(events, {
        editId,
        type: form.type,
        title,
        medicineKey: form.medicineKey,
      });
      if (dup) {
        setDupConfirmName(dup.title);
        return;
      }
    }

    saveEvent({
      id: editId,
      title,
      type: form.type,
      startAt: useDate ? form.startAt || undefined : undefined,
      endAt:
        useDate && form.endAt && !isIndicator && !isMedLog
          ? form.endAt
          : undefined,
      fromBabyWeek:
        useWeek && form.fromBabyWeek !== ''
          ? Number(form.fromBabyWeek)
          : undefined,
      toBabyWeek:
        useWeek && form.toBabyWeek !== '' ? Number(form.toBabyWeek) : undefined,
      timesOfDay: times.length ? times : undefined,
      recurrence: isIndicator || isMedLog ? 'none' : form.recurrence,
      notes: form.notes.trim() || undefined,
      medicineKey: isIndicator ? undefined : form.medicineKey,
      notifyMinutesBefore: canNotify ? [0] : undefined,
      allDay: times.length === 0,
      indicator,
      doseLabel:
        isMedLog || form.type === 'medicine'
          ? form.doseLabel.trim() || undefined
          : undefined,
      takenAt: isIndicator || isMedLog ? takenAt : undefined,
      babyId: form.babyId || undefined,
    });
    setDupConfirmName(null);
    setSheetOpen(false);
  };

  const renderEvent = (e: CalendarEvent, dayIso: string = todayIso()) => {
    const Icon = eventTypeIcon(e.type);
    const done = getCompletion(e, dayIso);
    const primary = preferredCompleteKind(e.type);
    return (
      <div
        key={`${e.id}-${dayIso}`}
        className={`list-item event-row ${done ? 'is-complete' : ''}`}
      >
        <button
          type="button"
          className="event-main"
          onClick={() => openEdit(e)}
        >
          <div className="icon-bubble">
            <Icon size={18} />
          </div>
          <div style={{ flex: 1, textAlign: 'left' }}>
            <div style={{ fontWeight: 700 }}>
              {e.title}
              {done && (
                <span className="badge badge-green" style={{ marginLeft: 8 }}>
                  {t(statusLabelKey(done))}
                </span>
              )}
            </div>
            <div className="muted" style={{ fontSize: '0.85rem' }}>
              {t(`calendar.types.${e.type}`)}
              {e.doseLabel && e.type !== 'medicine_log'
                ? ` · ${e.doseLabel}`
                : ''}
              {e.timesOfDay?.length ? ` · ${e.timesOfDay.join(', ')}` : ''}
              {e.fromBabyWeek != null || e.toBabyWeek != null
                ? ` · ${
                    e.fromBabyWeek != null && e.toBabyWeek != null
                      ? t('calendar.weeksRange', {
                          a: e.fromBabyWeek,
                          b: e.toBabyWeek,
                        })
                      : e.toBabyWeek != null
                        ? t('calendar.untilWeek', { n: e.toBabyWeek })
                        : t('calendar.babyWeekTag', { n: e.fromBabyWeek! })
                  }`
                : ''}
            </div>
          </div>
        </button>
        {!isBabyLogType(e.type) && !isWorryLogType(e.type) && (
        <div className="event-actions">
          {done ? (
            <button
              type="button"
              className="chip"
              onClick={(ev) => {
                ev.stopPropagation();
                markComplete(e.id, dayIso, null);
              }}
            >
              {t('calendar.markClear')}
            </button>
          ) : (
            <button
              type="button"
              className="chip active"
              onClick={(ev) => {
                ev.stopPropagation();
                markComplete(e.id, dayIso, primary);
              }}
            >
              {t(completeActionKey(primary))}
            </button>
          )}
        </div>
        )}
      </div>
    );
  };

  const babyScoped = hasBabies && scope !== 'all' && scope !== 'mother';
  const fabActions: FloatingAddAction[] = [
    {
      id: 'appointment',
      label: t('fab.appointment'),
      icon: <CalendarHeart size={17} />,
      onSelect: () => openNew({ type: 'appointment' }),
      primary: !babyScoped,
    },
    {
      id: 'medicine',
      label: t('fab.medicine'),
      icon: <Pill size={17} />,
      onSelect: () => openNew({ type: 'medicine_log' }),
    },
    {
      id: 'reading',
      label: t('fab.reading'),
      icon: <Activity size={17} />,
      onSelect: () => openNew({ type: 'indicator', kind: 'weight' }),
    },
    babyScoped
      ? {
          id: 'feed',
          label: t('fab.feed'),
          icon: <Milk size={18} />,
          onSelect: () => openNew({ type: 'feed' }),
          primary: true,
        }
      : hidePreg
        ? {
            id: 'note',
            label: t('fab.note'),
            icon: <StickyNote size={17} />,
            onSelect: () => openNew({ type: 'note' }),
          }
        : {
            id: 'symptom',
            label: t('fab.movement'),
            icon: <HeartPulse size={17} />,
            onSelect: () => openNew({ type: 'worry', preset: 'more' }),
          },
  ];

  return (
    <>
      <header className="page-heading">
        <h1>{t('calendar.title')}</h1>
        <p className="subtitle">{t('calendar.subtitle')}</p>
      </header>
      <div className="cal-chrome">
        <div
          className="cal-view-bar"
          role="tablist"
          aria-label={t('calendar.title')}
        >
          {calViews.map(({ id, labelKey }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              className={`cal-view-tab ${view === id ? 'is-active' : ''}`}
              onClick={() => {
                setView(id);
                if (id === 'week' || id === 'month') {
                  setAnchor(todayIso());
                  setSelectedDay(todayIso());
                }
                scrollToTop();
              }}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>

        {hasBabies && (
          <div className="cal-scope" role="tablist" aria-label={t('calendar.scopeWho')}>
            <button
              type="button"
              className={`chip ${scope === 'all' ? 'active' : ''}`}
              onClick={() => setScope('all')}
            >
              {t('calendar.scopeAll')}
            </button>
            {!hidePreg && (
              <button
                type="button"
                className={`chip ${scope === 'mother' ? 'active' : ''}`}
                onClick={() => setScope('mother')}
              >
                {t('calendar.scopePregnancy')}
              </button>
            )}
            {babies.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`chip ${scope === b.id ? 'active' : ''}`}
                onClick={() => setScope(b.id)}
              >
                {b.name}
              </button>
            ))}
          </div>
        )}

        <FoldCard
          foldId="cal-quick"
          title={t('calendar.quickLog')}
          t={t}
          className="quick-log-card"
          titleClassName="quick-log-title"
        >
          {hasBabies && scope !== 'mother' && (
            <>
              <p className="quick-log-kicker">{t('calendar.quickBaby')}</p>
              <div className="quick-log-grid is-care">
                {BABY_LOG_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      className={`quick-log-btn is-${type}`}
                      onClick={() => openNew({ type })}
                    >
                      <QuickLogGlyph type={type} />
                      <span className="quick-log-label">
                        {t(`calendar.types.${type}`)}
                      </span>
                    </button>
                ))}
              </div>
            </>
          )}
          {!hidePreg && (scope === 'all' || scope === 'mother') && (
            <>
              <p className="quick-log-kicker">{t('calendar.quickMovement')}</p>
              <div className="quick-log-grid is-worry is-movement">
                {MOVEMENT_QUICK_IDS.map((id) => {
                  const Icon = worryQuickIcon(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`quick-log-btn is-worry is-${id}`}
                      onClick={() => openNew({ type: 'worry', preset: id })}
                    >
                      <span className={`quick-log-icon is-worry is-${id}`} aria-hidden>
                        <Icon size={26} strokeWidth={2.05} />
                      </span>
                      <span className="quick-log-label">
                        {t(`calendar.worry.quick.${id}`)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="quick-log-kicker">{t('calendar.quickWorry')}</p>
              <div className="quick-log-grid is-worry">
                {WORRY_QUICK_IDS.map((id) => {
                  const Icon = worryQuickIcon(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`quick-log-btn is-worry is-${id}`}
                      onClick={() => openNew({ type: 'worry', preset: id })}
                    >
                      <span className={`quick-log-icon is-worry is-${id}`} aria-hidden>
                        <Icon size={26} strokeWidth={2.05} />
                      </span>
                      <span className="quick-log-label">
                        {t(`calendar.worry.quick.${id}`)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {(hasBabies || !hidePreg) && (
            <p className="quick-log-kicker">{t('calendar.quickDiary')}</p>
          )}
          <div className="quick-log-grid">
            {EVENT_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`quick-log-btn is-${type}`}
                  onClick={() => openNew({ type })}
                >
                  <QuickLogGlyph type={type} />
                  <span className="quick-log-label">
                    {t(`calendar.types.${type}`)}
                  </span>
                </button>
            ))}
          </div>
        </FoldCard>
      </div>

      {(view === 'week' || view === 'month') && (
        <div className="cal-nav">
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 36, padding: '0.35rem 0.65rem' }}
            onClick={() =>
              setAnchor((a) =>
                view === 'month' ? addMonths(a, -1) : addDays(startOfWeekMonday(a), -7)
              )
            }
          >
            ‹ {t('calendar.prev')}
          </button>
          <strong className="cal-nav-title">
            {view === 'month'
              ? formatMonthTitle(anchor, localeTag(settings.locale))
              : `${weekDates[0]} – ${weekDates[6]}`}
          </strong>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: 36, padding: '0.35rem 0.65rem' }}
            onClick={() =>
              setAnchor((a) =>
                view === 'month' ? addMonths(a, 1) : addDays(startOfWeekMonday(a), 7)
              )
            }
          >
            {t('calendar.next')} ›
          </button>
        </div>
      )}

      <FoldCard
        foldId={`cal-list-${view}`}
        title={t(`calendar.${view === 'babyWeek' ? 'byBabyWeek' : view}`)}
        t={t}
        className="card cal-list-card"
      >
        {view === 'today' && (
          <DayAgenda
            items={todayList}
            allEvents={scopedEvents}
            dayIso={todayIso()}
            locale={settings.locale}
            t={t}
            onEdit={openEdit}
            onComplete={markComplete}
            emptyLabel={t('calendar.empty')}
            enableShare
          />
        )}

        {view === 'week' && (
          <div className="week-grid">
            {weekDates.map((d, i) => {
              const dayEvents = eventsForDate(scopedEvents, d, dateProfile);
              const isSel = d === selectedDay;
              const isToday = d === todayIso();
              return (
                <button
                  key={d}
                  type="button"
                  className={`week-day ${isSel ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}`}
                  onClick={() => setSelectedDay(d)}
                >
                  <div className="week-day-label">{weekdayLabels[i]}</div>
                  <div className="week-day-num">{Number(d.slice(8, 10))}</div>
                  <div className="week-day-dots">
                    {dayEvents.slice(0, 3).map((e) => (
                      <span
                        key={e.id}
                        className={`dot ${getCompletion(e, d) ? 'dot-done' : ''}`}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {view === 'month' && (
          <>
            <div className="month-weekdays">
              {weekdayLabels.map((l) => (
                <div key={l} className="month-wd">
                  {l}
                </div>
              ))}
            </div>
            <div className="month-grid">
              {monthCells.map((d) => {
                const inMonth = sameMonth(d, anchor);
                const dayEvents = eventsForDate(scopedEvents, d, dateProfile);
                const isSel = d === selectedDay;
                const isToday = d === todayIso();
                return (
                  <button
                    key={d}
                    type="button"
                    className={`month-cell ${inMonth ? '' : 'is-out'} ${isSel ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}`}
                    onClick={() => {
                      setSelectedDay(d);
                      if (!inMonth) setAnchor(d);
                    }}
                  >
                    <span className="month-cell-num">{Number(d.slice(8, 10))}</span>
                    <span className="month-cell-dots" aria-hidden>
                      {dayEvents.slice(0, 3).map((e) => (
                        <span
                          key={e.id}
                          className={`dot ${getCompletion(e, d) ? 'dot-done' : ''}`}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {(view === 'week' || view === 'month') && (
          <div className="day-detail">
            <div className="muted" style={{ fontWeight: 700, marginBottom: 8 }}>
              {selectedDay}{' '}
              {t('calendar.itemsOnDay', { n: selectedList.length })}
            </div>
            {selectedList.length === 0 ? (
              <p className="muted">—</p>
            ) : (
              <DayAgenda
                items={selectedList}
                allEvents={scopedEvents}
                dayIso={selectedDay}
                locale={settings.locale}
                t={t}
                onEdit={openEdit}
                onComplete={markComplete}
                enableShare
              />
            )}
          </div>
        )}

        {view === 'babyWeek' && (
          <>
            {scopedEvents.length === 0 ? (
              <p className="muted">{t('calendar.empty')}</p>
            ) : (
              [...groupByBabyWeek(scopedEvents, profile).entries()].map(
                ([week, list]) => (
                  <div key={week} className="cal-week-group">
                    <div className="cal-week-group-title muted">
                      {week < 0
                        ? '—'
                        : t('calendar.babyWeekTag', { n: week })}
                    </div>
                    {list.map((e) => renderEvent(e, todayIso()))}
                  </div>
                )
              )
            )}
          </>
        )}
      </FoldCard>

      {!hidePreg && (scope === 'all' || scope === 'mother') && (
        <WorrySummaryCard
          events={events}
          t={t}
          locale={settings.locale}
          onEdit={openEdit}
          onLog={() => openNew({ type: 'worry', preset: 'more' })}
          foldId="cal-preg-worries"
        />
      )}

      {showBackTop && !fabOpen && (
        <button
          type="button"
          className="fab-secondary"
          aria-label={t('calendar.backToTop')}
          title={t('calendar.backToTop')}
          onClick={scrollToTop}
        >
          <ChevronUp size={22} strokeWidth={2.5} />
        </button>
      )}

      <FloatingAddMenu
        ariaLabel={t('fab.add')}
        closeLabel={t('fab.close')}
        actions={fabActions}
        onOpenChange={setFabOpen}
        hasBottomOffset={Boolean(worryToast)}
        hidden={Boolean(
          sheetOpen || babyLogEvent || babyLogNew || worryEvent || worryNew
        )}
      />

      {sheetOpen &&
        createPortal(
        <div
          className="sheet-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheetOpen(false);
          }}
        >
          <div className="sheet" role="dialog" aria-modal="true">
            <div className="sheet-handle" />
            <div className="sheet-header">
              <div className="sheet-header-copy">
                <h2 className="sheet-title">
                  {editId ? t('calendar.edit') : t('calendar.add')}
                </h2>
                <p className="sheet-subtitle">
                  {t(`calendar.types.${form.type}`)}
                </p>
              </div>
              <button
                type="button"
                className="sheet-close-btn"
                aria-label={t('calendar.cancel')}
                onClick={() => setSheetOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="field-group">
              {hasBabies && (
                <div className="field">
                  <label>{t('calendar.forWhom')}</label>
                  <div className="chip-row">
                    {!hidePreg && (
                      <button
                        type="button"
                        className={`chip ${form.babyId === '' ? 'active' : ''}`}
                        onClick={() => setForm((f) => ({ ...f, babyId: '' }))}
                      >
                        {t('calendar.forPregnancy')}
                      </button>
                    )}
                    {babies.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`chip ${form.babyId === b.id ? 'active' : ''}`}
                        onClick={() => setForm((f) => ({ ...f, babyId: b.id }))}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="field">
                <label>{t('calendar.type')}</label>
                <div className="chip-row">
                  {EVENT_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      className={`chip ${form.type === type ? 'active' : ''}`}
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          type,
                          recurrence: type === 'indicator' ? 'none' : f.recurrence,
                          scheduleMode:
                            type === 'indicator' ? 'date' : f.scheduleMode,
                        }))
                      }
                    >
                      {t(`calendar.types.${type}`)}
                    </button>
                  ))}
                </div>
              </div>

              {form.type !== 'indicator' && (
                <div className="field">
                  <label>{t('calendar.titleLabel')}</label>
                  <MedicineAutocomplete
                    value={form.title}
                    locale={settings.locale}
                    placeholder={t('calendar.titlePlaceholder')}
                    onChange={(title, med) =>
                      setForm((f) => ({
                        ...f,
                        title,
                        medicineKey: med?.key ?? f.medicineKey,
                        type: med && f.type !== 'medicine_log' ? 'medicine' : f.type,
                      }))
                    }
                  />
                </div>
              )}

              {(form.type === 'medicine' || form.type === 'reminder' || form.type === 'medicine_log') && (
                <div className="field">
                  <label>{t('calendar.doseLabel')}</label>
                  <input
                    type="text"
                    value={form.doseLabel}
                    placeholder={t('calendar.dosePlaceholder')}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, doseLabel: e.target.value }))
                    }
                  />
                </div>
              )}
            </div>

            {form.type === 'indicator' && (
              <div className="field-group">
                <div className="field-group-title">{t('calendar.types.indicator')}</div>
                <StyledSelect
                  label={t('calendar.indicatorKind')}
                  value={form.indicatorKind}
                  onChange={(v) => setIndicatorKind(v as IndicatorKind)}
                  options={INDICATORS.map((i) => ({
                    value: i.kind,
                    label: t(`calendar.indicatorKinds.${i.kind}`),
                  }))}
                />
                {form.indicatorKind === 'custom' && (
                  <div className="field">
                    <label>{t('calendar.indicatorCustomName')}</label>
                    <input
                      type="text"
                      value={form.indicatorCustomLabel}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          indicatorCustomLabel: e.target.value,
                        }))
                      }
                    />
                  </div>
                )}
                {indicatorMeta.dual ? (
                  <>
                    <div className="field">
                      <label>{t('calendar.indicatorValueSys')}</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={form.indicatorValue}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            indicatorValue: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="field">
                      <label>{t('calendar.indicatorValueDia')}</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={form.indicatorValueSecondary}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            indicatorValueSecondary: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </>
                ) : (
                  <div className="field">
                    <label>{t('calendar.indicatorValue')}</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      value={form.indicatorValue}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          indicatorValue: e.target.value,
                        }))
                      }
                    />
                  </div>
                )}
                <div className="field">
                  <label>{t('calendar.indicatorUnit')}</label>
                  <input
                    type="text"
                    value={form.indicatorUnit}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, indicatorUnit: e.target.value }))
                    }
                  />
                </div>
                <StyledDateField
                  label={t('calendar.startDate')}
                  value={form.startAt}
                  onChange={(startAt) => setForm((f) => ({ ...f, startAt }))}
                />
                <div className="field">
                  <label>{t('calendar.readingTime')}</label>
                  <input
                    type="time"
                    className="ui-time"
                    value={form.takenTime}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, takenTime: e.target.value }))
                    }
                  />
                  <p className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
                    {t('calendar.readingTimeHint')}
                  </p>
                </div>
              </div>
            )}

            {form.type === 'medicine_log' && (
              <div className="field-group">
                <div className="field-group-title">{t('calendar.types.medicine_log')}</div>
                <p className="muted" style={{ fontSize: '0.85rem' }}>
                  {t('calendar.medicineLogHint')}
                </p>
                <StyledDateField
                  label={t('calendar.startDate')}
                  value={form.startAt}
                  onChange={(startAt) => setForm((f) => ({ ...f, startAt }))}
                />
                <div className="field">
                  <label>{t('calendar.takenTime')}</label>
                  <input
                    type="time"
                    className="ui-time"
                    value={form.takenTime}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, takenTime: e.target.value }))
                    }
                  />
                  <p className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
                    {t('calendar.takenTimeOptional')}
                  </p>
                </div>
              </div>
            )}

            {form.type !== 'indicator' && form.type !== 'medicine_log' && (
              <div className="field-group">
                <div className="field-group-title">{t('calendar.scheduleMode')}</div>
                <div className="field">
                  <label>{t('calendar.scheduleMode')}</label>
                  <div className="chip-row">
                    {(
                      hidePreg
                        ? ([['date', 'calendar.modeDate']] as const)
                        : ([
                            ['date', 'calendar.modeDate'],
                            ['week', 'calendar.modeWeek'],
                            ['both', 'calendar.modeBoth'],
                          ] as const)
                    ).map(([id, key]) => (
                      <button
                        key={id}
                        type="button"
                        className={`chip ${form.scheduleMode === id ? 'active' : ''}`}
                        onClick={() =>
                          setForm((f) => ({ ...f, scheduleMode: id }))
                        }
                      >
                        {t(key)}
                      </button>
                    ))}
                  </div>
                </div>

                {(form.scheduleMode === 'date' ||
                  form.scheduleMode === 'both') && (
                  <>
                    <StyledDateField
                      label={t('calendar.startDate')}
                      value={form.startAt}
                      onChange={(startAt) => setForm((f) => ({ ...f, startAt }))}
                    />
                    <StyledDateField
                      label={t('calendar.endDate')}
                      value={form.endAt}
                      onChange={(endAt) => setForm((f) => ({ ...f, endAt }))}
                    />
                  </>
                )}

                {(form.scheduleMode === 'week' ||
                  form.scheduleMode === 'both') && (
                  <>
                    {!profile && (
                      <p className="disclaimer" style={{ marginBottom: '0.75rem' }}>
                        {t('calendar.needProfile')}
                      </p>
                    )}
                    <div className="field">
                      <label>{t('calendar.fromWeek')}</label>
                      <input
                        type="number"
                        min={0}
                        max={45}
                        value={form.fromBabyWeek}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            fromBabyWeek: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="field">
                      <label>{t('calendar.toWeek')}</label>
                      <input
                        type="number"
                        min={0}
                        max={45}
                        placeholder={t('calendar.toWeekHint')}
                        value={form.toBabyWeek}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            toBabyWeek: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </>
                )}

                <div className="field">
                  <label>{t('calendar.times')}</label>
                  <input
                    type="text"
                    value={form.timesOfDay}
                    placeholder={t('calendar.timesHint')}
                    onChange={(e) => {
                      const next = e.target.value;
                      const has = parseTimesInput(next).length > 0;
                      setForm((f) => ({
                        ...f,
                        timesOfDay: next,
                        notify: has ? f.notify : false,
                      }));
                    }}
                  />
                  <p className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
                    {t('calendar.timesOptional')}
                  </p>
                </div>

                <StyledSelect
                  label={t('calendar.recurrence')}
                  value={form.recurrence}
                  onChange={(v) =>
                    setForm((f) => ({ ...f, recurrence: v as Recurrence }))
                  }
                  options={[
                    { value: 'none', label: t('calendar.recNone') },
                    { value: 'daily', label: t('calendar.recDaily') },
                    { value: 'weekly', label: t('calendar.recWeekly') },
                  ]}
                />

                {parseTimesInput(form.timesOfDay).length > 0 ? (
                  <StyledCheckbox
                    checked={form.notify}
                    onChange={(notify) => setForm((f) => ({ ...f, notify }))}
                    label={t('calendar.notify')}
                    id="cal-notify"
                  />
                ) : (
                  <p className="muted" style={{ fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                    {t('calendar.notifyNeedsTime')}
                  </p>
                )}
              </div>
            )}

            <div className="field-group">
              <div className="field">
                <label>{t('calendar.notes')}</label>
                <textarea
                  value={form.notes}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, notes: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="sheet-actions-sticky">
              {dupConfirmName && (
                <div className="card-soft stack" style={{ marginBottom: '0.5rem' }}>
                  <p className="muted" style={{ fontSize: '0.85rem' }}>
                    {t('calendar.duplicateMedicine', { name: dupConfirmName })}
                  </p>
                  <div className="sheet-actions-row">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setDupConfirmName(null)}
                    >
                      {t('calendar.cancel')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleSave({ allowDuplicateMedicine: true })}
                    >
                      {t('calendar.save')}
                    </button>
                  </div>
                </div>
              )}

              <div className="sheet-actions-row">
                {editId && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      removeEvent(editId);
                      setSheetOpen(false);
                    }}
                  >
                    {t('calendar.delete')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setDupConfirmName(null);
                    setSheetOpen(false);
                  }}
                >
                  {t('calendar.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleSave()}
                >
                  {t('calendar.save')}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {babyLogEvent && babyLogEvent.babyId && (
        <BabyLogSheet
          t={t}
          locale={settings.locale}
          babyId={babyLogEvent.babyId}
          mode={babyLogEvent.type as BabyLogMode}
          defaultFeedMethod={
            babies.find((b) => b.id === babyLogEvent.babyId)?.defaultFeedMethod
          }
          editing={babyLogEvent}
          onClose={() => setBabyLogEvent(null)}
          onSave={(input) => {
            saveEvent(input);
            setBabyLogEvent(null);
          }}
          onDelete={(id) => {
            removeEvent(id);
            setBabyLogEvent(null);
          }}
        />
      )}

      {babyLogNew && logBabyId && (
        <BabyLogSheet
          t={t}
          locale={settings.locale}
          babyId={logBabyId}
          mode={babyLogNew}
          defaultFeedMethod={
            babies.find((b) => b.id === logBabyId)?.defaultFeedMethod
          }
          onClose={() => setBabyLogNew(null)}
          onSave={(input) => {
            saveEvent(input);
            setBabyLogNew(null);
          }}
        />
      )}

      {worryEvent && (
        <WorryLogSheet
          t={t}
          editing={worryEvent}
          onClose={() => setWorryEvent(null)}
          onSave={(input) => {
            saveEvent(input);
            setWorryEvent(null);
          }}
          onDelete={(id) => {
            removeEvent(id);
            setWorryEvent(null);
          }}
        />
      )}

      {worryToast && (
        <LoggedToast
          text={t('calendar.worry.logged', { title: worryToast.title })}
          undoLabel={t('calendar.worry.undo')}
          onUndo={() => {
            removeEvent(worryToast.id);
            setWorryToast(null);
          }}
          onGone={() => setWorryToast(null)}
        />
      )}

      {worryNew && (
        <WorryLogSheet
          t={t}
          preset={worryNew}
          onClose={() => setWorryNew(null)}
          onSave={(input) => {
            saveEvent(input);
            setWorryNew(null);
          }}
        />
      )}
    </>
  );
}
