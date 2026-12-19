import { addDays, parseISO } from 'date-fns';
import type { DayClassification, DayStatus, ModeConfigValues } from './types';
import { shiftWindow } from './dates';

export interface AttendanceMetrics {
  scheduledStart: Date;
  scheduledEnd: Date;
  requiredMinutes: number;
  workedMinutes: number;
  /** Minutes after start time, before grace is applied. */
  rawLateMinutes: number;
  /** Minutes counted as late after the grace period. */
  lateMinutes: number;
  earlyLeaveMinutes: number;
  /** Extra minutes before the overtime multiplier starts. */
  overtimeThresholdMinutes: number;
  /** Paid overtime minutes (only when overtime is enabled and beyond threshold). */
  overtimeMinutes: number;
  isLate: boolean;
  isEarlyLeave: boolean;
  isOpen: boolean;
  isOvertime: boolean;
  status: DayStatus;
  classification: DayClassification;
}

/**
 * Derive the status of a day from the raw worked minutes.
 *  - below the minimum-present threshold  -> absent
 *  - below the half-day threshold         -> half-day
 *  - otherwise late when lateMinutes > 0, else present
 */
export function deriveDayStatus(
  workedMinutes: number,
  lateMinutes: number,
  config: Pick<ModeConfigValues, 'minHoursToCountPresent' | 'halfDayThresholdHours'>,
): DayStatus {
  const minPresent = Math.round(config.minHoursToCountPresent * 60);
  const halfDay = Math.round(config.halfDayThresholdHours * 60);
  if (workedMinutes < minPresent) return 'absent';
  if (workedMinutes < halfDay) return 'half-day';
  return lateMinutes > 0 ? 'late' : 'present';
}

/** Compute lateness in minutes after the grace period has been consumed. */
export function computeLateMinutes(checkIn: Date, dateKey: string, config: ModeConfigValues): number {
  const { start } = shiftWindow(dateKey, config.startTime, config.endTime);
  const raw = Math.max(0, Math.round((checkIn.getTime() - start.getTime()) / 60000));
  return Math.max(0, raw - config.graceMinutes);
}

export function computeScheduledWindow(
  dateKey: string,
  config: Pick<ModeConfigValues, 'startTime' | 'endTime'>,
): { start: Date; end: Date } {
  return shiftWindow(dateKey, config.startTime, config.endTime);
}

/**
 * Pure attendance calculation. For an open session pass `checkOut: null` and a
 * `now` Date; the worked time, overtime preview and late status are live.
 */
export function computeAttendanceMetrics(params: {
  date: string;
  checkIn: Date;
  checkOut: Date | null;
  config: ModeConfigValues;
  now?: Date;
}): AttendanceMetrics {
  const { date, checkIn, checkOut, config } = params;
  const now = params.now ?? new Date();
  const { start, end } = computeScheduledWindow(date, config);
  const requiredMinutes = Math.round(config.requiredHours * 60);
  const isOpen = checkOut === null;
  const out = checkOut ?? now;

  // Guard against clock skew: worked time can never be negative.
  const workedMinutes = Math.max(0, Math.round((out.getTime() - checkIn.getTime()) / 60000));
  const rawLateMinutes = Math.max(0, Math.round((checkIn.getTime() - start.getTime()) / 60000));
  const lateMinutes = Math.max(0, rawLateMinutes - config.graceMinutes);

  // Early leave is only judged once the session is closed. For an open session
  // the user may simply not have reached the end of the shift yet.
  const earlyLeaveMinutes = isOpen ? 0 : Math.max(0, Math.round((end.getTime() - out.getTime()) / 60000));

  const overtimeThresholdMinutes = config.overtimeEnabled
    ? Math.max(0, config.overtimeThresholdMinutes)
    : Number.POSITIVE_INFINITY;
  const overtimeMinutes = config.overtimeEnabled
    ? Math.max(0, workedMinutes - requiredMinutes - overtimeThresholdMinutes)
    : 0;

  const status = deriveDayStatus(workedMinutes, lateMinutes, config);
  const classification: DayClassification = isOpen
    ? 'open'
    : workedMinutes < Math.round(config.minHoursToCountPresent * 60)
      ? 'absent'
      : workedMinutes < Math.round(config.halfDayThresholdHours * 60)
        ? 'half-day'
        : lateMinutes > 0
          ? 'late'
          : 'present';

  return {
    scheduledStart: start,
    scheduledEnd: end,
    requiredMinutes,
    workedMinutes,
    rawLateMinutes,
    lateMinutes,
    earlyLeaveMinutes,
    overtimeThresholdMinutes: config.overtimeEnabled ? config.overtimeThresholdMinutes : 0,
    overtimeMinutes,
    isLate: lateMinutes > 0,
    isEarlyLeave: earlyLeaveMinutes > 0,
    isOpen,
    isOvertime: workedMinutes > requiredMinutes,
    status,
    classification,
  };
}

/**
 * Expected end time for someone still on the clock: the scheduled end, or
 * check-in + required hours when they arrived late enough to push it later.
 */
export function expectedEndForOpenSession(params: {
  date: string;
  checkIn: Date;
  config: ModeConfigValues;
}): Date {
  const { start, end } = computeScheduledWindow(params.date, params.config);
  const requiredMinutes = Math.round(params.config.requiredHours * 60);
  const byWork = new Date(params.checkIn.getTime() + requiredMinutes * 60000);
  const candidate = byWork.getTime() > end.getTime() ? byWork : end;
  // Never earlier than the scheduled start (e.g. checked in very early).
  return candidate.getTime() < start.getTime() ? start : candidate;
}

/** Resolve an overnight check-out date: if the stored end falls before the start, roll forward. */
export function normalizeInterval(checkIn: Date, checkOut: Date): { checkIn: Date; checkOut: Date } {
  if (checkOut.getTime() < checkIn.getTime()) {
    return { checkIn: parseISO(checkIn.toISOString()), checkOut: addDays(checkOut, 1) };
  }
  return { checkIn, checkOut };
}
