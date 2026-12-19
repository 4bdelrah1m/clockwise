import type { DayCalcResult } from '../../domain/salary/types';
import type { Holiday, LeaveRecord, LeaveType } from '../../domain/types';
import { t, type TranslationKey } from '../../lib/i18n';

export type ChipTone = 'accent' | 'green' | 'orange' | 'red' | 'purple' | 'yellow' | 'gray';

export const LEAVE_LABEL_KEYS: Record<LeaveType, TranslationKey> = {
  paid: 'calendar.leave.paid',
  unpaid: 'calendar.leave.unpaid',
  sick: 'calendar.leave.sick',
  annual: 'calendar.leave.annual',
};

export const LEAVE_SHORT_KEYS: Record<LeaveType, TranslationKey> = {
  paid: 'calendar.leave.paidShort',
  unpaid: 'calendar.leave.unpaidShort',
  sick: 'calendar.leave.sickShort',
  annual: 'calendar.leave.annualShort',
};

/** Chip label + tone describing how a day is classified. */
export function statusDisplay(
  calc: DayCalcResult,
  leave: LeaveRecord | undefined,
  holiday: Holiday | undefined,
): { label: string; tone: ChipTone } {
  switch (calc.classification) {
    case 'present':
      return { label: t('calendar.status.present'), tone: 'green' };
    case 'late':
      return { label: t('calendar.status.late'), tone: 'orange' };
    case 'half-day':
      return { label: t('calendar.status.half-day'), tone: 'orange' };
    case 'absent':
      return { label: t('calendar.status.absent'), tone: 'red' };
    case 'leave':
      return { label: t(LEAVE_LABEL_KEYS[leave?.type ?? 'paid']), tone: 'purple' };
    case 'holiday':
      return { label: holiday?.name ?? t('calendar.holiday'), tone: 'yellow' };
    case 'weekend':
      return { label: t('calendar.weekend'), tone: 'gray' };
    case 'off':
      return { label: t('calendar.status.off'), tone: 'gray' };
    case 'deducted':
      return { label: t('calendar.status.deducted'), tone: 'red' };
    case 'open':
      return { label: t('today.working'), tone: 'accent' };
    case 'future':
      return { label: t('calendar.future'), tone: 'gray' };
    default:
      return { label: '', tone: 'gray' };
  }
}
