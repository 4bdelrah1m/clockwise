import type {
  DayClassification,
  DayLocation,
  LeaveType,
  ModeConfigVersion,
  SharedConfig,
  WorkMode,
} from '../types';

export type MoneyCategory =
  | 'absence'
  | 'late'
  | 'earlyLeave'
  | 'halfDay'
  | 'unpaidLeave'
  | 'deducted'
  | 'overtime'
  | 'allowance'
  | 'adjustment'
  | 'other';

/**
 * A single itemized money movement. `amount` is always a positive magnitude;
 * `kind` tells the UI whether it is added or deducted. Every line carries a
 * human-readable label and the exact reason so the UI never has to guess.
 */
export interface MoneyLine {
  id: string;
  category: MoneyCategory;
  kind: 'deduction' | 'addition';
  label: string;
  reason: string;
  amount: number;
  date?: string;
  meta?: Record<string, string | number>;
}

export interface DayCalcResult {
  date: string;
  classification: DayClassification;
  /** Mode used for this day, when a record exists. */
  mode?: WorkMode;
  isWorkingDay: boolean;
  workedMinutes: number;
  requiredMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  /** Daily-rate value earned for the attended portion (for the mode split). */
  baseEarned: number;
  addition: number;
  deduction: number;
  /** addition - deduction */
  netImpact: number;
  lines: MoneyLine[];
}

export interface ModeSplit {
  mode: WorkMode;
  /** Days with an attended record (present, late or half-day). */
  attendedDays: number;
  /** Effective attended day-equivalents (half day = 0.5). */
  dayEquivalents: number;
  workedMinutes: number;
  requiredMinutes: number;
  overtimeMinutes: number;
  baseEarned: number;
  allowances: number;
  overtimePay: number;
  earned: number;
  deducted: number;
}

export interface LeaveSummaryEntry {
  days: number;
  paid: boolean;
}

export interface SalaryResult {
  month: string;
  currency: string;
  baseSalary: number;
  dailyRate: number;
  /** Number of days the salary was divided by. */
  divisorDays: number;
  divisorSource: 'workingDays' | 'fixed30' | 'customDays';
  workingDaysInMonth: number;
  calendarDaysInMonth: number;
  presentDays: number;
  lateDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  holidayWeekdays: number;
  weekendDays: number;
  totalWorkedMinutes: number;
  totalRequiredMinutes: number;
  overtimeMinutes: number;
  totalDeductions: number;
  totalAdditions: number;
  net: number;
  deductions: MoneyLine[];
  additions: MoneyLine[];
  days: DayCalcResult[];
  modeSplit: Record<WorkMode, ModeSplit>;
  leaveSummary: Record<LeaveType, LeaveSummaryEntry>;
  deductionsByCategory: Partial<Record<MoneyCategory, number>>;
  additionsByCategory: Partial<Record<MoneyCategory, number>>;
}

export interface MonthlySnapshot {
  id?: number;
  /** YYYY-MM, unique. */
  month: string;
  createdAt: string;
  result: SalaryResult;
  settings: SharedConfig;
  configs: ModeConfigVersion[];
  note?: string;
}

/** Result of resolving the applicable rule set for a single date. */
export interface DayRules {
  mode: WorkMode;
  config: ModeConfigVersion;
}

export interface DayCalculationInput {
  date: string;
  record?: {
    mode: WorkMode;
    checkIn: string | null;
    checkOut: string | null;
    status: string;
    workedMinutes: number;
    note?: string;
    isManual?: boolean;
    location?: DayLocation | null;
  };
  leave?: { type: LeaveType };
  holiday?: { name: string };
}

export function emptyModeSplit(mode: WorkMode): ModeSplit {
  return {
    mode,
    attendedDays: 0,
    dayEquivalents: 0,
    workedMinutes: 0,
    requiredMinutes: 0,
    overtimeMinutes: 0,
    baseEarned: 0,
    allowances: 0,
    overtimePay: 0,
    earned: 0,
    deducted: 0,
  };
}
