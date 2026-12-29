import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { IsoDate } from '../lib/date';
import { DEFAULT_METRICS } from '../lib/model';
import { CURRENT_DB_VERSION, DB_NAME, LotlinieDB, SCHEMA_VERSIONS } from './db';

const name = () => `mig-${Math.random()}`;

describe('Datenbank', () => {
  it('trägt einen eindeutigen Namen mit dem technischen App-Namen', () => {
    expect(DB_NAME).toBe('lotlinie-daten');
  });

  it('Versionen sind lückenlos aufsteigend', () => {
    SCHEMA_VERSIONS.forEach((v, i) => expect(v.version).toBe(i + 1));
    expect(CURRENT_DB_VERSION).toBe(SCHEMA_VERSIONS.length);
  });

  it('Migration auf v1: legt Messgrößen, Tags und Einstellungen an', async () => {
    const db = new LotlinieDB(name());
    await db.open();
    expect((await db.metrics.toArray()).map((m) => m.id).sort()).toEqual(['waist', 'weight']);
    expect(await db.metrics.get('weight')).toEqual(DEFAULT_METRICS[0]);
    expect(await db.tags.count()).toBe(3);
    expect((await db.settings.get('app'))?.theme).toBe('system');
    db.close();
  });

  it('erneutes Öffnen legt nichts doppelt an und behält Daten', async () => {
    const n = name();
    const a = new LotlinieDB(n);
    await a.entries.add({ metricId: 'weight', date: '2026-01-01' as IsoDate, value: 80, updatedAt: 1 });
    await a.metrics.update('weight', { name: 'Körpergewicht' });
    a.close();
    const b = new LotlinieDB(n);
    expect(await b.metrics.count()).toBe(2);
    expect((await b.metrics.get('weight'))?.name).toBe('Körpergewicht');
    expect(await b.entries.count()).toBe(1);
    b.close();
  });

  it('höchstens ein Wert pro Messgröße und Tag', async () => {
    const db = new LotlinieDB(name());
    const e = (metricId: string, value: number) => ({ metricId, date: '2026-01-01' as IsoDate, value, updatedAt: 1 });
    await db.entries.add(e('weight', 80));
    await expect(db.entries.add(e('weight', 81))).rejects.toThrow();
    await db.entries.add(e('waist', 90));
    expect(await db.entries.count()).toBe(2);
    db.close();
  });

  it('Migration auf v2: erhält alle Daten und ergänzt Änderungszeiten und Löschvermerke', async () => {
    const n = name();
    // Datenbank im Stand von Version 1 anlegen und füllen
    const v1 = new LotlinieDB(n, SCHEMA_VERSIONS.slice(0, 1));
    await v1.entries.add({ metricId: 'weight', date: '2026-01-01' as IsoDate, value: 80, updatedAt: 5 });
    await v1.days.put({ date: '2026-01-01' as IsoDate, note: 'x', tagIds: ['krank'], updatedAt: 5 });
    await v1.goals.put({ metricId: 'weight', target: 75, startValue: 80, startDate: '2026-01-01' as IsoDate });
    await v1.metrics.update('weight', { name: 'Körpergewicht' });
    await v1.settings.update('app', { heightCm: 180 });
    v1.close();

    const v2 = new LotlinieDB(n, SCHEMA_VERSIONS.slice(0, 2));
    await v2.open();
    expect(v2.verno).toBe(2);
    expect(await v2.entries.toArray()).toMatchObject([{ metricId: 'weight', value: 80, updatedAt: 5 }]);
    expect(await v2.days.get('2026-01-01' as IsoDate)).toMatchObject({ note: 'x', tagIds: ['krank'] });
    expect(await v2.metrics.get('weight')).toMatchObject({ name: 'Körpergewicht', updatedAt: 0 });
    expect(await v2.tags.get('krank')).toMatchObject({ name: 'krank', updatedAt: 0 });
    expect(await v2.goals.get('weight')).toMatchObject({ target: 75, updatedAt: 0 });
    expect(await v2.settings.get('app')).toMatchObject({ heightCm: 180, heightUpdatedAt: 0 });
    expect(await v2.table('tombstones').count()).toBe(0);
    v2.close();
  });

  it('Migration auf v3: entfernt die Löschvermerke, alle Daten bleiben', async () => {
    const n = name();
    const v2 = new LotlinieDB(n, SCHEMA_VERSIONS.slice(0, 2));
    await v2.entries.add({ metricId: 'weight', date: '2026-01-01' as IsoDate, value: 80, updatedAt: 5 });
    await v2.days.put({ date: '2026-01-01' as IsoDate, note: 'x', tagIds: ['urlaub'], updatedAt: 5 });
    await v2.goals.put({ metricId: 'weight', target: 75, startValue: 80, startDate: '2026-01-01' as IsoDate, updatedAt: 7 });
    await v2.table('tombstones').put({ key: 'days:2025-12-31', table: 'days', id: '2025-12-31', deletedAt: 3 });
    v2.close();

    const v3 = new LotlinieDB(n);
    await v3.open();
    expect(v3.verno).toBe(3);
    expect(v3.tables.map((t) => t.name)).not.toContain('tombstones');
    expect(await v3.entries.toArray()).toMatchObject([{ metricId: 'weight', value: 80 }]);
    expect(await v3.days.get('2026-01-01' as IsoDate)).toMatchObject({ note: 'x', tagIds: ['urlaub'] });
    expect(await v3.goals.get('weight')).toMatchObject({ target: 75, updatedAt: 7 });
    expect(await v3.metrics.count()).toBe(2);
    v3.close();
  });

  it('Vorlage für künftige Migrationen: neue Version erhält alle Daten', async () => {
    const n = name();
    const v1 = new LotlinieDB(n);
    await v1.entries.add({ metricId: 'weight', date: '2026-01-01' as IsoDate, value: 80, updatedAt: 1 });
    await v1.days.put({ date: '2026-01-01' as IsoDate, note: 'x', tagIds: ['krank'], updatedAt: 1 });
    v1.close();

    const next = [
      ...SCHEMA_VERSIONS,
      {
        version: SCHEMA_VERSIONS.length + 1,
        stores: { days: 'date, updatedAt' },
        upgrade: async (tx: import('dexie').Transaction) => {
          await tx.table('days').toCollection().modify((d: { migrated?: boolean }) => {
            d.migrated = true;
          });
        },
      },
    ];
    const v2 = new LotlinieDB(n, next);
    expect(await v2.entries.count()).toBe(1);
    expect(await v2.days.get('2026-01-01' as IsoDate)).toMatchObject({ note: 'x', tagIds: ['krank'], migrated: true });
    expect(await v2.metrics.count()).toBe(2);
    v2.close();
  });
});
