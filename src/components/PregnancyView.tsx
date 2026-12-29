import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Baby,
  Backpack,
  CalendarDays,
  CalendarHeart,
  HeartPulse,
  MessageCircleQuestion,
  Pencil,
  Timer,
} from 'lucide-react';
import { eventsForMother } from '../core/baby/logs';
import { computeScorecards } from '../core/checklist/logic';
import {
  laborToAttach,
  openLaborSession,
  shouldShowLaborOnHome,
} from '../core/labor/engine';
import { BabyProfileSheet } from './BabyProfileSheet';
import {
  dateInputHint,
  dueDateFromLmp,
  formatClinicalAge,
  formatIsoDate,
  formatWeekDay,
  lmpFromDueDate,
  previewGestationalAge,
  progressPercent,
  showClinicalSecondary,
  todayIso,
} from '../core/pregnancy/engine';
import type { GestationalAge, GestationalDisplayStyle, ProfileMethod } from '../core/types';
import { eventsForDate } from '../core/calendar/resolve';
import { getIndicatorMeta } from '../core/indicators/catalog';
import { chartableSeries } from '../core/indicators/series';
import { BabyFruitMascot } from './BabyFruitMascot';
import { DayAgenda } from './DayAgenda';
import { FoldCard } from './FoldCard';
import { ReadingChart } from './ReadingChart';
import { StyledDateField } from './ui/StyledDateField';
import { FloatingAddMenu } from './ui/FloatingAddMenu';
import { WorryLogSheet } from './WorryLogSheet';
import { LoggedToast, WorrySummaryCard } from './WorrySummaryCard';
import type { AppState } from '../hooks/useAppState';
import type { CalendarEvent, WorryDetails } from '../core/types';
import {
  detailsFromQuick,
  stampWorryLog,
  worryTitle,
  type WorryQuickId,
} from '../core/pregnancy/worries';

export function PregnancyView({ state }: { state: AppState }) {
  const {
    profile,
    updateProfile,
    settings,
    t,
    ga,
    events,
    saveEvent,
    removeEvent,
    setTab,
    markComplete,
    laborSessions,
    babies,
    saveBaby,
    saveLaborSession,
    updateSettings,
    checklistItems,
    openCalendarAdd,
  } = state;

  const bagStats = useMemo(
    () => computeScorecards(checklistItems).hospitalBag,
    [checklistItems]
  );

  const motherEvents = useMemo(() => eventsForMother(events), [events]);
  const seriesList = useMemo(
    () => chartableSeries(motherEvents),
    [motherEvents]
  );
  const [babySheet, setBabySheet] = useState(false);
  const [babyConfirm, setBabyConfirm] = useState(false);
  const [worryEvent, setWorryEvent] = useState<CalendarEvent | null>(null);
  const [worryNew, setWorryNew] = useState<WorryQuickId | null>(null);
  const [worryToast, setWorryToast] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const logMovementNow = (preset: WorryQuickId) => {
    const details = {
      kind: 'movement',
      ...detailsFromQuick(preset),
    } as WorryDetails;
    const id = crypto.randomUUID();
    saveEvent({ id, ...stampWorryLog(details, t) });
    setWorryToast({ id, title: worryTitle(details, t) });
  };
  const [editing, setEditing] = useState(!profile);
  const [method, setMethod] = useState<ProfileMethod>(profile?.method ?? 'lmp');
  const [dateValue, setDateValue] = useState(
    profile?.method === 'due_date' ? profile.dueDate ?? '' : profile?.lmpDate ?? ''
  );

  const todayItems = eventsForDate(
    motherEvents,
    todayIso(),
    profile
  );
  const openLabor = openLaborSession(laborSessions);
  const showLaborCard = shouldShowLaborOnHome({
    mode: settings.laborHomeMode,
    fromWeek: settings.laborHomeFromWeek,
    ga,
    hasOpenSession: Boolean(openLabor),
    hasProfile: Boolean(profile),
  });
  const locale = settings.locale;
  const displayStyle: GestationalDisplayStyle =
    settings.gestationalDisplay ?? 'weeks_days';

  const draftGa = useMemo(
    () => (editing ? previewGestationalAge(method, dateValue) : null),
    [editing, method, dateValue]
  );
  const draftHint = useMemo(
    () => (editing ? dateInputHint(method, dateValue) : 'empty'),
    [editing, method, dateValue]
  );

  const selectMethod = (next: ProfileMethod) => {
    if (next === method) return;
    if (dateValue) {
      setDateValue(
        next === 'due_date' ? dueDateFromLmp(dateValue) : lmpFromDueDate(dateValue)
      );
    }
    setMethod(next);
  };

  const handleSave = () => {
    if (!dateValue) return;
    const now = new Date().toISOString();
    updateProfile({
      method,
      lmpDate: method === 'lmp' ? dateValue : undefined,
      dueDate: method === 'due_date' ? dateValue : undefined,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      createdAt: profile?.createdAt ?? now,
      updatedAt: now,
    });
    setEditing(false);
  };

  const progress = progressPercent(ga);

  const ageLabel = (g: GestationalAge) => {
    if (g.totalDays < 0) return t('home.notPregnant');
    return formatWeekDay(g.weeks, g.days, locale, displayStyle);
  };

  const hintMessage =
    draftHint === 'lmp_future'
      ? t('home.hintLmpFuture')
      : draftHint === 'lmp_old'
        ? t('home.hintLmpOld')
        : draftHint === 'due_past'
          ? t('home.hintDuePast')
          : draftHint === 'due_far'
            ? t('home.hintDueFar')
            : null;

  return (
    <>
      {editing ? (
        <section className="card span-2 setup-dates-card">
          <h2 className="section-title">{t('home.setUpTitle')}</h2>
          <p className="muted" style={{ marginBottom: '1.25rem' }}>
            {t('home.setUpSubtitle')}
          </p>

          <div className="field-group">
            <div className="field-group-title">{t('home.setUpStep1')}</div>
            <div className="setup-method-grid home-mode-grid" role="radiogroup" aria-label={t('home.setUpStep1')}>
              <button
                type="button"
                className={`home-mode-card ${method === 'lmp' ? 'is-active' : ''}`}
                onClick={() => selectMethod('lmp')}
              >
                <span className="home-mode-icon">
                  <CalendarHeart size={20} />
                </span>
                <div className="home-mode-info">
                  <span className="home-mode-name">{t('home.methodLmp')}</span>
                  <span className="home-mode-desc">{t('home.methodLmpDesc')}</span>
                </div>
              </button>
              <button
                type="button"
                className={`home-mode-card ${method === 'due_date' ? 'is-active' : ''}`}
                onClick={() => selectMethod('due_date')}
              >
                <span className="home-mode-icon">
                  <CalendarDays size={20} />
                </span>
                <div className="home-mode-info">
                  <span className="home-mode-name">{t('home.methodDue')}</span>
                  <span className="home-mode-desc">{t('home.methodDueDesc')}</span>
                </div>
              </button>
            </div>
          </div>

          <div className="field-group">
            <div className="field-group-title">{t('home.setUpStep2')}</div>
            <StyledDateField
              id="preg-date"
              label={method === 'lmp' ? t('home.lmp') : t('home.dueDate')}
              value={dateValue}
              onChange={setDateValue}
            />
          </div>

          {draftGa && (
            <div className="setup-preview" aria-live="polite">
              <div className="setup-preview-label">{t('home.previewTitle')}</div>
              <div className="setup-preview-week">
                <span className="setup-preview-week-main">{ageLabel(draftGa)}</span>
                {draftGa.totalDays >= 0 && showClinicalSecondary(displayStyle) && (
                  <span className="setup-preview-clinical">
                    {formatClinicalAge(draftGa.weeks, draftGa.days)}
                  </span>
                )}
              </div>
              <ul className="setup-preview-meta">
                <li>
                  {method === 'lmp'
                    ? t('home.previewDerivedDue', {
                        date: formatIsoDate(draftGa.dueDate, locale),
                      })
                    : t('home.previewDerivedLmp', {
                        date: formatIsoDate(draftGa.lmpDate, locale),
                      })}
                </li>
                <li>
                  {draftGa.daysUntilDue >= 0
                    ? t('home.daysLeft', { n: draftGa.daysUntilDue })
                    : t('home.overdue', { n: Math.abs(draftGa.daysUntilDue) })}
                </li>
                {draftGa.trimester && (
                  <li>{t('home.trimesterN', { n: draftGa.trimester })}</li>
                )}
              </ul>
              <p className="setup-preview-hint muted">
                {method === 'due_date'
                  ? t('home.previewHintDue')
                  : t('home.previewHintLmp')}
              </p>
            </div>
          )}

          {hintMessage && (
            <p className="setup-date-warning" role="status">
              {hintMessage}
            </p>
          )}

          <div className="setup-dates-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!dateValue}
              onClick={handleSave}
            >
              {t('home.save')}
            </button>
            {profile && (
              <button
                type="button"
                className="btn btn-ghost btn-block"
                onClick={() => setEditing(false)}
              >
                {t('calendar.cancel')}
              </button>
            )}
          </div>
        </section>
      ) : (
        <div className="layout-grid">
          {profile && ga ? (
            <section className="hero-week span-2">
              <div className="hero-actions">
                <button
                  type="button"
                  className="hero-edit"
                  aria-label={t('home.editDates')}
                  title={t('home.editDates')}
                  onClick={() => {
                    setMethod(profile.method);
                    setDateValue(
                      profile.method === 'lmp'
                        ? profile.lmpDate ?? ''
                        : profile.dueDate ?? ''
                    );
                    setEditing(true);
                  }}
                >
                  <Pencil size={16} strokeWidth={2.25} />
                </button>
                <button
                  type="button"
                  className="hero-edit"
                  aria-label={t('home.babyArrived')}
                  title={t('home.babyArrived')}
                  onClick={() => setBabyConfirm(true)}
                >
                  <Baby size={16} strokeWidth={2.25} />
                </button>
              </div>
              <div className="hero-week-inner">
                {ga.totalDays >= 0 && (settings.showMascot ?? true) && (
                  <BabyFruitMascot week={ga.weeks} t={t} />
                )}
                <div className="week-big">{ageLabel(ga)}</div>
                {ga.trimester && (
                  <div className="hero-trimester-chip">
                    {t('home.trimesterN', { n: ga.trimester })}
                  </div>
                )}
                <div className="hero-week-meta">
                  <span>
                    {t('home.dueOn', { date: formatIsoDate(ga.dueDate, locale) })}
                  </span>
                  <span className="hero-meta-dot" aria-hidden>
                    ·
                  </span>
                  <span>
                    {ga.daysUntilDue >= 0
                      ? t('home.daysLeft', { n: ga.daysUntilDue })
                      : t('home.overdue', { n: Math.abs(ga.daysUntilDue) })}
                  </span>
                </div>
                {ga.totalDays >= 0 && (
                  <div
                    className="progress-track"
                    aria-label={`${Math.round(progress)}%`}
                  >
                    <div
                      className="progress-fill"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                )}
                {ga.weeks >= 32 && (
                  <button
                    type="button"
                    className="checklist-mini-btn"
                    style={{ marginTop: 10 }}
                    onClick={() => setTab('checklist')}
                  >
                    <Backpack size={13} aria-hidden />
                    {t('home.hospitalBagChip', {
                      packed: bagStats.packed,
                      total: bagStats.total,
                    })}
                  </button>
                )}
              </div>
            </section>
          ) : (
            <section className="card span-2">
              <h2 className="section-title">{t('home.setUpTitle')}</h2>
              <p className="muted" style={{ marginBottom: 12 }}>
                {t('home.setUpSubtitle')}
              </p>
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => setEditing(true)}
              >
                {t('home.setUpDates')}
              </button>
            </section>
          )}

          <div className="row-actions home-quick-actions span-2">
            <button type="button" className="btn btn-ghost" onClick={() => setTab('ask')}>
              <MessageCircleQuestion size={16} />
              {t('home.askQuick')}
            </button>
          </div>

          {showLaborCard && (
            <FoldCard foldId="home-labor" title={t('labor.title')} t={t}>
              <p className="muted" style={{ fontSize: '0.85rem', marginBottom: 10 }}>
                {t('home.laborHint')}
              </p>
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => setTab('tools')}
              >
                <Timer size={16} />
                {openLabor ? t('home.laborResume') : t('home.laborOpen')}
              </button>
            </FoldCard>
          )}

          {todayItems.length > 0 && (
            <FoldCard foldId="home-today" title={t('home.todayReminders')} t={t}>
              <DayAgenda
                items={todayItems}
                allEvents={motherEvents}
                dayIso={todayIso()}
                locale={settings.locale}
                t={t}
                onEdit={() => setTab('calendar')}
                onComplete={markComplete}
                emptyLabel={t('home.noReminders')}
                hideCharts
                enableShare
              />
            </FoldCard>
          )}

          <WorrySummaryCard
            events={motherEvents}
            t={t}
            locale={locale}
            onEdit={(e) => setWorryEvent(e)}
            onLog={() => setWorryNew('more')}
            onInstantLog={logMovementNow}
            maxItems={4}
            onViewAll={() => setTab('calendar')}
            foldId="home-preg-worries"
          />

          {seriesList.length > 0 && (
            <FoldCard foldId="home-charts" title={t('home.chartsTitle')} t={t}>
              <div className="charts-stack">
                {seriesList.map(({ kind, points }) => (
                  <ReadingChart
                    key={kind}
                    kind={kind}
                    points={points}
                    locale={settings.locale}
                    unitHint={getIndicatorMeta(kind).defaultUnit}
                    t={t}
                  />
                ))}
              </div>
            </FoldCard>
          )}

          {todayItems.length === 0 && (
            <FoldCard foldId="home-today" title={t('home.todayReminders')} t={t}>
              <DayAgenda
                items={todayItems}
                allEvents={motherEvents}
                dayIso={todayIso()}
                locale={settings.locale}
                t={t}
                onEdit={() => setTab('calendar')}
                onComplete={markComplete}
                emptyLabel={t('home.noReminders')}
                hideCharts
                enableShare
              />
            </FoldCard>
          )}
        </div>
      )}

      {babyConfirm &&
        createPortal(
          <div
            className="sheet-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setBabyConfirm(false);
            }}
          >
            <div className="sheet" role="dialog" aria-modal="true">
              <div className="sheet-handle" />
              <h2 className="sheet-title">{t('home.babyArrivedConfirmTitle')}</h2>
              <p className="muted" style={{ marginBottom: '1rem' }}>
                {t('home.babyArrivedConfirmBody')}
              </p>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setBabyConfirm(false)}
                >
                  {t('calendar.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setBabyConfirm(false);
                    if (babies.length > 0) {
                      updateSettings({
                        ...settings,
                        homeMode: 'baby',
                        babyCareEnabled: true,
                      });
                      setTab('home');
                    } else {
                      setBabySheet(true);
                    }
                  }}
                >
                  {t('home.babyArrivedConfirm')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <FloatingAddMenu
        ariaLabel={t('fab.add')}
        closeLabel={t('fab.close')}
        hasBottomOffset={Boolean(worryToast)}
        hidden={Boolean(worryEvent || worryNew || babySheet || babyConfirm || editing)}
        actions={[
          {
            id: 'movement',
            label: t('fab.movement'),
            icon: <HeartPulse size={18} />,
            primary: true,
            onSelect: () => setWorryNew('more'),
          },
          {
            id: 'reading',
            label: t('fab.reading'),
            icon: <Activity size={17} />,
            onSelect: () => openCalendarAdd('indicator'),
          },
          {
            id: 'reminder',
            label: t('fab.reminder'),
            icon: <CalendarHeart size={17} />,
            onSelect: () => openCalendarAdd('appointment'),
          },
        ]}
      />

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

      {babySheet && (
        <BabyProfileSheet
          t={t}
          locale={locale}
          fromPregnancy={Boolean(profile)}
          onClose={() => setBabySheet(false)}
          onSave={(input) => {
            const saved = saveBaby(input);
            const labor = laborToAttach(laborSessions, saved.birthDate);
            if (labor) {
              saveLaborSession({
                ...labor,
                babyId: saved.id,
                endedAt: labor.endedAt ?? new Date().toISOString(),
              });
            }
            updateSettings({
              ...settings,
              homeMode: 'baby',
              babyCareEnabled: true,
            });
            setBabySheet(false);
            setTab('home');
          }}
        />
      )}
    </>
  );
}
