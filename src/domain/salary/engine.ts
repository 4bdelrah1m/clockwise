import { isValid, parseISO } from 'date-fns';
import { computeAttendanceMetrics } from '../attendance';
import { resolveConfigForDate } from '../config';
import { isWeekendDate, monthDateKeys } from '../dates';
import type {
  Adjustment,
  DayClassification,
  DayMeta,
  DayRecord,
  Holiday,
  LeaveRecord,
  LeaveType,
  ModeConfigValues,
  ModeConfigVersion,
  PenaltyRule,
  RoundingRule,
  SharedConfig,
  WorkMode,
} from '../types';
import {
  emptyModeSplit,
  type DayCalcResult,
  type LeaveSummaryEntry,
  type ModeSplit,
  type MoneyCategory,
  type MoneyLine,
  type SalaryResult,
} from './types';

/* ---------------------------------------------------------------------------
   Public input
--------------------------------------------------------------------------- */

export interface SalaryInput {
  /** YYYY-MM */
  month: string;
  settings: SharedConfig;
  /** Every config version, for both modes. Resolved per day so mid-month changes apply. */
  configs: ModeConfigVersion[];
  /** Day records; records outside `month` are ignored. */
  days: DayRecord[];
  holidays: Holiday[];
  leaves: LeaveRecord[];
  adjustments: Adjustment[];
  /** Per-day override/note rows; only rows inside `month` are used. */
  dayMeta?: DayMeta[];
  /**
   * YYYY-MM-DD "today". Days on or after this date without a closed record are
   * treated as future (not absent). Omit for a fully completed month.
   */
  today?: string;
  /** Job assumed for absent working days without a record (default 'remote'). */
  defaultJobId?: string;
  /** Legacy fallback when `defaultJobId` is omitted. */
  defaultMode?: WorkMode;
}

/* ---------------------------------------------------------------------------
   Pure helpers
--------------------------------------------------------------------------- */

export function isPaidLeaveType(type: LeaveType): boolean {
  return type !== 'unpaid';
}

/** Round a monetary value to 2 decimals according to the configured rule. */
export function roundMoney(value: number, rule: RoundingRule): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 100;
  const scaled = Number((Math.abs(value) * factor).toPrecision(12));
  let rounded: number;
  switch (rule) {
    case 'up':
      rounded = Math.ceil(scaled) / factor;
      break;
    case 'down':
      rounded = Math.floor(scaled) / factor;
      break;
    case 'nearest':
    case 'none':
    default:
      rounded = Math.round(scaled) / factor;
      break;
  }
  const signed = (value < 0 ? -1 : 1) * rounded;
  // Avoid negative zero leaking into results or snapshots.
  return Object.is(signed, -0) ? 0 : signed;
}

/** 90 -> "1h 30m", 45 -> "45m", 120 -> "2h". */
function durationLabel(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Compact, locale-independent number for reason strings: 1.5, 0.25, 8. */
function trimNumber(value: number): string {
  return String(Number(value.toFixed(4)));
}

function plainMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toFixed(2)}`;
}

interface PenaltyEvaluation {
  /** Unrounded penalty amount. */
  raw: number;
  explanation: string;
  meta: Record<string, number>;
}

function evaluatePenalty(
  rule: PenaltyRule,
  dailyRate: number,
  minutes: number,
): PenaltyEvaluation | null {
  switch (rule.type) {
    case 'perMinute':
      return {
        raw: rule.amount * minutes,
        explanation: `${trimNumber(rule.amount)} per minute × ${minutes} min`,
        meta: { rate: rule.amount },
      };
    case 'perHour':
      return {
        raw: rule.amount * (minutes / 60),
        explanation: `${trimNumber(rule.amount)} per hour × ${trimNumber(minutes / 60)} h`,
        meta: { rate: rule.amount },
      };
    case 'fixed':
      return {
        raw: rule.amount,
        explanation: `fixed penalty of ${trimNumber(rule.amount)}`,
        meta: { rate: rule.amount },
      };
    case 'percentDailyRate':
      return {
        raw: dailyRate * (rule.percent / 100),
        explanation: `${trimNumber(rule.percent)}% of the daily rate`,
        meta: { percent: rule.percent },
      };
    case 'none':
    default:
      return null;
  }
}

/* ---------------------------------------------------------------------------
   Single day calculation
--------------------------------------------------------------------------- */

export interface DayContext {
  date: string;
  settings: SharedConfig;
  configs: ModeConfigVersion[];
  dailyRate: number;
  record?: DayRecord;
  leave?: LeaveRecord;
  holiday?: Holiday;
  meta?: DayMeta;
  today?: string;
  defaultJobId: string;
}

function finalizeDay(
  day: Omit<DayCalcResult, 'addition' | 'deduction' | 'netImpact'>,
  rounding: RoundingRule,
): DayCalcResult {
  let addition = 0;
  let deduction = 0;
  for (const line of day.lines) {
    if (line.kind === 'addition') addition += line.amount;
    else deduction += line.amount;
  }
  addition = roundMoney(addition, rounding);
  deduction = roundMoney(deduction, rounding);
  return {
    ...day,
    addition,
    deduction,
    netImpact: roundMoney(addition - deduction, rounding),
  };
}

/**
 * Evaluate one calendar day. The same function powers the Calendar day sheet,
 * the month summary and the Salary breakdown, so a day's numbers always agree.
 */
export function calculateDay(ctx: DayContext): DayCalcResult {
  const { date, settings, configs, dailyRate, record, leave, holiday, meta, today, defaultJobId } =
    ctx;
  const rounding = settings.rounding;
  const round = (value: number) => roundMoney(value, rounding);
  const weekend = isWeekendDate(date, settings.weekendDays);
  const override = meta?.override;
  const isWorkingDay =
    override === 'work' || override === 'deducted'
      ? true
      : override === 'off'
        ? false
        : !weekend && !holiday;
  const lines: MoneyLine[] = [];

  const addLine = (
    rawAmount: number,
    line: {
      id: string;
      category: MoneyCategory;
      kind: 'deduction' | 'addition';
      label: string;
      reason: string;
      meta?: Record<string, string | number>;
    },
  ): void => {
    const amount = round(rawAmount);
    if (!(amount > 0)) return;
    lines.push({
      ...line,
      amount,
      date,
      ...(line.meta ? { meta: line.meta } : {}),
    });
  };

  let classification: DayClassification;
  let mode: WorkMode | undefined;
  let workedMinutes = 0;
  let requiredMinutes = 0;
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  let overtimeMinutes = 0;
  let baseEarned = 0;

  /* ----------------------- explicit per-day overrides --------------------- */
  if (override === 'off') {
    // A day off: not a working day, no absence, no deduction, attendance ignored.
    return finalizeDay(
      {
        date,
        classification: 'off',
        ...(record ? { mode: record.mode } : {}),
        isWorkingDay: false,
        workedMinutes: 0,
        requiredMinutes: 0,
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
        overtimeMinutes: 0,
        baseEarned: 0,
        lines,
      },
      rounding,
    );
  }

  if (override === 'deducted') {
    // A marked deducted day: always deducted by one daily rate, nothing else.
    const deductJob = record?.jobId ?? record?.mode ?? defaultJobId;
    const deductCfg = resolveConfigForDate(configs, deductJob, date);
    if (dailyRate > 0) {
      addLine(dailyRate, {
        id: `${date}:deducted`,
        category: 'deducted',
        kind: 'deduction',
        label: 'Deducted day',
        reason: `Day marked as deducted on ${date} — 1 × daily rate (${plainMoney(
          dailyRate,
          settings.currency,
        )})`,
        meta: { multiplier: 1, dailyRate },
      });
    }
    return finalizeDay(
      {
        date,
        classification: 'deducted',
        ...(deductCfg ? { mode: deductCfg.mode } : {}),
        isWorkingDay: true,
        workedMinutes: 0,
        requiredMinutes: deductCfg ? Math.round(deductCfg.values.requiredHours * 60) : 0,
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
        overtimeMinutes: 0,
        baseEarned: 0,
        lines,
      },
      rounding,
    );
  }

  /* ----------------------------- leave day ------------------------------- */
  if (leave) {
    if (isWorkingDay && !isPaidLeaveType(leave.type)) {
      addLine(dailyRate, {
        id: `${date}:unpaidLeave`,
        category: 'unpaidLeave',
        kind: 'deduction',
        label: 'Unpaid leave',
        reason: `Unpaid leave on ${date} — 1 × daily rate (${plainMoney(dailyRate, settings.currency)})`,
        meta: { leaveType: leave.type, multiplier: 1 },
      });
    }
    return finalizeDay(
      {
        date,
        classification: 'leave',
        isWorkingDay,
        workedMinutes: 0,
        requiredMinutes: 0,
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
        overtimeMinutes: 0,
        baseEarned: 0,
        lines,
      },
      rounding,
    );
  }

  /* --------------------------- record or not ----------------------------- */
  let cfg: ModeConfigVersion | undefined;

  if (record) {
    mode = record.mode;
    cfg = resolveConfigForDate(configs, record.jobId ?? record.mode, date);
    const inDate = record.checkIn ? parseISO(record.checkIn) : null;
    const outDate = record.checkOut ? parseISO(record.checkOut) : null;
    const hasInterval = Boolean(inDate && outDate && isValid(inDate) && isValid(outDate));

    if (record.checkIn && !record.checkOut) {
      // Still on the clock: do not judge the day yet (no absence, no penalties).
      return finalizeDay(
        {
          date,
          classification: 'open',
          mode,
          isWorkingDay,
          workedMinutes: Math.max(0, record.workedMinutes),
          requiredMinutes: isWorkingDay && cfg ? Math.round(cfg.values.requiredHours * 60) : 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          baseEarned: isWorkingDay ? dailyRate : 0,
          lines,
        },
        rounding,
      );
    }

    if (hasInterval && inDate && outDate && cfg) {
      const metrics = computeAttendanceMetrics({
        date,
        checkIn: inDate,
        checkOut: outDate,
        config: cfg.values,
      });
      workedMinutes = metrics.workedMinutes;
      requiredMinutes = isWorkingDay ? metrics.requiredMinutes : 0;
      lateMinutes = metrics.lateMinutes;
      earlyLeaveMinutes = metrics.earlyLeaveMinutes;
      overtimeMinutes = metrics.overtimeMinutes;
      if (isWorkingDay) {
        classification = metrics.classification === 'open' ? 'present' : metrics.classification;
      } else if (workedMinutes <= 0) {
        // A zero-length record on a weekend/holiday did not happen.
        classification = weekend ? 'weekend' : 'holiday';
        workedMinutes = 0;
        lateMinutes = 0;
        earlyLeaveMinutes = 0;
        overtimeMinutes = 0;
      } else {
        // Extra work on a weekend or holiday is never "absent" or "late".
        const halfThreshold = Math.round(cfg.values.halfDayThresholdHours * 60);
        classification = workedMinutes < halfThreshold ? 'half-day' : 'present';
        lateMinutes = 0;
        earlyLeaveMinutes = 0;
      }
    } else {
      // Manual record without usable times (or missing config): trust stored fields.
      workedMinutes = Math.max(0, record.workedMinutes);
      requiredMinutes = isWorkingDay && cfg ? Math.round(cfg.values.requiredHours * 60) : 0;
      classification = record.status === 'leave' ? 'absent' : record.status;
      if (!isWorkingDay) {
        // Never deduct an absence on a weekend/holiday.
        if (workedMinutes <= 0) {
          classification = weekend ? 'weekend' : 'holiday';
        } else if (classification === 'absent') {
          classification = 'present';
        }
      }
    }
  } else {
    cfg = resolveConfigForDate(configs, defaultJobId, date);
    if (!isWorkingDay) classification = weekend ? 'weekend' : 'holiday';
    else if (today !== undefined && date >= today) classification = 'future';
    else classification = 'absent';
    if (classification === 'absent' && cfg) {
      requiredMinutes = Math.round(cfg.values.requiredHours * 60);
    }
  }

  const values: ModeConfigValues | undefined = cfg?.values;
  const attended =
    classification === 'present' || classification === 'late' || classification === 'half-day';

  /* ---------------------------- absence line ----------------------------- */
  if (classification === 'absent' && isWorkingDay) {
    const multiplier = values?.absenceMultiplier ?? 1;
    if (multiplier > 0) {
      const fromRecordWithWork = Boolean(record) && workedMinutes > 0;
      const reason =
        fromRecordWithWork && values
          ? `Worked ${durationLabel(workedMinutes)} — below the ${trimNumber(
              values.minHoursToCountPresent,
            )}h minimum; treated as absent (${trimNumber(multiplier)} × daily rate ${plainMoney(
              dailyRate,
              settings.currency,
            )})`
          : `No attendance recorded on ${date} — ${trimNumber(multiplier)} × daily rate (${plainMoney(
              dailyRate,
              settings.currency,
            )})`;
      addLine(dailyRate * multiplier, {
        id: `${date}:absence`,
        category: 'absence',
        kind: 'deduction',
        label: 'Absence',
        reason,
        meta: { multiplier, dailyRate },
      });
    }
  }

  /* --------------------------- attended lines ---------------------------- */
  if (attended) {
    const requiredForWork = values ? Math.round(values.requiredHours * 60) : 0;
    const halfRatio = values?.halfDayDeductionRatio ?? 0.5;

    // Portion of the base salary retained for this day (working days only).
    if (isWorkingDay) {
      baseEarned = classification === 'half-day' ? round(dailyRate * (1 - halfRatio)) : dailyRate;
    }

    if (classification === 'half-day' && isWorkingDay && halfRatio > 0) {
      addLine(dailyRate * halfRatio, {
        id: `${date}:halfDay`,
        category: 'halfDay',
        kind: 'deduction',
        label: 'Half day',
        reason: `Worked ${durationLabel(workedMinutes)} of ${durationLabel(
          requiredForWork || requiredMinutes,
        )} — half-day deduction (${trimNumber(halfRatio)} × daily rate)`,
        meta: {
          ratio: halfRatio,
          workedMinutes,
          requiredMinutes: requiredForWork || requiredMinutes,
        },
      });
    }

    // Late arrival and early leave penalties apply to scheduled working days only.
    if (isWorkingDay && values) {
      if (classification === 'late' && lateMinutes > 0) {
        const penalty = evaluatePenalty(values.latePenalty, dailyRate, lateMinutes);
        if (penalty) {
          addLine(penalty.raw, {
            id: `${date}:late`,
            category: 'late',
            kind: 'deduction',
            label: 'Late arrival',
            reason: `${durationLabel(lateMinutes)} late after a ${
              values.graceMinutes
            } min grace period — ${penalty.explanation}`,
            meta: { lateMinutes, ...penalty.meta },
          });
        }
      }
      if ((classification === 'present' || classification === 'late') && earlyLeaveMinutes > 0) {
        const penalty = evaluatePenalty(values.earlyLeavePenalty, dailyRate, earlyLeaveMinutes);
        if (penalty) {
          addLine(penalty.raw, {
            id: `${date}:earlyLeave`,
            category: 'earlyLeave',
            kind: 'deduction',
            label: 'Early leave',
            reason: `Left ${durationLabel(earlyLeaveMinutes)} before the scheduled end — ${
              penalty.explanation
            }`,
            meta: { earlyLeaveMinutes, ...penalty.meta },
          });
        }
      }
    }

    // Paid overtime: beyond required hours + threshold, at the configured multiplier.
    if (values && values.overtimeEnabled && overtimeMinutes > 0 && values.requiredHours > 0) {
      const hourlyRate = dailyRate / values.requiredHours;
      const raw = hourlyRate * values.overtimeMultiplier * (overtimeMinutes / 60);
      addLine(raw, {
        id: `${date}:overtime`,
        category: 'overtime',
        kind: 'addition',
        label: 'Overtime',
        reason: `${durationLabel(overtimeMinutes)} beyond ${durationLabel(
          Math.round(values.requiredHours * 60) + values.overtimeThresholdMinutes,
        )} — ${trimNumber(values.overtimeMultiplier)} × hourly rate`,
        meta: { overtimeMinutes, multiplier: values.overtimeMultiplier },
      });
    } else if (values && values.overtimeEnabled && overtimeMinutes > 0 && values.requiredHours === 0) {
      // When requiredHours is 0, use default 8-hour day for rate calculation
      const hourlyRate = dailyRate / 8;
      const raw = hourlyRate * values.overtimeMultiplier * (overtimeMinutes / 60);
      addLine(raw, {
        id: `${date}:overtime`,
        category: 'overtime',
        kind: 'addition',
        label: 'Overtime',
        reason: `${durationLabel(overtimeMinutes)} beyond required hours — ${trimNumber(values.overtimeMultiplier)} × hourly rate`,
        meta: { overtimeMinutes, multiplier: values.overtimeMultiplier },
      });
    }

    // Daily allowance for attended working days in this mode.
    if (isWorkingDay && values && values.dailyAllowance > 0) {
      const fullPresent = classification === 'present' || classification === 'late';
      if (fullPresent || !values.allowanceOnlyWhenPresent) {
        addLine(values.dailyAllowance, {
          id: `${date}:allowance`,
          category: 'allowance',
          kind: 'addition',
          label: 'Daily allowance',
          reason: `${record?.mode === 'onsite' ? 'Onsite' : 'Remote'} allowance for an attended working day`,
          meta: { mode: record?.mode ?? cfg?.mode ?? 'remote' },
        });
      }
    }
  }

  return finalizeDay(
    {
      date,
      classification,
      ...(mode ? { mode } : {}),
      isWorkingDay,
      workedMinutes,
      requiredMinutes,
      lateMinutes,
      earlyLeaveMinutes,
      overtimeMinutes,
      baseEarned,
      lines,
    },
    rounding,
  );
}

/* ---------------------------------------------------------------------------
   Month calculation
--------------------------------------------------------------------------- */

function sumByCategory(lines: MoneyLine[]): Partial<Record<MoneyCategory, number>> {
  const totals: Partial<Record<MoneyCategory, number>> = {};
  for (const line of lines) {
    totals[line.category] = roundMoney((totals[line.category] ?? 0) + line.amount, 'nearest');
  }
  return totals;
}

/**
 * Pure, deterministic monthly salary calculation. Given the same input it
 * always returns the same result — no clock, storage or framework access.
 *
 *   net = baseSalary − Σ deductions + Σ additions
 *
 * Every deduction and addition is an itemized MoneyLine with a label and a
 * human-readable reason. Snapshots store this result verbatim.
 */
export function computeSalary(input: SalaryInput): SalaryResult {
  const { month, settings, configs, adjustments } = input;
  const rounding = settings.rounding;
  const round = (value: number) => roundMoney(value, rounding);
  const defaultJobId = input.defaultJobId ?? input.defaultMode ?? 'remote';
  const today = input.today;
  const prefix = `${month}-`;
  const dates = monthDateKeys(month);

  const holidayMap = new Map<string, Holiday>();
  for (const holiday of input.holidays) {
    if (holiday.date.startsWith(prefix)) holidayMap.set(holiday.date, holiday);
  }
  const leaveMap = new Map<string, LeaveRecord>();
  for (const leave of input.leaves) {
    if (leave.date.startsWith(prefix)) leaveMap.set(leave.date, leave);
  }
  const recordMap = new Map<string, DayRecord>();
  for (const record of input.days) {
    if (record.date.startsWith(prefix)) recordMap.set(record.date, record);
  }
  const metaMap = new Map<string, DayMeta>();
  for (const meta of input.dayMeta ?? []) {
    if (meta.date.startsWith(prefix)) metaMap.set(meta.date, meta);
  }
  const monthAdjustments = adjustments
    .filter((adjustment) => adjustment.month === month)
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || (a.id ?? 0) - (b.id ?? 0),
    );

  /* --------------------- working days & daily rate ----------------------- */
  let weekendDays = 0;
  let holidayWeekdays = 0;
  let workingDaysInMonth = 0;
  for (const date of dates) {
    const weekend = isWeekendDate(date, settings.weekendDays);
    const holidayDay = holidayMap.has(date);
    const override = metaMap.get(date)?.override;
    const working =
      override === 'work' || override === 'deducted'
        ? true
        : override === 'off'
          ? false
          : !weekend && !holidayDay;
    if (working) {
      workingDaysInMonth += 1;
    } else if (weekend) {
      weekendDays += 1;
    } else if (holidayDay) {
      holidayWeekdays += 1;
    }
  }

  const baseSalary = round(settings.baseSalary);
  const formula = settings.dailyRateFormula;
  let divisorDays: number;
  let divisorSource: SalaryResult['divisorSource'];
  if (formula.type === 'fixed30') {
    divisorDays = 30;
    divisorSource = 'fixed30';
  } else if (formula.type === 'customDays') {
    divisorDays = formula.days;
    divisorSource = 'customDays';
  } else {
    divisorDays = workingDaysInMonth;
    divisorSource = 'workingDays';
  }
  const dailyRate = divisorDays > 0 ? round(baseSalary / divisorDays) : 0;

  /* ---------------------------- every day -------------------------------- */
  const days: DayCalcResult[] = dates.map((date) =>
    calculateDay({
      date,
      settings,
      configs,
      dailyRate,
      record: recordMap.get(date),
      leave: leaveMap.get(date),
      holiday: holidayMap.get(date),
      meta: metaMap.get(date),
      today,
      defaultJobId,
    }),
  );

  /* --------------------------- aggregation ------------------------------- */
  let presentDays = 0;
  let lateDays = 0;
  let halfDays = 0;
  let absentDays = 0;
  let leaveDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let totalWorkedMinutes = 0;
  let totalRequiredMinutes = 0;
  let overtimeMinutes = 0;

  const deductions: MoneyLine[] = [];
  const additions: MoneyLine[] = [];
  const modeSplit: Record<WorkMode, ModeSplit> = {
    remote: emptyModeSplit('remote'),
    onsite: emptyModeSplit('onsite'),
  };
  const leaveSummary: Record<LeaveType, LeaveSummaryEntry> = {
    paid: { days: 0, paid: true },
    unpaid: { days: 0, paid: false },
    sick: { days: 0, paid: true },
    annual: { days: 0, paid: true },
  };

  for (const day of days) {
    totalWorkedMinutes += day.workedMinutes;
    totalRequiredMinutes += day.requiredMinutes;
    overtimeMinutes += day.overtimeMinutes;

    switch (day.classification) {
      case 'present':
        presentDays += 1;
        break;
      case 'late':
        lateDays += 1;
        break;
      case 'half-day':
        halfDays += 1;
        break;
      case 'absent':
        absentDays += 1;
        break;
      case 'leave': {
        leaveDays += 1;
        const leave = leaveMap.get(day.date);
        if (leave) {
          leaveSummary[leave.type].days += 1;
          if (isPaidLeaveType(leave.type)) paidLeaveDays += 1;
          else unpaidLeaveDays += 1;
        }
        break;
      }
      default:
        break;
    }

    for (const line of day.lines) {
      if (line.kind === 'deduction') deductions.push(line);
      else additions.push(line);
    }

    const attended =
      day.classification === 'present' ||
      day.classification === 'late' ||
      day.classification === 'half-day';
    if (attended && day.mode) {
      const split = modeSplit[day.mode];
      split.attendedDays += 1;
      split.dayEquivalents += day.classification === 'half-day' ? 0.5 : 1;
      split.workedMinutes += day.workedMinutes;
      split.requiredMinutes += day.requiredMinutes;
      split.overtimeMinutes += day.overtimeMinutes;
      split.baseEarned += day.baseEarned;
      for (const line of day.lines) {
        if (line.kind === 'deduction') {
          split.deducted += line.amount;
        } else if (line.category === 'allowance') {
          split.allowances += line.amount;
        } else if (line.category === 'overtime') {
          split.overtimePay += line.amount;
        }
      }
    }
  }

  for (const split of [modeSplit.remote, modeSplit.onsite]) {
    split.baseEarned = round(split.baseEarned);
    split.allowances = round(split.allowances);
    split.overtimePay = round(split.overtimePay);
    split.earned = round(split.baseEarned + split.allowances + split.overtimePay);
    split.deducted = round(split.deducted);
    split.dayEquivalents = roundMoney(split.dayEquivalents, 'nearest');
  }

  // Manual adjustments for the month.
  monthAdjustments.forEach((adjustment, index) => {
    const amount = round(adjustment.amount);
    if (!(amount > 0)) return;
    const isBonus = adjustment.kind === 'bonus';
    const line: MoneyLine = {
      id: `adjustment:${adjustment.id ?? `idx-${index}`}`,
      category: 'adjustment',
      kind: isBonus ? 'addition' : 'deduction',
      label: adjustment.reason,
      reason: isBonus ? `Manual bonus added to ${month}` : `Manual deduction applied to ${month}`,
      amount,
      meta: { month, kind: adjustment.kind },
    };
    if (isBonus) additions.push(line);
    else deductions.push(line);
  });

  let deductionSum = 0;
  for (const line of deductions) deductionSum += line.amount;
  let additionSum = 0;
  for (const line of additions) additionSum += line.amount;
  const totalDeductions = round(deductionSum);
  const totalAdditions = round(additionSum);
  const net = round(baseSalary - totalDeductions + totalAdditions);

  return {
    month,
    currency: settings.currency,
    baseSalary,
    dailyRate,
    divisorDays,
    divisorSource,
    workingDaysInMonth,
    calendarDaysInMonth: dates.length,
    presentDays,
    lateDays,
    halfDays,
    absentDays,
    leaveDays,
    paidLeaveDays,
    unpaidLeaveDays,
    holidayWeekdays,
    weekendDays,
    totalWorkedMinutes,
    totalRequiredMinutes,
    overtimeMinutes,
    totalDeductions,
    totalAdditions,
    net,
    deductions,
    additions,
    days,
    modeSplit,
    leaveSummary,
    deductionsByCategory: sumByCategory(deductions),
    additionsByCategory: sumByCategory(additions),
  };
}
