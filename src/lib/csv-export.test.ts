import { describe, expect, it } from 'vitest';
import { BOM, parseCsv } from './csv';
import { buildCsv, looksLikeOwnCsv, parseOwnCsv } from './csv-export';
import type { IsoDate } from './date';
import { DEFAULT_METRICS, DEFAULT_TAGS } from './model';

const d = (s: string) => s as IsoDate;
const metrics = [...DEFAULT_METRICS, { ...DEFAULT_METRICS[0]!, id: 'bp', name: 'Blutdruck', unit: 'mmHg', decimals: 0, sortOrder: 2, archived: true }];

describe('CSV-Export', () => {
  const csv = buildCsv(
    metrics,
    [
      { metricId: 'weight', date: d('2026-01-02'), value: 80.4, updatedAt: 0 },
      { metricId: 'waist', date: d('2026-01-01'), value: 92, updatedAt: 0 },
    ],
    [
      { date: d('2026-01-02'), note: '=HYPERLINK("x")\nzweite Zeile; mit Semikolon', tagIds: ['urlaub', 'krank'], updatedAt: 0 },
      { date: d('2026-01-03'), note: '', tagIds: ['training'], updatedAt: 0 },
    ],
    [...DEFAULT_TAGS],
  );

  it('hat BOM, Semikolon, Dezimalkomma und eine Zeile pro Tag', () => {
    expect(csv.startsWith(BOM)).toBe(true);
    const rows = parseCsv(csv, ';');
    expect(rows[0]).toEqual(['Datum', 'Gewicht (kg)', 'Bauchumfang (cm)', 'Tags', 'Notiz']);
    expect(rows.slice(1).map((r) => r[0])).toEqual(['2026-01-01', '2026-01-02', '2026-01-03']);
    expect(rows[1]).toEqual(['2026-01-01', '', '92,0', '', '']);
    expect(rows[2]![1]).toBe('80,4');
    expect(rows[2]![3]).toBe('Urlaub, krank');
  });

  it('entschärft Formeln', () => {
    const rows = parseCsv(csv, ';');
    expect(rows[2]![4]!.startsWith("'=")).toBe(true);
  });

  it('wird als eigenes Format erkannt und verlustfrei gelesen', () => {
    expect(looksLikeOwnCsv(csv)).toBe(true);
    expect(looksLikeOwnCsv('date,weight\n')).toBe(false);
    const p = parseOwnCsv(csv);
    expect(p.problems).toEqual([]);
    expect(p.metrics.map((m) => [m.name, m.unit])).toEqual([
      ['Gewicht', 'kg'],
      ['Bauchumfang', 'cm'],
    ]);
    expect(p.entries.map((e) => [e.date, e.value])).toEqual([
      ['2026-01-01', 92],
      ['2026-01-02', 80.4],
    ]);
    expect(p.days).toEqual([
      { date: '2026-01-02', note: '=HYPERLINK("x")\nzweite Zeile; mit Semikolon', tags: ['Urlaub', 'krank'], where: 'Zeile 3' },
      { date: '2026-01-03', note: '', tags: ['neues Training'], where: 'Zeile 4' },
    ]);
  });

  it('meldet fehlerhafte Zeilen', () => {
    const p = parseOwnCsv(`${BOM}Datum;Gewicht (kg);Tags;Notiz\r\n2026-13-01;80;;\r\n2026-01-01;abc;;\r\n`);
    expect(p.problems.map((x) => x.where)).toEqual(['Zeile 2', 'Zeile 3']);
  });
});
