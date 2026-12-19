import { db } from '../db';
import { dayRecordSchema, parseWith } from '../schemas';
import type { DayRecord } from '../../domain/types';

export async function getDay(date: string): Promise<DayRecord | null> {
  const record = await db.dayRecords.get(date);
  return record ?? null;
}

export async function listDays(): Promise<DayRecord[]> {
  return db.dayRecords.toArray();
}

export async function listDaysForMonth(monthKey: string): Promise<DayRecord[]> {
  return db.dayRecords.where('date').startsWith(`${monthKey}-`).sortBy('date');
}

export async function putDay(record: DayRecord): Promise<DayRecord> {
  const parsed = parseWith(dayRecordSchema, record, 'Day record');
  await db.dayRecords.put(parsed);
  return parsed;
}

export async function patchDay(date: string, patch: Partial<DayRecord>): Promise<DayRecord | null> {
  return db.transaction('rw', db.dayRecords, async () => {
    const existing = await db.dayRecords.get(date);
    if (!existing) return null;
    const next = parseWith(
      dayRecordSchema,
      { ...existing, ...patch, date, updatedAt: new Date().toISOString() },
      'Day record',
    );
    await db.dayRecords.put(next);
    return next;
  });
}

export async function deleteDay(date: string): Promise<void> {
  await db.dayRecords.delete(date);
}

/** Records that have a check-in but no check-out yet. */
export async function listOpenDays(): Promise<DayRecord[]> {
  const all = await db.dayRecords.toArray();
  return all.filter((record) => record.checkIn !== null && record.checkOut === null);
}
