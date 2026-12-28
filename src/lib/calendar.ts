/** Monatsraster für den Messkalender (Wochen beginnen am Montag). */
import { addDays, dayNumber, isoWeekday, type IsoDate } from './date';

export interface MonthKey {
  year: number;
  /** 1–12 */
  month: number;
}

export function monthOf(date: IsoDate): MonthKey {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export function shiftMonth({ year, month }: MonthKey, delta: number): MonthKey {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

export function firstOfMonth({ year, month }: MonthKey): IsoDate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01` as IsoDate;
}

export function daysInMonth({ year, month }: MonthKey): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Wochen des Monats als Zeilen zu je 7 Feldern (Mo–So).
 * Felder außerhalb des Monats sind null.
 */
export function monthGrid(m: MonthKey): (IsoDate | null)[][] {
  const first = firstOfMonth(m);
  const n = daysInMonth(m);
  const lead = isoWeekday(first) - 1;
  const cells: (IsoDate | null)[] = Array.from({ length: lead }, () => null);
  for (let i = 0; i < n; i++) cells.push(addDays(first, i));
  while (cells.length % 7) cells.push(null);
  const weeks: (IsoDate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** An wie vielen Tagen des Monats (bis heute) gemessen wurde. */
export function coverage(m: MonthKey, measured: ReadonlySet<string>, today: IsoDate): { measured: number; days: number } {
  const first = firstOfMonth(m);
  const n = daysInMonth(m);
  let days = 0;
  let hit = 0;
  for (let i = 0; i < n; i++) {
    const d = addDays(first, i);
    if (dayNumber(d) > dayNumber(today)) break;
    days += 1;
    if (measured.has(d)) hit += 1;
  }
  return { measured: hit, days };
}

const monthFormat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });

/** Dezember 2026 */
export function formatMonth(m: MonthKey): string {
  return monthFormat.format(new Date(m.year, m.month - 1, 1));
}
