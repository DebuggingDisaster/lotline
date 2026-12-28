import { describe, expect, it } from 'vitest';
import type { IsoDate } from '../date';
import { DEFAULT_METRICS, DEFAULT_SETTINGS, DEFAULT_TAGS } from '../model';
import { planImport, type Snapshot } from './plan';
import { emptyImport, type ImportData } from './types';

const d = (s: string) => s as IsoDate;

function base(): Snapshot {
  return {
    metrics: DEFAULT_METRICS.map((m) => ({ ...m })),
    entries: [
      { metricId: 'weight', date: d('2026-01-01'), value: 80, updatedAt: 0 },
      { metricId: 'weight', date: d('2026-01-02'), value: 81, updatedAt: 0 },
    ],
    days: [{ date: d('2026-01-01'), note: 'alt', tagIds: ['urlaub'], updatedAt: 0 }],
    tags: DEFAULT_TAGS.map((t) => ({ ...t })),
    goals: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

function csv(partial: Partial<ImportData>): ImportData {
  return { ...emptyImport('csv'), metrics: [{ ref: 'w', name: 'Gewicht', unit: 'kg' }], ...partial };
}

describe('planImport', () => {
  it('unterscheidet neu, identisch, Konflikt und fehlerhaft', () => {
    const plan = planImport(
      base(),
      csv({
        entries: [
          { ref: 'w', date: '2026-01-01', value: 80 },
          { ref: 'w', date: '2026-01-02', value: 82 },
          { ref: 'w', date: '2026-01-03', value: 83 },
          { ref: 'w', date: '2026-01-04', value: 999 },
          { ref: 'w', date: '2026-02-30', value: 80 },
        ],
        problems: [{ where: 'Zeile 9', reason: 'kaputt' }],
      }),
    );
    expect(plan.entries.map((e) => e.status)).toEqual(['identical', 'conflict', 'new', 'invalid', 'invalid']);
    expect(plan.counts).toEqual({ new: 1, identical: 1, conflict: 1, invalid: 3 });
    expect(plan.entries[1]!.label).toContain('vorhanden: 81,0 kg');
  });

  it('fasst mehrere Werte pro Tag zusammen: frühester oder Durchschnitt', () => {
    const entries = [
      { ref: 'w', date: '2026-03-01', value: 81, time: '20:00:00' },
      { ref: 'w', date: '2026-03-01', value: 80, time: '07:00:00' },
      { ref: 'w', date: '2026-03-01', value: 82.3, time: '12:00:00' },
    ];
    const earliest = planImport(base(), csv({ entries }));
    expect(earliest.entries[0]!.value?.value).toBe(80);
    expect(earliest.merged).toBe(2);
    const avg = planImport(base(), csv({ entries }), { duplicates: 'average' });
    expect(avg.entries[0]!.value?.value).toBe(81.1);
  });

  it('ohne Uhrzeit zählt die Reihenfolge in der Datei', () => {
    const plan = planImport(base(), csv({ entries: [{ ref: 'w', date: '2026-03-01', value: 79 }, { ref: 'w', date: '2026-03-01', value: 78 }] }));
    expect(plan.entries[0]!.value?.value).toBe(79);
  });

  it('legt unbekannte Messgrößen an und lehnt abweichende Einheiten ab', () => {
    const plan = planImport(
      base(),
      csv({
        metrics: [
          { ref: 'h', name: 'Hüfte', unit: 'cm' },
          { ref: 'g', name: 'Gewicht', unit: 'lb' },
        ],
        entries: [
          { ref: 'h', date: '2026-01-01', value: 101.5 },
          { ref: 'g', date: '2026-01-01', value: 170 },
        ],
      }),
    );
    expect(plan.newMetrics).toHaveLength(1);
    expect(plan.newMetrics[0]).toMatchObject({ name: 'Hüfte', unit: 'cm', decimals: 1, sortOrder: 2 });
    expect(plan.entries.map((e) => e.status)).toEqual(['new', 'invalid']);
    expect(plan.entries[1]!.reason).toContain('Einheit');
  });

  it('vergleicht Notiz und Tags je Tag und legt neue Tags an', () => {
    const plan = planImport(
      base(),
      csv({
        days: [
          { date: '2026-01-01', note: 'alt', tags: ['URLAUB'] },
          { date: '2026-01-02', note: 'neu', tags: ['Reise'] },
          { date: '2026-01-03', note: '', tags: ['a,b'] },
        ],
        tags: [{ name: 'Reise', color: '#123456' }],
      }),
    );
    expect(plan.days.map((x) => x.status)).toEqual(['identical', 'new', 'invalid']);
    expect(plan.newTags).toMatchObject([{ name: 'Reise', color: '#123456' }]);
    expect(plan.days[1]!.value?.tagIds).toEqual([plan.newTags[0]!.id]);
  });

  it('erkennt geänderte Definitionen vorhandener Messgrößen aus Backups', () => {
    const plan = planImport(base(), {
      ...emptyImport('backup'),
      metrics: [
        { ref: 'weight', id: 'weight', name: 'Körpergewicht', unit: 'kg', min: 20, max: 400 },
        { ref: 'waist', id: 'waist', name: 'Bauchumfang', unit: 'cm', max: 50 },
      ],
    });
    expect(plan.metricUpdates.map((u) => u.status)).toEqual(['conflict', 'conflict']);
    expect(plan.metricUpdates[0]!.value?.name).toBe('Körpergewicht');
    const withValues = base();
    withValues.entries.push({ metricId: 'waist', date: d('2026-01-01'), value: 90, updatedAt: 0 });
    const p2 = planImport(withValues, { ...emptyImport('backup'), metrics: [{ ref: 'waist', id: 'waist', name: 'Bauchumfang', unit: 'cm', max: 50 }] });
    expect(p2.metricUpdates[0]!.status).toBe('invalid');
  });

  it('plant Ziele und Einstellungen', () => {
    const plan = planImport(base(), {
      ...emptyImport('backup'),
      metrics: [{ ref: 'weight', id: 'weight', name: 'Gewicht', unit: 'kg' }],
      goals: [{ ref: 'weight', target: 75, startValue: 82, startDate: '2026-01-01' }],
      settings: { heightCm: 180, theme: 'dark' },
    });
    expect(plan.goals[0]!.status).toBe('new');
    expect(plan.settings.map((s) => s.status)).toEqual(['new', 'new']);
  });
});
