import { db } from '../db';
import { dayMetaSchema, parseWith } from '../schemas';
import type { DayMeta, DayOverride } from '../../domain/types';

export async function getDayMeta(date: string): Promise<DayMeta | null> {
  const row = await db.dayMeta.get(date);
  return row ?? null;
}

export async function listDayMeta(): Promise<DayMeta[]> {
  return db.dayMeta.orderBy('date').toArray();
}

export async function listDayMetaForMonth(monthKey: string): Promise<DayMeta[]> {
  return db.dayMeta.where('date').startsWith(`${monthKey}-`).sortBy('date');
}

async function upsertMeta(
  date: string,
  patch: { override?: DayOverride | null; note?: string },
): Promise<DayMeta | null> {
  return db.transaction('rw', db.dayMeta, async () => {
    const existing = await db.dayMeta.get(date);
    const override =
      patch.override === undefined ? existing?.override : (patch.override ?? undefined);
    const note = patch.note === undefined ? (existing?.note ?? '') : patch.note;
    if (!override && !note.trim()) {
      if (existing) await db.dayMeta.delete(date);
      return null;
    }
    const next: DayMeta = {
      date,
      note,
      updatedAt: new Date().toISOString(),
      ...(override ? { override } : {}),
    };
    const parsed = parseWith(dayMetaSchema, next, 'Day notes');
    await db.dayMeta.put(parsed);
    return parsed;
  });
}

/** Set or clear (undefined) the per-day type override, keeping the note. */
export function setDayOverride(date: string, override: DayOverride | undefined): Promise<DayMeta | null> {
  return upsertMeta(date, { override: override ?? null });
}

/** Set the day note; an empty note removes the row when no override is set. */
export function setDayNote(date: string, note: string): Promise<DayMeta | null> {
  return upsertMeta(date, { note });
}

export async function clearDayMeta(date: string): Promise<void> {
  await db.dayMeta.delete(date);
}
