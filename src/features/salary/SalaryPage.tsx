import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Coffee,
  FileSpreadsheet,
  FileText,
  House,
  Loader2,
  Lock,
  Minus,
  Plus,
  Thermometer,
  Trash2,
  Unlock,
  WalletCards,
} from 'lucide-react';
import { PageHeader, IconButton } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { Sheet } from '../../components/ui/Sheet';
import { ListGroup, ListRow, ListSectionLabel } from '../../components/ui/ListGroup';
import { useLiveSalary } from './useLiveSalary';
import { AdjustmentSheet } from './AdjustmentSheet';
import { CATEGORY_KEYS, downloadSalaryCsv, downloadSalaryPdf } from './export';
import { useLeavesForYear, useSnapshot, useSnapshots } from '../../data/hooks';
import { removeAdjustment } from '../../data/repositories/adjustmentRepo';
import { removeSnapshot, saveSnapshot } from '../../data/repositories/snapshotRepo';
import { addMonthsToKey, toMonthKey, yearOf } from '../../domain/dates';
import type { MoneyLine, SalaryResult } from '../../domain/salary/types';
import type { Adjustment, LeaveType, SharedConfig } from '../../domain/types';
import {
  formatDateKey,
  formatIsoDate,
  formatMinutes,
  formatMoney,
  formatMonthKey,
} from '../../lib/format';
import { t, type TranslationKey } from '../../lib/i18n';
import { cn, errorMessage } from '../../lib/utils';
import { useUIStore } from '../../store/ui';

const LEAVE_LABEL_KEYS: Record<LeaveType, TranslationKey> = {
  annual: 'calendar.leave.annual',
  sick: 'calendar.leave.sick',
  paid: 'calendar.leave.paid',
  unpaid: 'calendar.leave.unpaid',
};

const LEAVE_ROWS: Array<{
  type: LeaveType;
  balance: 'annual' | 'sick' | 'none';
  icon: ReactNode;
  tone: 'purple' | 'orange' | 'green' | 'gray';
}> = [
  { type: 'annual', balance: 'annual', icon: <CalendarDays aria-hidden />, tone: 'purple' },
  { type: 'sick', balance: 'sick', icon: <Thermometer aria-hidden />, tone: 'orange' },
  { type: 'paid', balance: 'none', icon: <Coffee aria-hidden />, tone: 'green' },
  { type: 'unpaid', balance: 'none', icon: <WalletCards aria-hidden />, tone: 'gray' },
];

function MoneyLineRow({
  line,
  money,
  dateFormat,
}: {
  line: MoneyLine;
  money: (value: number) => string;
  dateFormat: string;
}) {
  const category = t(CATEGORY_KEYS[line.category]);
  const meta = line.date ? `${formatDateKey(line.date, dateFormat)} · ${category}` : category;
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="text-[14px] font-medium leading-5 text-label">{line.label}</p>
        <p className="mt-0.5 text-[12px] leading-4 text-[var(--secondary-label)]">{line.reason}</p>
        <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.03em] text-[var(--tertiary-label)]">
          {meta}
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
  );
}

export function SalaryPage() {
  const navigate = useNavigate();
  const pushToast = useUIStore((state) => state.pushToast);

  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Adjustment | null>(null);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [busy, setBusy] = useState<'save' | 'unlock' | 'delete' | 'pdf' | null>(null);

  // Every hook runs unconditionally, before any loading / empty-state return.
  const live = useLiveSalary(month);
  const snapshot = useSnapshot(month);
  const snapshots = useSnapshots();
  const year = yearOf(`${month}-01`);
  const leavesThisYear = useLeavesForYear(year);
  const liveSettings = live.settings;
  const liveResult = live.result;

  function changeMonth(delta: number): void {
    setMonth(addMonthsToKey(month, delta));
    setAdjustOpen(false);
    setPendingDelete(null);
    setUnlockOpen(false);
  }

  function selectMonth(nextMonth: string): void {
    setMonth(nextMonth);
    setAdjustOpen(false);
    setPendingDelete(null);
    setUnlockOpen(false);
  }

  async function handleSaveSnapshot(settings: SharedConfig, result: SalaryResult): Promise<void> {
    if (busy !== null) return;
    setBusy('save');
    try {
      await saveSnapshot({
        month,
        createdAt: new Date().toISOString(),
        result,
        settings,
        configs: live.configs ?? [],
      });
      pushToast(t('salary.snapshotSaved'), 'success');
    } catch (caught) {
      pushToast(errorMessage(caught), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleUnlock(): Promise<void> {
    if (busy !== null) return;
    setBusy('unlock');
    try {
      await removeSnapshot(month);
      setUnlockOpen(false);
      pushToast(t('salary.snapshotUnlocked'), 'success');
    } catch (caught) {
      pushToast(errorMessage(caught), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteAdjustment(): Promise<void> {
    if (busy !== null || !pendingDelete?.id) return;
    setBusy('delete');
    try {
      await removeAdjustment(pendingDelete.id);
      setPendingDelete(null);
      pushToast(t('salary.adjustmentDeleted'), 'success');
    } catch (caught) {
      pushToast(errorMessage(caught), 'error');
    } finally {
      setBusy(null);
    }
  }

  function handleCsvExport(result: SalaryResult): void {
    try {
      downloadSalaryCsv(result);
      pushToast(t('salary.exported'), 'success');
    } catch {
      pushToast(t('salary.exportFailed'), 'error');
    }
  }

  async function handlePdfExport(
    result: SalaryResult,
    locale: string,
    dateFormat: string,
  ): Promise<void> {
    if (busy !== null) return;
    setBusy('pdf');
    try {
      await downloadSalaryPdf({ result, locale, dateFormat });
      pushToast(t('salary.exported'), 'success');
    } catch {
      pushToast(t('salary.exportFailed'), 'error');
    } finally {
      setBusy(null);
    }
  }

  const header = <PageHeader title={t('salary.title')} />;

  if (!liveSettings || !liveResult || snapshot === undefined) {
    return (
      <>
        {header}
        <div className="flex flex-col items-center gap-3 py-24 text-[var(--secondary-label)]">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
          <p className="text-[14px]">{t('common.loading')}</p>
        </div>
      </>
    );
  }

  const locked = snapshot !== null;
  const result: SalaryResult = snapshot ? snapshot.result : liveResult;
  const shared: SharedConfig = snapshot ? snapshot.settings : liveSettings;
  const currency = result.currency;
  const locale = shared.locale;
  const dateFormat = shared.dateFormat;
  const money = (value: number) => formatMoney(value, currency, locale);
  const yearLeaves = leavesThisYear ?? [];
  const usedInYear = (type: LeaveType) => yearLeaves.filter((leave) => leave.type === type).length;

  const monthNav = (
    <Card padded={false} className="flex items-center justify-between px-1.5 py-1">
      <IconButton label={t('calendar.prevMonth')} onClick={() => changeMonth(-1)}>
        <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden />
      </IconButton>
      <p className="text-[16px] font-semibold tracking-[-0.01em]">{formatMonthKey(month)}</p>
      <IconButton label={t('calendar.nextMonth')} onClick={() => changeMonth(1)}>
        <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden />
      </IconButton>
    </Card>
  );

  /* ------------------------- empty: no base salary ----------------------- */
  if (result.baseSalary <= 0) {
    return (
      <>
        {header}
        <div className="space-y-4 px-4">
          {monthNav}
          <Card padded={false}>
            <EmptyState
              icon={<WalletCards />}
              title={t('salary.emptyTitle')}
              body={t('salary.emptyBody')}
              action={
                <Button variant="primary" onClick={() => navigate('/admin/shared')}>
                  {t('salary.openSettings')}
                </Button>
              }
            />
          </Card>
        </div>
      </>
    );
  }

  const modeSplits = [result.modeSplit.remote, result.modeSplit.onsite];
  const countItems: Array<{ label: string; value: string }> = [
    { label: t('calendar.status.present'), value: String(result.presentDays) },
    { label: t('calendar.status.late'), value: String(result.lateDays) },
    { label: t('calendar.status.half-day'), value: String(result.halfDays) },
    { label: t('calendar.status.absent'), value: String(result.absentDays) },
    { label: t('calendar.status.leave'), value: String(result.leaveDays) },
    { label: t('calendar.overtime'), value: formatMinutes(result.overtimeMinutes) },
  ];
  const adjustments = live.adjustments ?? [];
  const snapshotList = snapshots ?? [];

  return (
    <>
      {header}

      <div className="space-y-4 px-4">
        {monthNav}

        {/* Net salary summary */}
        <section className="space-y-2">
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[var(--secondary-label)]">
                {t('salary.netSalary')}
              </span>
              <Chip
                tone={locked ? 'purple' : 'accent'}
                icon={
                  locked ? (
                    <Lock className="h-3 w-3" aria-hidden />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
                  )
                }
              >
                {locked ? t('salary.locked') : t('salary.live')}
              </Chip>
            </div>

            <p
              className={cn(
                'text-[36px] font-bold leading-none tracking-[-0.03em] tnum',
                result.net < 0 && 'text-red',
              )}
            >
              {money(result.net)}
            </p>

            <dl className="divide-y divide-[var(--separator)] border-t border-[var(--separator)]">
              <div className="flex items-center justify-between py-3">
                <dt className="text-[14px] text-[var(--secondary-label)]">{t('salary.baseSalary')}</dt>
                <dd className="text-[15px] font-semibold tnum">{money(result.baseSalary)}</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-[14px] text-[var(--secondary-label)]">{t('salary.deductions')}</dt>
                <dd
                  className={cn(
                    'text-[15px] font-semibold tnum',
                    result.totalDeductions > 0 ? 'text-red' : 'text-[var(--secondary-label)]',
                  )}
                >
                  {result.totalDeductions > 0
                    ? `−${money(result.totalDeductions)}`
                    : money(0)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-[14px] text-[var(--secondary-label)]">{t('salary.additions')}</dt>
                <dd
                  className={cn(
                    'text-[15px] font-semibold tnum',
                    result.totalAdditions > 0 ? 'text-green' : 'text-[var(--secondary-label)]',
                  )}
                >
                  {result.totalAdditions > 0 ? `+${money(result.totalAdditions)}` : money(0)}
                </dd>
              </div>
            </dl>
          </Card>
          <p className="px-1 text-[12px] leading-4 text-[var(--secondary-label)]">
            {snapshot
              ? `${t('salary.snapshotLocked')} ${t('salary.snapshotDate', {
                  date: formatIsoDate(snapshot.createdAt, dateFormat),
                })}`
              : t('salary.calcNote')}
          </p>
        </section>

        {/* Rate and day counts */}
        <Card className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-[var(--secondary-label)]">
                {t('salary.dailyRate')}
              </p>
              <p className="mt-0.5 text-[22px] font-semibold leading-tight tnum">
                {money(result.dailyRate)}
              </p>
            </div>
            <p className="shrink-0 text-end text-[11.5px] leading-4 text-[var(--tertiary-label)]">
              {t('salary.divisorNote', {
                working: result.workingDaysInMonth,
                divisor: result.divisorDays,
              })}
              <br />
              {t('calendar.totalHours')}: {formatMinutes(result.totalWorkedMinutes)}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 border-t border-[var(--separator)] pt-3">
            {countItems.map((item) => (
              <div key={item.label} className="rounded-xl bg-[var(--fill-2)] px-2 py-2 text-center">
                <p className="text-[16px] font-semibold leading-tight tnum">{item.value}</p>
                <p className="mt-0.5 text-[10.5px] font-medium leading-tight text-[var(--secondary-label)]">
                  {item.label}
                </p>
              </div>
            ))}
          </div>
        </Card>

        {/* Remote vs onsite */}
        <Card padded={false} className="overflow-hidden">
          <p className="px-4 pt-3.5 text-[13px] font-semibold text-[var(--secondary-label)]">
            {t('salary.modeSplit')}
          </p>
          <div className="mt-1 grid grid-cols-2">
            {modeSplits.map((split, index) => (
              <div
                key={split.mode}
                className={cn(
                  'space-y-2.5 p-4',
                  index === 0 && 'border-e border-[var(--separator)]',
                )}
              >
                <div
                  className={cn(
                    'flex items-center gap-1.5 text-[14px] font-semibold',
                    split.mode === 'onsite' ? 'text-green' : 'text-accent',
                  )}
                >
                  {split.mode === 'onsite' ? (
                    <Building2 className="h-4 w-4" aria-hidden />
                  ) : (
                    <House className="h-4 w-4" aria-hidden />
                  )}
                  {split.mode === 'onsite' ? t('salary.onsite') : t('salary.remote')}
                </div>
                <dl className="space-y-1.5 text-[12.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--secondary-label)]">{t('salary.days')}</dt>
                    <dd className="font-semibold tnum">{split.attendedDays}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--secondary-label)]">{t('salary.hours')}</dt>
                    <dd className="font-semibold tnum">{formatMinutes(split.workedMinutes)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--secondary-label)]">{t('salary.earned')}</dt>
                    <dd className="font-semibold tnum">{money(split.earned)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--secondary-label)]">{t('salary.deducted')}</dt>
                    <dd
                      className={cn('font-semibold tnum', split.deducted > 0 && 'text-red')}
                    >
                      {split.deducted > 0 ? `−${money(split.deducted)}` : money(0)}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </Card>

        {/* Itemized breakdown */}
        <section className="space-y-2">
          <ListSectionLabel>{t('salary.breakdown')}</ListSectionLabel>
          <div className="space-y-3">
            <Card padded={false} className="overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[13px] font-semibold text-[var(--secondary-label)]">
                  {t('salary.deductions')}
                </span>
                <span
                  className={cn(
                    'text-[12px] font-semibold tnum',
                    result.deductions.length > 0 ? 'text-red' : 'text-[var(--tertiary-label)]',
                  )}
                >
                  {result.deductions.length}
                </span>
              </div>
              {result.deductions.length === 0 ? (
                <p className="border-t border-[var(--separator)] px-4 py-3 text-[13px] text-[var(--tertiary-label)]">
                  {t('salary.noDeductions')}
                </p>
              ) : (
                <ul className="divide-y divide-[var(--separator)] border-t border-[var(--separator)]">
                  {result.deductions.map((line) => (
                    <MoneyLineRow
                      key={line.id}
                      line={line}
                      money={money}
                      dateFormat={dateFormat}
                    />
                  ))}
                </ul>
              )}
            </Card>

            <Card padded={false} className="overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[13px] font-semibold text-[var(--secondary-label)]">
                  {t('salary.additions')}
                </span>
                <span
                  className={cn(
                    'text-[12px] font-semibold tnum',
                    result.additions.length > 0 ? 'text-green' : 'text-[var(--tertiary-label)]',
                  )}
                >
                  {result.additions.length}
                </span>
              </div>
              {result.additions.length === 0 ? (
                <p className="border-t border-[var(--separator)] px-4 py-3 text-[13px] text-[var(--tertiary-label)]">
                  {t('salary.noAdditions')}
                </p>
              ) : (
                <ul className="divide-y divide-[var(--separator)] border-t border-[var(--separator)]">
                  {result.additions.map((line) => (
                    <MoneyLineRow
                      key={line.id}
                      line={line}
                      money={money}
                      dateFormat={dateFormat}
                    />
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </section>

        {/* Leave summary */}
        <section className="space-y-2">
          <ListSectionLabel>{t('salary.leavesTaken')}</ListSectionLabel>
          <ListGroup>
            {LEAVE_ROWS.map((row) => {
              const monthDays = result.leaveSummary[row.type].days;
              const subtitle =
                row.balance === 'annual'
                  ? t('admin.leaves.balance', {
                      used: usedInYear('annual'),
                      total: shared.annualLeaveBalance,
                      year,
                    })
                  : row.balance === 'sick'
                    ? t('admin.leaves.balance', {
                        used: usedInYear('sick'),
                        total: shared.sickLeaveBalance,
                        year,
                      })
                    : t('admin.leaves.noBalance');
              return (
                <ListRow
                  key={row.type}
                  icon={row.icon}
                  iconTone={row.tone}
                  title={t(LEAVE_LABEL_KEYS[row.type])}
                  subtitle={subtitle}
                  value={t('salary.daysCount', { count: monthDays })}
                />
              );
            })}
          </ListGroup>
        </section>

        {/* Manual adjustments */}
        <section className="space-y-2">
          <ListSectionLabel>{t('salary.adjustments')}</ListSectionLabel>
          {adjustments.length === 0 ? (
            <Card>
              <p className="py-1 text-center text-[13px] text-[var(--tertiary-label)]">
                {t('salary.noItems')}
              </p>
            </Card>
          ) : (
            <ListGroup>
              {adjustments.map((adjustment, index) => (
                <ListRow
                  key={adjustment.id ?? `adj-${index}`}
                  icon={adjustment.kind === 'bonus' ? <Plus /> : <Minus />}
                  iconTone={adjustment.kind === 'bonus' ? 'green' : 'red'}
                  title={adjustment.reason}
                  subtitle={`${
                    adjustment.kind === 'bonus' ? t('salary.bonus') : t('salary.deduction')
                  } · ${formatIsoDate(adjustment.createdAt, dateFormat)}`}
                  value={
                    <span
                      className={cn(
                        'font-semibold',
                        adjustment.kind === 'bonus' ? 'text-green' : 'text-red',
                      )}
                    >
                      {adjustment.kind === 'bonus' ? '+' : '−'}
                      {money(adjustment.amount)}
                    </span>
                  }
                  accessory={
                    <button
                      type="button"
                      aria-label={t('salary.deleteAdjustment')}
                      disabled={locked}
                      onClick={() => setPendingDelete(adjustment)}
                      className="pressable -me-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--tertiary-label)] disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  }
                />
              ))}
            </ListGroup>
          )}
          <Button
            fullWidth
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={locked}
            onClick={() => setAdjustOpen(true)}
          >
            {t('salary.addAdjustment')}
          </Button>
        </section>

        {/* Snapshot lock */}
        <Card className="space-y-3">
          {locked && snapshot ? (
            <>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--purple-soft)] text-purple">
                  <Lock className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-label">{t('salary.snapshotLocked')}</p>
                  <p className="mt-0.5 text-[12.5px] leading-5 text-[var(--secondary-label)]">
                    {t('salary.snapshotDate', {
                      date: formatIsoDate(snapshot.createdAt, dateFormat),
                    })}{' '}
                    · {t('salary.snapshotNote')}
                  </p>
                </div>
              </div>
              <Button
                fullWidth
                variant="danger"
                icon={<Unlock className="h-4 w-4" aria-hidden />}
                onClick={() => setUnlockOpen(true)}
              >
                {t('salary.unlockMonth')}
              </Button>
            </>
          ) : (
            <>
              <p className="text-[12.5px] leading-5 text-[var(--secondary-label)]">
                {t('salary.calcNote')}
              </p>
              <Button
                fullWidth
                size="lg"
                variant="primary"
                icon={<Lock className="h-4 w-4" aria-hidden />}
                loading={busy === 'save'}
                disabled={busy !== null}
                onClick={() => {
                  void handleSaveSnapshot(shared, liveResult);
                }}
              >
                {t('salary.saveSnapshot')}
              </Button>
            </>
          )}
        </Card>

        {/* Export */}
        <div className="flex gap-2">
          <Button
            className="flex-1"
            size="lg"
            icon={<FileText className="h-4 w-4" aria-hidden />}
            loading={busy === 'pdf'}
            disabled={busy !== null && busy !== 'pdf'}
            onClick={() => {
              void handlePdfExport(result, locale, dateFormat);
            }}
          >
            {t('salary.exportPdf')}
          </Button>
          <Button
            className="flex-1"
            size="lg"
            icon={<FileSpreadsheet className="h-4 w-4" aria-hidden />}
            disabled={busy !== null}
            onClick={() => handleCsvExport(result)}
          >
            {t('salary.exportCsv')}
          </Button>
        </div>

        {/* History */}
        <section className="space-y-2">
          <ListSectionLabel>{t('salary.history')}</ListSectionLabel>
          {snapshots === undefined ? (
            <Card>
              <p className="py-1 text-center text-[13px] text-[var(--tertiary-label)]">
                {t('common.loading')}
              </p>
            </Card>
          ) : snapshotList.length === 0 ? (
            <Card>
              <p className="py-1 text-center text-[13px] text-[var(--tertiary-label)]">
                {t('salary.historyEmpty')}
              </p>
            </Card>
          ) : (
            <ListGroup>
              {snapshotList.map((item) => (
                <ListRow
                  key={item.month}
                  icon={<Lock />}
                  iconTone="purple"
                  title={formatMonthKey(item.month)}
                  subtitle={t('salary.snapshotDate', {
                    date: formatIsoDate(item.createdAt, dateFormat),
                  })}
                  value={
                    <span className={cn('font-semibold', item.month === month && 'text-accent')}>
                      {formatMoney(item.result.net, item.result.currency, item.settings.locale)}
                    </span>
                  }
                  chevron
                  onClick={() => selectMonth(item.month)}
                />
              ))}
            </ListGroup>
          )}
        </section>
      </div>

      {/* Add adjustment */}
      <AdjustmentSheet
        open={adjustOpen}
        month={month}
        currency={currency}
        onClose={() => setAdjustOpen(false)}
        onSaved={() => setAdjustOpen(false)}
      />

      {/* Delete adjustment confirmation */}
      <Sheet
        open={Boolean(pendingDelete)}
        onClose={() => {
          if (busy !== 'delete') setPendingDelete(null);
        }}
        title={t('salary.confirmDeleteAdjustment')}
        description={
          pendingDelete
            ? `${pendingDelete.reason} · ${
                pendingDelete.kind === 'bonus' ? '+' : '−'
              }${money(pendingDelete.amount)}`
            : undefined
        }
      >
        {pendingDelete && (
          <div className="space-y-2.5 pb-2">
            <Button
              variant="danger"
              size="lg"
              fullWidth
              loading={busy === 'delete'}
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                void handleDeleteAdjustment();
              }}
            >
              {t('common.delete')}
            </Button>
            <Button
              variant="ghost"
              size="lg"
              fullWidth
              disabled={busy === 'delete'}
              onClick={() => setPendingDelete(null)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        )}
      </Sheet>

      {/* Unlock confirmation */}
      <Sheet
        open={unlockOpen}
        onClose={() => {
          if (busy !== 'unlock') setUnlockOpen(false);
        }}
        title={t('salary.unlockConfirm')}
        description={t('salary.unlockConfirmBody')}
      >
        <div className="space-y-2.5 pb-2">
          <Button
            variant="danger"
            size="lg"
            fullWidth
            loading={busy === 'unlock'}
            icon={<Unlock className="h-4 w-4" aria-hidden />}
            onClick={() => {
              void handleUnlock();
            }}
          >
            {t('salary.unlockMonth')}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            fullWidth
            disabled={busy === 'unlock'}
            onClick={() => setUnlockOpen(false)}
          >
            {t('common.cancel')}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
