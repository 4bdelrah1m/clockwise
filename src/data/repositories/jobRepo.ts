import { db } from '../db';
import { appSettingsSchema, jobSchema, modeConfigVersionSchema, parseWith } from '../schemas';
import { CONFIG_EPOCH, DEFAULT_JOBS } from '../../domain/jobs';
import { defaultConfigFor } from './configRepo';
import type { Job, ModeConfigVersion, WorkMode } from '../../domain/types';

/** Seed the two built-in jobs ('Remote' and 'Onsite') when none exist. */
export async function ensureDefaultJobs(): Promise<void> {
  const count = await db.jobs.count();
  if (count > 0) return;
  await db.jobs.bulkAdd(DEFAULT_JOBS.map((job) => ({ ...job })));
}

export async function listJobs(): Promise<Job[]> {
  const all = await db.jobs.toArray();
  const order = (mode: WorkMode) => (mode === 'remote' ? 0 : 1);
  return all.sort(
    (a, b) =>
      order(a.mode) - order(b.mode) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.name.localeCompare(b.name),
  );
}

export async function getJob(id: string): Promise<Job | null> {
  const job = await db.jobs.get(id);
  return job ?? null;
}

function newJobId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function assertUniqueName(jobs: Job[], name: string, exceptId?: string): void {
  const needle = name.toLowerCase();
  if (jobs.some((job) => job.id !== exceptId && job.name.toLowerCase() === needle)) {
    throw new JobValidationError('duplicate', `A job named "${name}" already exists`);
  }
}

export interface CreateJobInput {
  name: string;
  mode: WorkMode;
}

export type JobErrorCode = 'nameRequired' | 'duplicate' | 'notFound' | 'lastJob' | 'inUse';

export class JobValidationError extends Error {
  readonly code: JobErrorCode;

  constructor(code: JobErrorCode, message: string) {
    super(message);
    this.name = 'JobValidationError';
    this.code = code;
  }
}

/** Number of day records referencing each job id (falls back to legacy mode). */
export async function countDayRecordsByJob(): Promise<Record<string, number>> {
  const records = await db.dayRecords.toArray();
  const counts: Record<string, number> = {};
  for (const record of records) {
    const key = record.jobId ?? record.mode;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/**
 * Create a named remote/onsite job with its own rule set. The new job starts
 * from the most recent config of an existing job with the same mode (or the
 * built-in defaults when none exists), effective from the config epoch so past
 * days resolve too.
 */
export async function createJob(input: CreateJobInput): Promise<Job> {
  const name = input.name;
  if (!name || name.trim().length === 0) throw new JobValidationError('nameRequired', 'Job name is required');
  const now = new Date().toISOString();
  const draft = parseWith(
    jobSchema,
    { id: 'pending', name, mode: input.mode, createdAt: now },
    'Job',
  );
  return db.transaction('rw', db.jobs, db.modeConfigs, async () => {
    const existing = await db.jobs.toArray();
    assertUniqueName(existing, draft.name);
    const job: Job = { ...draft, id: newJobId() };
    await db.jobs.add(job);

    const siblingConfigs = (await db.modeConfigs.toArray())
      .filter((version) => version.mode === input.mode)
      .sort(
        (a, b) =>
          b.effectiveFrom.localeCompare(a.effectiveFrom) || (b.id ?? 0) - (a.id ?? 0),
      );
    const template = siblingConfigs[0];
    const version = parseWith(
      modeConfigVersionSchema,
      {
        jobId: job.id,
        mode: input.mode,
        effectiveFrom: CONFIG_EPOCH,
        createdAt: now,
        values: template ? template.values : defaultConfigFor(input.mode),
      },
      'Config',
    );
    await db.modeConfigs.add(version);
    return job;
  });
}

export async function renameJob(id: string, rawName: string): Promise<Job> {
  const name = rawName;
  if (!name || name.trim().length === 0) throw new JobValidationError('nameRequired', 'Job name is required');
  return db.transaction('rw', db.jobs, async () => {
    const existing = await db.jobs.get(id);
    if (!existing) throw new JobValidationError('notFound', 'Job not found');
    const all = await db.jobs.toArray();
    assertUniqueName(all, name, id);
    const updated = parseWith(jobSchema, { ...existing, name }, 'Job');
    await db.jobs.put(updated);
    return updated;
  });
}

/**
 * Delete a job only when no day record references it and at least one job
 * remains. Its config versions are removed; snapshots keep their own copies.
 * When the active job is deleted, settings switch to another job.
 */
export async function deleteJob(id: string): Promise<void> {
  await db.transaction('rw', db.jobs, db.modeConfigs, db.dayRecords, db.settings, async () => {
    const all = await db.jobs.toArray();
    const target = all.find((job) => job.id === id);
    if (!target) throw new JobValidationError('notFound', 'Job not found');
    if (all.length <= 1) throw new JobValidationError('lastJob', 'Keep at least one job');
    const used = await db.dayRecords.where('jobId').equals(id).count();
    if (used > 0) {
      throw new JobValidationError(
        'inUse',
        `This job is used by ${used} day record${used === 1 ? '' : 's'} — reassign those days first`,
      );
    }
    await db.jobs.delete(id);
    await db.modeConfigs.where('jobId').equals(id).delete();

    const settings = await db.settings.get('app');
    if (settings && settings.activeJobId === id) {
      const remaining = all.filter((job) => job.id !== id);
      const next = remaining.find((job) => job.mode === settings.activeMode) ?? remaining[0];
      if (next) {
        const updated = parseWith(
          appSettingsSchema,
          { ...settings, activeJobId: next.id, activeMode: next.mode },
          'Settings',
        );
        await db.settings.put(updated);
      }
    }
  });
}

export type { ModeConfigVersion };
