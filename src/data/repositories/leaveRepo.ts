import { db } from '../db';
import { leaveRecordSchema, parseWith } from '../schemas';
import type { LeaveRecord, LeaveType } from '../../domain/types';

export async function listLeaves(): Promise<LeaveRecord[]> {
  const all = await db.leaves.toArray();
  return all.sort((a, b) => a.date.localeCompare(b.date));
}

export async function listLeavesForMonth(monthKey: string): Promise<LeaveRecord[]> {
  return db.leaves.where('date').startsWith(`${monthKey}-`).sortBy('date');
}

export async function listLeavesForYear(year: number): Promise<LeaveRecord[]> {
  return db.leaves.where('date').between(`${year}-01-01`, `${year}-12-31`, true, true).toArray();
}

/** Create or replace the leave for a single day. */
export async function setLeave(input: {
  date: string;
  type: LeaveType;
  note?: string;
}): Promise<LeaveRecord> {
  return db.transaction('rw', db.leaves, async () => {
    const existing = await db.leaves.where('date').equals(input.date).first();
    const record = parseWith(
      leaveRecordSchema,
      {
        ...(existing?.id ? { id: existing.id } : {}),
        date: input.date,
        type: input.type,
        ...(input.note ? { note: input.note } : {}),
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      },
      'Leave',
    );
    if (existing?.id) {
      await db.leaves.put(record);
      return record;
    }
    const id = await db.leaves.add(record);
    return { ...record, id };
  });
}

export async function removeLeaveByDate(date: string): Promise<void> {
  await db.leaves.where('date').equals(date).delete();
}
