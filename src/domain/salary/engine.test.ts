import { describe, expect, it } from 'vitest';
import { addDays } from 'date-fns';
import { computeAttendanceMetrics } from '../attendance';
import { atTime, dayOfWeek, monthDateKeys } from '../dates';
import type {
  Adjustment,
  DayMeta,
  DayRecord,
  Holiday,
  LeaveRecord,
  ModeConfigValues,
  ModeConfigVersion,
  SharedConfig,
  WorkMode,
} from '../types';
import { computeSalary, roundMoney, type SalaryInput } from './engine';

/* ------------------------------ fixtures -------------------------------- */

function configValues(overrides: Partial<ModeConfigValues> = {}): ModeConfigValues {
  return {
    startTime: '09:00',
    endTime: '17:00',
    requiredHours: 8,
    graceMinutes: 10,
    latePenalty: { type: 'none' },
    earlyLeavePenalty: { type: 'none' },
    absenceMultiplier: 1,
    halfDayThresholdHours: 5,
    halfDayDeductionRatio: 0.5,
    overtimeEnabled: false,
    overtimeThresholdMinutes: 30,
    overtimeMultiplier: 1.5,
    dailyAllowance: 0,
    allowanceOnlyWhenPresent: true,
    minHoursToCountPresent: 2,
    ...overrides,
  };
}

function version(
  mode: WorkMode,
  overrides: Partial<ModeConfigValues> = {},
  effectiveFrom = '2000-01-01',
  jobId: string = mode,
): ModeConfigVersion {
  return {
    jobId,
    mode,
    effectiveFrom,
    createdAt: '2026-01-01T00:00:00.000Z',
    values: configValues(overrides),
  };
}

function settings(overrides: Partial<SharedConfig> = {}): SharedConfig {
  return {
    baseSalary: 2200,
    currency: 'USD',
    locale: 'en-US',
    dateFormat: 'MMM d, yyyy',
    dailyRateFormula: { type: 'workingDays' },
    rounding: 'nearest',
    weekStartsOn: 1,
    weekendDays: [0, 6],
    annualLeaveBalance: 21,
    sickLeaveBalance: 10,
    ...overrides,
  };
}

const MARCH = '2026-03'; // 31 days, 22 weekdays, 9 weekend days
const AFTER_MARCH = '2026-04-01';

/** Monday–Friday dates in a month (holidays not excluded). */
function weekdaysIn(month: string): string[] {
  return monthDateKeys(month).filter((date) => {
    const dow = dayOfWeek(date);
    return dow !== 0 && dow !== 6;
  });
}

function makeRecord(
  date: string,
  mode: WorkMode,
  start: string,
  end: string,
  overrides: Partial<DayRecord> = {},
): DayRecord {
  const checkIn = atTime(date, start);
  let checkOut = atTime(date, end);
  if (checkOut.getTime() <= checkIn.getTime()) checkOut = addDays(checkOut, 1);
  const metrics = computeAttendanceMetrics({
    date,
    checkIn,
    checkOut,
    config: configValues(),
  });
  return {
    date,
    mode,
    checkIn: checkIn.toISOString(),
    checkOut: checkOut.toISOString(),
    status: metrics.status,
    workedMinutes: metrics.workedMinutes,
    note: '',
    isManual: false,
    updatedAt: checkOut.toISOString(),
    ...overrides,
  };
}

function fullMonth(
  mode: WorkMode = 'remote',
  start = '09:00',
  end = '17:00',
): DayRecord[] {
  return weekdaysIn(MARCH).map((date) => makeRecord(date, mode, start, end));
}

function baseInput(overrides: Partial<SalaryInput> = {}): SalaryInput {
  return {
    month: MARCH,
    settings: settings(),
    configs: [version('remote'), version('onsite')],
    days: [],
    holidays: [],
    leaves: [],
    adjustments: [],
    today: AFTER_MARCH,
    defaultJobId: 'remote',
    ...overrides,
  };
}

function leave(date: string, type: LeaveRecord['type']): LeaveRecord {
  return { date, type, createdAt: '2026-03-01T00:00:00.000Z' };
}

function adjustment(
  kind: Adjustment['kind'],
  amount: number,
  reason: string,
  month = MARCH,
): Adjustment {
  return { month, kind, amount, reason, createdAt: '2026-03-20T10:00:00.000Z' };
}

function dayOf(result: ReturnType<typeof computeSalary>, date: string) {
  const found = result.days.find((day) => day.date === date);
  if (!found) throw new Error(`Missing day ${date}`);
  return found;
}

/* -------------------------------- tests --------------------------------- */

describe('computeSalary — full attendance', () => {
  it('pays the full base salary with 22 present working days', () => {
    const result = computeSalary(baseInput({ days: fullMonth() }));

    expect(result.workingDaysInMonth).toBe(22);
    expect(result.weekendDays).toBe(9);
    expect(result.holidayWeekdays).toBe(0);
    expect(result.calendarDaysInMonth).toBe(31);
    expect(result.divisorDays).toBe(22);
    expect(result.divisorSource).toBe('workingDays');
    expect(result.dailyRate).toBe(100);
    expect(result.baseSalary).toBe(2200);
    expect(result.presentDays).toBe(22);
    expect(result.lateDays).toBe(0);
    expect(result.halfDays).toBe(0);
    expect(result.absentDays).toBe(0);
    expect(result.leaveDays).toBe(0);
    expect(result.deductions).toHaveLength(0);
    expect(result.additions).toHaveLength(0);
    expect(result.totalDeductions).toBe(0);
    expect(result.totalAdditions).toBe(0);
    expect(result.net).toBe(2200);
    expect(result.totalWorkedMinutes).toBe(22 * 480);
    expect(result.totalRequiredMinutes).toBe(22 * 480);
    expect(result.overtimeMinutes).toBe(0);

    expect(result.modeSplit.remote.attendedDays).toBe(22);
    expect(result.modeSplit.remote.dayEquivalents).toBe(22);
    expect(result.modeSplit.remote.baseEarned).toBe(2200);
    expect(result.modeSplit.remote.earned).toBe(2200);
    expect(result.modeSplit.remote.deducted).toBe(0);
    expect(result.modeSplit.onsite.attendedDays).toBe(0);
    expect(result.modeSplit.onsite.earned).toBe(0);

    for (const date of weekdaysIn(MARCH)) {
      const calc = dayOf(result, date);
      expect(calc.classification).toBe('present');
      expect(calc.isWorkingDay).toBe(true);
      expect(calc.baseEarned).toBe(100);
      expect(calc.netImpact).toBe(0);
    }
    expect(dayOf(result, '2026-03-07').classification).toBe('weekend');
    expect(dayOf(result, '2026-03-07').isWorkingDay).toBe(false);
  });
});

describe('computeSalary — absences', () => {
  it('deducts absenceMultiplier × daily rate per missing working day', () => {
    const missing = new Set(['2026-03-10', '2026-03-11']);
    const days = fullMonth().filter((record) => !missing.has(record.date));
    const result = computeSalary(
      baseInput({
        days,
        configs: [version('remote', { absenceMultiplier: 1.5 }), version('onsite')],
      }),
    );

    expect(result.presentDays).toBe(20);
    expect(result.absentDays).toBe(2);
    expect(result.totalWorkedMinutes).toBe(20 * 480);
    expect(result.totalRequiredMinutes).toBe(22 * 480);
    expect(result.deductions).toHaveLength(2);
    for (const line of result.deductions) {
      expect(line.category).toBe('absence');
      expect(line.kind).toBe('deduction');
      expect(line.amount).toBe(150);
      expect(line.label).toBe('Absence');
      expect(line.reason).toContain('No attendance recorded');
      expect(line.reason).toContain('1.5 × daily rate');
      expect(line.date).toBeDefined();
    }
    expect(result.totalDeductions).toBe(300);
    expect(result.deductionsByCategory.absence).toBe(300);
    expect(result.net).toBe(1900);
    expect(dayOf(result, '2026-03-10').classification).toBe('absent');
    expect(dayOf(result, '2026-03-10').netImpact).toBe(-150);
    expect(result.modeSplit.remote.attendedDays).toBe(20);
    expect(result.modeSplit.remote.deducted).toBe(0);
  });

  it('treats a too-short recorded day as absent and explains why', () => {
    const days = fullMonth();
    const index = days.findIndex((record) => record.date === '2026-03-02');
    expect(index).toBeGreaterThanOrEqual(0);
    days[index] = makeRecord('2026-03-02', 'remote', '09:00', '10:00'); // 1h < 2h minimum
    const result = computeSalary(baseInput({ days }));

    const calc = dayOf(result, '2026-03-02');
    expect(calc.classification).toBe('absent');
    expect(calc.workedMinutes).toBe(60);
    expect(result.absentDays).toBe(1);
    expect(result.deductions).toHaveLength(1);
    expect(result.deductions[0]?.category).toBe('absence');
    expect(result.deductions[0]?.amount).toBe(100);
    expect(result.deductions[0]?.reason).toContain('below the 2h minimum');
  });
});

describe('computeSalary — late arrival', () => {
  const neutralAbsence = configValues({ absenceMultiplier: 0, graceMinutes: 10 });

  it('does not penalise lateness within the grace period', () => {
    const result = computeSalary(
      baseInput({
        configs: [
          version('remote', {
            absenceMultiplier: 0,
            graceMinutes: 10,
            latePenalty: { type: 'perMinute', amount: 1 },
          }),
        ],
        days: [makeRecord('2026-03-02', 'remote', '09:08', '17:00')],
      }),
    );

    const calc = dayOf(result, '2026-03-02');
    expect(calc.lateMinutes).toBe(0);
    expect(calc.classification).toBe('present');
    expect(calc.lines).toHaveLength(0);
    expect(result.deductions).toHaveLength(0);
    expect(result.lateDays).toBe(0);
    expect(result.net).toBe(2200);
  });

  it.each([
    [{ type: 'none' } as const, 0],
    [{ type: 'perMinute', amount: 1 } as const, 15],
    [{ type: 'perHour', amount: 60 } as const, 15],
    [{ type: 'fixed', amount: 20 } as const, 20],
    [{ type: 'percentDailyRate', percent: 10 } as const, 10],
  ])('applies penalty rule %j beyond grace', (latePenalty, expectedAmount) => {
    const result = computeSalary(
      baseInput({
        configs: [
          version('remote', {
            ...neutralAbsence,
            latePenalty,
          }),
        ],
        days: [makeRecord('2026-03-02', 'remote', '09:25', '17:00')],
      }),
    );

    const calc = dayOf(result, '2026-03-02');
    expect(calc.lateMinutes).toBe(15); // 25 min late − 10 min grace
    expect(result.lateDays).toBe(1);

    const lateLines = result.deductions.filter((line) => line.category === 'late');
    if (expectedAmount === 0) {
      expect(lateLines).toHaveLength(0);
      expect(calc.classification).toBe('late');
    } else {
      expect(lateLines).toHaveLength(1);
      expect(lateLines[0]?.amount).toBe(expectedAmount);
      expect(lateLines[0]?.label).toBe('Late arrival');
      expect(lateLines[0]?.reason).toContain('15m late');
      expect(lateLines[0]?.reason).toContain('10 min grace');
      expect(lateLines[0]?.date).toBe('2026-03-02');
    }
    expect(result.totalDeductions).toBe(expectedAmount);
    expect(result.net).toBe(2200 - expectedAmount);
    expect(result.deductionsByCategory.late ?? 0).toBe(expectedAmount);
  });

  it('applies the early-leave penalty only once the session is closed and not on a half day', () => {
    const configs = [
      version('remote', {
        absenceMultiplier: 0,
        earlyLeavePenalty: { type: 'percentDailyRate', percent: 5 },
      }),
    ];

    const present = computeSalary(
      baseInput({
        configs,
        days: [makeRecord('2026-03-02', 'remote', '09:00', '16:00')], // 1h early, still present
      }),
    );
    const presentDay = dayOf(present, '2026-03-02');
    expect(presentDay.classification).toBe('present');
    expect(presentDay.earlyLeaveMinutes).toBe(60);
    expect(present.deductions).toHaveLength(1);
    expect(present.deductions[0]?.category).toBe('earlyLeave');
    expect(present.deductions[0]?.amount).toBe(5);
    expect(present.net).toBe(2195);

    const half = computeSalary(
      baseInput({
        configs,
        days: [makeRecord('2026-03-02', 'remote', '09:00', '13:00')],
      }),
    );
    const halfDay = dayOf(half, '2026-03-02');
    expect(halfDay.classification).toBe('half-day');
    expect(halfDay.earlyLeaveMinutes).toBe(240);
    // Only the half-day deduction applies — penalties do not stack.
    expect(half.deductions).toHaveLength(1);
    expect(half.deductions[0]?.category).toBe('halfDay');
    expect(half.deductions[0]?.amount).toBe(50);
  });
});

describe('computeSalary — half day', () => {
  it('deducts the configured ratio of the daily rate and keeps the rest', () => {
    const days = fullMonth();
    const index = days.findIndex((record) => record.date === '2026-03-02');
    days[index] = makeRecord('2026-03-02', 'remote', '09:00', '13:00'); // 4h of 8h, below 5h threshold
    const result = computeSalary(baseInput({ days }));

    const calc = dayOf(result, '2026-03-02');
    expect(calc.classification).toBe('half-day');
    expect(calc.workedMinutes).toBe(240);
    expect(calc.baseEarned).toBe(50);
    expect(calc.deduction).toBe(50);
    expect(calc.addition).toBe(0);
    expect(calc.netImpact).toBe(-50);
    expect(calc.lines).toHaveLength(1);
    expect(calc.lines[0]?.category).toBe('halfDay');
    expect(calc.lines[0]?.amount).toBe(50);
    expect(calc.lines[0]?.reason).toContain('Worked 4h of 8h');

    expect(result.halfDays).toBe(1);
    expect(result.presentDays).toBe(21);
    expect(result.totalDeductions).toBe(50);
    expect(result.net).toBe(2150);
    expect(result.deductionsByCategory.halfDay).toBe(50);

    expect(result.modeSplit.remote.attendedDays).toBe(22);
    expect(result.modeSplit.remote.dayEquivalents).toBe(21.5);
    expect(result.modeSplit.remote.baseEarned).toBe(2150);
    expect(result.modeSplit.remote.earned).toBe(2150);
    expect(result.modeSplit.remote.deducted).toBe(50);
  });

  it('respects a custom half-day ratio and threshold', () => {
    const days = fullMonth().filter((record) => record.date !== '2026-03-03');
    days.push(makeRecord('2026-03-03', 'remote', '09:00', '14:00')); // 5h
    const result = computeSalary(
      baseInput({
        days,
        configs: [
          version('remote', {
            halfDayThresholdHours: 6,
            halfDayDeductionRatio: 0.3,
          }),
        ],
      }),
    );
    const calc = dayOf(result, '2026-03-03');
    expect(calc.classification).toBe('half-day');
    expect(calc.deduction).toBe(30);
    expect(calc.baseEarned).toBe(70);
    expect(result.net).toBe(2170);
  });
});

describe('computeSalary — overtime', () => {
  const overtimeConfig = {
    absenceMultiplier: 0,
    overtimeEnabled: true,
    overtimeThresholdMinutes: 30,
    overtimeMultiplier: 1.5,
  };

  it('pays overtime beyond required hours + threshold at the multiplier', () => {
    const result = computeSalary(
      baseInput({
        configs: [version('remote', overtimeConfig)],
        days: [makeRecord('2026-03-02', 'remote', '09:00', '18:30')], // 9h30m worked
      }),
    );

    const calc = dayOf(result, '2026-03-02');
    expect(calc.workedMinutes).toBe(570);
    expect(calc.overtimeMinutes).toBe(60); // 570 − 480 − 30
    expect(calc.classification).toBe('present');

    const overtime = result.additions.filter((line) => line.category === 'overtime');
    expect(overtime).toHaveLength(1);
    // hourly rate 100/8 = 12.5 × 1.5 × 1h = 18.75
    expect(overtime[0]?.amount).toBe(18.75);
    expect(overtime[0]?.label).toBe('Overtime');
    expect(overtime[0]?.reason).toContain('1h beyond 8h 30m');
    expect(result.totalAdditions).toBe(18.75);
    expect(result.overtimeMinutes).toBe(60);
    expect(result.net).toBe(2218.75);
    expect(result.modeSplit.remote.overtimePay).toBe(18.75);
    expect(result.modeSplit.remote.overtimeMinutes).toBe(60);
    expect(result.modeSplit.remote.earned).toBe(118.75); // 100 base + 18.75
    expect(result.additionsByCategory.overtime).toBe(18.75);
  });

  it('ignores overtime within the threshold and when overtime is disabled', () => {
    const withinThreshold = computeSalary(
      baseInput({
        configs: [version('remote', overtimeConfig)],
        days: [makeRecord('2026-03-02', 'remote', '09:00', '17:20')], // 500 min → 500−480−30 < 0
      }),
    );
    expect(dayOf(withinThreshold, '2026-03-02').overtimeMinutes).toBe(0);
    expect(withinThreshold.additions).toHaveLength(0);
    expect(withinThreshold.net).toBe(2200);

    const disabled = computeSalary(
      baseInput({
        configs: [version('remote', { ...overtimeConfig, overtimeEnabled: false })],
        days: [makeRecord('2026-03-02', 'remote', '09:00', '18:30')],
      }),
    );
    expect(dayOf(disabled, '2026-03-02').overtimeMinutes).toBe(0);
    expect(disabled.additions).toHaveLength(0);
    expect(disabled.net).toBe(2200);
  });
});

describe('computeSalary — leave', () => {
  it('deducts unpaid leave, keeps paid leave free, and never deducts on weekends', () => {
    const leaveDates = new Set(['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05']);
    const days = fullMonth().filter((record) => !leaveDates.has(record.date));
    const leaves: LeaveRecord[] = [
      leave('2026-03-02', 'unpaid'),
      leave('2026-03-03', 'annual'),
      leave('2026-03-04', 'sick'),
      leave('2026-03-05', 'paid'),
      leave('2026-03-07', 'unpaid'), // Saturday
    ];
    const result = computeSalary(baseInput({ days, leaves }));

    expect(result.presentDays).toBe(18);
    expect(result.leaveDays).toBe(5);
    expect(result.paidLeaveDays).toBe(3);
    expect(result.unpaidLeaveDays).toBe(2);
    expect(result.totalDeductions).toBe(100);
    expect(result.net).toBe(2100);

    expect(result.deductions).toHaveLength(1);
    const line = result.deductions[0];
    expect(line?.category).toBe('unpaidLeave');
    expect(line?.amount).toBe(100);
    expect(line?.date).toBe('2026-03-02');
    expect(line?.label).toBe('Unpaid leave');
    expect(line?.reason).toContain('Unpaid leave on 2026-03-02');
    expect(result.deductionsByCategory.unpaidLeave).toBe(100);

    expect(result.leaveSummary.unpaid).toEqual({ days: 2, paid: false });
    expect(result.leaveSummary.annual).toEqual({ days: 1, paid: true });
    expect(result.leaveSummary.sick).toEqual({ days: 1, paid: true });
    expect(result.leaveSummary.paid).toEqual({ days: 1, paid: true });

    const unpaidWeekday = dayOf(result, '2026-03-02');
    expect(unpaidWeekday.classification).toBe('leave');
    expect(unpaidWeekday.isWorkingDay).toBe(true);
    expect(unpaidWeekday.netImpact).toBe(-100);

    const weekendLeave = dayOf(result, '2026-03-07');
    expect(weekendLeave.classification).toBe('leave');
    expect(weekendLeave.isWorkingDay).toBe(false);
    expect(weekendLeave.lines).toHaveLength(0);

    for (const date of ['2026-03-03', '2026-03-04', '2026-03-05']) {
      const calc = dayOf(result, date);
      expect(calc.classification).toBe('leave');
      expect(calc.lines).toHaveLength(0);
      expect(calc.netImpact).toBe(0);
    }
  });
});

describe('computeSalary — holidays', () => {
  it('excludes weekday holidays from working days and never marks them absent', () => {
    const holidays: Holiday[] = [
      { date: '2026-03-18', name: 'Test Day' }, // Wednesday
      { date: '2026-03-21', name: 'Weekend Holiday' }, // Saturday
    ];
    const holidayDates = new Set(holidays.map((holiday) => holiday.date));
    const days = fullMonth().filter((record) => !holidayDates.has(record.date));
    const result = computeSalary(baseInput({ days, holidays }));

    expect(result.workingDaysInMonth).toBe(21);
    expect(result.holidayWeekdays).toBe(1);
    expect(result.weekendDays).toBe(9);
    expect(result.divisorDays).toBe(21);
    expect(result.dailyRate).toBe(104.76); // 2200 / 21 = 104.7619 → nearest cent
    expect(result.presentDays).toBe(21);
    expect(result.absentDays).toBe(0);
    expect(result.deductions).toHaveLength(0);
    expect(result.net).toBe(2200);
    expect(result.totalRequiredMinutes).toBe(21 * 480);

    const holiday = dayOf(result, '2026-03-18');
    expect(holiday.classification).toBe('holiday');
    expect(holiday.isWorkingDay).toBe(false);
    expect(holiday.requiredMinutes).toBe(0);
    expect(holiday.lines).toHaveLength(0);

    // A holiday on a weekend stays a weekend and does not change working days.
    const weekendHoliday = dayOf(result, '2026-03-21');
    expect(weekendHoliday.classification).toBe('weekend');
    expect(weekendHoliday.isWorkingDay).toBe(false);
  });
});

describe('computeSalary — mid-month config change', () => {
  it('resolves each day against the config version effective on that date', () => {
    const days = weekdaysIn(MARCH).map((date) =>
      date < '2026-03-16'
        ? makeRecord(date, 'remote', '09:00', '17:00') // 8h
        : makeRecord(date, 'remote', '09:00', '16:00'), // 7h
    );
    const result = computeSalary(
      baseInput({
        configs: [
          version('remote', { requiredHours: 8 }, '2000-01-01'),
          version('remote', { requiredHours: 6 }, '2026-03-16'),
        ],
        days,
      }),
    );

    // 10 working days before the 16th, 12 from the 16th onward.
    expect(dayOf(result, '2026-03-13').requiredMinutes).toBe(480);
    expect(dayOf(result, '2026-03-16').requiredMinutes).toBe(360);
    expect(result.totalRequiredMinutes).toBe(10 * 480 + 12 * 360);
    expect(result.totalWorkedMinutes).toBe(10 * 480 + 12 * 420);
    expect(result.presentDays).toBe(22);
    expect(result.absentDays).toBe(0);
    expect(result.net).toBe(2200);
  });

  it('applies a new absence multiplier only from its effective date', () => {
    const result = computeSalary(
      baseInput({
        configs: [
          version('remote', { absenceMultiplier: 1 }, '2000-01-01'),
          version('remote', { absenceMultiplier: 2 }, '2026-03-16'),
        ],
      }),
    );

    expect(result.absentDays).toBe(22);
    expect(result.deductions).toHaveLength(22);

    const before = result.deductions.filter((line) => (line.date ?? '') < '2026-03-16');
    const after = result.deductions.filter((line) => (line.date ?? '') >= '2026-03-16');
    expect(before).toHaveLength(10);
    expect(after).toHaveLength(12);
    for (const line of before) expect(line.amount).toBe(100);
    for (const line of after) expect(line.amount).toBe(200);
    // 10 × 100 + 12 × 200 = 3400
    expect(result.totalDeductions).toBe(3400);
    expect(result.net).toBe(2200 - 3400);
  });
});

describe('computeSalary — month lengths and daily rate formulas', () => {
  const neutral = [version('remote', { absenceMultiplier: 0 })];

  it.each([
    ['2026-02', 28, 20],
    ['2026-04', 30, 22],
    ['2026-03', 31, 22],
    ['2028-02', 29, 21], // leap year: Feb 2028 starts on Tuesday
  ])('%s has %i calendar days and %i working days', (month, calendarDays, workingDays) => {
    const result = computeSalary(
      baseInput({
        month,
        settings: settings({ baseSalary: 3000 }),
        configs: neutral,
        today: undefined,
      }),
    );
    expect(result.calendarDaysInMonth).toBe(calendarDays);
    expect(result.workingDaysInMonth).toBe(workingDays);
    expect(result.divisorDays).toBe(workingDays);
    expect(result.divisorSource).toBe('workingDays');
    expect(result.dailyRate).toBe(roundMoney(3000 / workingDays, 'nearest'));
    expect(result.days).toHaveLength(calendarDays);
  });

  it('divides by 30 with fixed30 for short and long months alike', () => {
    for (const month of ['2026-02', '2026-04', '2026-03']) {
      const result = computeSalary(
        baseInput({
          month,
          settings: settings({
            baseSalary: 3000,
            dailyRateFormula: { type: 'fixed30' },
          }),
          configs: neutral,
          today: undefined,
        }),
      );
      expect(result.divisorDays).toBe(30);
      expect(result.divisorSource).toBe('fixed30');
      expect(result.dailyRate).toBe(100);
    }
  });

  it('divides by a custom number of days', () => {
    const result = computeSalary(
      baseInput({
        month: '2026-02',
        settings: settings({
          baseSalary: 3000,
          dailyRateFormula: { type: 'customDays', days: 20 },
        }),
        configs: neutral,
        today: undefined,
      }),
    );
    expect(result.divisorDays).toBe(20);
    expect(result.divisorSource).toBe('customDays');
    expect(result.dailyRate).toBe(150);
    expect(result.calendarDaysInMonth).toBe(28);
  });
});

describe('computeSalary — rounding', () => {
  const noAbsence = [version('remote', { absenceMultiplier: 0 })];

  it('applies none/nearest/up/down to the daily rate', () => {
    // 1000 / 22 = 45.4545…
    const run = (rounding: SharedConfig['rounding']) =>
      computeSalary(
        baseInput({
          settings: settings({ baseSalary: 1000, rounding }),
          configs: noAbsence,
        }),
      ).dailyRate;

    expect(run('nearest')).toBe(45.45);
    expect(run('down')).toBe(45.45);
    expect(run('up')).toBe(45.46);
    expect(run('none')).toBe(45.45);
  });

  it('applies the rule to every line amount', () => {
    const run = (rounding: SharedConfig['rounding']) =>
      computeSalary(
        baseInput({
          settings: settings({ rounding }),
          configs: [
            version('remote', {
              absenceMultiplier: 0,
              latePenalty: { type: 'perMinute', amount: 0.333 },
            }),
          ],
          days: [makeRecord('2026-03-02', 'remote', '09:25', '17:00')],
        }),
      );

    const nearest = run('nearest');
    const down = run('down');
    const up = run('up');
    // 0.333 × 15 = 4.995
    expect(nearest.deductions[0]?.amount).toBe(5);
    expect(up.deductions[0]?.amount).toBe(5);
    expect(down.deductions[0]?.amount).toBe(4.99);
    expect(nearest.net).toBe(2195);
    expect(down.net).toBe(2195.01);
  });

  it('produces at most two decimals everywhere and consistent totals', () => {
    const result = computeSalary(
      baseInput({
        settings: settings({ baseSalary: 3333.33, rounding: 'nearest' }),
        configs: [
          version('remote', {
            latePenalty: { type: 'perMinute', amount: 0.37 },
            earlyLeavePenalty: { type: 'percentDailyRate', percent: 7.5 },
            overtimeEnabled: true,
            overtimeMultiplier: 1.33,
            dailyAllowance: 12.5,
          }),
        ],
        days: [
          makeRecord('2026-03-02', 'remote', '09:22', '18:41'),
          makeRecord('2026-03-03', 'remote', '09:00', '16:10'),
          ...fullMonth().filter(
            (record) => record.date > '2026-03-09',
          ),
        ],
        adjustments: [adjustment('bonus', 123.456, 'Rounding bonus')],
      }),
    );

    const twoDecimals = (value: number) =>
      Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
    for (const line of [...result.deductions, ...result.additions]) {
      expect(twoDecimals(line.amount)).toBe(true);
    }
    const sumDeductions = result.deductions.reduce((sum, line) => sum + line.amount, 0);
    const sumAdditions = result.additions.reduce((sum, line) => sum + line.amount, 0);
    expect(result.totalDeductions).toBeCloseTo(sumDeductions, 2);
    expect(result.totalAdditions).toBeCloseTo(sumAdditions, 2);
    expect(result.net).toBeCloseTo(
      result.baseSalary - result.totalDeductions + result.totalAdditions,
      2,
    );
    for (const day of result.days) {
      expect(day.netImpact).toBeCloseTo(day.addition - day.deduction, 2);
    }
  });
});

describe('computeSalary — zero salary', () => {
  it('returns zero rate-based amounts without lines and still applies adjustments', () => {
    const result = computeSalary(
      baseInput({
        settings: settings({ baseSalary: 0 }),
        configs: [
          version('remote', {
            absenceMultiplier: 2,
            earlyLeavePenalty: { type: 'percentDailyRate', percent: 10 },
            overtimeEnabled: true,
            overtimeMultiplier: 2,
            dailyAllowance: 0,
          }),
        ],
        days: [makeRecord('2026-03-02', 'remote', '09:30', '18:30')],
        adjustments: [
          adjustment('bonus', 100, 'Gift'),
          adjustment('deduction', 25, 'Fee'),
        ],
      }),
    );

    expect(result.baseSalary).toBe(0);
    expect(result.dailyRate).toBe(0);
    // Rate-based rules add nothing at zero daily rate; manual adjustments remain.
    expect(result.deductions).toHaveLength(1);
    expect(result.deductions[0]?.category).toBe('adjustment');
    expect(result.additions).toHaveLength(1);
    expect(result.additions[0]?.category).toBe('adjustment');
    expect(result.totalDeductions).toBe(25);
    expect(result.totalAdditions).toBe(100);
    expect(result.net).toBe(75);
    expect(result.modeSplit.remote.earned).toBe(0);
    expect(result.modeSplit.remote.baseEarned).toBe(0);
    for (const day of result.days) {
      expect(day.baseEarned).toBe(0);
      expect(day.netImpact).toBe(0);
    }
    expect(Number.isFinite(result.net)).toBe(true);
  });

  it('still honours absolute rules (per-minute penalty, daily allowance) at zero salary', () => {
    const result = computeSalary(
      baseInput({
        settings: settings({ baseSalary: 0 }),
        configs: [
          version('remote', {
            latePenalty: { type: 'perMinute', amount: 1 },
            dailyAllowance: 10,
          }),
        ],
        days: [makeRecord('2026-03-02', 'remote', '09:30', '17:00')], // 20 min late after grace
        adjustments: [adjustment('bonus', 100, 'Gift')],
      }),
    );
    // 20 min × 1 = 20 deducted; flat daily allowance 10 added; bonus 100 added.
    expect(result.totalDeductions).toBe(20);
    expect(result.totalAdditions).toBe(110);
    expect(result.net).toBe(90);
    expect(result.deductions[0]?.category).toBe('late');
    expect(result.additions.map((line) => line.category).sort()).toEqual(['adjustment', 'allowance']);
  });

  it('handles zero salary with no data at all', () => {
    const result = computeSalary(
      baseInput({
        settings: settings({ baseSalary: 0 }),
        configs: [version('remote')],
      }),
    );
    expect(result.net).toBe(0);
    expect(result.deductions).toHaveLength(0);
    expect(result.additions).toHaveLength(0);
    expect(result.absentDays).toBe(22);
  });
});

describe('computeSalary — adjustments, allowance and mode split', () => {
  it('itemizes manual adjustments with labels and reasons', () => {
    const result = computeSalary(
      baseInput({
        days: fullMonth('onsite'),
        adjustments: [
          adjustment('bonus', 150, 'Project completion bonus'),
          adjustment('deduction', 25, 'Equipment fee'),
          adjustment('bonus', 999, 'Other month', '2026-04'),
        ],
      }),
    );

    expect(result.net).toBe(2200 + 150 - 25);
    expect(result.totalAdditions).toBe(150);
    expect(result.totalDeductions).toBe(25);
    expect(result.additions).toHaveLength(1);
    expect(result.additions[0]).toMatchObject({
      category: 'adjustment',
      kind: 'addition',
      label: 'Project completion bonus',
      amount: 150,
    });
    expect(result.additions[0]?.reason).toContain('Manual bonus added to 2026-03');
    expect(result.deductions).toHaveLength(1);
    expect(result.deductions[0]).toMatchObject({
      category: 'adjustment',
      kind: 'deduction',
      label: 'Equipment fee',
      amount: 25,
    });
    expect(result.deductions[0]?.reason).toContain('Manual deduction applied to 2026-03');
    expect(result.additionsByCategory.adjustment).toBe(150);
    expect(result.deductionsByCategory.adjustment).toBe(25);
    expect(result.modeSplit.onsite.earned).toBe(2200);
    expect(result.modeSplit.remote.attendedDays).toBe(0);
  });

  it('pays the daily allowance for attended working days and respects allowanceOnlyWhenPresent', () => {
    const days = fullMonth('onsite');
    const index = days.findIndex((record) => record.date === '2026-03-02');
    days[index] = makeRecord('2026-03-02', 'onsite', '09:00', '13:00'); // half day

    const strict = computeSalary(
      baseInput({
        configs: [version('remote'), version('onsite', { dailyAllowance: 10, allowanceOnlyWhenPresent: true })],
        days,
      }),
    );
    const strictAllowances = strict.additions.filter((line) => line.category === 'allowance');
    expect(strictAllowances).toHaveLength(21); // half day excluded
    expect(strict.totalAdditions).toBe(210);
    expect(strict.net).toBe(2200 - 50 + 210);
    expect(strict.modeSplit.onsite.allowances).toBe(210);
    expect(strict.modeSplit.onsite.earned).toBe(21 * 100 + 50 + 210);
    expect(strict.modeSplit.onsite.deducted).toBe(50);
    expect(strict.additions[0]?.label).toBe('Daily allowance');
    expect(strict.additions[0]?.reason).toContain('attended working day');

    const relaxed = computeSalary(
      baseInput({
        configs: [version('remote'), version('onsite', { dailyAllowance: 10, allowanceOnlyWhenPresent: false })],
        days,
      }),
    );
    expect(relaxed.additions.filter((line) => line.category === 'allowance')).toHaveLength(22);
    expect(relaxed.totalAdditions).toBe(220);
    expect(relaxed.net).toBe(2200 - 50 + 220);
  });

  it('labels every money line with a non-empty label and reason', () => {
    const result = computeSalary(
      baseInput({
        configs: [
          version('remote', {
            latePenalty: { type: 'perMinute', amount: 0.5 },
            earlyLeavePenalty: { type: 'percentDailyRate', percent: 5 },
            overtimeEnabled: true,
            dailyAllowance: 5,
          }),
        ],
        days: [
          makeRecord('2026-03-02', 'remote', '09:30', '18:30'),
          makeRecord('2026-03-03', 'remote', '09:00', '16:00'),
          makeRecord('2026-03-04', 'remote', '09:00', '13:00'),
          makeRecord('2026-03-05', 'remote', '09:00', '10:00'),
          ...fullMonth().filter((record) => record.date > '2026-03-06' && record.date !== '2026-03-18' && record.date !== '2026-03-19'),
        ],
        holidays: [{ date: '2026-03-18', name: 'Holiday' }],
        leaves: [leave('2026-03-19', 'unpaid'), leave('2026-03-20', 'annual')],
        adjustments: [adjustment('bonus', 75, 'Bonus')],
      }),
    );

    const all = [...result.deductions, ...result.additions];
    expect(all.length).toBeGreaterThan(5);
    for (const line of all) {
      expect(line.label.trim().length).toBeGreaterThan(0);
      expect(line.reason.trim().length).toBeGreaterThan(0);
      expect(line.amount).toBeGreaterThan(0);
      expect(line.id.length).toBeGreaterThan(0);
    }
    const categories = new Set(all.map((line) => line.category));
    expect(categories.has('late')).toBe(true);
    expect(categories.has('earlyLeave')).toBe(true);
    expect(categories.has('halfDay')).toBe(true);
    expect(categories.has('absence')).toBe(true);
    expect(categories.has('unpaidLeave')).toBe(true);
    expect(categories.has('overtime')).toBe(true);
    expect(categories.has('allowance')).toBe(true);
    expect(categories.has('adjustment')).toBe(true);
  });
});

describe('computeSalary — current month, future days and open sessions', () => {
  it('never marks today or later days absent', () => {
    const result = computeSalary(baseInput({ today: '2026-03-10' }));

    expect(dayOf(result, '2026-03-09').classification).toBe('absent');
    expect(dayOf(result, '2026-03-10').classification).toBe('future'); // today is still open
    expect(dayOf(result, '2026-03-11').classification).toBe('future');
    expect(dayOf(result, '2026-03-14').classification).toBe('weekend');
    // Only 03-02..03-06 and 03-09 (6 weekdays) are absent so far.
    expect(result.absentDays).toBe(6);
    expect(result.deductions).toHaveLength(6);
    expect(result.net).toBe(2200 - 600);
  });

  it('keeps an open session neutral until it is closed', () => {
    const workedDays = weekdaysIn(MARCH).filter((date) => date < '2026-03-10');
    const open: DayRecord = {
      date: '2026-03-10',
      mode: 'remote',
      checkIn: atTime('2026-03-10', '09:00').toISOString(),
      checkOut: null,
      status: 'present',
      workedMinutes: 0,
      note: '',
      isManual: false,
      updatedAt: '2026-03-10T09:00:00.000Z',
    };
    const result = computeSalary(
      baseInput({
        today: '2026-03-10',
        configs: [
          version('remote', {
            latePenalty: { type: 'perMinute', amount: 1 },
            absenceMultiplier: 2,
          }),
        ],
        days: [...workedDays.map((date) => makeRecord(date, 'remote', '09:00', '17:00')), open],
      }),
    );

    expect(result.presentDays).toBe(6);
    expect(result.absentDays).toBe(0);
    expect(result.deductions).toHaveLength(0);
    expect(result.net).toBe(2200);

    const calc = dayOf(result, '2026-03-10');
    expect(calc.classification).toBe('open');
    expect(calc.lines).toHaveLength(0);
    expect(calc.netImpact).toBe(0);
    expect(calc.baseEarned).toBe(100);
    expect(calc.requiredMinutes).toBe(480);
    // Open sessions are not counted in the attended mode split.
    expect(result.modeSplit.remote.attendedDays).toBe(6);

    const closed: DayRecord = {
      ...open,
      checkOut: atTime('2026-03-10', '17:00').toISOString(),
      workedMinutes: 480,
    };
    const after = computeSalary(
      baseInput({
        today: '2026-03-10',
        days: [...workedDays.map((date) => makeRecord(date, 'remote', '09:00', '17:00')), closed],
      }),
    );
    expect(after.presentDays).toBe(7);
    expect(dayOf(after, '2026-03-10').classification).toBe('present');
    expect(after.modeSplit.remote.attendedDays).toBe(7);
  });

  it('evaluates every day of a past month even without a today value', () => {
    const result = computeSalary(baseInput({ today: undefined, configs: [version('remote')] }));
    expect(result.absentDays).toBe(22);
    expect(result.days.filter((day) => day.classification === 'future')).toHaveLength(0);
  });
});

describe('computeSalary — overnight shifts and weekend work', () => {
  it('handles an overnight shift that ends the next morning', () => {
    const overnight = {
      startTime: '22:00',
      endTime: '02:00',
      requiredHours: 4,
      halfDayThresholdHours: 2,
      minHoursToCountPresent: 1,
      absenceMultiplier: 0,
    };
    const result = computeSalary(
      baseInput({
        configs: [version('remote', overnight)],
        days: [makeRecord('2026-03-02', 'remote', '22:00', '02:00')],
      }),
    );
    const calc = dayOf(result, '2026-03-02');
    expect(calc.workedMinutes).toBe(240);
    expect(calc.earlyLeaveMinutes).toBe(0);
    expect(calc.classification).toBe('present');
    expect(calc.requiredMinutes).toBe(240);
  });

  it('never deducts for weekend or holiday work', () => {
    const result = computeSalary(
      baseInput({
        configs: [
          version('remote', {
            latePenalty: { type: 'fixed', amount: 50 },
            earlyLeavePenalty: { type: 'fixed', amount: 50 },
            overtimeEnabled: true,
            dailyAllowance: 10,
          }),
        ],
        holidays: [{ date: '2026-03-18', name: 'Holiday' }],
        days: [
          makeRecord('2026-03-07', 'remote', '10:00', '12:00'), // Saturday, 2h → half day on a weekend
          makeRecord('2026-03-08', 'remote', '10:00', '18:00'), // Sunday, 8h → present
          makeRecord('2026-03-18', 'remote', '09:30', '18:30'), // holiday, 9h → present + overtime
        ],
      }),
    );

    expect(dayOf(result, '2026-03-07').classification).toBe('half-day');
    expect(dayOf(result, '2026-03-07').lines).toHaveLength(0);
    expect(dayOf(result, '2026-03-08').classification).toBe('present');
    expect(dayOf(result, '2026-03-08').lines).toHaveLength(0);
    expect(dayOf(result, '2026-03-08').baseEarned).toBe(0);

    const holidayWork = dayOf(result, '2026-03-18');
    expect(holidayWork.classification).toBe('present');
    expect(holidayWork.baseEarned).toBe(0);
    expect(holidayWork.lateMinutes).toBe(0);

    // No deductions anywhere: absences are the only source and the multiplier is 1 there,
    // so check that no penalty line exists for the days above.
    const forWorkedDays = result.deductions.filter((line) =>
      ['2026-03-07', '2026-03-08', '2026-03-18'].includes(line.date ?? ''),
    );
    expect(forWorkedDays).toHaveLength(0);

    // Overtime and allowances only apply on scheduled working days / thresholds.
    const holidayLines = holidayWork.lines.map((line) => line.category);
    expect(holidayLines).not.toContain('late');
    expect(holidayLines).not.toContain('earlyLeave');
    expect(holidayLines).not.toContain('allowance');
    expect(holidayLines).toContain('overtime'); // 540 − 480 − 30 = 30 min
    expect(result.modeSplit.remote.attendedDays).toBe(3);
  });
});

describe('computeSalary — determinism', () => {
  it('returns identical results for identical input and never mutates input', () => {
    const days = fullMonth();
    days[0] = makeRecord('2026-03-02', 'remote', '09:25', '18:15');
    const args = baseInput({
      configs: [
        version('remote', {
          latePenalty: { type: 'perMinute', amount: 0.5 },
          overtimeEnabled: true,
          dailyAllowance: 7,
          absenceMultiplier: 1.25,
        }),
      ],
      days,
      leaves: [leave('2026-03-20', 'annual')],
      adjustments: [adjustment('bonus', 99.99, 'Bonus')],
    });
    const snapshot = JSON.stringify(args);

    const first = computeSalary(args);
    const second = computeSalary(args);

    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify(args)).toBe(snapshot);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });
});

/* ------------------------ per-day overrides & notes ----------------------- */

function meta(date: string, patch: Partial<Omit<DayMeta, 'date' | 'note' | 'updatedAt'>> & { note?: string } = {}): DayMeta {
  return {
    date,
    note: patch.note ?? '',
    updatedAt: '2026-03-01T00:00:00.000Z',
    ...(patch.override ? { override: patch.override } : {}),
  };
}

describe('computeSalary — per-day off override', () => {
  it('excludes an off weekday from the divisor and applies no deduction or absence', () => {
    const date = '2026-03-10'; // Tuesday
    const result = computeSalary(
      baseInput({
        days: fullMonth(),
        dayMeta: [meta(date, { override: 'off' })],
      }),
    );

    expect(result.workingDaysInMonth).toBe(21);
    expect(result.divisorDays).toBe(21);
    expect(result.dailyRate).toBe(roundMoney(2200 / 21, 'nearest'));
    expect(result.presentDays).toBe(21);
    expect(result.absentDays).toBe(0);
    expect(result.totalDeductions).toBe(0);
    expect(result.net).toBe(2200);

    const day = dayOf(result, date);
    expect(day.classification).toBe('off');
    expect(day.isWorkingDay).toBe(false);
    expect(day.workedMinutes).toBe(0);
    expect(day.requiredMinutes).toBe(0);
    expect(day.lines).toHaveLength(0);
  });

  it('wins over a leave record and an attendance record on the same day', () => {
    const date = '2026-03-10';
    const result = computeSalary(
      baseInput({
        days: fullMonth(),
        leaves: [leave(date, 'unpaid')],
        dayMeta: [meta(date, { override: 'off' })],
      }),
    );

    const day = dayOf(result, date);
    expect(day.classification).toBe('off');
    expect(day.lines).toHaveLength(0);
    expect(result.totalDeductions).toBe(0);
    expect(result.unpaidLeaveDays).toBe(0);
    expect(result.leaveDays).toBe(0);
    expect(result.net).toBe(2200);
  });

  it('turns a weekend off without changing the working-day count', () => {
    const result = computeSalary(
      baseInput({
        days: fullMonth(),
        dayMeta: [meta('2026-03-07', { override: 'off' })],
      }),
    );

    expect(result.workingDaysInMonth).toBe(22);
    expect(result.dailyRate).toBe(100);
    expect(result.totalDeductions).toBe(0);
    expect(dayOf(result, '2026-03-07').classification).toBe('off');
    expect(dayOf(result, '2026-03-07').isWorkingDay).toBe(false);
  });

  it('leaves other days untouched when it only carries a note', () => {
    const baseline = computeSalary(baseInput({ days: fullMonth() }));
    const withNote = computeSalary(
      baseInput({
        days: fullMonth(),
        dayMeta: [meta('2026-03-10', { note: 'Worked from the café' })],
      }),
    );

    expect(withNote).toEqual(baseline);
    expect(withNote.net).toBe(2200);
  });
});

describe('computeSalary — per-day deducted override', () => {
  it('deducts exactly one daily rate and keeps the day in the divisor', () => {
    const date = '2026-03-10';
    const result = computeSalary(
      baseInput({
        days: fullMonth(),
        dayMeta: [meta(date, { override: 'deducted' })],
      }),
    );

    expect(result.workingDaysInMonth).toBe(22);
    expect(result.dailyRate).toBe(100);
    expect(result.totalDeductions).toBe(100);
    expect(result.net).toBe(2100);
    expect(result.deductionsByCategory.deducted).toBe(100);

    const day = dayOf(result, date);
    expect(day.classification).toBe('deducted');
    expect(day.isWorkingDay).toBe(true);
    expect(day.workedMinutes).toBe(0);
    expect(day.lines).toHaveLength(1);
    expect(day.lines[0]).toMatchObject({ category: 'deducted', kind: 'deduction', amount: 100 });
    expect(day.deduction).toBe(100);
  });

  it('wins over a leave record and an attendance record without double-counting', () => {
    const date = '2026-03-10';
    const result = computeSalary(
      baseInput({
        days: fullMonth(),
        leaves: [leave(date, 'unpaid')],
        dayMeta: [meta(date, { override: 'deducted' })],
      }),
    );

    expect(result.totalDeductions).toBe(100);
    expect(result.leaveDays).toBe(0);
    expect(result.unpaidLeaveDays).toBe(0);
    expect(result.presentDays).toBe(21);
    expect(dayOf(result, date).lines).toHaveLength(1);
  });

  it('makes a weekend marked as deducted a paid working day in the divisor', () => {
    const date = '2026-03-07'; // Saturday
    const result = computeSalary(
      baseInput({
        days: fullMonth(),
        dayMeta: [meta(date, { override: 'deducted' })],
      }),
    );

    expect(result.workingDaysInMonth).toBe(23);
    expect(result.divisorDays).toBe(23);
    const rate = roundMoney(2200 / 23, 'nearest');
    expect(result.dailyRate).toBe(rate);
    expect(result.totalDeductions).toBe(rate);
    expect(dayOf(result, date).classification).toBe('deducted');
    expect(dayOf(result, date).isWorkingDay).toBe(true);
    expect(result.net).toBe(roundMoney(2200 - rate, 'nearest'));
  });
});

describe('computeSalary — per-day work override', () => {
  it('counts a weekend marked as working in the divisor and treats absence normally', () => {
    const saturday = '2026-03-07';
    const result = computeSalary(
      baseInput({
        days: fullMonth(),
        dayMeta: [meta(saturday, { override: 'work' })],
      }),
    );

    expect(result.workingDaysInMonth).toBe(23);
    expect(result.divisorDays).toBe(23);
    const rate = roundMoney(2200 / 23, 'nearest');
    expect(result.dailyRate).toBe(rate);
    const day = dayOf(result, saturday);
    expect(day.classification).toBe('absent');
    expect(day.isWorkingDay).toBe(true);
    expect(day.lines).toHaveLength(1);
    expect(day.lines[0]?.category).toBe('absence');
    expect(day.deduction).toBe(rate);
    expect(result.absentDays).toBe(1);
    expect(result.net).toBe(roundMoney(2200 - rate, 'nearest'));
  });

  it('pays/attends a weekend marked as working when a full record exists', () => {
    const saturday = '2026-03-07';
    const days = [...fullMonth(), makeRecord(saturday, 'remote', '09:00', '17:00')];
    const result = computeSalary(
      baseInput({
        days,
        dayMeta: [meta(saturday, { override: 'work' })],
      }),
    );

    expect(result.workingDaysInMonth).toBe(23);
    const day = dayOf(result, saturday);
    expect(day.classification).toBe('present');
    expect(day.isWorkingDay).toBe(true);
    expect(day.workedMinutes).toBe(480);
    expect(day.lines).toHaveLength(0);
    expect(result.presentDays).toBe(23);
    expect(result.totalDeductions).toBe(0);
    expect(result.net).toBe(2200);
  });

  it('applies normal absence rules to a holiday marked as working', () => {
    const holidayDate = '2026-03-18';
    const result = computeSalary(
      baseInput({
        holidays: [{ date: holidayDate, name: 'Company day' }],
        dayMeta: [meta(holidayDate, { override: 'work' })],
      }),
    );

    expect(result.workingDaysInMonth).toBe(22);
    expect(result.holidayWeekdays).toBe(0);
    const day = dayOf(result, holidayDate);
    expect(day.classification).toBe('absent');
    expect(day.isWorkingDay).toBe(true);
    expect(day.deduction).toBe(100);
    expect(result.totalDeductions).toBe(22 * 100); // all 22 working days are absent
  });
});

describe('computeSalary — named jobs', () => {
  it('resolves each record config by jobId, not just mode', () => {
    const lateTime = '09:20';
    const days = weekdaysIn(MARCH).map((date) =>
      date === '2026-03-10'
        ? makeRecord(date, 'remote', lateTime, '17:00', { jobId: 'job-a' })
        : makeRecord(date, 'remote', '09:00', '17:00', { jobId: 'job-a' }),
    );
    const result = computeSalary(
      baseInput({
        configs: [
          version('remote', { latePenalty: { type: 'perMinute', amount: 1 } }, '2000-01-01', 'job-a'),
          version('remote', { latePenalty: { type: 'none' } }, '2000-01-01', 'job-b'),
        ],
        days,
      }),
    );

    const day = dayOf(result, '2026-03-10');
    expect(day.classification).toBe('late');
    expect(day.lateMinutes).toBe(10);
    expect(day.lines.map((line) => line.category)).toContain('late');
    expect(day.lines.find((line) => line.category === 'late')?.amount).toBe(10);

    // Same late arrival on a job with no late penalty and a different jobId.
    const relaxedDays = days.map((record) =>
      record.date === '2026-03-10' ? { ...record, jobId: 'job-b' } : record,
    );
    const relaxed = computeSalary(
      baseInput({
        configs: [
          version('remote', { latePenalty: { type: 'perMinute', amount: 1 } }, '2000-01-01', 'job-a'),
          version('remote', { latePenalty: { type: 'none' } }, '2000-01-01', 'job-b'),
        ],
        days: relaxedDays,
      }),
    );
    const relaxedDay = dayOf(relaxed, '2026-03-10');
    expect(relaxedDay.classification).toBe('late');
    expect(relaxedDay.lines).toHaveLength(0);
    expect(relaxed.totalDeductions).toBe(0);
  });

  it('uses the defaultJobId config for working days without a record', () => {
    const missingDate = '2026-03-10';
    const days = weekdaysIn(MARCH)
      .filter((date) => date !== missingDate)
      .map((date) => makeRecord(date, 'remote', '09:00', '17:00', { jobId: 'job-a' }));
    const configs = [
      version('remote', { absenceMultiplier: 1 }, '2000-01-01', 'job-a'),
      version('remote', { absenceMultiplier: 2 }, '2000-01-01', 'job-b'),
    ];

    const underA = computeSalary(baseInput({ configs, days, defaultJobId: 'job-a' }));
    expect(underA.totalDeductions).toBe(100);
    expect(dayOf(underA, missingDate).lines[0]?.amount).toBe(100);

    const underB = computeSalary(baseInput({ configs, days, defaultJobId: 'job-b' }));
    expect(underB.totalDeductions).toBe(200);
    expect(dayOf(underB, missingDate).lines[0]?.amount).toBe(200);
  });

  it('legacy defaultMode still resolves the matching built-in job', () => {
    const result = computeSalary({
      month: MARCH,
      settings: settings(),
      configs: [
        version('remote'),
        version('onsite', { absenceMultiplier: 3 }),
      ],
      days: [],
      holidays: [],
      leaves: [],
      adjustments: [],
      today: AFTER_MARCH,
      defaultMode: 'onsite',
    });

    expect(result.totalDeductions).toBe(22 * 300);
  });
});
