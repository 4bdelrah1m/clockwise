import { db } from '../db';
import { appSettingsSchema, parseWith } from '../schemas';
import type { AppSettings } from '../../domain/types';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app',
  baseSalary: 0,
  currency: 'USD',
  locale: 'en-US',
  dateFormat: 'MMM d, yyyy',
  dailyRateFormula: { type: 'workingDays' },
  rounding: 'nearest',
  weekStartsOn: 1,
  weekendDays: [0, 6],
  annualLeaveBalance: 21,
  sickLeaveBalance: 10,
  theme: 'dark',
  pinHash: null,
  pinSalt: null,
  pinIterations: 120_000,
  pinLength: null,
  onboardingComplete: false,
  activeMode: 'remote',
  activeJobId: 'remote',
  schemaVersion: 2,
  fullName: '',
  profileImage: null,
};

/** Read the singleton settings row without creating it (safe inside liveQuery). */
export async function readSettings(): Promise<AppSettings | undefined> {
  const existing = await db.settings.get('app');
  return existing ? parseWith(appSettingsSchema, existing, 'Settings') : undefined;
}

export async function getSettings(): Promise<AppSettings> {
  const existing = await readSettings();
  if (existing) return existing;
  const created = parseWith(appSettingsSchema, DEFAULT_SETTINGS, 'Settings');
  await db.settings.put(created);
  return created;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next = parseWith(appSettingsSchema, { ...current, ...patch, id: 'app' }, 'Settings');
  await db.settings.put(next);
  return next;
}

export async function replaceSettings(settings: AppSettings | null): Promise<void> {
  if (!settings) return;
  const parsed = parseWith(appSettingsSchema, settings, 'Settings');
  await db.settings.put(parsed);
}
