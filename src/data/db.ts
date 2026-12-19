import Dexie, { type Table } from 'dexie';
import { DEFAULT_JOBS } from '../domain/jobs';
import type {
  Adjustment,
  AppSettings,
  DayMeta,
  DayRecord,
  Holiday,
  Job,
  LeaveRecord,
  ModeConfigVersion,
} from '../domain/types';
import type { MonthlySnapshot } from '../domain/salary/types';

export const DB_NAME = 'clockwise';
export const DB_SCHEMA_VERSION = 2;

/**
 * Local-first persistence. Every write goes through a repository that validates
 * with Zod, so swapping Dexie for a cloud backend later only touches `src/data`.
 */
export class ClockwiseDB extends Dexie {
  settings!: Table<AppSettings, string>;
  jobs!: Table<Job, string>;
  modeConfigs!: Table<ModeConfigVersion, number>;
  holidays!: Table<Holiday, number>;
  dayRecords!: Table<DayRecord, string>;
  dayMeta!: Table<DayMeta, string>;
  leaves!: Table<LeaveRecord, number>;
  adjustments!: Table<Adjustment, number>;
  monthlySnapshots!: Table<MonthlySnapshot, number>;

  constructor() {
    super(DB_NAME);
    this.version(1).stores({
      settings: 'id',
      modeConfigs: '++id, mode, effectiveFrom, [mode+effectiveFrom]',
      holidays: '++id, &date',
      dayRecords: 'date, mode, status',
      leaves: '++id, &date, type',
      adjustments: '++id, month, kind',
      monthlySnapshots: '++id, &month, createdAt',
    });

    // v2: named jobs, per-job config versions, per-day overrides & notes.
    this.version(2)
      .stores({
        settings: 'id',
        jobs: 'id, mode',
        modeConfigs: '++id, jobId, mode, effectiveFrom, [jobId+effectiveFrom]',
        holidays: '++id, &date',
        dayRecords: 'date, mode, status, jobId',
        dayMeta: 'date',
        leaves: '++id, &date, type',
        adjustments: '++id, month, kind',
        monthlySnapshots: '++id, &month, createdAt',
      })
      .upgrade(async (tx) => {
        const jobsTable = tx.table<Job, string>('jobs');
        if ((await jobsTable.count()) === 0) {
          await jobsTable.bulkAdd(DEFAULT_JOBS);
        }

        const configTable = tx.table<ModeConfigVersion, number>('modeConfigs');
        await configTable
          .toCollection()
          .modify((version: ModeConfigVersion & { jobId?: string }) => {
            if (!version.jobId) version.jobId = version.mode;
          });

        const recordTable = tx.table<DayRecord, string>('dayRecords');
        await recordTable
          .toCollection()
          .modify((record: DayRecord) => {
            if (!record.jobId) record.jobId = record.mode;
          });

        const snapshotTable = tx.table<MonthlySnapshot, number>('monthlySnapshots');
        await snapshotTable.toCollection().modify((snapshot: MonthlySnapshot) => {
          snapshot.configs = snapshot.configs.map((config) => ({
            ...config,
            jobId: config.jobId || config.mode,
          }));
        });

        const settingsTable = tx.table<AppSettings, string>('settings');
        await settingsTable
          .toCollection()
          .modify((settings: AppSettings & { activeJobId?: string }) => {
            if (!settings.activeJobId) settings.activeJobId = settings.activeMode;
            settings.schemaVersion = DB_SCHEMA_VERSION;
          });
      });
  }
}

export const db = new ClockwiseDB();
