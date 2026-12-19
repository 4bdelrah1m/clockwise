import type { ModeConfigVersion } from './types';

/** Key a config version by its job; legacy versions without jobId use their mode. */
export function configJobId(version: ModeConfigVersion): string {
  return version.jobId || version.mode;
}

/**
 * Resolve the config in force for `jobId` on `dateKey`: the latest version whose
 * effectiveFrom is on or before that day, falling back to the earliest version
 * for days before any configured version.
 */
export function resolveConfigForDate(
  versions: ModeConfigVersion[],
  jobId: string,
  dateKey: string,
): ModeConfigVersion | undefined {
  const forJob = versions
    .filter((version) => configJobId(version) === jobId)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  if (forJob.length === 0) return undefined;
  let chosen: ModeConfigVersion | undefined;
  for (const version of forJob) {
    if (version.effectiveFrom <= dateKey) chosen = version;
    else break;
  }
  return chosen ?? forJob[0];
}
