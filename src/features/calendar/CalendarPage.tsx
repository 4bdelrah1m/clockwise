import { useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Pencil, StickyNote } from 'lucide-react';
import { PageHeader, IconButton } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DayDetailSheet } from './DayDetailSheet';
import { DayEditSheet } from './DayEditSheet';
import { LeaveSheet } from './LeaveSheet';
import { useLiveSalary } from '../salary/useLiveSalary';
import { useJobs } from '../../data/hooks';
import { deleteDay } from '../../data/repositories/dayRepo';
import { setDayNote, setDayOverride } from '../../data/repositories/dayMetaRepo';
import { removeLeaveByDate } from '../../data/repositories/leaveRepo';
import {
  addMonthsToKey,
  isWeekendDate,
  monthGrid,
  toMonthKey,
  todayKey,
  weekDays,
} from '../../domain/dates';
import type { DayCalcResult } from '../../domain/salary/types';
import type { DayOverride } from '../../domain/types';
import { formatDateKey, formatMinutes, formatMonthKey } from '../../lib/format';
import { t, type TranslationKey } from '../../lib/i18n';
import { cn, errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';

const WEEKDAY_SHORT_KEYS: Record<number, TranslationKey> = {
  0: 'admin.shared.weekdayShort.0',
  1: 'admin.shared.weekdayShort.1',
  2: 'admin.shared.weekdayShort.2',
  3: 'admin.shared.weekdayShort.3',
  4: 'admin.shared.weekdayShort.4',
  5: 'admin.shared.weekdayShort.5',
  6: 'admin.shared.weekdayShort.6',
};

const LEGEND: Array<{ labelKey: TranslationKey; swatch: string }> = [
  { labelKey: 'calendar.legend.onsite', swatch: 'bg-[var(--green)]' },
  { labelKey: 'calendar.legend.remote', swatch: 'bg-accent' },
  { labelKey: 'calendar.legend.late', swatch: 'bg-orange' },
  {
    labelKey: 'calendar.legend.halfDay',
    swatch: 'bg-[var(--orange-soft)] border border-[var(--orange)]',
  },
  { labelKey: 'calendar.legend.absent', swatch: 'bg-[var(--red)]' },
  { labelKey: 'calendar.legend.leave', swatch: 'bg-[var(--purple)]' },
  { labelKey: 'calendar.legend.holiday', swatch: 'bg-[var(--yellow)]' },
  { labelKey: 'calendar.legend.weekend', swatch: 'bg-[var(--surface-3)]' },
  { labelKey: 'calendar.legend.off', swatch: 'bg-[var(--fill-2)] border border-[var(--separator)]' },
  { labelKey: 'calendar.legend.deducted', swatch: 'bg-[var(--red-soft)] border border-[var(--red)]' },
];

function cellBackground(calc: DayCalcResult | undefined, inMonth: boolean): string {
  if (!inMonth || !calc) return '';
  switch (calc.classification) {
    case 'present':
    case 'late':
      return calc.mode === 'onsite' ? 'bg-[var(--green-soft)]' : 'bg-[var(--accent-soft)]';
    case 'open':
      return 'bg-[var(--accent-soft)]';
    case 'half-day':
      return 'bg-[var(--orange-soft)]';
    case 'absent':
      return 'bg-[var(--red-soft)]';
    case 'leave':
      return 'bg-[var(--purple-soft)]';
    case 'holiday':
      return 'bg-[var(--yellow-soft)]';
    case 'weekend':
      return 'bg-[var(--fill-2)]';
    case 'off':
      return 'bg-[var(--fill-2)]';
    case 'deducted':
      return 'bg-[var(--red-soft)]';
    case 'future':
    default:
      return '';
  }
}

function cellDot(calc: DayCalcResult | undefined): string | null {
  if (!calc) return null;
  switch (calc.classification) {
    case 'present':
      return calc.mode === 'onsite' ? 'bg-green' : 'bg-accent';
    case 'late':
      return 'bg-orange';
    case 'half-day':
      return 'bg-orange';
    case 'absent':
      return 'bg-red';
    case 'leave':
      return 'bg-purple';
    case 'holiday':
      return 'bg-yellow';
    case 'deducted':
      return 'bg-red';
    case 'off':
      return 'bg-[var(--secondary-label)]';
    case 'open':
      return 'bg-accent';
    default:
      return null;
  }
}

export function CalendarPage() {
  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const [detailDate, setDetailDate] = useState<string | null>(null);
  const [editDate, setEditDate] = useState<string | null>(null);
  const [leaveDate, setLeaveDate] = useState<string | null>(null);

  const live = useLiveSalary(month);
  const jobs = useJobs();
  const pushToast = useUIStore((state) => state.pushToast);

  const { settings, result } = live;

  if (!settings || !result || !jobs) {
    return (
      <>
        <PageHeader title={t('calendar.title')} />
        <div className="flex flex-col items-center gap-3 py-24 text-[var(--secondary-label)]">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
          <p className="text-[14px]">{t('common.loading')}</p>
        </div>
      </>
    );
  }

  const configs = live.configs ?? [];
  const days = live.days ?? [];
  const leaves = live.leaves ?? [];
  const holidays = live.holidays ?? [];
  const metas = live.meta ?? [];

  const today = todayKey();
  const grid = monthGrid(month, settings.weekStartsOn);
  const calcByDate = new Map(result.days.map((day) => [day.date, day]));
  const recordByDate = new Map(days.map((record) => [record.date, record]));
  const leaveByDate = new Map(leaves.map((leave) => [leave.date, leave]));
  const holidayByDate = new Map(holidays.map((holiday) => [holiday.date, holiday]));
  const metaByDate = new Map(metas.map((meta) => [meta.date, meta]));
  const jobById = new Map(jobs.map((job) => [job.id, job]));

  const detailRecord = detailDate ? recordByDate.get(detailDate) : undefined;
  const detailJob = detailRecord
    ? jobById.get(detailRecord.jobId ?? detailRecord.mode)
    : undefined;

  const stats = [
    { label: t('calendar.onsiteDays'), value: String(result.modeSplit.onsite.attendedDays) },
    { label: t('calendar.remoteDays'), value: String(result.modeSplit.remote.attendedDays) },
    { label: t('calendar.absences'), value: String(result.absentDays) },
    { label: t('calendar.leaveDays'), value: String(result.leaveDays) },
    { label: t('calendar.totalHours'), value: formatMinutes(result.totalWorkedMinutes) },
  ];

  function changeMonth(delta: number): void {
    setMonth(addMonthsToKey(month, delta));
    setDetailDate(null);
    setEditDate(null);
    setLeaveDate(null);
  }

  function goToday(): void {
    setMonth(toMonthKey(new Date()));
    setDetailDate(todayKey());
    setEditDate(null);
    setLeaveDate(null);
  }

  function handleDayClick(dateKey: string): void {
    const keyMonth = dateKey.slice(0, 7);
    if (keyMonth !== month) setMonth(keyMonth);
    setDetailDate(dateKey);
  }

  function openEdit(dateKey: string | null): void {
    if (!dateKey) return;
    setDetailDate(null);
    setEditDate(dateKey);
  }

  function openLeave(dateKey: string | null): void {
    if (!dateKey) return;
    setDetailDate(null);
    setLeaveDate(dateKey);
  }

  function finishEdit(): void {
    const key = editDate;
    setEditDate(null);
    if (key) setDetailDate(key);
  }

  function finishLeave(): void {
    const key = leaveDate;
    setLeaveDate(null);
    if (key) setDetailDate(key);
  }

  async function handleDelete(dateKey: string): Promise<void> {
    try {
      await deleteDay(dateKey);
      setDetailDate(null);
      pushToast(t('calendar.deleted'), 'success');
    } catch (caught) {
      pushToast(errorMessage(caught), 'error');
    }
  }

  async function handleRemoveLeave(dateKey: string): Promise<void> {
    try {
      await removeLeaveByDate(dateKey);
      pushToast(t('calendar.leaveRemoved'), 'success');
    } catch (caught) {
      pushToast(errorMessage(caught), 'error');
    }
  }

  async function handleSetOverride(override: DayOverride | undefined): Promise<void> {
    if (!detailDate) return;
    try {
      await setDayOverride(detailDate, override);
      pushToast(t('calendar.dayMetaSaved'), 'success');
    } catch (caught) {
      pushToast(errorMessage(caught), 'error');
    }
  }

  async function handleSaveDayNote(note: string): Promise<void> {
    if (!detailDate) return;
    try {
      await setDayNote(detailDate, note);
      pushToast(t('calendar.dayNoteSaved'), 'success');
    } catch (caught) {
      pushToast(errorMessage(caught), 'error');
    }
  }

  return (
    <>
      <PageHeader
        title={t('calendar.title')}
        right={
          <Button size="sm" variant="ghost" onClick={goToday}>
            {t('calendar.today')}
          </Button>
        }
      />

      <div className="space-y-4 px-4">
        {/* Month navigation */}
        <Card padded={false} className="flex items-center justify-between px-1.5 py-1">
          <IconButton label={t('calendar.prevMonth')} onClick={() => changeMonth(-1)}>
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden />
          </IconButton>
          <p className="text-[16px] font-semibold tracking-[-0.01em]">
            {formatMonthKey(month)}
          </p>
          <IconButton label={t('calendar.nextMonth')} onClick={() => changeMonth(1)}>
            <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden />
          </IconButton>
        </Card>

        {/* Month summary */}
        <Card padded={false} className="grid grid-cols-5 overflow-hidden">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="flex flex-col items-center gap-0.5 border-e border-[var(--separator)] px-1 py-3 text-center last:border-e-0"
            >
              <span className="text-[17px] font-semibold leading-tight tnum">{stat.value}</span>
              <span className="text-[10.5px] font-medium leading-tight text-[var(--secondary-label)]">
                {stat.label}
              </span>
            </div>
          ))}
        </Card>

        {/* Month grid */}
        <Card padded={false} className="overflow-hidden px-2 pb-2 pt-1.5">
          <div className="grid grid-cols-7">
            {weekDays(settings.weekStartsOn).map((day) => (
              <div
                key={day}
                className="py-1.5 text-center text-[11px] font-semibold uppercase tracking-[0.03em] text-[var(--tertiary-label)]"
              >
                {t(WEEKDAY_SHORT_KEYS[day] ?? 'admin.shared.weekdayShort.0')}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {grid.map((dateKey) => {
              const inMonth = dateKey.slice(0, 7) === month;
              const calc = calcByDate.get(dateKey);
              const record = recordByDate.get(dateKey);
              const meta = metaByDate.get(dateKey);
              const isToday = dateKey === today;
              const weekend = isWeekendDate(dateKey, settings.weekendDays);
              const dot = cellDot(calc);
              const hasNote = Boolean(meta?.note.trim() || record?.note.trim());

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => handleDayClick(dateKey)}
                  aria-label={formatDateKey(dateKey, 'EEEE, MMM d')}
                  className={cn(
                    'pressable-sm relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-[10px]',
                    cellBackground(calc, inMonth),
                    !inMonth && 'opacity-40',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-semibold tnum',
                      isToday && 'bg-accent text-white',
                      !isToday && weekend && 'text-[var(--secondary-label)]',
                    )}
                  >
                    {Number(dateKey.slice(8, 10))}
                  </span>
                  <span
                    className={cn('h-1.5 w-1.5 rounded-full', dot ?? 'bg-transparent')}
                    aria-hidden
                  />
                  {hasNote && (
                    <StickyNote
                      className="absolute start-1 top-1 h-2.5 w-2.5 text-accent"
                      aria-hidden
                    />
                  )}
                  {record?.isManual && (
                    <Pencil
                      className="absolute end-1 top-1 h-2.5 w-2.5 text-[var(--tertiary-label)]"
                      aria-hidden
                    />
                  )}
                </button>
              );
            })}
          </div>
        </Card>

        {/* Legend */}
        <div className="flex flex-wrap gap-x-3 gap-y-2 px-1">
          {LEGEND.map((item) => (
            <span
              key={item.labelKey}
              className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--secondary-label)]"
            >
              <span className={cn('h-2.5 w-2.5 rounded-full', item.swatch)} aria-hidden />
              {t(item.labelKey)}
            </span>
          ))}
        </div>

        {days.length === 0 && leaves.length === 0 && (
          <p className="rounded-2xl bg-[var(--fill-2)] px-4 py-3 text-center text-[12.5px] leading-5 text-[var(--secondary-label)]">
            {t('calendar.emptyHint')}
          </p>
        )}
      </div>

      <DayDetailSheet
        date={detailDate}
        calc={detailDate ? calcByDate.get(detailDate) : undefined}
        record={detailRecord}
        leave={detailDate ? leaveByDate.get(detailDate) : undefined}
        holiday={detailDate ? holidayByDate.get(detailDate) : undefined}
        meta={detailDate ? metaByDate.get(detailDate) : undefined}
        job={detailJob}
        currency={result.currency}
        locale={settings.locale}
        onClose={() => setDetailDate(null)}
        onEdit={() => openEdit(detailDate)}
        onAdd={() => openEdit(detailDate)}
        onMarkLeave={() => openLeave(detailDate)}
        onRemoveLeave={() => {
          if (detailDate) void handleRemoveLeave(detailDate);
        }}
        onDelete={() => {
          if (detailDate) void handleDelete(detailDate);
        }}
        onSetOverride={(override) => {
          void handleSetOverride(override);
        }}
        onSaveDayNote={(note) => {
          void handleSaveDayNote(note);
        }}
      />

      <DayEditSheet
        open={Boolean(editDate)}
        date={editDate}
        existing={editDate ? recordByDate.get(editDate) : undefined}
        configs={configs}
        jobs={jobs}
        defaultJobId={settings.activeJobId}
        onClose={finishEdit}
        onSaved={finishEdit}
      />

      <LeaveSheet
        open={Boolean(leaveDate)}
        date={leaveDate}
        existing={leaveDate ? leaveByDate.get(leaveDate) : undefined}
        hasRecord={Boolean(leaveDate && recordByDate.has(leaveDate))}
        onClose={finishLeave}
        onSaved={finishLeave}
      />
    </>
  );
}
