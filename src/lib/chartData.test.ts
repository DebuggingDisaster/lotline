import { describe, expect, it } from 'vitest';
import { buildChartSeries, rangeBounds, tagRuns, toSeconds, yRange } from './chartData';
import type { IsoDate } from './date';

const d = (s: string) => s as IsoDate;

describe('Diagrammdaten', () => {
  it('unterbricht die Durchschnittslinie nach Lücken über 14 Tagen', () => {
    const s = buildChartSeries([
      { date: d('2026-01-01'), value: 80 },
      { date: d('2026-01-20'), value: 81 },
      { date: d('2026-01-21'), value: 82 },
    ]);
    expect(s.values).toEqual([80, null, 81, 82]);
    expect(s.avg).toEqual([80, null, 81, 81.5]);
    expect(s.dates).toEqual(['2026-01-01', null, '2026-01-20', '2026-01-21']);
    expect(s.x[1]).toBeGreaterThan(s.x[0]!);
    expect(s.x[1]).toBeLessThan(s.x[2]!);
  });

  it('nutzt lokale Mitternacht, auch über die Zeitumstellung', () => {
    // Der 29.03.2026 hat nur 23 Stunden; die Punkte liegen trotzdem jeweils auf Mitternacht.
    expect(toSeconds(d('2026-03-30')) - toSeconds(d('2026-03-29'))).toBe(23 * 3600);
    expect(new Date(toSeconds(d('2026-03-29')) * 1000).getHours()).toBe(0);
    expect(new Date(toSeconds(d('2026-10-26')) * 1000).getHours()).toBe(0);
  });

  it('kommt mit null, einem und zwei Werten zurecht', () => {
    expect(buildChartSeries([]).x).toEqual([]);
    expect(buildChartSeries([{ date: d('2026-01-01'), value: 80 }]).avg).toEqual([80]);
    expect(buildChartSeries([{ date: d('2026-01-01'), value: 80 }, { date: d('2026-01-02'), value: 81 }]).avg).toEqual([80, 80.5]);
  });

  it('y-Bereich zeigt mindestens minSpan', () => {
    expect(yRange(80, 80.5, 4)).toEqual([78.25, 82.25]);
    const [lo, hi] = yRange(70, 90, 4);
    expect(lo).toBeCloseTo(68.4);
    expect(hi).toBeCloseTo(91.6);
    expect(yRange(null, null, 4)).toEqual([0, 4]);
  });

  it('Zeiträume enden heute', () => {
    expect(rangeBounds('30', d('2026-12-28'), d('2020-01-01'))).toEqual(['2026-11-29', '2026-12-28']);
    expect(rangeBounds('all', d('2026-12-28'), d('2020-01-01'))).toEqual(['2020-01-01', '2026-12-28']);
    expect(rangeBounds('all', d('2026-12-28'), undefined)).toEqual(['2026-11-29', '2026-12-28']);
  });

  it('eigener Zeitraum: geordnet, höchstens bis heute, mindestens zwei Tage', () => {
    const t = d('2026-12-28');
    expect(rangeBounds('custom', t, undefined, { from: d('2026-03-01'), to: d('2026-06-30') })).toEqual(['2026-03-01', '2026-06-30']);
    expect(rangeBounds('custom', t, undefined, { from: d('2026-06-30'), to: d('2026-03-01') })).toEqual(['2026-03-01', '2026-06-30']);
    expect(rangeBounds('custom', t, undefined, { from: d('2026-12-01'), to: d('2027-02-01') })).toEqual(['2026-12-01', '2026-12-28']);
    expect(rangeBounds('custom', t, undefined, { from: d('2027-01-05'), to: d('2027-02-01') })).toEqual(['2026-12-27', '2026-12-28']);
    expect(rangeBounds('custom', t, undefined, { from: d('2026-05-05'), to: d('2026-05-05') })).toEqual(['2026-05-04', '2026-05-05']);
    expect(rangeBounds('custom', t, undefined)).toEqual(['2026-09-30', '2026-12-28']);
  });

  it('fasst aufeinanderfolgende Tage mit demselben Tag zusammen', () => {
    const day = (date: string, tagIds: string[]) => ({ date: d(date), note: '', tagIds, updatedAt: 0 });
    expect(
      tagRuns([
        day('2026-01-01', ['u']),
        day('2026-01-02', ['u', 'k']),
        day('2026-01-03', ['u']),
        day('2026-01-05', ['u']),
        day('2025-12-31', ['u']),
      ]),
    ).toEqual([
      { tagId: 'u', from: '2025-12-31', to: '2026-01-03' },
      { tagId: 'k', from: '2026-01-02', to: '2026-01-02' },
      { tagId: 'u', from: '2026-01-05', to: '2026-01-05' },
    ]);
  });
});

describe('Vorjahr', () => {
  it('verschiebt Daten um ein Jahr, auch den 29. Februar', async () => {
    const { shiftYears } = await import('./chartData');
    expect(shiftYears(d('2025-12-28'), 1)).toBe('2026-12-28');
    expect(shiftYears(d('2028-02-29'), 1)).toBe('2029-02-28');
    expect(shiftYears(d('2027-02-28'), 1)).toBe('2028-02-28');
  });

  it('legt den Vorjahresdurchschnitt über das aktuelle Jahr, mit Lücken', async () => {
    const { previousYearSeries } = await import('./chartData');
    const s = previousYearSeries([
      { date: d('2025-03-01'), value: 80 },
      { date: d('2025-03-02'), value: 82 },
      { date: d('2025-04-01'), value: 90 },
    ]);
    expect(s.dates).toEqual(['2026-03-01', '2026-03-02', null, '2026-04-01']);
    expect(s.avg).toEqual([80, 81, null, 90]);
    expect(s.byDate.get(d('2026-03-02'))).toBe(81);
  });
});
