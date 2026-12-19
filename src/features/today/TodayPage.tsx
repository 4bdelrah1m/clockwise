import { useEffect, useRef, useState } from 'react';
import { parseISO } from 'date-fns';
import {
  CalendarCheck2,
  CalendarOff,
  Check,
  CheckCircle2,
  Clock3,
  Coffee,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  MinusCircle,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { TextArea } from '../../components/ui/Field';
import { Chip } from '../../components/ui/Chip';
import { Button } from '../../components/ui/Button';
import { Sheet } from '../../components/ui/Sheet';
import { JobPicker } from '../../components/ui/JobPicker';
import {
  useConfigs,
  useDayMeta,
  useDayRecord,
  useHolidays,
  useJobs,
  useOpenDays,
  useSettings,
} from '../../data/hooks';
import { deleteDay, getDay, patchDay, putDay } from '../../data/repositories/dayRepo';
import { setDayOverride } from '../../data/repositories/dayMetaRepo';
import { resolveConfigForDate } from '../../domain/config';
import { updateSettings } from '../../data/repositories/settingsRepo';
import { useUIStore } from '../../store/ui';
import {
  computeAttendanceMetrics,
  computeScheduledWindow,
  expectedEndForOpenSession,
} from '../../domain/attendance';
import { isWeekendDate, toDateKey } from '../../domain/dates';
import type {
  DayLocation,
  DayOverride,
  Job,
  ModeConfigValues,
  WorkMode,
} from '../../domain/types';
import { formatClock, formatDateKey, formatMinutes } from '../../lib/format';
import { t, type TranslationKey } from '../../lib/i18n';
import {
  cn,
  errorMessage,
  formatDistance,
  haversineMeters,
  haptic,
} from '../../lib/utils';
import { GeoError, getCurrentPosition } from '../../lib/geo';

/* ------------------------------- drafts ---------------------------------- */

function draftKey(date: string): string {
  return `clockwise.note.${date}`;
}

function readDraft(date: string): string {
  try {
    return localStorage.getItem(draftKey(date)) ?? '';
  } catch {
    return '';
  }
}

function writeDraft(date: string, value: string): void {
  try {
    if (value) localStorage.setItem(draftKey(date), value);
    else localStorage.removeItem(draftKey(date));
  } catch {
    // Storage may be unavailable in private mode; notes still save to IndexedDB.
  }
}

function greetingKey(hour: number): 'today.greeting.morning' | 'today.greeting.afternoon' | 'today.greeting.evening' | 'today.greeting.night' {
  if (hour >= 5 && hour < 12) return 'today.greeting.morning';
  if (hour >= 12 && hour < 17) return 'today.greeting.afternoon';
  if (hour >= 17 && hour < 23) return 'today.greeting.evening';
  return 'today.greeting.night';
}

function geoErrorMessage(error: unknown): string {
  if (error instanceof GeoError) {
    if (error.code === 'denied') return t('today.geofenceDenied');
  }
  return t('today.geofenceUnavailable');
}

/* ------------------------------- page ------------------------------------ */

export function TodayPage() {
  // Only used to know the current date/greeting (and to roll over at midnight).
  // There is intentionally no live stopwatch or elapsed-time countdown.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const today = toDateKey(now);

  const settings = useSettings();
  const configs = useConfigs();
  const jobs = useJobs();
  const record = useDayRecord(today);
  const meta = useDayMeta(today);
  const openDays = useOpenDays();
  const holidays = useHolidays();
  const pushToast = useUIStore((state) => state.pushToast);

  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resolving, setResolving] = useState(false);
  const busyRef = useRef(false);

  // Keep the note in sync with the stored record (or the local draft before login).
  useEffect(() => {
    if (record === undefined) return;
    setNote(record?.note ?? readDraft(today));
  }, [record, today]);

  if (
    !settings ||
    !configs ||
    !jobs ||
    jobs.length === 0 ||
    record === undefined ||
    meta === undefined
  ) {
    return (
      <>
        <PageHeader title={t('today.title')} />
        <div className="flex flex-col items-center gap-3 py-24 text-[var(--secondary-label)]">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
          <p className="text-[14px]">{t('today.loading')}</p>
        </div>
      </>
    );
  }

  const dateFormat = settings.dateFormat;
  const recordJobId = record?.jobId ?? record?.mode;
  const targetJobId = recordJobId ?? selectedJobId ?? settings.activeJobId;
  const effectiveJob: Job | undefined =
    jobs.find((job) => job.id === targetJobId) ??
    jobs.find((job) => job.id === settings.activeJobId) ??
    jobs[0];
  const effectiveJobId = effectiveJob?.id ?? 'remote';
  const effectiveMode: WorkMode = record?.mode ?? effectiveJob?.mode ?? settings.activeMode;

  const todayConfig: ModeConfigValues | undefined = resolveConfigForDate(
    configs,
    effectiveJobId,
    today,
  )?.values;
  const recordConfig: ModeConfigValues | undefined = record
    ? resolveConfigForDate(configs, record.jobId ?? record.mode, today)?.values
    : undefined;

  const checkInDate = record?.checkIn ? parseISO(record.checkIn) : null;
  const checkOutDate = record?.checkOut ? parseISO(record.checkOut) : null;
  const isOpenSession = Boolean(checkInDate && !checkOutDate);
  const isComplete = Boolean(checkInDate && checkOutDate);
  const isIdle = !checkInDate;

  const metrics =
    checkInDate && checkOutDate && recordConfig
      ? computeAttendanceMetrics({
          date: today,
          checkIn: checkInDate,
          checkOut: checkOutDate,
          config: recordConfig,
        })
      : null;
  const workedMinutes = metrics?.workedMinutes ?? record?.workedMinutes ?? 0;

  const dayOverride = meta?.override;
  const isDayOff = dayOverride === 'off';
  const isDeducted = dayOverride === 'deducted';
  const isWorkingOverride = dayOverride === 'work';
  const blockedByDayType = (isDayOff || isDeducted) && !isOpenSession;

  const todayHoliday = holidays?.find((holiday) => holiday.date === today);
  const todayIsWeekend = isWeekendDate(today, settings.weekendDays);
  const normallyOff = todayIsWeekend || Boolean(todayHoliday);

  const activeConfig = recordConfig ?? todayConfig;
  const requiredMinutes = Math.round((activeConfig?.requiredHours ?? 8) * 60);
  const scheduledWindow = todayConfig ? computeScheduledWindow(today, todayConfig) : null;
  const expectedEnd: Date | null =
    isOpenSession && checkInDate && activeConfig
      ? expectedEndForOpenSession({ date: today, checkIn: checkInDate, config: activeConfig })
      : isIdle
        ? (scheduledWindow?.end ?? null)
        : null;

  const formatEnd = (date: Date): string => {
    const clock = formatClock(date.toISOString());
    return toDateKey(date) !== today ? `${clock} ${t('today.nextDay')}` : clock;
  };

  const staleOpen = (openDays ?? []).find((open) => open.date < today);
  const staleJob = staleOpen
    ? jobs.find((job) => job.id === (staleOpen.jobId ?? staleOpen.mode))
    : undefined;
  const staleJobLabel = staleJob?.name
    ? staleJob.name
    : staleOpen?.mode === 'onsite'
      ? t('today.mode.onsite')
      : t('today.mode.remote');

  /* ----------------------------- day type summary ----------------------- */

  let dayTypeLabel: string;
  let dayTypeTone: 'accent' | 'green' | 'red' | 'yellow' | 'gray';
  let dayTypeHint: string;
  let dayTypeAction: { label: string; onClick: () => void; disabled?: boolean } | null = null;

  if (isDayOff) {
    dayTypeLabel = t('today.dayOffBadge');
    dayTypeTone = 'gray';
    dayTypeHint = t('today.dayOffHint');
    dayTypeAction = {
      label: normallyOff ? t('today.resetDayType') : t('today.markWorking'),
      onClick: () => void handleOverride(undefined, 'today.dayTypeReset'),
    };
  } else if (isDeducted) {
    dayTypeLabel = t('today.deductedBadge');
    dayTypeTone = 'red';
    dayTypeHint = t('today.deductedHint');
    dayTypeAction = {
      label: t('today.resetDayType'),
      onClick: () => void handleOverride(undefined, 'today.dayTypeReset'),
    };
  } else if (isWorkingOverride) {
    dayTypeLabel = t('today.workingOverrideBadge');
    dayTypeTone = 'green';
    dayTypeHint = t('today.workingOverrideHint');
    dayTypeAction = {
      label: t('today.resetDayType'),
      onClick: () => void handleOverride(undefined, 'today.dayTypeReset'),
    };
  } else if (normallyOff) {
    dayTypeLabel = todayHoliday
      ? t('today.holidayChip', { name: todayHoliday.name })
      : t('today.weekendChip');
    dayTypeTone = todayHoliday ? 'yellow' : 'gray';
    dayTypeHint = t('today.weekendWorkHint');
    dayTypeAction = {
      label: t('today.markWorking'),
      onClick: () => void handleOverride('work', 'today.workingDaySet'),
    };
  } else {
    dayTypeLabel = t('today.dayType.normal');
    dayTypeTone = 'green';
    dayTypeHint = isOpenSession ? t('today.dayOffWhileOpen') : t('today.normalDayHint');
    dayTypeAction = {
      label: t('today.markOff'),
      disabled: isOpenSession,
      onClick: () => void handleOverride('off', 'today.dayOffSet'),
    };
  }

  /* ------------------------------ handlers ------------------------------ */

  async function handleJobChange(job: Job): Promise<void> {
    if (busyRef.current) return;
    setSelectedJobId(job.id);
    haptic(6);
    try {
      if (record && (record.jobId ?? record.mode) !== job.id) {
        await patchDay(today, {
          jobId: job.id,
          mode: job.mode,
          ...(record.checkOut ? { isManual: true, audit: 'job-changed' } : {}),
        });
      }
      if (settings && (settings.activeJobId !== job.id || settings.activeMode !== job.mode)) {
        await updateSettings({ activeJobId: job.id, activeMode: job.mode });
      }
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    }
  }

  async function handleOverride(
    next: DayOverride | undefined,
    toastKey: TranslationKey,
  ): Promise<void> {
    if (busyRef.current) return;
    if (next === 'off' && isOpenSession) {
      pushToast(t('today.dayOffWhileOpen'), 'error');
      return;
    }
    busyRef.current = true;
    try {
      await setDayOverride(today, next);
      haptic(8);
      pushToast(t(toastKey), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      busyRef.current = false;
    }
  }

  async function checkGeofence(
    mode: WorkMode,
    config: ModeConfigValues | undefined,
  ): Promise<{ ok: true; location: DayLocation | null } | { ok: false; message: string }> {
    if (mode !== 'onsite' || !config?.geofence?.enabled) return { ok: true, location: null };
    const geo = config.geofence;
    const officeUnset = geo.latitude === 0 && geo.longitude === 0;
    if (officeUnset) {
      if (geo.requireInside) return { ok: false, message: t('today.geofenceNoOffice') };
      return { ok: true, location: null };
    }
    try {
      const point = await getCurrentPosition();
      const distance = haversineMeters(point.latitude, point.longitude, geo.latitude, geo.longitude);
      if (distance > geo.radiusMeters && geo.requireInside) {
        return {
          ok: false,
          message: t('today.geofenceOutside', {
            distance: formatDistance(distance),
            radius: formatDistance(geo.radiusMeters),
          }),
        };
      }
      return { ok: true, location: point };
    } catch (error) {
      if (geo.requireInside) return { ok: false, message: geoErrorMessage(error) };
      return { ok: true, location: null };
    }
  }

  async function handleCheckIn(): Promise<void> {
    if (busyRef.current || blockedByDayType) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const gate = await checkGeofence(effectiveMode, todayConfig);
      if (!gate.ok) {
        pushToast(gate.message, 'error');
        return;
      }
      const moment = new Date();
      const fresh = await getDay(today);
      if (fresh?.checkIn && !fresh.checkOut) {
        pushToast(t('today.alreadyOpen'));
        return;
      }
      if (fresh?.checkIn && fresh.checkOut) return;

      const finalNote = note.trim() || fresh?.note || '';
      await putDay({
        date: today,
        jobId: effectiveJobId,
        mode: effectiveMode,
        checkIn: moment.toISOString(),
        checkOut: null,
        status: 'present',
        workedMinutes: 0,
        note: finalNote,
        isManual: fresh?.isManual ?? false,
        location: gate.location,
        audit: 'check-in',
        updatedAt: moment.toISOString(),
      });
      writeDraft(today, '');
      haptic(12);
      pushToast(
        t('today.sessionStarted', { time: formatClock(moment.toISOString()) }),
        'success',
      );
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleCheckOut(): Promise<void> {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const moment = new Date();
      const fresh = await getDay(today);
      if (!fresh || !fresh.checkIn || fresh.checkOut) return;
      const config = resolveConfigForDate(configs ?? [], fresh.jobId ?? fresh.mode, today)?.values;
      if (!config) {
        pushToast(t('calendar.noConfig'), 'error');
        return;
      }
      const inDate = parseISO(fresh.checkIn);
      const outDate = moment.getTime() < inDate.getTime() ? inDate : moment;
      const result = computeAttendanceMetrics({
        date: today,
        checkIn: inDate,
        checkOut: outDate,
        config,
      });
      await patchDay(today, {
        checkOut: outDate.toISOString(),
        workedMinutes: result.workedMinutes,
        status: result.status,
        audit: 'check-out',
      });
      haptic(12);
      pushToast(
        t('today.sessionEnded', { time: formatClock(outDate.toISOString()) }),
        'success',
      );
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleNoteBlur(): Promise<void> {
    const value = note.trim();
    try {
      if (record) {
        if (value !== record.note) await patchDay(today, { note: value });
      } else {
        writeDraft(today, value);
      }
      setNoteSaved(true);
      window.setTimeout(() => setNoteSaved(false), 1800);
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    }
  }

  async function resolveStale(action: 'end' | 'now' | 'discard'): Promise<void> {
    if (!staleOpen || busyRef.current) return;
    busyRef.current = true;
    setResolving(true);
    try {
      if (action === 'discard') {
        await deleteDay(staleOpen.date);
        pushToast(t('today.discarded'));
        return;
      }
      const configVersion = resolveConfigForDate(
        configs ?? [],
        staleOpen.jobId ?? staleOpen.mode,
        staleOpen.date,
      );
      if (!configVersion || !staleOpen.checkIn) {
        pushToast(t('calendar.noConfig'), 'error');
        return;
      }
      const checkIn = parseISO(staleOpen.checkIn);
      let out: Date;
      if (action === 'end') {
        const window = computeScheduledWindow(staleOpen.date, configVersion.values);
        out =
          window.end.getTime() > checkIn.getTime()
            ? window.end
            : new Date(checkIn.getTime() + configVersion.values.requiredHours * 3600000);
      } else {
        const current = new Date();
        out = current.getTime() < checkIn.getTime() ? checkIn : current;
      }
      const result = computeAttendanceMetrics({
        date: staleOpen.date,
        checkIn,
        checkOut: out,
        config: configVersion.values,
      });
      await patchDay(staleOpen.date, {
        checkOut: out.toISOString(),
        workedMinutes: result.workedMinutes,
        status: result.status,
        audit: `auto-close-${action}`,
      });
      pushToast(t('today.autoClosed', { date: formatDateKey(staleOpen.date, dateFormat) }), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      busyRef.current = false;
      setResolving(false);
    }
  }

  /* ------------------------------- render ------------------------------- */

  const heroEyebrow = isComplete
    ? t('today.dayComplete')
    : isOpenSession
      ? t('today.working')
      : t('today.notCheckedIn');

  const heroTitle = isComplete
    ? formatMinutes(workedMinutes)
    : isOpenSession && record?.checkIn
      ? formatClock(record.checkIn)
      : todayConfig
        ? `${todayConfig.startTime} – ${todayConfig.endTime}`
        : '—';

  const heroSub = isComplete
    ? `${t('today.checkedInAt')} ${formatClock(record?.checkIn)} · ${t('today.checkedOutAt')} ${formatClock(record?.checkOut)}`
    : isOpenSession
      ? expectedEnd
        ? t('today.expectedEndAt', { time: formatEnd(expectedEnd) })
        : t('today.actionHint')
      : todayConfig
        ? t('today.ofRequired', { hours: todayConfig.requiredHours })
        : t('today.dayRangeNoConfig');

  const heroIcon = isComplete ? (
    <CheckCircle2 className="h-6 w-6 text-green" aria-hidden />
  ) : isOpenSession ? (
    <Clock3 className="h-6 w-6 text-accent" aria-hidden />
  ) : (
    <LogIn className="h-6 w-6 text-accent" aria-hidden />
  );

  return (
    <>
      <PageHeader title={t(greetingKey(now.getHours()))} subtitle={formatDateKey(today, dateFormat)} />

      {/* Profile display */}
      {settings?.fullName && (
        <div className="flex items-center gap-2 px-4 mb-3">
          <span className="text-[13px] font-medium text-label">
            {t('today.as', { name: settings.fullName })}
          </span>
        </div>
      )}

      <div className="space-y-4 px-4">
        {/* Job switch */}
        <section aria-label={t('today.job')} className="space-y-2">
          <div className="flex items-center justify-between gap-3 px-1">
            <h2 className="text-[13px] font-semibold text-[var(--secondary-label)]">
              {t('today.job')}
            </h2>
            {effectiveJob && (
              <span className="text-[12px] font-medium text-[var(--tertiary-label)]">
                {effectiveJob.mode === 'onsite' ? t('today.mode.onsite') : t('today.mode.remote')}
              </span>
            )}
          </div>
          <JobPicker
            jobs={jobs}
            value={effectiveJobId}
            onChange={(job) => {
              void handleJobChange(job);
            }}
            ariaLabel={t('today.job')}
            disabled={busy}
          />
        </section>

        {/* Main status + simple Log in / Log out button */}
        <Card className="space-y-4 px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p
                className={cn(
                  'flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.07em]',
                  isComplete
                    ? 'text-green'
                    : isOpenSession
                      ? 'text-accent'
                      : 'text-[var(--secondary-label)]',
                )}
              >
                {isOpenSession && (
                  <span className="relative flex h-2 w-2" aria-hidden>
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-50" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
                  </span>
                )}
                {heroEyebrow}
              </p>
              <p className="mt-1.5 text-[30px] font-bold leading-tight tracking-[-0.03em] tnum">
                {heroTitle}
              </p>
              <p className="mt-1 text-[13px] leading-5 text-[var(--secondary-label)]">
                {heroSub}
              </p>
            </div>
            <span
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
                isComplete
                  ? 'bg-[var(--green-soft)]'
                  : 'bg-[var(--accent-soft)]',
              )}
              aria-hidden
            >
              {heroIcon}
            </span>
          </div>

          {/* Status chips */}
          <div className="flex flex-wrap gap-2">
            {isComplete && metrics && metrics.lateMinutes > 0 && (
              <Chip tone="orange">
                {t('today.lateBy', { time: formatMinutes(metrics.lateMinutes) })}
              </Chip>
            )}
            {isComplete && metrics && metrics.earlyLeaveMinutes > 0 && (
              <Chip tone="orange">
                {t('today.leftEarlyBy', { time: formatMinutes(metrics.earlyLeaveMinutes) })}
              </Chip>
            )}
            {isComplete && metrics && metrics.overtimeMinutes > 0 && (
              <Chip tone="orange">
                {t('today.overtimeBy', { time: formatMinutes(metrics.overtimeMinutes) })}
              </Chip>
            )}
            {isComplete && metrics && metrics.lateMinutes === 0 && metrics.earlyLeaveMinutes === 0 && (
              <Chip tone="green" icon={<Check className="h-3 w-3" aria-hidden />}>
                {t('today.onTime')}
              </Chip>
            )}
          </div>

          {isOpenSession ? (
            <div className="space-y-1.5">
              <Button
                fullWidth
                size="lg"
                variant="primary"
                loading={busy}
                icon={<LogOut className="h-5 w-5" aria-hidden />}
                onClick={() => {
                  void handleCheckOut();
                }}
              >
                {t('today.checkOut')}
              </Button>
              <p className="text-center text-[12px] text-[var(--tertiary-label)]">
                {t('today.logOutHint')}
              </p>
            </div>
          ) : isComplete ? (
            <p className="text-center text-[12px] text-[var(--tertiary-label)]">
              {t('today.completeHint')}
            </p>
          ) : blockedByDayType ? (
            <p className="rounded-xl bg-[var(--fill-2)] px-3 py-2.5 text-center text-[12.5px] font-medium leading-5 text-[var(--secondary-label)]">
              {isDayOff ? t('today.dayOffHint') : t('today.deductedHint')}
            </p>
          ) : (
            <div className="space-y-1.5">
              <Button
                fullWidth
                size="lg"
                variant="primary"
                loading={busy}
                icon={<LogIn className="h-5 w-5" aria-hidden />}
                onClick={() => {
                  void handleCheckIn();
                }}
              >
                {t('today.checkIn')}
              </Button>
              <p className="text-center text-[12px] text-[var(--tertiary-label)]">
                {t('today.logInHint')}
              </p>
            </div>
          )}
        </Card>

        {/* Day facts (static, no ticking timer) */}
        <Card className="px-4 py-1">
          <dl className="divide-y divide-[var(--separator)]">
            <div className="flex items-center justify-between py-3">
              <dt className="text-[14px] text-[var(--secondary-label)]">{t('today.checkedInAt')}</dt>
              <dd className="text-[15px] font-semibold tnum">
                {record?.checkIn ? formatClock(record.checkIn) : '—'}
              </dd>
            </div>
            {isComplete ? (
              <div className="flex items-center justify-between py-3">
                <dt className="text-[14px] text-[var(--secondary-label)]">
                  {t('today.checkedOutAt')}
                </dt>
                <dd className="text-[15px] font-semibold tnum">
                  {record?.checkOut ? formatClock(record.checkOut) : '—'}
                </dd>
              </div>
            ) : (
              <div className="flex items-center justify-between py-3">
                <dt className="text-[14px] text-[var(--secondary-label)]">
                  {t('today.expectedEnd')}
                </dt>
                <dd className="text-[15px] font-semibold tnum">
                  {expectedEnd ? formatEnd(expectedEnd) : '—'}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between py-3">
              <dt className="text-[14px] text-[var(--secondary-label)]">
                {isComplete ? t('today.workedLabel') : t('today.required')}
              </dt>
              <dd className="text-[15px] font-semibold tnum">
                {isComplete ? formatMinutes(workedMinutes) : formatMinutes(requiredMinutes)}
              </dd>
            </div>
          </dl>
          {todayConfig && (
            <div className="flex items-center gap-1.5 border-t border-[var(--separator)] py-2.5 text-[12px] text-[var(--tertiary-label)]">
              <Clock3 className="h-3.5 w-3.5" aria-hidden />
              <span>
                {t('today.shiftHours', {
                  start: todayConfig.startTime,
                  end: todayConfig.endTime,
                  hours: todayConfig.requiredHours,
                })}
              </span>
              {effectiveMode === 'onsite' && todayConfig.geofence?.enabled && (
                <span className="ms-auto inline-flex items-center gap-1 text-[var(--secondary-label)]">
                  <MapPin className="h-3.5 w-3.5" aria-hidden />
                  {formatDistance(todayConfig.geofence.radiusMeters)}
                </span>
              )}
            </div>
          )}
        </Card>

        {/* Day off / working override for this specific day */}
        <Card className="space-y-2.5 px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-[var(--secondary-label)]">
              {t('today.dayTypeTitle')}
            </p>
            <Chip
              tone={dayTypeTone}
              icon={
                isDayOff ? (
                  <CalendarOff className="h-3 w-3" aria-hidden />
                ) : isDeducted ? (
                  <MinusCircle className="h-3 w-3" aria-hidden />
                ) : (
                  <CalendarCheck2 className="h-3 w-3" aria-hidden />
                )
              }
            >
              {dayTypeLabel}
            </Chip>
          </div>
          <p className="text-[12.5px] leading-5 text-[var(--secondary-label)]">{dayTypeHint}</p>
          {dayTypeAction && (
            <Button
              fullWidth
              variant="secondary"
              icon={
                isDayOff ? (
                  <CalendarCheck2 className="h-4 w-4" aria-hidden />
                ) : isDeducted || isWorkingOverride ? (
                  <CalendarCheck2 className="h-4 w-4" aria-hidden />
                ) : (
                  <CalendarOff className="h-4 w-4" aria-hidden />
                )
              }
              disabled={dayTypeAction.disabled || busy}
              onClick={dayTypeAction.onClick}
            >
              {dayTypeAction.label}
            </Button>
          )}
        </Card>

        {/* Work log */}
        <Card className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="today-note"
              className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--secondary-label)]"
            >
              <Coffee className="h-4 w-4" aria-hidden />
              {t('today.noteLabel')}
            </label>
            <span
              className={cn(
                'text-[12px] font-medium text-green transition-opacity',
                noteSaved ? 'opacity-100' : 'opacity-0',
              )}
              aria-live="polite"
            >
              {t('today.noteSaved')}
            </span>
          </div>
          <TextArea
            id="today-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onBlur={() => {
              void handleNoteBlur();
            }}
            placeholder={t('today.notePlaceholder')}
            maxLength={2000}
            rows={3}
          />
        </Card>
      </div>

      {/* Stale open session resolver */}
      <Sheet
        open={Boolean(staleOpen)}
        onClose={() => undefined}
        hideClose
        title={t('today.openShift')}
        description={
          staleOpen
            ? t('today.openShiftMessage', {
                date: formatDateKey(staleOpen.date, dateFormat),
              })
            : undefined
        }
      >
        {staleOpen && (
          <div className="space-y-2.5 pb-2">
            <div className="rounded-2xl bg-[var(--fill-2)] px-4 py-3 text-[13px] text-[var(--secondary-label)]">
              <span className="font-semibold text-label">{staleJobLabel}</span> ·{' '}
              {formatClock(staleOpen.checkIn)} → {formatDateKey(staleOpen.date, 'MMM d')}
            </div>
            <Button
              fullWidth
              size="lg"
              variant="primary"
              loading={resolving}
              onClick={() => {
                void resolveStale('end');
              }}
            >
              <span className="flex flex-col items-center leading-tight">
                <span>{t('today.closeAtEnd')}</span>
                <span className="text-[11px] font-normal opacity-80">{t('today.closeAtEndSub')}</span>
              </span>
            </Button>
            <Button
              fullWidth
              size="lg"
              loading={resolving}
              onClick={() => {
                void resolveStale('now');
              }}
            >
              <span className="flex flex-col items-center leading-tight">
                <span>{t('today.closeNow')}</span>
                <span className="text-[11px] font-normal text-[var(--secondary-label)]">
                  {t('today.closeNowSub')}
                </span>
              </span>
            </Button>
            <Button
              fullWidth
              variant="ghost"
              disabled={resolving}
              onClick={() => {
                void resolveStale('discard');
              }}
            >
              {t('today.discardShift')}
            </Button>
          </div>
        )}
      </Sheet>
    </>
  );
}
