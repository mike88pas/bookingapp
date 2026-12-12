import { useCallback, useState } from 'react';
import { doc, serverTimestamp, setDoc, type WithFieldValue } from 'firebase/firestore';
import { CheckCircle, Plus, Save, Trash2, Undo2 } from 'lucide-react';
import { DAYS_OF_WEEK, Model } from '@bookingapp/shared-types';
import type { DayOfWeek } from '@bookingapp/shared-types';
import { db } from '@/lib/firebase';
import { fetchWeeklyAvailability } from '@/lib/tenantData';
import { useAsyncData } from '@/hooks/useAsyncData';
import {
  DAY_LABELS,
  MAX_RANGES_PER_DAY,
  minuteToTimeInput,
  normalizeRanges,
  timeInputToMinute,
  validateDayRanges,
} from '@/lib/schedule';

interface AvailabilityManagerProps {
  tenantId: string;
  staffId: string;
}

type WeekDays = Record<DayOfWeek, Model.MinuteRange[]>;

interface DraftRange {
  start: string; // wartość pola <input type="time">
  end: string;
}
type DraftWeek = Record<DayOfWeek, DraftRange[]>;

const DEFAULT_RANGE: DraftRange = { start: '09:00', end: '17:00' };

function emptyWeek(): WeekDays {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
}

function toDraft(days: Partial<WeekDays> | undefined): DraftWeek {
  const draft = {} as DraftWeek;
  for (const day of DAYS_OF_WEEK) {
    draft[day] = (days?.[day] ?? []).map((r) => ({
      start: minuteToTimeInput(r.startMin),
      end: minuteToTimeInput(r.endMin),
    }));
  }
  return draft;
}

/** Zamienia formularz na przedziały w minutach; zbiera komunikaty błędów per dzień. */
function fromDraft(draft: DraftWeek): {
  days: WeekDays;
  errors: Partial<Record<DayOfWeek, string>>;
} {
  const days = emptyWeek();
  const errors: Partial<Record<DayOfWeek, string>> = {};
  for (const day of DAYS_OF_WEEK) {
    const ranges: Model.MinuteRange[] = [];
    for (const r of draft[day]) {
      const startMin = timeInputToMinute(r.start);
      const endMin = timeInputToMinute(r.end);
      if (startMin === null || endMin === null) {
        errors[day] = 'Uzupełnij godzinę rozpoczęcia i zakończenia.';
        break;
      }
      ranges.push({ startMin, endMin });
    }
    if (errors[day]) continue;
    const problem = validateDayRanges(ranges);
    if (problem) errors[day] = problem;
    else days[day] = normalizeRanges(ranges);
  }
  return { days, errors };
}

/**
 * Tygodniowe godziny pracy osoby: jeden dokument
 * `tenants/{tid}/staff/{sid}/availability/weekly`, minuty od północy.
 * Reguły pozwalają na zapis właścicielce salonu albo tej osobie.
 */
export function AvailabilityManager({ tenantId, staffId }: AvailabilityManagerProps) {
  const load = useCallback(
    () => fetchWeeklyAvailability(db, tenantId, staffId),
    [tenantId, staffId]
  );
  const key = `${tenantId}/${staffId}`;
  const { data, loading, failed } = useAsyncData(key, load);

  if (loading) {
    return (
      <p role="status" className="text-sm text-muted">
        Wczytuję godziny pracy…
      </p>
    );
  }
  if (failed) {
    return (
      <p role="alert" className="text-sm text-danger">
        Nie udało się wczytać godzin pracy. Odśwież stronę, żeby spróbować ponownie.
      </p>
    );
  }

  // `key` zeruje formularz przy zmianie osoby.
  return (
    <AvailabilityEditor
      key={key}
      tenantId={tenantId}
      staffId={staffId}
      initialDays={{ ...emptyWeek(), ...(data?.days ?? {}) }}
    />
  );
}

interface EditorProps extends AvailabilityManagerProps {
  initialDays: WeekDays;
}

function AvailabilityEditor({ tenantId, staffId, initialDays }: EditorProps) {
  const [savedDays, setSavedDays] = useState<WeekDays>(initialDays);
  /** Stan sprzed ostatniego zapisu — do „Cofnij". */
  const [undoDays, setUndoDays] = useState<WeekDays | null>(null);
  const [draft, setDraft] = useState<DraftWeek>(() => toDraft(initialDays));
  const [errors, setErrors] = useState<Partial<Record<DayOfWeek, string>>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );

  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(savedDays));

  const updateDay = (day: DayOfWeek, ranges: DraftRange[]) => {
    setDraft((prev) => ({ ...prev, [day]: ranges }));
    setErrors((prev) => ({ ...prev, [day]: undefined }));
    setMessage(null);
  };

  const write = async (days: WeekDays) => {
    const payload: WithFieldValue<Model.WeeklyAvailability> = {
      days,
      updatedAt: serverTimestamp(),
    };
    // Pełne nadpisanie dokumentu (bez merge): usunięty przedział ma zniknąć.
    await setDoc(doc(db, Model.paths.weeklyAvailability(tenantId, staffId)), payload);
  };

  const handleSave = async () => {
    const result = fromDraft(draft);
    setErrors(result.errors);
    if (Object.keys(result.errors).length > 0) {
      setMessage({ kind: 'error', text: 'Popraw zaznaczone dni i zapisz ponownie.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await write(result.days);
      setUndoDays(savedDays);
      setSavedDays(result.days);
      setDraft(toDraft(result.days));
      setMessage({ kind: 'ok', text: 'Godziny pracy zapisane.' });
    } catch (error) {
      console.error('Błąd zapisu godzin pracy', error);
      setMessage({
        kind: 'error',
        text: 'Nie udało się zapisać godzin. Sprawdź połączenie i spróbuj ponownie.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUndo = async () => {
    if (!undoDays) return;
    setSaving(true);
    setMessage(null);
    try {
      await write(undoDays);
      setSavedDays(undoDays);
      setDraft(toDraft(undoDays));
      setUndoDays(null);
      setErrors({});
      setMessage({ kind: 'ok', text: 'Przywrócono poprzednie godziny.' });
    } catch (error) {
      console.error('Błąd cofania zapisu godzin pracy', error);
      setMessage({ kind: 'error', text: 'Nie udało się cofnąć zmian. Spróbuj ponownie.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setDraft(toDraft(savedDays));
    setErrors({});
    setMessage(null);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Ustaw dni i godziny, w których przyjmujesz. Godziny wybieramy co 15 minut;
        przerwę w ciągu dnia zrobisz, dodając drugi przedział.
      </p>

      <div className="space-y-3">
        {DAYS_OF_WEEK.map((day) => {
          const ranges = draft[day];
          const active = ranges.length > 0;
          return (
            <fieldset
              key={day}
              className="rounded-card border border-line bg-surface p-4"
            >
              <legend className="sr-only">{DAY_LABELS[day]}</legend>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                <span className="font-medium text-ink">{DAY_LABELS[day]}</span>
                <span className="flex items-center gap-2 text-sm text-muted">
                  {active ? 'Przyjmuję' : 'Wolne'}
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => updateDay(day, active ? [] : [{ ...DEFAULT_RANGE }])}
                    className="h-5 w-5 accent-(--color-action)"
                  />
                </span>
              </label>

              {active && (
                <div className="mt-2 space-y-2">
                  {ranges.map((range, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <input
                        type="time"
                        step={900}
                        aria-label={`${DAY_LABELS[day]}, przedział ${index + 1}: od`}
                        value={range.start}
                        onChange={(e) =>
                          updateDay(
                            day,
                            ranges.map((r, i) =>
                              i === index ? { ...r, start: e.target.value } : r
                            )
                          )
                        }
                        className="min-h-11 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-ink"
                      />
                      <span aria-hidden="true" className="text-muted">
                        –
                      </span>
                      <input
                        type="time"
                        step={900}
                        aria-label={`${DAY_LABELS[day]}, przedział ${index + 1}: do`}
                        value={range.end}
                        onChange={(e) =>
                          updateDay(
                            day,
                            ranges.map((r, i) =>
                              i === index ? { ...r, end: e.target.value } : r
                            )
                          )
                        }
                        className="min-h-11 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-ink"
                      />
                      <button
                        type="button"
                        aria-label={`${DAY_LABELS[day]}: usuń przedział ${index + 1}`}
                        onClick={() =>
                          updateDay(
                            day,
                            ranges.filter((_, i) => i !== index)
                          )
                        }
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control border border-line-strong text-ink hover:bg-soft"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {ranges.length < MAX_RANGES_PER_DAY && (
                  <button
                    type="button"
                    onClick={() => updateDay(day, [...ranges, { start: '', end: '' }])}
                    className="flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-medium text-ink underline underline-offset-2 hover:bg-soft"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Dodaj przedział
                  </button>
                  )}
                </div>
              )}

              {errors[day] && (
                <p role="alert" className="mt-2 text-sm text-danger">
                  {errors[day]}
                </p>
              )}
            </fieldset>
          );
        })}
      </div>

      {message && (
        <div
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control border border-line bg-soft px-4 py-3 text-sm ${
            message.kind === 'error' ? 'text-danger' : 'text-ink'
          }`}
        >
          {message.kind === 'ok' && (
            <CheckCircle className="h-4 w-4 text-success" aria-hidden="true" />
          )}
          <span>{message.text}</span>
          {message.kind === 'ok' && undoDays && (
            <button
              type="button"
              onClick={handleUndo}
              disabled={saving}
              className="ml-auto flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-2"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              Cofnij
            </button>
          )}
        </div>
      )}

      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-line bg-page px-4 py-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !dirty}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control bg-action px-4 font-medium text-on-action hover:bg-action-hover disabled:opacity-50"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          {saving ? 'Zapisuję…' : 'Zapisz godziny'}
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={saving || !dirty}
          className="min-h-11 rounded-control border border-line-strong px-4 font-medium text-ink hover:bg-soft disabled:opacity-50"
        >
          Odrzuć zmiany
        </button>
      </div>
    </div>
  );
}
