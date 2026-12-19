import { db } from '../db';
import { monthlySnapshotSchema, parseWith } from '../schemas';
import type { MonthlySnapshot } from '../../domain/salary/types';

export async function listSnapshots(): Promise<MonthlySnapshot[]> {
  const all = await db.monthlySnapshots.toArray();
  return all.sort((a, b) => b.month.localeCompare(a.month));
}

export async function getSnapshot(monthKey: string): Promise<MonthlySnapshot | null> {
  const snapshot = await db.monthlySnapshots.where('month').equals(monthKey).first();
  return snapshot ?? null;
}

export async function saveSnapshot(input: MonthlySnapshot): Promise<MonthlySnapshot> {
  const parsed = parseWith(monthlySnapshotSchema, input, 'Snapshot');
  return db.transaction('rw', db.monthlySnapshots, async () => {
    const existing = await db.monthlySnapshots.where('month').equals(parsed.month).first();
    if (existing?.id) {
      const updated = { ...parsed, id: existing.id };
      await db.monthlySnapshots.put(updated);
      return updated;
    }
    const withoutId: MonthlySnapshot = { ...parsed };
    delete withoutId.id;
    const id = await db.monthlySnapshots.add(withoutId);
    return { ...parsed, id };
  });
}

export async function removeSnapshot(monthKey: string): Promise<void> {
  await db.monthlySnapshots.where('month').equals(monthKey).delete();
}
