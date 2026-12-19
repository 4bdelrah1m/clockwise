import { z } from 'zod';
import type {
  Adjustment,
  AppSettings,
  BackupFile,
  DayLocation,
  DayMeta,
  DayRecord,
  GeofenceConfig,
  Holiday,
  Job,
  LeaveRecord,
  ModeConfigValues,
  ModeConfigVersion,
  PenaltyRule,
  SharedConfig,
} from '../domain/types';
import type {
  DayCalcResult,
  ModeSplit,
  MoneyLine,
  MonthlySnapshot,
  SalaryResult,
} from '../domain/salary/types';

export type ModeConfigVersionV1 = Omit<ModeConfigVersion, 'jobId'>;
export type DayRecordV1 = Omit<DayRecord, 'jobId'>;
export type AppSettingsV1 = Omit<AppSettings, 'activeJobId'>;
export type MonthlySnapshotV1 = Omit<MonthlySnapshot, 'configs'> & {
  configs: ModeConfigVersionV1[];
};
export interface BackupFileV1 {
  app: 'clockwise';
  formatVersion: 1;
  exportedAt: string;
  settings: AppSettingsV1 | null;
  modeConfigs: ModeConfigVersionV1[];
  holidays: Holiday[];
  dayRecords: DayRecordV1[];
  leaves: LeaveRecord[];
  adjustments: Adjustment[];
  monthlySnapshots: MonthlySnapshotV1[];
}

const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00`);
    return !Number.isNaN(date.getTime()) && value === `${value}`;
  }, 'Invalid date');
export const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');

const finite = z.number().finite();
const nonNegative = finite.min(0);
const positive = finite.positive();
const intNonNegative = z.number().int().min(0);

export const penaltyRuleSchema: z.ZodType<PenaltyRule> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('perMinute'), amount: nonNegative }),
  z.object({ type: z.literal('perHour'), amount: nonNegative }),
  z.object({ type: z.literal('fixed'), amount: nonNegative }),
  z.object({ type: z.literal('percentDailyRate'), percent: finite.min(0).max(100) }),
]);

export const dailyRateFormulaSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('workingDays') }),
  z.object({ type: z.literal('fixed30') }),
  z.object({ type: z.literal('customDays'), days: positive.max(366) }),
]);

export const geofenceSchema: z.ZodType<GeofenceConfig> = z.object({
  enabled: z.boolean(),
  requireInside: z.boolean(),
  latitude: finite.min(-90).max(90),
  longitude: finite.min(-180).max(180),
  radiusMeters: finite.min(10).max(100000),
});

export const modeConfigValuesSchema: z.ZodType<ModeConfigValues> = z.object({
  startTime: timeString,
  endTime: timeString,
  requiredHours: z.number().int().min(0).max(24),
  graceMinutes: intNonNegative.max(720),
  latePenalty: penaltyRuleSchema,
  earlyLeavePenalty: penaltyRuleSchema,
  absenceMultiplier: nonNegative.max(30),
  halfDayThresholdHours: nonNegative.max(24),
  halfDayDeductionRatio: finite.min(0).max(1),
  overtimeEnabled: z.boolean(),
  overtimeThresholdMinutes: intNonNegative.max(1440),
  overtimeMultiplier: nonNegative.max(20),
  dailyAllowance: nonNegative.max(1_000_000),
  allowanceOnlyWhenPresent: z.boolean(),
  minHoursToCountPresent: nonNegative.max(24),
  geofence: geofenceSchema.optional(),
});

export const jobSchema: z.ZodType<Job> = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(60),
  mode: z.enum(['remote', 'onsite']),
  createdAt: z.string().min(1),
});

export const dayOverrideSchema = z.enum(['work', 'off', 'deducted']);

export const dayMetaSchema: z.ZodType<DayMeta> = z.object({
  date: dateKeySchema,
  override: dayOverrideSchema.optional(),
  note: z.string().max(2000),
  updatedAt: z.string().min(1),
});

const modeConfigVersionV1Schema: z.ZodType<ModeConfigVersionV1> = z.object({
  id: z.number().int().nonnegative().optional(),
  mode: z.enum(['remote', 'onsite']),
  effectiveFrom: dateKeySchema,
  createdAt: z.string().min(1),
  values: modeConfigValuesSchema,
});

export const modeConfigVersionSchema: z.ZodType<ModeConfigVersion> = z.object({
  id: z.number().int().nonnegative().optional(),
  jobId: z.string().trim().min(1).max(64),
  mode: z.enum(['remote', 'onsite']),
  effectiveFrom: dateKeySchema,
  createdAt: z.string().min(1),
  values: modeConfigValuesSchema,
});

const sharedConfigFields = {
  baseSalary: nonNegative,
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code'),
  locale: z.string().min(2).max(35),
  dateFormat: z.string().min(1),
  dailyRateFormula: dailyRateFormulaSchema,
  rounding: z.enum(['none', 'nearest', 'up', 'down']),
  weekStartsOn: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  weekendDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  annualLeaveBalance: nonNegative.max(366),
  sickLeaveBalance: nonNegative.max(366),
};

const sharedConfigObject = z.object(sharedConfigFields);

export const sharedConfigSchema: z.ZodType<SharedConfig> = sharedConfigObject;

const appSettingsBaseFields = {
  ...sharedConfigFields,
  id: z.literal('app'),
  theme: z.enum(['dark', 'light', 'system']),
  pinHash: z.string().nullable(),
  pinSalt: z.string().nullable(),
  pinIterations: z.number().int().min(1000),
  pinLength: z.number().int().min(4).max(6).nullable(),
  onboardingComplete: z.boolean(),
  activeMode: z.enum(['remote', 'onsite']),
  schemaVersion: z.number().int().min(1),
  fullName: z.string().min(1).max(100),
  profileImage: z.string().nullable(),
};

const appSettingsV1Schema: z.ZodType<AppSettingsV1> = z.object(appSettingsBaseFields);

export const appSettingsSchema: z.ZodType<AppSettings> = z.object({
  ...appSettingsBaseFields,
  activeJobId: z.string().trim().min(1).max(64),
});

export const holidaySchema: z.ZodType<Holiday> = z.object({
  id: z.number().int().nonnegative().optional(),
  date: dateKeySchema,
  name: z.string().trim().min(1).max(80),
});

export const dayLocationSchema: z.ZodType<DayLocation> = z.object({
  latitude: finite.min(-90).max(90),
  longitude: finite.min(-180).max(180),
  accuracy: nonNegative.optional(),
});

const dayRecordBaseFields = {
  date: dateKeySchema,
  mode: z.enum(['remote', 'onsite']),
  checkIn: z.string().min(1).nullable(),
  checkOut: z.string().min(1).nullable(),
  status: z.enum(['present', 'late', 'half-day', 'absent', 'leave']),
  workedMinutes: intNonNegative,
  note: z.string().max(2000),
  isManual: z.boolean(),
  location: dayLocationSchema.nullable().optional(),
  audit: z.string().max(200).optional(),
  updatedAt: z.string().min(1),
};

const dayRecordV1Schema: z.ZodType<DayRecordV1> = z.object(dayRecordBaseFields);

export const dayRecordSchema: z.ZodType<DayRecord> = z.object({
  ...dayRecordBaseFields,
  jobId: z.string().trim().min(1).max(64).optional(),
});

export const leaveRecordSchema: z.ZodType<LeaveRecord> = z.object({
  id: z.number().int().nonnegative().optional(),
  date: dateKeySchema,
  type: z.enum(['paid', 'unpaid', 'sick', 'annual']),
  note: z.string().max(500).optional(),
  createdAt: z.string().min(1),
});

export const adjustmentSchema: z.ZodType<Adjustment> = z.object({
  id: z.number().int().nonnegative().optional(),
  month: monthKeySchema,
  kind: z.enum(['bonus', 'deduction']),
  amount: positive,
  reason: z.string().trim().min(1).max(200),
  createdAt: z.string().min(1),
});

const moneyCategorySchema = z.enum([
  'absence',
  'late',
  'earlyLeave',
  'halfDay',
  'unpaidLeave',
  'deducted',
  'overtime',
  'allowance',
  'adjustment',
  'other',
]);

export const moneyLineSchema: z.ZodType<MoneyLine> = z.object({
  id: z.string(),
  category: moneyCategorySchema,
  kind: z.enum(['deduction', 'addition']),
  label: z.string(),
  reason: z.string(),
  amount: nonNegative,
  date: z.string().optional(),
  meta: z.record(z.union([z.string(), z.number()])).optional(),
});

const dayClassificationSchema = z.enum([
  'present',
  'late',
  'half-day',
  'absent',
  'leave',
  'holiday',
  'weekend',
  'off',
  'deducted',
  'future',
  'open',
]);

export const dayCalcResultSchema: z.ZodType<DayCalcResult> = z.object({
  date: z.string(),
  classification: dayClassificationSchema,
  mode: z.enum(['remote', 'onsite']).optional(),
  isWorkingDay: z.boolean(),
  workedMinutes: nonNegative,
  requiredMinutes: nonNegative,
  lateMinutes: nonNegative,
  earlyLeaveMinutes: nonNegative,
  overtimeMinutes: nonNegative,
  baseEarned: nonNegative,
  addition: nonNegative,
  deduction: nonNegative,
  netImpact: finite,
  lines: z.array(moneyLineSchema),
});

const modeSplitSchema: z.ZodType<ModeSplit> = z.object({
  mode: z.enum(['remote', 'onsite']),
  attendedDays: nonNegative,
  dayEquivalents: nonNegative,
  workedMinutes: nonNegative,
  requiredMinutes: nonNegative,
  overtimeMinutes: nonNegative,
  baseEarned: nonNegative,
  allowances: nonNegative,
  overtimePay: nonNegative,
  earned: nonNegative,
  deducted: nonNegative,
});

const categoryTotalsSchema = z.object({
  absence: nonNegative.optional(),
  late: nonNegative.optional(),
  earlyLeave: nonNegative.optional(),
  halfDay: nonNegative.optional(),
  unpaidLeave: nonNegative.optional(),
  deducted: nonNegative.optional(),
  overtime: nonNegative.optional(),
  allowance: nonNegative.optional(),
  adjustment: nonNegative.optional(),
  other: nonNegative.optional(),
});

export const salaryResultSchema: z.ZodType<SalaryResult> = z.object({
  month: monthKeySchema,
  currency: z.string(),
  baseSalary: nonNegative,
  dailyRate: nonNegative,
  divisorDays: nonNegative,
  divisorSource: z.enum(['workingDays', 'fixed30', 'customDays']),
  workingDaysInMonth: intNonNegative,
  calendarDaysInMonth: intNonNegative,
  presentDays: intNonNegative,
  lateDays: intNonNegative,
  halfDays: intNonNegative,
  absentDays: intNonNegative,
  leaveDays: intNonNegative,
  paidLeaveDays: intNonNegative,
  unpaidLeaveDays: intNonNegative,
  holidayWeekdays: intNonNegative,
  weekendDays: intNonNegative,
  totalWorkedMinutes: nonNegative,
  totalRequiredMinutes: nonNegative,
  overtimeMinutes: nonNegative,
  totalDeductions: nonNegative,
  totalAdditions: nonNegative,
  net: finite,
  deductions: z.array(moneyLineSchema),
  additions: z.array(moneyLineSchema),
  days: z.array(dayCalcResultSchema),
  modeSplit: z.object({ remote: modeSplitSchema, onsite: modeSplitSchema }),
  leaveSummary: z.object({
    paid: z.object({ days: intNonNegative, paid: z.boolean() }),
    unpaid: z.object({ days: intNonNegative, paid: z.boolean() }),
    sick: z.object({ days: intNonNegative, paid: z.boolean() }),
    annual: z.object({ days: intNonNegative, paid: z.boolean() }),
  }),
  deductionsByCategory: categoryTotalsSchema,
  additionsByCategory: categoryTotalsSchema,
});

const monthlySnapshotBaseFields = {
  id: z.number().int().nonnegative().optional(),
  month: monthKeySchema,
  createdAt: z.string().min(1),
  result: salaryResultSchema,
  settings: sharedConfigSchema,
  note: z.string().max(500).optional(),
};

const monthlySnapshotV1Schema: z.ZodType<MonthlySnapshotV1> = z.object({
  ...monthlySnapshotBaseFields,
  configs: z.array(modeConfigVersionV1Schema),
});

export const monthlySnapshotSchema: z.ZodType<MonthlySnapshot> = z.object({
  ...monthlySnapshotBaseFields,
  configs: z.array(modeConfigVersionSchema),
});

export const backupFileSchema: z.ZodType<BackupFile> = z.object({
  app: z.literal('clockwise'),
  formatVersion: z.literal(2),
  exportedAt: z.string().min(1),
  settings: appSettingsSchema.nullable(),
  jobs: z.array(jobSchema),
  modeConfigs: z.array(modeConfigVersionSchema),
  holidays: z.array(holidaySchema),
  dayRecords: z.array(dayRecordSchema),
  leaves: z.array(leaveRecordSchema),
  adjustments: z.array(adjustmentSchema),
  monthlySnapshots: z.array(monthlySnapshotSchema),
  dayMeta: z.array(dayMetaSchema),
});

export const backupFileV1Schema: z.ZodType<BackupFileV1> = z.object({
  app: z.literal('clockwise'),
  formatVersion: z.literal(1),
  exportedAt: z.string().min(1),
  settings: appSettingsV1Schema.nullable(),
  modeConfigs: z.array(modeConfigVersionV1Schema),
  holidays: z.array(holidaySchema),
  dayRecords: z.array(dayRecordV1Schema),
  leaves: z.array(leaveRecordSchema),
  adjustments: z.array(adjustmentSchema),
  monthlySnapshots: z.array(monthlySnapshotV1Schema),
});

export type BackupFileParsed = z.infer<typeof backupFileSchema>;

/** Parse helper that throws a readable error. */
export function parseWith<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    const path = first?.path.join('.') ?? '';
    throw new Error(`${label}${path ? ` (${path})` : ''}: ${first?.message ?? 'Invalid data'}`);
  }
  return result.data;
}
