/* Core domain types shared by the salary engine, data layer and UI. */

export type WorkMode = 'remote' | 'onsite';
export type ThemePreference = 'dark' | 'light' | 'system';
export type RoundingRule = 'none' | 'nearest' | 'up' | 'down';
export type WeekStartsOn = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Per-day override that wins over the default weekend/holiday calendar. */
export type DayOverride = 'work' | 'off' | 'deducted';

export type DayStatus = 'present' | 'late' | 'half-day' | 'absent' | 'leave';
export type DayClassification =
  | 'present'
  | 'late'
  | 'half-day'
  | 'absent'
  | 'leave'
  | 'holiday'
  | 'weekend'
  | 'off'
  | 'deducted'
  | 'future'
  | 'open';

export type LeaveType = 'paid' | 'unpaid' | 'sick' | 'annual';

export type PenaltyRule =
  | { type: 'none' }
  | { type: 'perMinute'; amount: number }
  | { type: 'perHour'; amount: number }
  | { type: 'fixed'; amount: number }
  | { type: 'percentDailyRate'; percent: number };

export type DailyRateFormula =
  | { type: 'workingDays' }
  | { type: 'fixed30' }
  | { type: 'customDays'; days: number };

export interface GeofenceConfig {
  enabled: boolean;
  requireInside: boolean;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface ModeConfigValues {
  /** Local wall-clock time "HH:mm". */
  startTime: string;
  /** Local wall-clock time "HH:mm". May be earlier than start for overnight shifts. */
  endTime: string;
  requiredHours: number;
  graceMinutes: number;
  latePenalty: PenaltyRule;
  earlyLeavePenalty: PenaltyRule;
  absenceMultiplier: number;
  halfDayThresholdHours: number;
  halfDayDeductionRatio: number;
  overtimeEnabled: boolean;
  overtimeThresholdMinutes: number;
  overtimeMultiplier: number;
  dailyAllowance: number;
  allowanceOnlyWhenPresent: boolean;
  minHoursToCountPresent: number;
  geofence?: GeofenceConfig;
}

/** A named remote or onsite job with its own versioned rule set. */
export interface Job {
  id: string;
  name: string;
  mode: WorkMode;
  createdAt: string;
}

export interface ModeConfigVersion {
  id?: number;
  /** Job this rule set belongs to. Defaults to 'remote' or 'onsite'. */
  jobId: string;
  mode: WorkMode;
  /** First date (YYYY-MM-DD) on which this version applies. */
  effectiveFrom: string;
  createdAt: string;
  values: ModeConfigValues;
}

/** Per-day calendar metadata: a working/off/deducted override and a free note. */
export interface DayMeta {
  /** Primary key, YYYY-MM-DD. */
  date: string;
  override?: DayOverride;
  note: string;
  updatedAt: string;
}

/** Rules shared by both modes. Also embedded in every monthly snapshot. */
export interface SharedConfig {
  baseSalary: number;
  currency: string;
  locale: string;
  dateFormat: string;
  dailyRateFormula: DailyRateFormula;
  rounding: RoundingRule;
  weekStartsOn: WeekStartsOn;
  weekendDays: number[];
  annualLeaveBalance: number;
  sickLeaveBalance: number;
}

export interface AppSettings extends SharedConfig {
  id: 'app';
  theme: ThemePreference;
  pinHash: string | null;
  pinSalt: string | null;
  pinIterations: number;
  /** Number of digits in the PIN (4-6), used for keypad auto-submit. */
  pinLength: number | null;
  onboardingComplete: boolean;
  /** Last selected work mode, used when a day has no job picked. */
  activeMode: WorkMode;
  /** Last selected job id, used as the default when the Today screen opens. */
  activeJobId: string;
  schemaVersion: number;
  /** User's full name displayed on the dashboard/profile. */
  fullName: string;
  /** URL or path to user's profile image. */
  profileImage: string | null;
}

export interface Holiday {
  id?: number;
  /** YYYY-MM-DD */
  date: string;
  name: string;
}

export interface DayLocation {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface DayRecord {
  /** Primary key, YYYY-MM-DD. */
  date: string;
  /** Job selected for this day; falls back to `mode` for legacy records. */
  jobId?: string;
  mode: WorkMode;
  /** ISO-8601 timestamps. Null while manually created without times. */
  checkIn: string | null;
  checkOut: string | null;
  status: DayStatus;
  workedMinutes: number;
  note: string;
  /** True when a human edited or created the record (audit flag). */
  isManual: boolean;
  location?: DayLocation | null;
  audit?: string;
  updatedAt: string;
}

export interface LeaveRecord {
  id?: number;
  /** YYYY-MM-DD — one record per leave day keeps the salary engine simple. */
  date: string;
  type: LeaveType;
  note?: string;
  createdAt: string;
}

export interface Adjustment {
  id?: number;
  /** YYYY-MM */
  month: string;
  kind: 'bonus' | 'deduction';
  amount: number;
  reason: string;
  createdAt: string;
}

export interface BackupFile {
  app: 'clockwise';
  formatVersion: number;
  exportedAt: string;
  settings: AppSettings | null;
  jobs: Job[];
  modeConfigs: ModeConfigVersion[];
  holidays: Holiday[];
  dayRecords: DayRecord[];
  leaves: LeaveRecord[];
  adjustments: Adjustment[];
  monthlySnapshots: unknown[];
  dayMeta: DayMeta[];
}
