import { describe, expect, it } from 'vitest';
import type { IsoDate } from './date';
import { coverage, formatMonth, monthGrid, monthOf, shiftMonth } from './calendar';

describe('Messkalender', () => {
  it('beginnt die Woche am Montag', () => {
    const g = monthGrid({ year: 2026, month: 12 }); // 1.12.2026 ist ein Dienstag
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.at(-1)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null]);
    expect(g).toHaveLength(5);
  });

  it('kennt Februar im Schaltjahr und Monate mit sechs Wochen', () => {
    expect(monthGrid({ year: 2028, month: 2 }).flat().filter(Boolean)).toHaveLength(29);
    expect(monthGrid({ year: 2026, month: 3 })).toHaveLength(6); // 1.3.2026 ist ein Sonntag
  });

  it('blättert über den Jahreswechsel', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth({ year: 2026, month: 5 }, -17)).toEqual({ year: 2024, month: 12 });
    expect(monthOf('2026-12-28' as IsoDate)).toEqual({ year: 2026, month: 12 });
  });

  it('zählt gemessene Tage nur bis heute', () => {
    const measured = new Set(['2026-12-01', '2026-12-05', '2026-12-30']);
    expect(coverage({ year: 2026, month: 12 }, measured, '2026-12-28' as IsoDate)).toEqual({ measured: 2, days: 28 });
    expect(coverage({ year: 2026, month: 11 }, measured, '2026-12-28' as IsoDate)).toEqual({ measured: 0, days: 30 });
    expect(coverage({ year: 2027, month: 1 }, measured, '2026-12-28' as IsoDate)).toEqual({ measured: 0, days: 0 });
  });

  it('formatiert den Monat auf Deutsch', () => {
    expect(formatMonth({ year: 2026, month: 3 })).toBe('März 2026');
  });
});
