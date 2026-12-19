import { db, DB_SCHEMA_VERSION } from './db';
import {
  backupFileSchema,
  backupFileV1Schema,
  type BackupFileParsed,
  type BackupFileV1,
} from './schemas';
import { ensureSeeded, resetSeedingLatch } from './bootstrap';
import { DEFAULT_JOBS } from '../domain/jobs';
import type { BackupFile } from '../domain/types';
import type { MonthlySnapshot } from '../domain/salary/types';

export const BACKUP_FORMAT_VERSION = 2;

export class BackupValidationError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'BackupValidationError';
  }
}

/** Snapshot the entire local database into a plain JSON-serializable object. */
export async function createBackup(): Promise<BackupFile> {
  await ensureSeeded();
  const [settings, jobs, modeConfigs, holidays, dayRecords, leaves, adjustments, monthlySnapshots, dayMeta] =
    await Promise.all([
      db.settings.get('app'),
      db.jobs.toArray(),
      db.modeConfigs.toArray(),
      db.holidays.toArray(),
      db.dayRecords.toArray(),
      db.leaves.toArray(),
      db.adjustments.toArray(),
      db.monthlySnapshots.toArray(),
      db.dayMeta.toArray(),
    ]);
  return {
    app: 'clockwise',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    settings: settings ?? null,
    jobs: jobs.sort((a, b) => a.mode.localeCompare(b.mode) || a.createdAt.localeCompare(b.createdAt)),
    modeConfigs,
    holidays,
    dayRecords: dayRecords.sort((a, b) => a.date.localeCompare(b.date)),
    leaves: leaves.sort((a, b) => a.date.localeCompare(b.date)),
    adjustments,
    monthlySnapshots,
    dayMeta: dayMeta.sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

/** Upgrade a formatVersion 1 backup (no jobs/day metadata) to the current shape. */
function migrateV1(v1: BackupFileV1): BackupFileParsed {
  const createdAt = v1.exportedAt || new Date().toISOString();
  const migrated: BackupFile = {
    app: 'clockwise',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: v1.exportedAt,
    settings: v1.settings
      ? { ...v1.settings, activeJobId: v1.settings.activeMode, schemaVersion: DB_SCHEMA_VERSION }
      : null,
    jobs: DEFAULT_JOBS.map((job) => ({ ...job, createdAt })),
    modeConfigs: v1.modeConfigs.map((version) => ({ ...version, jobId: version.mode })),
    holidays: v1.holidays,
    dayRecords: v1.dayRecords.map((record) => ({ ...record, jobId: record.mode })),
    leaves: v1.leaves,
    adjustments: v1.adjustments,
    monthlySnapshots: v1.monthlySnapshots.map((snapshot) => ({
      ...snapshot,
      configs: snapshot.configs.map((version) => ({ ...version, jobId: version.mode })),
    })),
    dayMeta: [],
  };
  const parsed = backupFileSchema.safeParse(migrated);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join('.') ?? '';
    throw new BackupValidationError(
      path ? `${path}: ${issue?.message}` : (issue?.message ?? 'Invalid backup'),
    );
  }
  return parsed.data;
}

/** Validate untrusted JSON with Zod. Throws BackupValidationError with a readable reason. */
export function parseBackup(raw: unknown): BackupFile {
  const v2 = backupFileSchema.safeParse(raw);
  if (v2.success) return v2.data;

  const looksV1 =
    typeof raw === 'object' && raw !== null && 'formatVersion' in raw &&
    (raw as { formatVersion?: unknown }).formatVersion === 1;
  const v1 = looksV1 ? backupFileV1Schema.safeParse(raw) : undefined;
  if (v1?.success) return migrateV1(v1.data);

  const error = v1 ? v1.error : v2.error;
  const issue = error.issues[0];
  const path = issue?.path.join('.') ?? '';
  throw new BackupValidationError(
    path ? `${path}: ${issue?.message}` : (issue?.message ?? 'Invalid backup'),
  );
}

function allTables() {
  return [
    db.settings,
    db.jobs,
    db.modeConfigs,
    db.holidays,
    db.dayRecords,
    db.dayMeta,
    db.leaves,
    db.adjustments,
    db.monthlySnapshots,
  ] as const;
}

/** Replace everything on this device with the validated backup. */
export async function importBackup(backup: BackupFile): Promise<void> {
  const tables = allTables();
  const monthlySnapshots = backup.monthlySnapshots as MonthlySnapshot[];
  await db.transaction('rw', tables, async () => {
    for (const table of tables) await table.clear();
    if (backup.settings) await db.settings.put(backup.settings);
    if (backup.jobs.length > 0) await db.jobs.bulkAdd(backup.jobs);
    if (backup.modeConfigs.length > 0) await db.modeConfigs.bulkAdd(backup.modeConfigs);
    if (backup.holidays.length > 0) await db.holidays.bulkAdd(backup.holidays);
    if (backup.dayRecords.length > 0) await db.dayRecords.bulkAdd(backup.dayRecords);
    if (backup.dayMeta.length > 0) await db.dayMeta.bulkAdd(backup.dayMeta);
    if (backup.leaves.length > 0) await db.leaves.bulkAdd(backup.leaves);
    if (backup.adjustments.length > 0) await db.adjustments.bulkAdd(backup.adjustments);
    if (monthlySnapshots.length > 0) await db.monthlySnapshots.bulkAdd(monthlySnapshots);
  });
  resetSeedingLatch();
  await ensureSeeded();
}

/** Wipe all tables and recreate defaults. Used by Reset all data. */
export async function resetAllData(): Promise<void> {
  const tables = allTables();
  try {
    await db.transaction('rw', tables, async () => {
      for (const table of tables) await table.clear();
    });
  } catch (error) {
    // If the schema was upgraded between sessions, make sure it is open first.
    await db.open();
    await db.transaction('rw', tables, async () => {
      for (const table of tables) await table.clear();
    });
    console.warn('Reset retried after reopening database', error);
  }
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('clockwise.note.')) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignore storage access errors.
  }
  resetSeedingLatch();
  await ensureSeeded();
}

export interface DataStats {
  days: number;
  snapshots: number;
  leaves: number;
  adjustments: number;
  holidays: number;
  jobs: number;
}

export async function getDataStats(): Promise<DataStats> {
  const [days, snapshots, leaves, adjustments, holidays, jobs] = await Promise.all([
    db.dayRecords.count(),
    db.monthlySnapshots.count(),
    db.leaves.count(),
    db.adjustments.count(),
    db.holidays.count(),
    db.jobs.count(),
  ]);
  return { days, snapshots, leaves, adjustments, holidays, jobs };
}
