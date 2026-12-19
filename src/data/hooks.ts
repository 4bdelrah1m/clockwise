import { useLiveQuery } from 'dexie-react-hooks';
import { readSettings } from './repositories/settingsRepo';
import { listConfigVersions } from './repositories/configRepo';
import { listJobs } from './repositories/jobRepo';
import { getDay, listDaysForMonth, listOpenDays } from './repositories/dayRepo';
import { getDayMeta, listDayMetaForMonth } from './repositories/dayMetaRepo';
import { listHolidays, listHolidaysForMonth } from './repositories/holidayRepo';
import { listLeavesForMonth, listLeavesForYear } from './repositories/leaveRepo';
import { listAdjustments } from './repositories/adjustmentRepo';
import { getSnapshot, listSnapshots } from './repositories/snapshotRepo';
import type {
  Adjustment,
  AppSettings,
  DayMeta,
  DayRecord,
  Holiday,
  Job,
  LeaveRecord,
  ModeConfigVersion,
} from '../domain/types';
import type { MonthlySnapshot } from '../domain/salary/types';

/**
 * Live settings row. Reads only — seeding is started once from AppBootstrap,
 * because Dexie runs liveQuery queriers in a read-only transaction.
 */
export function useSettings(): AppSettings | undefined {
  return useLiveQuery(() => readSettings(), []);
}

export function useConfigs(): ModeConfigVersion[] | undefined {
  return useLiveQuery(() => listConfigVersions(), []);
}

export function useJobs(): Job[] | undefined {
  return useLiveQuery(() => listJobs(), []);
}

/** undefined while loading, null when the day has no record yet. */
export function useDayRecord(date: string): DayRecord | null | undefined {
  return useLiveQuery(async () => (await getDay(date)) ?? null, [date]);
}

/** undefined while loading, null when the day has no note/override. */
export function useDayMeta(date: string): DayMeta | null | undefined {
  return useLiveQuery(async () => (await getDayMeta(date)) ?? null, [date]);
}

export function useDayMetaForMonth(monthKey: string): DayMeta[] | undefined {
  return useLiveQuery(() => listDayMetaForMonth(monthKey), [monthKey]);
}

export function useOpenDays(): DayRecord[] | undefined {
  return useLiveQuery(() => listOpenDays(), []);
}

export function useHolidays(): Holiday[] | undefined {
  return useLiveQuery(() => listHolidays(), []);
}

export function useDaysForMonth(monthKey: string): DayRecord[] | undefined {
  return useLiveQuery(() => listDaysForMonth(monthKey), [monthKey]);
}

export function useHolidaysForMonth(monthKey: string): Holiday[] | undefined {
  return useLiveQuery(() => listHolidaysForMonth(monthKey), [monthKey]);
}

export function useLeavesForMonth(monthKey: string): LeaveRecord[] | undefined {
  return useLiveQuery(() => listLeavesForMonth(monthKey), [monthKey]);
}

export function useLeavesForYear(year: number): LeaveRecord[] | undefined {
  return useLiveQuery(() => listLeavesForYear(year), [year]);
}

export function useAdjustments(monthKey: string): Adjustment[] | undefined {
  return useLiveQuery(() => listAdjustments(monthKey), [monthKey]);
}

export function useSnapshot(monthKey: string): MonthlySnapshot | null | undefined {
  return useLiveQuery(async () => (await getSnapshot(monthKey)) ?? null, [monthKey]);
}

export function useSnapshots(): MonthlySnapshot[] | undefined {
  return useLiveQuery(() => listSnapshots(), []);
}
