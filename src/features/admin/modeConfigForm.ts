import { modeConfigValuesSchema } from '../../data/schemas';
import type { ModeConfigValues, PenaltyRule, WorkMode } from '../../domain/types';
import type { TranslationKey } from '../../lib/i18n';

export type PenaltyType = PenaltyRule['type'];

export interface ModeConfigDraft {
  startTime: string;
  endTime: string;
  requiredHours: string;
  graceMinutes: string;
  latePenaltyType: PenaltyType;
  latePenaltyValue: string;
  earlyLeavePenaltyType: PenaltyType;
  earlyLeavePenaltyValue: string;
  absenceMultiplier: string;
  halfDayThresholdHours: string;
  halfDayDeductionRatio: string;
  overtimeEnabled: boolean;
  overtimeThresholdMinutes: string;
  overtimeMultiplier: string;
  dailyAllowance: string;
  allowanceOnlyWhenPresent: boolean;
  minHoursToCountPresent: string;
  geofenceEnabled: boolean;
  geofenceRequire: boolean;
  geofenceLatitude: string;
  geofenceLongitude: string;
  geofenceRadius: string;
}

export type DraftField = keyof ModeConfigDraft | 'form';
export type DraftErrors = Partial<Record<DraftField, TranslationKey>>;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function penaltyTypeLabelKey(type: PenaltyType): TranslationKey {
  switch (type) {
    case 'none':
      return 'admin.config.penalty.none';
    case 'perMinute':
      return 'admin.config.penalty.perMinute';
    case 'perHour':
      return 'admin.config.penalty.perHour';
    case 'fixed':
      return 'admin.config.penalty.fixed';
    case 'percentDailyRate':
      return 'admin.config.penalty.percentDailyRate';
  }
}

export const PENALTY_TYPES: PenaltyType[] = [
  'none',
  'perMinute',
  'perHour',
  'fixed',
  'percentDailyRate',
];

function penaltyValueToDraft(rule: PenaltyRule): string {
  switch (rule.type) {
    case 'none':
      return '';
    case 'percentDailyRate':
      return String(rule.percent);
    default:
      return String(rule.amount);
  }
}

export function toDraft(values: ModeConfigValues): ModeConfigDraft {
  const geofence = values.geofence;
  return {
    startTime: values.startTime,
    endTime: values.endTime,
    requiredHours: String(values.requiredHours),
    graceMinutes: String(values.graceMinutes),
    latePenaltyType: values.latePenalty.type,
    latePenaltyValue: penaltyValueToDraft(values.latePenalty),
    earlyLeavePenaltyType: values.earlyLeavePenalty.type,
    earlyLeavePenaltyValue: penaltyValueToDraft(values.earlyLeavePenalty),
    absenceMultiplier: String(values.absenceMultiplier),
    halfDayThresholdHours: String(values.halfDayThresholdHours),
    halfDayDeductionRatio: String(values.halfDayDeductionRatio),
    overtimeEnabled: values.overtimeEnabled,
    overtimeThresholdMinutes: String(values.overtimeThresholdMinutes),
    overtimeMultiplier: String(values.overtimeMultiplier),
    dailyAllowance: String(values.dailyAllowance),
    allowanceOnlyWhenPresent: values.allowanceOnlyWhenPresent,
    minHoursToCountPresent: String(values.minHoursToCountPresent),
    geofenceEnabled: geofence?.enabled ?? false,
    geofenceRequire: geofence?.requireInside ?? false,
    geofenceLatitude: geofence ? String(geofence.latitude) : '0',
    geofenceLongitude: geofence ? String(geofence.longitude) : '0',
    geofenceRadius: String(geofence?.radiusMeters ?? 150),
  };
}

function toNumber(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === '') return Number.NaN;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.NaN;
}

function parsePenalty(
  type: PenaltyType,
  raw: string,
  field: 'latePenaltyValue' | 'earlyLeavePenaltyValue',
  errors: DraftErrors,
): PenaltyRule | null {
  if (type === 'none') return { type: 'none' };
  const value = toNumber(raw);
  if (type === 'percentDailyRate') {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      errors[field] = 'admin.config.err.percent';
      return null;
    }
    return { type, percent: value };
  }
  if (!Number.isFinite(value) || value < 0) {
    errors[field] = 'admin.config.err.nonNegative';
    return null;
  }
  if (type === 'perMinute') return { type, amount: value };
  if (type === 'perHour') return { type, amount: value };
  return { type: 'fixed', amount: value };
}

/** Validate the draft and convert it to a schema-checked config. */
export function validateModeDraft(
  draft: ModeConfigDraft,
  mode: WorkMode,
): { values: ModeConfigValues | null; errors: DraftErrors } {
  const errors: DraftErrors = {};

  if (!TIME_RE.test(draft.startTime)) errors.startTime = 'admin.config.err.startTime';
  if (!TIME_RE.test(draft.endTime)) errors.endTime = 'admin.config.err.endTime';

  const requiredHours = toNumber(draft.requiredHours);
  if (!Number.isFinite(requiredHours) || requiredHours <= 0 || requiredHours > 24) {
    errors.requiredHours = 'admin.config.err.hours';
  }

  const grace = toNumber(draft.graceMinutes);
  if (!Number.isInteger(grace) || grace < 0 || grace > 720) {
    errors.graceMinutes = 'admin.config.err.minutes';
  }

  const latePenalty = parsePenalty(
    draft.latePenaltyType,
    draft.latePenaltyValue,
    'latePenaltyValue',
    errors,
  );
  const earlyLeavePenalty = parsePenalty(
    draft.earlyLeavePenaltyType,
    draft.earlyLeavePenaltyValue,
    'earlyLeavePenaltyValue',
    errors,
  );

  const absenceMultiplier = toNumber(draft.absenceMultiplier);
  if (!Number.isFinite(absenceMultiplier) || absenceMultiplier < 0 || absenceMultiplier > 30) {
    errors.absenceMultiplier = 'admin.config.err.nonNegative';
  }

  const halfDayThresholdHours = toNumber(draft.halfDayThresholdHours);
  if (
    !Number.isFinite(halfDayThresholdHours) ||
    halfDayThresholdHours < 0 ||
    halfDayThresholdHours > 24
  ) {
    errors.halfDayThresholdHours = 'admin.config.err.nonNegative';
  }

  const halfDayDeductionRatio = toNumber(draft.halfDayDeductionRatio);
  if (
    !Number.isFinite(halfDayDeductionRatio) ||
    halfDayDeductionRatio < 0 ||
    halfDayDeductionRatio > 1
  ) {
    errors.halfDayDeductionRatio = 'admin.config.err.range';
  }

  const overtimeThresholdMinutes = toNumber(draft.overtimeThresholdMinutes);
  if (
    !Number.isInteger(overtimeThresholdMinutes) ||
    overtimeThresholdMinutes < 0 ||
    overtimeThresholdMinutes > 1440
  ) {
    errors.overtimeThresholdMinutes = 'admin.config.err.minutes';
  }

  const overtimeMultiplier = toNumber(draft.overtimeMultiplier);
  if (!Number.isFinite(overtimeMultiplier) || overtimeMultiplier < 0 || overtimeMultiplier > 20) {
    errors.overtimeMultiplier = 'admin.config.err.nonNegative';
  }

  const dailyAllowance = toNumber(draft.dailyAllowance);
  if (!Number.isFinite(dailyAllowance) || dailyAllowance < 0 || dailyAllowance > 1_000_000) {
    errors.dailyAllowance = 'admin.config.err.nonNegative';
  }

  const minHoursToCountPresent = toNumber(draft.minHoursToCountPresent);
  if (
    !Number.isFinite(minHoursToCountPresent) ||
    minHoursToCountPresent < 0 ||
    minHoursToCountPresent > 24
  ) {
    errors.minHoursToCountPresent = 'admin.config.err.nonNegative';
  }

  let geofence: ModeConfigValues['geofence'];
  if (mode === 'onsite') {
    const latitude = toNumber(draft.geofenceLatitude);
    const longitude = toNumber(draft.geofenceLongitude);
    const radiusMeters = toNumber(draft.geofenceRadius);
    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180
    ) {
      errors.geofenceLatitude = 'admin.config.err.geo';
      errors.geofenceLongitude = 'admin.config.err.geo';
    }
    if (!Number.isFinite(radiusMeters) || radiusMeters < 10 || radiusMeters > 100_000) {
      errors.geofenceRadius = 'admin.config.err.radius';
    }
    if (!errors.geofenceLatitude && !errors.geofenceLongitude && !errors.geofenceRadius) {
      geofence = {
        enabled: draft.geofenceEnabled,
        requireInside: draft.geofenceRequire,
        latitude,
        longitude,
        radiusMeters,
      };
    }
  }

  if (Object.keys(errors).length > 0 || !latePenalty || !earlyLeavePenalty) {
    return { values: null, errors };
  }

  const candidate: ModeConfigValues = {
    startTime: draft.startTime,
    endTime: draft.endTime,
    requiredHours,
    graceMinutes: grace,
    latePenalty,
    earlyLeavePenalty,
    absenceMultiplier,
    halfDayThresholdHours,
    halfDayDeductionRatio,
    overtimeEnabled: draft.overtimeEnabled,
    overtimeThresholdMinutes,
    overtimeMultiplier,
    dailyAllowance,
    allowanceOnlyWhenPresent: draft.allowanceOnlyWhenPresent,
    minHoursToCountPresent,
    ...(geofence ? { geofence } : {}),
  };

  const parsed = modeConfigValuesSchema.safeParse(candidate);
  if (!parsed.success) {
    return { values: null, errors: { form: 'admin.config.invalid' } };
  }
  return { values: parsed.data, errors };
}
