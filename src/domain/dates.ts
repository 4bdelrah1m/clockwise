import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  getDaysInMonth,
  isValid,
  parse,
  parseISO,
  startOfWeek,
  subDays,
} from 'date-fns';
import type { WeekStartsOn } from './types';

/** Format a Date as a local YYYY-MM-DD key. */
export function toDateKey(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/** Parse a YYYY-MM-DD key into a local-midnight Date. */
export function fromDateKey(key: string): Date {
  return parseISO(`${key.slice(0, 10)}T00:00:00`);
}

export function isValidDateKey(key: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && isValid(fromDateKey(key));
}

export function todayKey(now: Date = new Date()): string {
  return toDateKey(now);
}

/** YYYY-MM month key. */
export function toMonthKey(date: Date): string {
  return format(date, 'yyyy-MM');
}

export function monthStart(monthKey: string): Date {
  return parse(`${monthKey}-01`, 'yyyy-MM-dd', new Date());
}

export function monthEnd(monthKey: string): Date {
  return endOfMonth(monthStart(monthKey));
}

export function addMonthsToKey(monthKey: string, amount: number): string {
  return toMonthKey(addMonths(monthStart(monthKey), amount));
}

export function daysInMonth(monthKey: string): number {
  return getDaysInMonth(monthStart(monthKey));
}

/** All YYYY-MM-DD keys in a month. */
export function monthDateKeys(monthKey: string): string[] {
  const start = monthStart(monthKey);
  return eachDayOfInterval({ start, end: endOfMonth(start) }).map(toDateKey);
}

/** Calendar grid for a month view. Weeks start on `weekStartsOn`; pads with adjacent days. */
export function monthGrid(monthKey: string, weekStartsOn: WeekStartsOn): string[] {
  const start = monthStart(monthKey);
  const end = endOfMonth(start);
  const gridStart = startOfWeek(start, { weekStartsOn });
  const gridEnd = addDays(startOfWeek(end, { weekStartsOn }), 6);
  return eachDayOfInterval({ start: gridStart, end: gridEnd }).map(toDateKey);
}

/** Day-of-week (0 = Sunday) for a YYYY-MM-DD key. */
export function dayOfWeek(dateKey: string): number {
  return getDay(fromDateKey(dateKey));
}

export function isWeekendDate(dateKey: string, weekendDays: number[]): boolean {
  return weekendDays.includes(dayOfWeek(dateKey));
}

/** Weekday headers for the calendar, respecting the configured week start. */
export function weekDays(weekStartsOn: WeekStartsOn): number[] {
  return Array.from({ length: 7 }, (_, i) => (weekStartsOn + i) % 7);
}

/** Combine a date key and "HH:mm" into a local Date. */
export function atTime(dateKey: string, time: string): Date {
  const [h, m] = time.split(':').map(Number);
  const d = fromDateKey(dateKey);
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return d;
}

/**
 * Build the scheduled start/end instants for a date. If the end time is not
 * after the start time the shift is treated as crossing midnight.
 */
export function shiftWindow(dateKey: string, startTime: string, endTime: string): { start: Date; end: Date } {
  const start = atTime(dateKey, startTime);
  let end = atTime(dateKey, endTime);
  if (end.getTime() <= start.getTime()) end = addDays(end, 1);
  return { start, end };
}

export function diffMinutes(later: Date, earlier: Date): number {
  return Math.round((later.getTime() - earlier.getTime()) / 60000);
}

export function isSameMonthKey(a: Date | string, monthKey: string): boolean {
  const key = typeof a === 'string' ? a : toMonthKey(a);
  return key.slice(0, 7) === monthKey;
}

export function compareDateKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function daysBetween(a: string, b: string): number {
  return differenceInCalendarDays(fromDateKey(b), fromDateKey(a));
}

export function previousDayKey(dateKey: string): string {
  return toDateKey(subDays(fromDateKey(dateKey), 1));
}

export function nextDayKey(dateKey: string): string {
  return toDateKey(addDays(fromDateKey(dateKey), 1));
}

/** ISO-8601 week-based year label, used for leave balance tracking. */
export function yearOf(dateKey: string): number {
  return Number(dateKey.slice(0, 4));
}
