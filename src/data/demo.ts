import { subDays } from 'date-fns';
import { db } from './db';
import {
  CONFIG_EPOCH,
  defaultConfigFor,
  listConfigVersions,
  saveModeConfigVersion,
} from './repositories/configRepo';
import { getSettings, updateSettings } from './repositories/settingsRepo';
import { addHoliday, listHolidays } from './repositories/holidayRepo';
import { listLeaves, setLeave } from './repositories/leaveRepo';
import { listAdjustments, addAdjustment } from './repositories/adjustmentRepo';
import { computeAttendanceMetrics } from '../domain/attendance';
import {
  atTime,
  addMonthsToKey,
  fromDateKey,
  isWeekendDate,
  monthDateKeys,
  toDateKey,
  toMonthKey,
} from '../domain/dates';
import type { DayRecord, ModeConfigValues, WorkMode } from '../domain/types';

const DEMO_SALARY = 5000;

function demoRemoteConfig(): ModeConfigValues {
  return {
    ...defaultConfigFor('remote'),
    graceMinutes: 10,
    latePenalty: { type: 'perMinute', amount: 0.25 },
    earlyLeavePenalty: { type: 'percentDailyRate', percent: 5 },
    absenceMultiplier: 1,
    halfDayThresholdHours: 5,
    halfDayDeductionRatio: 0.5,
    overtimeEnabled: true,
    overtimeThresholdMinutes: 30,
    overtimeMultiplier: 1.5,
    dailyAllowance: 0,
    allowanceOnlyWhenPresent: true,
    minHoursToCountPresent: 2,
  };
}

function demoOnsiteConfig(): ModeConfigValues {
  return {
    ...defaultConfigFor('onsite'),
    graceMinutes: 5,
    latePenalty: { type: 'percentDailyRate', percent: 5 },
    earlyLeavePenalty: { type: 'percentDailyRate', percent: 5 },
    absenceMultiplier: 1,
    halfDayThresholdHours: 5,
    halfDayDeductionRatio: 0.5,
    overtimeEnabled: true,
    overtimeThresholdMinutes: 30,
    overtimeMultiplier: 1.5,
    dailyAllowance: 10,
    allowanceOnlyWhenPresent: true,
    minHoursToCountPresent: 2,
  };
}

/** Pick a weekday around the 18th of the month for the demo holiday. */
function pickDemoHolidayDate(monthKey: string, weekendDays: number[]): string | null {
  for (let day = 18; day <= 24; day += 1) {
    const key = `${monthKey}-${String(day).padStart(2, '0')}`;
    if (!isWeekendDate(key, weekendDays)) return key;
  }
  return null;
}

export interface DemoResult {
  days: number;
  leaves: number;
  adjustments: number;
  holiday: boolean;
  configs: boolean;
}

/**
 * Deterministic sample data: fills last month and this month up to yesterday
 * with attendance, leave and adjustments. Today is left open so check-in can be
 * tried immediately. Existing records are never overwritten.
 */
export async function loadDemoData(now: Date = new Date()): Promise<DemoResult> {
  const today = toDateKey(now);
  const currentMonth = toMonthKey(now);
  const previousMonth = addMonthsToKey(currentMonth, -1);
  const yesterday = toDateKey(subDays(fromDateKey(today), 1));

  const settings = await updateSettingsIfSalaryMissing();

  // Only install demo rules when the user has not customised configs yet.
  const existingConfigs = await listConfigVersions();
  const untouched = existingConfigs.every((version) => version.effectiveFrom === CONFIG_EPOCH);
  const demoStart = `${previousMonth}-01`;
  if (untouched) {
    await saveModeConfigVersion('remote', 'remote', demoRemoteConfig(), demoStart);
    await saveModeConfigVersion('onsite', 'onsite', demoOnsiteConfig(), demoStart);
  }
  const remoteValues = untouched
    ? demoRemoteConfig()
    : (existingConfigs.find((v) => v.jobId === 'remote')?.values ?? demoRemoteConfig());
  const onsiteValues = untouched
    ? demoOnsiteConfig()
    : (existingConfigs.find((v) => v.jobId === 'onsite')?.values ?? demoOnsiteConfig());

  const result: DemoResult = { days: 0, leaves: 0, adjustments: 0, holiday: false, configs: untouched };

  // Holiday in the current month.
  const holidays = await listHolidays();
  const holidayDate = pickDemoHolidayDate(currentMonth, settings.weekendDays);
  if (holidayDate && !holidays.some((holiday) => holiday.date === holidayDate)) {
    try {
      await addHoliday({ date: holidayDate, name: 'Demo Day' });
      result.holiday = true;
    } catch {
      // A holiday on that date appeared concurrently; fine.
    }
  }
  const holidayKeys = new Set([...holidays.map((h) => h.date), ...(result.holiday && holidayDate ? [holidayDate] : [])]);

  const existingDays = new Set((await db.dayRecords.toArray()).map((record) => record.date));
  const existingLeaves = new Set((await listLeaves()).map((leave) => leave.date));

  const dates = [...monthDateKeys(previousMonth), ...monthDateKeys(currentMonth)].filter(
    (date) => date <= yesterday,
  );

  const newDays: DayRecord[] = [];
  const newLeaves: { date: string; type: 'annual' | 'sick' | 'unpaid'; note: string }[] = [];
  let workIndex = 0;

  for (const date of dates) {
    if (isWeekendDate(date, settings.weekendDays)) continue;
    if (holidayKeys.has(date)) continue;
    const i = workIndex;
    workIndex += 1;
    if (existingDays.has(date) || existingLeaves.has(date)) continue;

    // Leave pattern.
    if (i % 17 === 8) {
      newLeaves.push({ date, type: 'annual', note: 'Demo: annual leave' });
      continue;
    }
    if (i % 23 === 15) {
      newLeaves.push({ date, type: 'sick', note: 'Demo: sick leave' });
      continue;
    }
    if (i % 19 === 11) {
      newLeaves.push({ date, type: 'unpaid', note: 'Demo: personal leave' });
      continue;
    }
    // Absence pattern: simply no record.
    if (i % 13 === 6) continue;

    const mode: WorkMode = i % 3 === 0 ? 'onsite' : 'remote';
    const config = mode === 'onsite' ? onsiteValues : remoteValues;

    let checkIn: Date;
    let checkOut: Date;
    if (i % 29 === 21) {
      // Half day.
      checkIn = atTime(date, config.startTime);
      checkOut = atTime(date, '13:00');
    } else if (i % 7 === 3) {
      // Overtime day.
      checkIn = atTime(date, '08:56');
      checkOut = atTime(date, '18:47');
    } else if (i % 4 === 0) {
      // Late arrival (beyond grace).
      const lateMinutes = 22 + (i % 3) * 6;
      const [h, m] = config.startTime.split(':').map(Number);
      checkIn = atTime(date, config.startTime);
      checkIn.setHours((h ?? 9) + Math.floor(((m ?? 0) + lateMinutes) / 60), ((m ?? 0) + lateMinutes) % 60);
      checkOut = atTime(date, config.endTime);
    } else {
      // Normal day with small natural variation.
      checkIn = atTime(date, config.startTime);
      checkIn.setMinutes(checkIn.getMinutes() - 3 + (i % 4));
      checkOut = atTime(date, config.endTime);
      checkOut.setMinutes(checkOut.getMinutes() + (i % 5));
    }

    const metrics = computeAttendanceMetrics({ date, checkIn, checkOut, config });
    const note =
      mode === 'remote' && i % 5 === 1
        ? 'Demo: focused on sprint tasks and code review'
        : mode === 'onsite' && i % 6 === 2
          ? 'Demo: office day — team planning'
          : '';
    newDays.push({
      date,
      jobId: mode,
      mode,
      checkIn: checkIn.toISOString(),
      checkOut: checkOut.toISOString(),
      status: metrics.status,
      workedMinutes: metrics.workedMinutes,
      note,
      isManual: false,
      location: null,
      audit: 'demo',
      updatedAt: checkOut.toISOString(),
    });
  }

  if (newDays.length > 0) await db.dayRecords.bulkPut(newDays);
  result.days = newDays.length;

  for (const leave of newLeaves) {
    await setLeave(leave);
    result.leaves += 1;
  }

  // Demo adjustments for the current month (once).
  const adjustments = await listAdjustments(currentMonth);
  const hasDemoAdjustment = adjustments.some((adjustment) => adjustment.reason.startsWith('Demo:'));
  if (!hasDemoAdjustment) {
    await addAdjustment({
      month: currentMonth,
      kind: 'bonus',
      amount: 150,
      reason: 'Demo: project completion bonus',
    });
    await addAdjustment({
      month: currentMonth,
      kind: 'deduction',
      amount: 25,
      reason: 'Demo: equipment fee',
    });
    result.adjustments = 2;
  }

  return result;
}

async function updateSettingsIfSalaryMissing() {
  const current = await getSettings();
  if (current.baseSalary > 0) return current;
  return updateSettings({ baseSalary: DEMO_SALARY, currency: 'USD' });
}
