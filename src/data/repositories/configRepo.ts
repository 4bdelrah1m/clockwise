import { db } from '../db';
import { parseWith, modeConfigValuesSchema, modeConfigVersionSchema } from '../schemas';
import type { ModeConfigValues, ModeConfigVersion, WorkMode } from '../../domain/types';
import { resolveConfigForDate } from '../../domain/config';
import { CONFIG_EPOCH, DEFAULT_JOBS, REMOTE_JOB_ID, ONSITE_JOB_ID } from '../../domain/jobs';
import { todayKey } from '../../domain/dates';

export { CONFIG_EPOCH };

const BASE_DEFAULTS: ModeConfigValues = {
  startTime: '09:00',
  endTime: '17:00',
  requiredHours: 8,
  graceMinutes: 10,
  latePenalty: { type: 'none' },
  earlyLeavePenalty: { type: 'none' },
  absenceMultiplier: 1,
  halfDayThresholdHours: 5,
  halfDayDeductionRatio: 0.5,
  overtimeEnabled: false,
  overtimeThresholdMinutes: 30,
  overtimeMultiplier: 1.5,
  dailyAllowance: 0,
  allowanceOnlyWhenPresent: true,
  minHoursToCountPresent: 2,
};

export const DEFAULT_REMOTE_CONFIG: ModeConfigValues = { ...BASE_DEFAULTS };

export const DEFAULT_ONSITE_CONFIG: ModeConfigValues = {
  ...BASE_DEFAULTS,
  geofence: {
    enabled: false,
    requireInside: false,
    latitude: 0,
    longitude: 0,
    radiusMeters: 150,
  },
};

export function defaultConfigFor(mode: WorkMode): ModeConfigValues {
  return mode === 'remote' ? { ...DEFAULT_REMOTE_CONFIG } : { ...DEFAULT_ONSITE_CONFIG };
}

/** Create one baseline config version per job when the table is empty. */
export async function ensureDefaultConfigs(): Promise<void> {
  const count = await db.modeConfigs.count();
  if (count > 0) return;
  const jobs = await db.jobs.toArray();
  const targets = jobs.length > 0 ? jobs : DEFAULT_JOBS;
  const now = new Date().toISOString();
  const records = targets.map((job) =>
    parseWith(
      modeConfigVersionSchema,
      {
        jobId: job.id,
        mode: job.mode,
        effectiveFrom: CONFIG_EPOCH,
        createdAt: now,
        values: defaultConfigFor(job.mode),
      },
      'Config',
    ),
  );
  await db.modeConfigs.bulkAdd(records);
}

export async function listConfigVersions(): Promise<ModeConfigVersion[]> {
  const all = await db.modeConfigs.toArray();
  return all.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || (a.id ?? 0) - (b.id ?? 0));
}

/** All rule versions that belong to one named job. */
export async function listConfigVersionsForJob(jobId: string): Promise<ModeConfigVersion[]> {
  const all = await listConfigVersions();
  return all.filter((version) => version.jobId === jobId);
}

export async function listConfigVersionsForMode(mode: WorkMode): Promise<ModeConfigVersion[]> {
  const all = await listConfigVersions();
  return all.filter((version) => version.mode === mode);
}

/**
 * Create a new config version for `jobId`. Saving twice for the same job and
 * effective date updates that version in place instead of piling up duplicates.
 */
export async function saveModeConfigVersion(
  jobId: string,
  mode: WorkMode,
  values: ModeConfigValues,
  effectiveFrom: string = todayKey(),
): Promise<ModeConfigVersion> {
  const parsedValues = parseWith(modeConfigValuesSchema, values, `${mode} config`);
  return db.transaction('rw', db.modeConfigs, async () => {
    const existing = await db.modeConfigs
      .where('[jobId+effectiveFrom]')
      .equals([jobId, effectiveFrom])
      .first();
    if (existing?.id) {
      const updated: ModeConfigVersion = {
        ...existing,
        values: parsedValues,
        createdAt: new Date().toISOString(),
      };
      await db.modeConfigs.put(parseWith(modeConfigVersionSchema, updated, 'Config'));
      return updated;
    }
    const record = parseWith(
      modeConfigVersionSchema,
      {
        jobId,
        mode,
        effectiveFrom,
        createdAt: new Date().toISOString(),
        values: parsedValues,
      },
      'Config',
    );
    const id = await db.modeConfigs.add(record);
    return { ...record, id };
  });
}

/** Kept as a re-export so existing data-layer imports keep working. */
export { resolveConfigForDate };

export async function getConfigForDate(
  jobId: string,
  dateKey: string,
): Promise<ModeConfigVersion | undefined> {
  const versions = await listConfigVersions();
  return resolveConfigForDate(versions, jobId, dateKey);
}

export { REMOTE_JOB_ID, ONSITE_JOB_ID };
