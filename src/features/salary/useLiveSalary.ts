import { useMemo } from 'react';
import {
  useAdjustments,
  useConfigs,
  useDayMetaForMonth,
  useDaysForMonth,
  useHolidaysForMonth,
  useLeavesForMonth,
  useSettings,
} from '../../data/hooks';
import { todayKey } from '../../domain/dates';
import { computeSalary } from '../../domain/salary/engine';
import type { SalaryResult } from '../../domain/salary/types';
import type {
  Adjustment,
  AppSettings,
  DayMeta,
  DayRecord,
  Holiday,
  LeaveRecord,
  ModeConfigVersion,
} from '../../domain/types';

export interface LiveSalaryState {
  loading: boolean;
  result: SalaryResult | undefined;
  settings: AppSettings | undefined;
  configs: ModeConfigVersion[] | undefined;
  days: DayRecord[] | undefined;
  leaves: LeaveRecord[] | undefined;
  holidays: Holiday[] | undefined;
  adjustments: Adjustment[] | undefined;
  meta: DayMeta[] | undefined;
}

/**
 * Compute the live (unlocked) salary result for a month from IndexedDB data.
 * The engine is pure, so this stays cheap and always agrees with the Calendar.
 */
export function useLiveSalary(monthKey: string): LiveSalaryState {
  const settings = useSettings();
  const configs = useConfigs();
  const days = useDaysForMonth(monthKey);
  const holidays = useHolidaysForMonth(monthKey);
  const leaves = useLeavesForMonth(monthKey);
  const adjustments = useAdjustments(monthKey);
  const meta = useDayMetaForMonth(monthKey);

  const result = useMemo(() => {
    if (!settings || !configs || !days || !holidays || !leaves || !adjustments || !meta) {
      return undefined;
    }
    return computeSalary({
      month: monthKey,
      settings,
      configs,
      days,
      holidays,
      leaves,
      adjustments,
      dayMeta: meta,
      today: todayKey(),
      defaultJobId: settings.activeJobId,
      defaultMode: settings.activeMode,
    });
  }, [monthKey, settings, configs, days, holidays, leaves, adjustments, meta]);

  return {
    loading: result === undefined,
    result,
    settings,
    configs,
    days,
    leaves,
    holidays,
    adjustments,
    meta,
  };
}
