import { useEffect, useState, type ReactNode } from 'react';
import {
  Building2,
  CalendarOff,
  House,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { Sheet } from '../../components/ui/Sheet';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Card } from '../../components/ui/Card';
import { TextArea } from '../../components/ui/Field';
import type { DayCalcResult } from '../../domain/salary/types';
import type {
  DayMeta,
  DayOverride,
  DayRecord,
  Holiday,
  Job,
  LeaveRecord,
} from '../../domain/types';
import { parseISO } from 'date-fns';
import { toDateKey } from '../../domain/dates';
import { formatClock, formatDateKey, formatMinutes, formatMoney } from '../../lib/format';
import { t } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { LEAVE_LABEL_KEYS, statusDisplay } from './dayStatus';

interface DayDetailSheetProps {
  date: string | null;
  calc: DayCalcResult | undefined;
  record: DayRecord | undefined;
  leave: LeaveRecord | undefined;
  holiday: Holiday | undefined;
  meta: DayMeta | undefined;
  job: Job | undefined;
  currency: string;
  locale: string;
  onClose: () => void;
  onEdit: () => void;
  onAdd: () => void;
  onMarkLeave: () => void;
  onRemoveLeave: () => void;
  onDelete: () => void;
  onSetOverride: (override: DayOverride | undefined) => void;
  onSaveDayNote: (note: string) => void;
}

const DAY_TYPE_OPTIONS: Array<{ value: DayOverride | undefined; labelKey: 'calendar.dayType.auto' | 'calendar.dayType.work' | 'calendar.dayType.off' | 'calendar.dayType.deducted' }> = [
  { value: undefined, labelKey: 'calendar.dayType.auto' },
  { value: 'work', labelKey: 'calendar.dayType.work' },
  { value: 'off', labelKey: 'calendar.dayType.off' },
  { value: 'deducted', labelKey: 'calendar.dayType.deducted' },
];

const DAY_TYPE_HINT_KEYS = {
  auto: 'calendar.dayType.autoHint',
  work: 'calendar.dayType.workHint',
  off: 'calendar.dayType.offHint',
  deducted: 'calendar.dayType.deductedHint',
} as const;

function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-[14px] text-[var(--secondary-label)]">{label}</dt>
      <dd className="min-w-0 text-end text-[15px] font-semibold tnum">{children}</dd>
    </div>
  );
}

export function DayDetailSheet({
  date,
  calc,
  record,
  leave,
  holiday,
  meta,
  job,
  currency,
  locale,
  onClose,
  onEdit,
  onAdd,
  onMarkLeave,
  onRemoveLeave,
  onDelete,
  onSetOverride,
  onSaveDayNote,
}: DayDetailSheetProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const open = date !== null;
  const currentOverride = meta?.override;
  const currentDayType = currentOverride ?? 'auto';

  // Reset the inline delete confirmation whenever the sheet opens or changes day.
  useEffect(() => {
    setConfirmDelete(false);
    setNoteSaved(false);
  }, [date, open]);

  useEffect(() => {
    setNoteDraft(meta?.note ?? '');
  }, [date, meta?.note]);

  const money = (amount: number) => formatMoney(amount, currency, locale);
  const status = calc ? statusDisplay(calc, leave, holiday) : null;

  const isFuture = calc?.classification === 'future';
  const checkOutNextDay =
    Boolean(record?.checkOut) && toDateKey(parseISO(record?.checkOut ?? '')) !== date;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={date ? formatDateKey(date, 'EEEE, MMM d, yyyy') : undefined}
    >
      {date && calc && status && (
        <div className="space-y-3 pb-3">
          {/* Status + attributes */}
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={status.tone}>{status.label}</Chip>
            {record && (
              <Chip
                tone={(job?.mode ?? record.mode) === 'onsite' ? 'green' : 'accent'}
                icon={
                  (job?.mode ?? record.mode) === 'onsite' ? (
                    <Building2 className="h-3 w-3" aria-hidden />
                  ) : (
                    <House className="h-3 w-3" aria-hidden />
                  )
                }
              >
                {job?.name ??
                  (record.mode === 'onsite' ? t('today.mode.onsite') : t('today.mode.remote'))}
              </Chip>
            )}
            {holiday && calc.classification !== 'holiday' && (
              <Chip tone="yellow">{holiday.name}</Chip>
            )}
            {record?.isManual && (
              <Chip tone="gray" icon={<Pencil className="h-3 w-3" aria-hidden />}>
                {t('calendar.manual')}
              </Chip>
            )}
          </div>

          {/* Facts about the recorded session */}
          {record && (
            <Card className="px-4 py-1">
              <dl className="divide-y divide-[var(--separator)]">
                <FactRow label={t('calendar.checkIn')}>
                  {record.checkIn ? formatClock(record.checkIn) : '—'}
                </FactRow>
                <FactRow label={t('calendar.checkOut')}>
                  {record.checkOut ? (
                    <>
                      {formatClock(record.checkOut)}
                      {checkOutNextDay && (
                        <span className="ms-1 text-[12px] font-medium text-[var(--secondary-label)]">
                          {t('today.nextDay')}
                        </span>
                      )}
                    </>
                  ) : record.checkIn ? (
                    <span className="text-accent">{t('today.notCheckedOut')}</span>
                  ) : (
                    '—'
                  )}
                </FactRow>
                <FactRow label={t('calendar.worked')}>
                  {formatMinutes(calc.workedMinutes)}
                  {calc.requiredMinutes > 0 && (
                    <span className="ms-1 text-[12px] font-medium text-[var(--secondary-label)]">
                      / {formatMinutes(calc.requiredMinutes)}
                    </span>
                  )}
                </FactRow>
                {calc.lateMinutes > 0 && (
                  <FactRow label={t('calendar.late')}>
                    <span className="text-orange">{formatMinutes(calc.lateMinutes)}</span>
                  </FactRow>
                )}
                {calc.earlyLeaveMinutes > 0 && (
                  <FactRow label={t('calendar.earlyLeave')}>
                    <span className="text-orange">{formatMinutes(calc.earlyLeaveMinutes)}</span>
                  </FactRow>
                )}
                {calc.overtimeMinutes > 0 && (
                  <FactRow label={t('calendar.overtime')}>
                    <span className="text-orange">{formatMinutes(calc.overtimeMinutes)}</span>
                  </FactRow>
                )}
              </dl>
              {record.note && (
                <div className="border-t border-[var(--separator)] py-2.5">
                  <p className="text-[12px] font-medium text-[var(--secondary-label)]">
                    {t('calendar.note')}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-[14px] leading-5 text-label">
                    {record.note}
                  </p>
                </div>
              )}
              {record.isManual && (
                <p className="border-t border-[var(--separator)] py-2 text-[12px] text-[var(--tertiary-label)]">
                  {t('calendar.manualHint')}
                </p>
              )}
            </Card>
          )}

          {/* Day type override: Auto / Working / Off / Deducted */}
          <Card className="space-y-3 px-4 py-3.5">
            <div>
              <p className="text-[13px] font-semibold text-label">{t('calendar.dayType')}</p>
              <p className="mt-0.5 text-[12px] leading-4 text-[var(--secondary-label)]">
                {t(DAY_TYPE_HINT_KEYS[currentDayType])}
              </p>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {DAY_TYPE_OPTIONS.map((option) => {
                const selected = option.value === currentOverride;
                return (
                  <button
                    key={option.labelKey}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSetOverride(option.value)}
                    className={cn(
                      'pressable-sm min-h-11 rounded-[10px] px-1 text-[12px] font-semibold transition-colors',
                      selected
                        ? 'bg-accent text-white'
                        : 'bg-[var(--fill-2)] text-[var(--secondary-label)]',
                    )}
                  >
                    {t(option.labelKey)}
                  </button>
                );
              })}
            </div>
            {(currentOverride === 'off' || currentOverride === 'deducted') && record && (
              <p className="rounded-xl bg-[var(--fill-2)] px-3 py-2 text-[12px] leading-4 text-[var(--secondary-label)]">
                {currentOverride === 'off'
                  ? t('calendar.overrideOffActive')
                  : t('calendar.overrideDeductedActive')}
              </p>
            )}
          </Card>

          {/* Day note */}
          <Card className="space-y-2 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="calendar-day-note"
                className="text-[13px] font-semibold text-label"
              >
                {t('calendar.dayNoteLabel')}
              </label>
              <span
                className={cn(
                  'text-[12px] font-medium text-green transition-opacity',
                  noteSaved ? 'opacity-100' : 'opacity-0',
                )}
                aria-live="polite"
              >
                {t('calendar.dayNoteSaved')}
              </span>
            </div>
            <TextArea
              id="calendar-day-note"
              value={noteDraft}
              onChange={(event) => setNoteDraft(event.target.value)}
              placeholder={t('calendar.dayNotePlaceholder')}
              maxLength={2000}
              rows={2}
            />
            <Button
              size="sm"
              disabled={(meta?.note ?? '') === noteDraft.trim() || noteDraft.trim() === (meta?.note ?? '')}
              onClick={() => {
                onSaveDayNote(noteDraft.trim());
                setNoteSaved(true);
              }}
            >
              {t('calendar.saveNote')}
            </Button>
          </Card>

          {leave && (
            <Card className="space-y-1 px-4 py-3">
              <p className="text-[14px] font-semibold text-label">{t(LEAVE_LABEL_KEYS[leave.type])}</p>
              {leave.note && (
                <p className="whitespace-pre-wrap text-[13px] leading-5 text-[var(--secondary-label)]">
                  {leave.note}
                </p>
              )}
            </Card>
          )}

          {/* Salary impact for this day */}
          {(calc.isWorkingDay || calc.lines.length > 0) && (
            <Card className="space-y-2.5 px-4 py-3">
              <p className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--secondary-label)]">
                {t('calendar.impact')}
              </p>
              {calc.lines.length > 0 ? (
                <ul className="space-y-2.5">
                  {calc.lines.map((line) => (
                    <li key={line.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium leading-5 text-label">{line.label}</p>
                        <p className="mt-0.5 text-[12px] leading-4 text-[var(--secondary-label)]">
                          {line.reason}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 text-[14px] font-semibold tnum',
                          line.kind === 'deduction' ? 'text-red' : 'text-green',
                        )}
                      >
                        {line.kind === 'deduction' ? '−' : '+'}
                        {money(line.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-[var(--secondary-label)]">
                  {isFuture ? t('calendar.future') : t('calendar.noImpact')}
                </p>
              )}

              {(calc.deduction > 0 || calc.addition > 0) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--separator)] pt-2.5 text-[12.5px] text-[var(--secondary-label)]">
                  {calc.deduction > 0 && (
                    <span>
                      {t('calendar.deduction')}:{' '}
                      <span className="font-semibold text-red tnum">−{money(calc.deduction)}</span>
                    </span>
                  )}
                  {calc.addition > 0 && (
                    <span>
                      {t('calendar.addition')}:{' '}
                      <span className="font-semibold text-green tnum">+{money(calc.addition)}</span>
                    </span>
                  )}
                  <span className="ms-auto">
                    {t('calendar.net')}:{' '}
                    <span
                      className={cn(
                        'font-semibold tnum',
                        calc.netImpact < 0 ? 'text-red' : calc.netImpact > 0 ? 'text-green' : 'text-label',
                      )}
                    >
                      {calc.netImpact > 0 ? '+' : calc.netImpact < 0 ? '−' : ''}
                      {money(Math.abs(calc.netImpact))}
                    </span>
                  </span>
                </div>
              )}
            </Card>
          )}

          {/* Actions */}
          {confirmDelete ? (
            <div className="space-y-2 rounded-2xl border border-[var(--red-soft)] bg-[var(--red-soft)] p-3">
              <p className="text-center text-[14px] font-semibold text-label">
                {t('calendar.deleteConfirm')}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setConfirmDelete(false)}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="danger"
                  className="flex-1"
                  icon={<Trash2 className="h-4 w-4" aria-hidden />}
                  onClick={() => {
                    setConfirmDelete(false);
                    onDelete();
                  }}
                >
                  {t('common.delete')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2 pt-0.5">
              {record ? (
                <>
                  <Button
                    fullWidth
                    size="lg"
                    icon={<Pencil className="h-4 w-4" aria-hidden />}
                    onClick={onEdit}
                  >
                    {t('calendar.editDay')}
                  </Button>
                  <Button
                    fullWidth
                    size="lg"
                    variant="danger"
                    icon={<Trash2 className="h-4 w-4" aria-hidden />}
                    onClick={() => setConfirmDelete(true)}
                  >
                    {t('calendar.deleteDay')}
                  </Button>
                </>
              ) : !isFuture ? (
                <Button
                  fullWidth
                  size="lg"
                  icon={<Plus className="h-4 w-4" aria-hidden />}
                  onClick={onAdd}
                >
                  {t('calendar.createDay')}
                </Button>
              ) : null}

              {leave ? (
                <Button fullWidth size="lg" variant="ghost" onClick={onRemoveLeave}>
                  {t('calendar.deleteLeave')}
                </Button>
              ) : (
                <Button
                  fullWidth
                  size="lg"
                  variant={record || !isFuture ? 'ghost' : 'primary'}
                  icon={<CalendarOff className="h-4 w-4" aria-hidden />}
                  onClick={onMarkLeave}
                >
                  {t('calendar.markLeave')}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
