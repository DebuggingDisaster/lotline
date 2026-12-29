import { describe, expect, it } from 'vitest';
import type { IsoDate } from '../lib/date';
import { freshStore } from './testing';

const d = (s: string) => s as IsoDate;

describe('Tage speichern', () => {
  it('speichert Werte, Notiz und Tags und lädt sie wieder', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-03-01'), values: { weight: 80.44, waist: null }, note: ' Hallo ', tagIds: ['krank'] });
    expect(await s.getDay(d('2026-03-01'))).toEqual({
      date: '2026-03-01',
      values: { weight: 80.4 },
      note: 'Hallo',
      tagIds: ['krank'],
    });
    expect(await s.getDay(d('2026-03-02'))).toBeUndefined();
  });

  it('verlangt mindestens ein ausgefülltes Feld', async () => {
    const s = freshStore();
    await expect(s.saveDay({ date: d('2026-03-01'), values: { weight: null }, note: '  ', tagIds: [] })).rejects.toThrow(
      'mindestens ein Feld',
    );
  });

  it('akzeptiert nur Notiz oder nur Tags', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-03-01'), values: {}, note: 'nur Notiz', tagIds: [] });
    await s.saveDay({ date: d('2026-03-02'), values: {}, note: '', tagIds: ['urlaub'] });
    expect((await s.listDays()).length).toBe(2);
  });

  it('lehnt Werte außerhalb des Bereichs ab und ändert dann nichts', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-03-01'), values: { weight: 80 }, note: '', tagIds: [] });
    await expect(
      s.saveDay({ date: d('2026-03-01'), values: { weight: 81, waist: 10 }, note: 'neu', tagIds: [] }),
    ).rejects.toThrow('Bauchumfang: erlaubt sind 30 bis 250 cm');
    expect(await s.getDay(d('2026-03-01'))).toEqual({ date: '2026-03-01', values: { weight: 80 }, note: '', tagIds: [] });
  });

  it('bearbeitet und entfernt einzelne Werte', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-03-01'), values: { weight: 80, waist: 90 }, note: 'a', tagIds: [] });
    await s.saveDay({ date: d('2026-03-01'), values: { weight: 79.5, waist: null }, note: '', tagIds: [] });
    expect(await s.getDay(d('2026-03-01'))).toEqual({ date: '2026-03-01', values: { weight: 79.5 }, note: '', tagIds: [] });
    expect(await s.db.days.count()).toBe(0);
    expect(await s.db.entries.count()).toBe(1);
  });

  it('lehnt unbekannte Tags und ungültige Daten ab', async () => {
    const s = freshStore();
    await expect(s.saveDay({ date: d('2026-03-01'), values: {}, note: '', tagIds: ['gibtsnicht'] })).rejects.toThrow();
    await expect(s.saveDay({ date: d('2026-02-30'), values: { weight: 80 }, note: '', tagIds: [] })).rejects.toThrow(
      'Ungültiges Datum',
    );
  });

  it('setzt updatedAt nur bei echter Änderung', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-03-01'), values: { weight: 80 }, note: '', tagIds: [] });
    const before = await s.lastChangeAt();
    await new Promise((r) => setTimeout(r, 5));
    await s.saveDay({ date: d('2026-03-01'), values: { weight: 80 }, note: '', tagIds: [] });
    expect(await s.lastChangeAt()).toBe(before);
  });
});

describe('Verlauf', () => {
  it('listet neueste zuerst und filtert nach Tag', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-05'), values: { weight: 80 }, note: '', tagIds: [] });
    await s.saveDay({ date: d('2026-02-01'), values: { waist: 90 }, note: '', tagIds: ['urlaub'] });
    await s.saveDay({ date: d('2025-12-31'), values: { weight: 81 }, note: '', tagIds: ['urlaub'] });
    expect((await s.listDays()).map((r) => r.date)).toEqual(['2026-02-01', '2026-01-05', '2025-12-31']);
    expect((await s.listDays('urlaub')).map((r) => r.date)).toEqual(['2026-02-01', '2025-12-31']);
  });

  it('Löschen lässt sich rückgängig machen', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-05'), values: { weight: 80, waist: 92 }, note: 'n', tagIds: ['krank'] });
    const before = await s.getDay(d('2026-01-05'));
    const snap = await s.deleteDay(d('2026-01-05'));
    expect(await s.getDay(d('2026-01-05'))).toBeUndefined();
    await s.restoreDay(snap);
    expect(await s.getDay(d('2026-01-05'))).toEqual(before);
  });

  it('findet den letzten Wert vor einem Datum', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: '', tagIds: [] });
    await s.saveDay({ date: d('2026-01-03'), values: { weight: 81 }, note: '', tagIds: [] });
    await s.saveDay({ date: d('2026-01-09'), values: { weight: 82 }, note: '', tagIds: [] });
    expect((await s.previousValue('weight', d('2026-01-05')))?.value).toBe(81);
    expect(await s.previousValue('weight', d('2026-01-01'))).toBeUndefined();
  });
});

describe('Tags', () => {
  it('legt an, benennt um und verhindert doppelte Namen', async () => {
    const s = freshStore();
    const t = await s.addTag('  Diät  ');
    expect(t.name).toBe('Diät');
    await expect(s.addTag('diät')).rejects.toThrow('gibt es schon');
    await expect(s.addTag('a,b')).rejects.toThrow('Komma');
    await s.updateTag(t.id, { name: 'Ernährung' });
    expect((await s.tags()).map((x) => x.name)).toContain('Ernährung');
  });

  it('Löschen entfernt den Tag von allen Tagen, Messwerte bleiben', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: '', tagIds: ['krank'] });
    await s.saveDay({ date: d('2026-01-02'), values: {}, note: '', tagIds: ['krank'] });
    await s.saveDay({ date: d('2026-01-03'), values: {}, note: 'x', tagIds: ['krank', 'urlaub'] });
    expect(await s.countDaysWithTag('krank')).toBe(3);
    await s.deleteTag('krank');
    expect(await s.countDaysWithTag('krank')).toBe(0);
    expect(await s.getDay(d('2026-01-01'))).toEqual({ date: '2026-01-01', values: { weight: 80 }, note: '', tagIds: [] });
    expect(await s.getDay(d('2026-01-02'))).toBeUndefined();
    expect((await s.getDay(d('2026-01-03')))?.tagIds).toEqual(['urlaub']);
  });
});

describe('Messgrößen', () => {
  it('legt eigene an und hängt sie hinten an', async () => {
    const s = freshStore();
    const m = await s.addMetric({ name: 'Hüfte', unit: 'cm', decimals: 1, min: 30, max: 250, minSpan: 4, trendProfile: 'rare' });
    expect(m.sortOrder).toBe(2);
    expect((await s.metrics()).map((x) => x.name)).toEqual(['Gewicht', 'Bauchumfang', 'Hüfte']);
    await expect(
      s.addMetric({ name: 'hüfte', unit: 'cm', decimals: 1, min: 30, max: 250, minSpan: 4, trendProfile: 'rare' }),
    ).rejects.toThrow('gibt es schon');
  });

  it('sperrt die Einheit, sobald Werte existieren', async () => {
    const s = freshStore();
    await s.updateMetric('waist', { unit: 'in' });
    await s.updateMetric('waist', { unit: 'cm' });
    await s.saveDay({ date: d('2026-01-01'), values: { waist: 90 }, note: '', tagIds: [] });
    await expect(s.updateMetric('waist', { unit: 'in' })).rejects.toThrow('Einheit');
    await s.updateMetric('waist', { name: 'Taille' });
    expect((await s.metric('waist'))?.name).toBe('Taille');
  });

  it('verhindert einen Bereich, der vorhandene Werte ausschließt', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: '', tagIds: [] });
    await expect(s.updateMetric('weight', { max: 70 })).rejects.toThrow('außerhalb');
  });

  it('ändert die Reihenfolge, archiviert ohne Verlust und löscht mit Werten', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80, waist: 90 }, note: '', tagIds: [] });
    await s.reorderMetrics(['waist', 'weight']);
    expect((await s.metrics()).map((m) => m.id)).toEqual(['waist', 'weight']);
    await s.updateMetric('waist', { archived: true });
    expect((await s.activeMetrics()).map((m) => m.id)).toEqual(['weight']);
    expect(await s.countEntries('waist')).toBe(1);
    await s.deleteMetric('waist');
    expect(await s.countEntries('waist')).toBe(0);
    expect(await s.countEntries('weight')).toBe(1);
  });
});

describe('Ziele und Einstellungen', () => {
  it('speichert Ziele und prüft den Bereich', async () => {
    const s = freshStore();
    await s.setGoal({ metricId: 'weight', target: 75, startValue: 82, startDate: d('2026-01-01') });
    expect(await s.goals()).toHaveLength(1);
    await expect(s.setGoal({ metricId: 'weight', target: 5, startValue: 82, startDate: d('2026-01-01') })).rejects.toThrow();
  });

  it('speichert Körpergröße und Farbschema', async () => {
    const s = freshStore();
    await s.updateSettings({ heightCm: 180, theme: 'dark' });
    expect(await s.settings()).toMatchObject({ heightCm: 180, theme: 'dark', lastBackupAt: null });
    await expect(s.updateSettings({ heightCm: 20 })).rejects.toThrow();
  });

  it('Alle Daten löschen stellt den Startzustand her', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: 'x', tagIds: ['krank'] });
    await s.addTag('Extra');
    await s.updateSettings({ heightCm: 180 });
    await s.clearAll();
    expect(await s.db.entries.count()).toBe(0);
    expect(await s.db.days.count()).toBe(0);
    expect(await s.db.tags.count()).toBe(3);
    expect(await s.metrics()).toHaveLength(2);
    expect((await s.settings()).heightCm).toBeNull();
  });
});

describe('Löschvermerke für die Synchronisation', () => {
  const keys = async (s: import('./store').Store) => (await s.db.tombstones.toArray()).map((t) => t.key).sort();

  it('Werte und Tage löschen legt Vermerke an, erneutes Anlegen entfernt sie', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80, waist: 90 }, note: 'n', tagIds: [] });
    await s.saveDay({ date: d('2026-01-01'), values: { weight: null }, note: 'n', tagIds: [] });
    expect(await keys(s)).toEqual(['entries:weight|2026-01-01']);
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 81 }, note: 'n', tagIds: [] });
    expect(await keys(s)).toEqual([]);
    await s.deleteDay(d('2026-01-01'));
    expect(await keys(s)).toEqual(['days:2026-01-01', 'entries:waist|2026-01-01', 'entries:weight|2026-01-01']);
  });

  it('Rückgängig macht Löschungen ungeschehen und gilt als neuere Änderung', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: 'n', tagIds: [] });
    const before = (await s.db.entries.toArray())[0]!.updatedAt;
    const snap = await s.deleteDay(d('2026-01-01'));
    await new Promise((r) => setTimeout(r, 3));
    await s.restoreDay(snap);
    expect(await keys(s)).toEqual([]);
    expect((await s.db.entries.toArray())[0]!.updatedAt).toBeGreaterThan(before);
  });

  it('Messgröße löschen vermerkt Messgröße, Werte und Ziel', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { waist: 90 }, note: '', tagIds: [] });
    await s.setGoal({ metricId: 'waist', target: 85, startValue: 90, startDate: d('2026-01-01') });
    await s.deleteMetric('waist');
    expect(await keys(s)).toEqual(['entries:waist|2026-01-01', 'goals:waist', 'metrics:waist']);
  });

  it('Tag löschen vermerkt den Tag und leer gewordene Tage', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-02'), values: {}, note: '', tagIds: ['krank'] });
    await s.deleteTag('krank');
    expect(await keys(s)).toEqual(['days:2026-01-02', 'tags:krank']);
  });

  it('Änderungen setzen die Änderungszeit', async () => {
    const s = freshStore();
    await s.updateMetric('weight', { name: 'Körpergewicht' });
    await s.updateSettings({ heightCm: 180 });
    const t = await s.addTag('Neu');
    await s.setGoal({ metricId: 'weight', target: 75, startValue: 80, startDate: d('2026-01-01') });
    expect((await s.metric('weight'))?.updatedAt).toBeGreaterThan(0);
    expect((await s.settings()).heightUpdatedAt).toBeGreaterThan(0);
    expect(t.updatedAt).toBeGreaterThan(0);
    expect((await s.goals())[0]?.updatedAt).toBeGreaterThan(0);
  });

  it('Alle Daten löschen entfernt auch die Vermerke', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: '', tagIds: [] });
    await s.deleteDay(d('2026-01-01'));
    await s.clearAll();
    expect(await keys(s)).toEqual([]);
  });
});
