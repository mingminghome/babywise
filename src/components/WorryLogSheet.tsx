import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { localHm } from '../core/calendar/meta';
import { todayIso } from '../core/pregnancy/engine';
import {
  MOVEMENT_LEVELS,
  PAIN_LOCATIONS,
  SPOTTING_COLORS,
  SPOTTING_SEEN_IN,
  WORRY_KINDS,
  WORRY_SEVERITIES,
  detailsFromQuick,
  worryTitle,
  type WorryQuickId,
} from '../core/pregnancy/worries';
import { StyledDateField } from './ui/StyledDateField';
import type { TFunction } from '../core/i18n';
import type {
  CalendarEvent,
  MovementLevel,
  PainLocation,
  SpottingColor,
  SpottingSeenIn,
  WorryDetails,
  WorryKind,
  WorrySeverity,
} from '../core/types';

type Props = {
  t: TFunction;
  preset?: WorryQuickId;
  editing?: CalendarEvent | null;
  onClose: () => void;
  onSave: (
    input: Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => void;
  onDelete?: (id: string) => void;
};

function dayAndTime(e?: CalendarEvent | null): { day: string; hm: string } {
  const day = e?.startAt?.slice(0, 10) || todayIso();
  const hm =
    e?.timesOfDay?.[0] ||
    (e?.takenAt && e.takenAt.length >= 16 ? e.takenAt.slice(11, 16) : '') ||
    localHm();
  return { day, hm };
}

function initialDetails(
  preset?: WorryQuickId,
  editing?: CalendarEvent | null
): WorryDetails {
  if (editing?.worry) return { ...editing.worry };
  const fromQuick = detailsFromQuick(preset ?? 'more');
  return {
    kind: fromQuick.kind ?? 'spotting',
    spottingColor: fromQuick.spottingColor,
    spottingSeenIn: fromQuick.spottingSeenIn,
    painLocation: fromQuick.painLocation,
    movement: fromQuick.movement,
  };
}

export function WorryLogSheet({
  t,
  preset,
  editing,
  onClose,
  onSave,
  onDelete,
}: Props) {
  const initial = dayAndTime(editing);
  const seed = initialDetails(preset, editing);
  const [day, setDay] = useState(initial.day);
  const [hm, setHm] = useState(initial.hm);
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [kind, setKind] = useState<WorryKind>(seed.kind);
  const [spottingColor, setSpottingColor] = useState<SpottingColor>(
    seed.spottingColor ?? 'very_light_pink'
  );
  const [spottingSeenIn, setSpottingSeenIn] = useState<SpottingSeenIn>(
    seed.spottingSeenIn ?? 'urine'
  );
  const [painLocation, setPainLocation] = useState<PainLocation>(
    seed.painLocation ?? 'stomach'
  );
  const [movement, setMovement] = useState<MovementLevel>(
    seed.movement ?? 'reduced'
  );
  const [severity, setSeverity] = useState<WorrySeverity | ''>(
    seed.severity ?? ''
  );

  const handleKind = (next: WorryKind) => {
    setKind(next);
    if (next === 'spotting' && !spottingColor) setSpottingColor('very_light_pink');
    if (next === 'pain' && !painLocation) setPainLocation('stomach');
    if (next === 'movement' && !movement) setMovement('reduced');
  };

  const buildDetails = (): WorryDetails => {
    const details: WorryDetails = {
      kind,
      severity: severity || undefined,
    };
    if (kind === 'spotting') {
      details.spottingColor = spottingColor;
      details.spottingSeenIn = spottingSeenIn;
    } else if (kind === 'pain') {
      details.painLocation = painLocation;
    } else if (kind === 'movement') {
      details.movement = movement;
    }
    return details;
  };

  const handleSave = () => {
    const details = buildDetails();
    onSave({
      id: editing?.id,
      type: 'worry',
      title: worryTitle(details, t),
      worry: details,
      startAt: day,
      timesOfDay: hm ? [hm] : undefined,
      takenAt: hm ? `${day}T${hm}:00` : new Date().toISOString(),
      allDay: !hm,
      recurrence: 'none',
      notes: notes.trim() || undefined,
    });
  };

  return createPortal(
    <div
      className="sheet-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div className="sheet-header-copy">
            <h2 className="sheet-title">
              {editing ? t('calendar.edit') : t('calendar.types.worry')}
            </h2>
            <p className="sheet-subtitle">{t('calendar.worry.sheetHint')}</p>
          </div>
          <button
            type="button"
            className="sheet-close-btn"
            aria-label={t('calendar.cancel')}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="field-group">
          <div className="field-group-title">{t('calendar.worry.kind')}</div>
          <div className="chip-row">
            {WORRY_KINDS.map((id) => (
              <button
                key={id}
                type="button"
                className={`chip ${kind === id ? 'active' : ''}`}
                onClick={() => handleKind(id)}
              >
                {t(`calendar.worry.kinds.${id}`)}
              </button>
            ))}
          </div>
        </div>

        {kind === 'spotting' && (
          <div className="field-group">
            <div className="field-group-title">{t('calendar.worry.detail')}</div>
            <div className="field">
              <label>{t('calendar.worry.kinds.spotting')}</label>
              <div className="chip-row">
                {SPOTTING_COLORS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`chip ${spottingColor === id ? 'active' : ''}`}
                    onClick={() => setSpottingColor(id)}
                  >
                    {t(`calendar.worry.spotting.${id}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>{t('calendar.worry.seenIn.label')}</label>
              <div className="chip-row">
                {SPOTTING_SEEN_IN.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`chip ${spottingSeenIn === id ? 'active' : ''}`}
                    onClick={() => setSpottingSeenIn(id)}
                  >
                    {t(`calendar.worry.seenIn.${id}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {kind === 'pain' && (
          <div className="field-group">
            <div className="field-group-title">{t('calendar.worry.detail')}</div>
            <div className="chip-row">
              {PAIN_LOCATIONS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`chip ${painLocation === id ? 'active' : ''}`}
                  onClick={() => setPainLocation(id)}
                >
                  {t(`calendar.worry.pain.${id}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        {kind === 'movement' && (
          <div className="field-group">
            <div className="field-group-title">{t('calendar.worry.detail')}</div>
            <div className="chip-row">
              {MOVEMENT_LEVELS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`chip ${movement === id ? 'active' : ''}`}
                  onClick={() => setMovement(id)}
                >
                  {t(`calendar.worry.movement.${id}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="field-group">
          <div className="field">
            <label>{t('calendar.worry.severity.label')}</label>
            <div className="chip-row">
              {WORRY_SEVERITIES.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`chip ${severity === id ? 'active' : ''}`}
                  onClick={() => setSeverity((cur) => (cur === id ? '' : id))}
                >
                  {t(`calendar.worry.severity.${id}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="field-group">
          <StyledDateField
            label={t('calendar.startDate')}
            value={day}
            onChange={setDay}
          />
          <div className="field">
            <label>{t('calendar.readingTime')}</label>
            <input
              type="time"
              className="ui-time"
              value={hm}
              onChange={(e) => setHm(e.target.value)}
            />
          </div>
          <div className="field">
            <label>{t('calendar.notes')}</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="sheet-actions-sticky">
          <div className="sheet-actions-row">
            {editing?.id && onDelete && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => onDelete(editing.id)}
              >
                {t('calendar.delete')}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t('calendar.cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSave}>
              {t('calendar.save')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
