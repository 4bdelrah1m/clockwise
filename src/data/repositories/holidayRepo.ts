import { db } from '../db';
import { holidaySchema, parseWith } from '../schemas';
import type { Holiday } from '../../domain/types';

export async function listHolidays(): Promise<Holiday[]> {
  const all = await db.holidays.toArray();
  return all.sort((a, b) => a.date.localeCompare(b.date));
}

export async function listHolidaysForMonth(monthKey: string): Promise<Holiday[]> {
  return db.holidays.where('date').startsWith(`${monthKey}-`).sortBy('date');
}

export async function addHoliday(input: { date: string; name: string }): Promise<Holiday> {
  const parsed = parseWith(holidaySchema, input, 'Holiday');
  return db.transaction('rw', db.holidays, async () => {
    const existing = await db.holidays.where('date').equals(parsed.date).first();
    if (existing) throw new Error('duplicate-holiday');
    const id = await db.holidays.add(parsed);
    return { ...parsed, id };
  });
}

export async function removeHoliday(id: number): Promise<void> {
  await db.holidays.delete(id);
}
