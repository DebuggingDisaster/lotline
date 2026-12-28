import { describe, expect, it } from 'vitest';
import { BACKUP_MIGRATIONS, BACKUP_SCHEMA_VERSION, buildBackup, parseBackup } from './backup';
import type { IsoDate } from './date';
import { DEFAULT_METRICS, DEFAULT_SETTINGS, DEFAULT_TAGS } from './model';

const data = {
  metrics: [...DEFAULT_METRICS],
  entries: [{ id: 7, metricId: 'weight', date: '2026-01-01' as IsoDate, value: 80.4, updatedAt: 5 }],
  days: [{ date: '2026-01-01' as IsoDate, note: 'Notiz', tagIds: ['urlaub', 'weg'], updatedAt: 5 }],
  tags: [...DEFAULT_TAGS],
  goals: [{ metricId: 'weight', target: 75, startValue: 82, startDate: '2026-01-01' as IsoDate }],
  settings: { ...DEFAULT_SETTINGS, heightCm: 180 },
};

describe('Backup', () => {
  it('enthält schemaVersion, exportedAt und alle Tabellen', () => {
    const b = buildBackup(data, new Date('2026-12-28T10:00:00Z'));
    expect(b).toMatchObject({ app: 'lotlinie', schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: '2026-12-28T10:00:00.000Z' });
    expect(Object.keys(b.data).sort()).toEqual(['days', 'entries', 'goals', 'metrics', 'settings', 'tags']);
    expect(b.data.entries[0]).not.toHaveProperty('id');
  });

  it('liest das eigene Format zurück', () => {
    const parsed = parseBackup(JSON.parse(JSON.stringify(buildBackup(data))));
    expect(parsed.entries).toEqual([{ ref: 'weight', date: '2026-01-01', value: 80.4, where: 'Wert 1' }]);
    expect(parsed.days[0]).toMatchObject({ note: 'Notiz', tags: ['Urlaub'] });
    expect(parsed.goals).toHaveLength(1);
    expect(parsed.settings).toEqual({ heightCm: 180, theme: 'system' });
    expect(parsed.metrics.map((m) => m.id)).toEqual(['weight', 'waist']);
  });

  it('meldet fremde, neuere und beschädigte Dateien verständlich', () => {
    expect(() => parseBackup({ foo: 1 })).toThrow('kein Backup');
    expect(() => parseBackup([])).toThrow('kein Backup');
    expect(() => parseBackup({ app: 'lotlinie', schemaVersion: 99, data: {} })).toThrow('neueren Version');
    expect(() => parseBackup({ app: 'lotlinie', schemaVersion: 'x', data: {} })).toThrow('beschädigt');
    expect(() => parseBackup({ app: 'lotlinie', schemaVersion: 1, data: { entries: 'x' } })).toThrow('beschädigt');
  });

  it('sammelt unvollständige Datensätze als Probleme', () => {
    const p = parseBackup({ app: 'lotlinie', schemaVersion: 1, data: { entries: [{ metricId: 'weight' }, null] } });
    expect(p.problems).toHaveLength(2);
  });

  it('jede ältere Formatversion hat eine Migration', () => {
    for (let v = 1; v < BACKUP_SCHEMA_VERSION; v++) expect(BACKUP_MIGRATIONS[v], `Migration ${v}`).toBeTypeOf('function');
  });
});
