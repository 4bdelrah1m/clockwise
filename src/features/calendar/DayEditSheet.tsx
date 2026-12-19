import { useEffect, useRef, useState } from 'react';
import { addDays, parseISO } from 'date-fns';
import { Sheet } from '../../components/ui/Sheet';
import { Button } from '../../components/ui/Button';
import { JobPicker } from '../../components/ui/JobPicker';
import { Field, TextArea, TextInput } from '../../components/ui/Field';
import { computeAttendanceMetrics } from '../../domain/attendance';
import { resolveConfigForDate } from '../../domain/config';
import { atTime } from '../../domain/dates';
import { putDay } from '../../data/repositories/dayRepo';
import type { DayRecord, Job, ModeConfigVersion } from '../../domain/types';
import { formatDateKey, toTimeInputValue } from '../../lib/format';
import { t } from '../../lib/i18n';
import { errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';

interface DayEditSheetProps {
  open: boolean;
  date: string | null;
  existing?: DayRecord;
  configs: ModeConfigVersion[];
  jobs: Job[];
  defaultJobId: string;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Create or edit a day by hand. Times are wall-clock "HH:mm" values; a
 * check-out earlier than the check-in rolls over to the next day (overnight
 * shift). Everything saved here is flagged as a manual entry.
 */
export function DayEditSheet({
  open,
  date,
  existing,
  configs,
  jobs,
  defaultJobId,
  onClose,
  onSaved,
}: DayEditSheetProps) {
  const pushToast = useUIStore((state) => state.pushToast);

  const [jobId, setJobId] = useState<string>(defaultJobId);
  const [checkInTime, setCheckInTime] = useState('');
  const [checkOutTime, setCheckOutTime] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const initRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !date) {
      initRef.current = null;
      return;
    }
    const key = `${date}|${existing?.updatedAt ?? 'new'}`;
    if (initRef.current === key) return;
    initRef.current = key;

    const existingJobId = existing ? (existing.jobId ?? existing.mode) : defaultJobId;
    const selectedJob =
      jobs.find((job) => job.id === existingJobId) ??
      jobs.find((job) => job.mode === existing?.mode) ??
      jobs.find((job) => job.id === defaultJobId) ??
      jobs[0];
    const nextJobId = selectedJob?.id ?? defaultJobId;
    const config = resolveConfigForDate(configs, nextJobId, date)?.values;
    setJobId(nextJobId);
    setCheckInTime(
      existing?.checkIn ? toTimeInputValue(parseISO(existing.checkIn)) : (config?.startTime ?? '09:00'),
    );
    setCheckOutTime(
      existing?.checkOut ? toTimeInputValue(parseISO(existing.checkOut)) : (config?.endTime ?? '17:00'),
    );
    setNote(existing?.note ?? '');
    setError(null);
  }, [open, date, existing, configs, defaultJobId, jobs]);

  function handleJobChange(nextJob: Job): void {
    setJobId(nextJob.id);
    if (existing || !date) return;
    // For a new day, offer that job's default schedule.
    const config = resolveConfigForDate(configs, nextJob.id, date)?.values;
    if (config) {
      setCheckInTime(config.startTime);
      setCheckOutTime(config.endTime);
    }
  }

  async function handleSave(): Promise<void> {
    if (!date || saving) return;
    setError(null);

    if (!checkInTime || !checkOutTime) {
      setError(t('calendar.timeRequired'));
      return;
    }
    if (checkInTime === checkOutTime) {
      setError(t('calendar.sameTimes'));
      return;
    }
    const selectedJob = jobs.find((job) => job.id === jobId) ?? jobs[0];
    const mode = selectedJob?.mode ?? existing?.mode ?? 'remote';
    const config = resolveConfigForDate(configs, selectedJob?.id ?? jobId, date)?.values;
    if (!config) {
      setError(t('calendar.noConfig'));
      return;
    }

    const inDate = atTime(date, checkInTime);
    let outDate = atTime(date, checkOutTime);
    if (outDate.getTime() < inDate.getTime()) outDate = addDays(outDate, 1);

    const metrics = computeAttendanceMetrics({
      date,
      checkIn: inDate,
      checkOut: outDate,
      config,
    });

    setSaving(true);
    try {
      const record: DayRecord = {
        date,
        jobId: selectedJob?.id ?? jobId,
        mode,
        checkIn: inDate.toISOString(),
        checkOut: outDate.toISOString(),
        status: metrics.status,
        workedMinutes: metrics.workedMinutes,
        note: note.trim(),
        isManual: true,
        ...(existing?.location ? { location: existing.location } : {}),
        audit: existing ? 'manual-edit' : 'manual-create',
        updatedAt: new Date().toISOString(),
      };
      await putDay(record);
      pushToast(t('calendar.saved'), 'success');
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  const overnight = Boolean(checkInTime && checkOutTime && checkOutTime < checkInTime);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={existing ? t('calendar.editDay') : t('calendar.createDay')}
      description={date ? formatDateKey(date, 'EEEE, MMM d, yyyy') : undefined}
      footer={
        <div className="flex gap-2">
          <Button className="flex-1" size="lg" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button
            className="flex-1"
            size="lg"
            variant="primary"
            loading={saving}
            onClick={() => {
              void handleSave();
            }}
          >
            {t('calendar.saveDay')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        <div className="space-y-1.5">
          <p className="text-[13px] font-medium text-[var(--secondary-label)]">
            {t('calendar.job')}
          </p>
          <JobPicker
            jobs={jobs}
            value={jobId}
            onChange={handleJobChange}
            ariaLabel={t('calendar.job')}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('calendar.checkIn')}>
            <TextInput
              type="time"
              value={checkInTime}
              onChange={(event) => setCheckInTime(event.target.value)}
              invalid={Boolean(error)}
              required
            />
          </Field>
          <Field label={t('calendar.checkOut')}>
            <TextInput
              type="time"
              value={checkOutTime}
              onChange={(event) => setCheckOutTime(event.target.value)}
              invalid={Boolean(error)}
              required
            />
          </Field>
        </div>

        {overnight && (
          <p className="text-[12px] leading-4 text-[var(--secondary-label)]">
            {t('calendar.nextDayHint')}
          </p>
        )}

        <Field label={t('calendar.note')}>
          <TextArea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t('today.notePlaceholder')}
            maxLength={2000}
            rows={3}
          />
        </Field>

        {error && (
          <p className="text-[13px] font-medium text-red" role="alert">
            {error}
          </p>
        )}

        <p className="text-[12px] leading-4 text-[var(--tertiary-label)]">
          {t('calendar.manualHint')}
        </p>
      </div>
    </Sheet>
  );
}
