import type { Job } from './types';

/** Built-in job ids double as their work mode so legacy data migrates cleanly. */
export const REMOTE_JOB_ID = 'remote';
export const ONSITE_JOB_ID = 'onsite';

/** The earliest date used for bootstrap configs so historical days resolve. */
export const CONFIG_EPOCH = '2000-01-01';

/** Default jobs always available after first run or a reset. */
export const DEFAULT_JOBS: Job[] = [
  { id: REMOTE_JOB_ID, name: 'Remote', mode: 'remote', createdAt: '2000-01-01T00:00:00.000Z' },
  { id: ONSITE_JOB_ID, name: 'Onsite', mode: 'onsite', createdAt: '2000-01-01T00:00:00.000Z' },
];
