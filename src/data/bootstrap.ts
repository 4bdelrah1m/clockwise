import { ensureDefaultConfigs } from './repositories/configRepo';
import { ensureDefaultJobs } from './repositories/jobRepo';
import { getSettings } from './repositories/settingsRepo';

let seeding: Promise<void> | null = null;

/**
 * Make sure the singleton settings row, the built-in jobs and baseline config
 * versions exist. Safe to call from every live query; only runs once per session.
 */
export function ensureSeeded(): Promise<void> {
  if (!seeding) {
    seeding = (async () => {
      await getSettings();
      await ensureDefaultJobs();
      await ensureDefaultConfigs();
    })().catch((error: unknown) => {
      seeding = null;
      throw error;
    });
  }
  return seeding;
}

/** Reset the in-memory latch (used after "Reset all data"). */
export function resetSeedingLatch(): void {
  seeding = null;
}
