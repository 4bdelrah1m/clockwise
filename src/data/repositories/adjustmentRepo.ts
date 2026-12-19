import { db } from '../db';
import { adjustmentSchema, parseWith } from '../schemas';
import type { Adjustment } from '../../domain/types';

export async function listAdjustments(monthKey?: string): Promise<Adjustment[]> {
  const all =
    monthKey !== undefined
      ? await db.adjustments.where('month').equals(monthKey).toArray()
      : await db.adjustments.toArray();
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addAdjustment(input: {
  month: string;
  kind: Adjustment['kind'];
  amount: number;
  reason: string;
}): Promise<Adjustment> {
  const parsed = parseWith(
    adjustmentSchema,
    { ...input, createdAt: new Date().toISOString() },
    'Adjustment',
  );
  const id = await db.adjustments.add(parsed);
  return { ...parsed, id };
}

export async function removeAdjustment(id: number): Promise<void> {
  await db.adjustments.delete(id);
}
