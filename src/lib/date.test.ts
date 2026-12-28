import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayNumber,
  daysBetween,
  formatDate,
  formatLongDate,
  fromDayNumber,
  isIsoDate,
  isoWeekday,
  parseIsoDate,
  startOfWeek,
  toIsoDate,
  type IsoDate,
} from './date';

const d = (s: string) => parseIsoDate(s);

describe('toIsoDate', () => {
  it('nutzt das lokale Datum, nicht UTC', () => {
    // 00:30 Ortszeit: in UTC wäre es in Berlin noch der Vortag.
    expect(toIsoDate(new Date(2026, 0, 1, 0, 30))).toBe('2026-01-01');
    expect(toIsoDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });
});

describe('isIsoDate', () => {
  it('akzeptiert gültige Daten', () => {
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2026-12-31')).toBe(true);
  });
  it('lehnt ungültige ab', () => {
    for (const s of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '26-01-01', '2026-1-1', '']) {
      expect(isIsoDate(s), s).toBe(false);
    }
  });
});

describe('Tagesrechnung', () => {
  it('ist umkehrbar', () => {
    for (const s of ['1970-01-01', '2000-02-29', '2026-03-29', '2026-10-25', '2099-12-31']) {
      expect(fromDayNumber(dayNumber(d(s)))).toBe(s);
    }
  });
  it('zählt über die Zeitumstellung genau einen Tag', () => {
    expect(daysBetween(d('2026-03-28'), d('2026-03-29'))).toBe(1);
    expect(daysBetween(d('2026-03-29'), d('2026-03-30'))).toBe(1);
    expect(daysBetween(d('2026-10-24'), d('2026-10-26'))).toBe(2);
  });
  it('rechnet über den Jahreswechsel', () => {
    expect(addDays(d('2026-12-28'), 7)).toBe('2027-01-04');
    expect(addDays(d('2027-01-01'), -1)).toBe('2026-12-31');
    expect(daysBetween(d('2025-12-31'), d('2026-01-01'))).toBe(1);
  });
  it('kennt Schaltjahre', () => {
    expect(addDays(d('2028-02-28'), 1)).toBe('2028-02-29');
    expect(addDays(d('2026-02-28'), 1)).toBe('2026-03-01');
  });
});

describe('Wochen beginnen am Montag', () => {
  it('liefert ISO-Wochentage', () => {
    expect(isoWeekday(d('2026-12-28'))).toBe(1); // Montag
    expect(isoWeekday(d('2027-01-03'))).toBe(7); // Sonntag
    expect(isoWeekday(d('1970-01-01'))).toBe(4); // Donnerstag
  });
  it('findet den Montag auch über den Jahreswechsel', () => {
    expect(startOfWeek(d('2027-01-01'))).toBe('2026-12-28');
    expect(startOfWeek(d('2026-12-28'))).toBe('2026-12-28');
    expect(startOfWeek(d('2027-01-03'))).toBe('2026-12-28');
  });
});

describe('deutsche Formate', () => {
  it('formatiert Datum', () => {
    expect(formatDate('2026-03-04' as IsoDate)).toBe('04.03.2026');
    expect(formatLongDate('2026-12-28' as IsoDate)).toBe('Montag, 28. Dezember 2026');
  });
});
