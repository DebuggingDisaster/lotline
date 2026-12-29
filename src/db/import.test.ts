import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup } from '../lib/backup';
import { buildCsv, parseOwnCsv } from '../lib/csv-export';
import type { IsoDate } from '../lib/date';
import { planImport } from '../lib/import/plan';
import type { Store } from './store';
import { freshStore } from './testing';

const d = (s: string) => s as IsoDate;

async function fill(s: Store) {
  const tag = await s.addTag('Reise');
  await s.addTag('ungenutzt');
  const hip = await s.addMetric({ name: 'Hüfte', unit: 'cm', decimals: 1, min: 30, max: 250, minSpan: 4, trendProfile: 'rare' });
  await s.updateMetric('weight', { name: 'Körpergewicht' });
  await s.saveDay({ date: d('2026-01-01'), values: { weight: 80.4, waist: 92.1, [hip.id]: 101 }, note: 'Zeile 1\nZeile 2', tagIds: ['urlaub', tag.id] });
  await s.saveDay({ date: d('2026-01-05'), values: { weight: 79.9 }, note: '=1+1', tagIds: [] });
  await s.saveDay({ date: d('2026-01-07'), values: {}, note: '', tagIds: ['krank'] });
  await s.setGoal({ metricId: 'weight', target: 75, startValue: 80.4, startDate: d('2026-01-01') });
  await s.updateSettings({ heightCm: 181, theme: 'dark' });
}

/** Vergleichbarer Stand ohne interne IDs und Zeitstempel. */
async function state(s: Store) {
  const snap = await s.snapshot();
  const tagName = new Map(snap.tags.map((t) => [t.id, t.name]));
  return {
    // Änderungszeiten (updatedAt) gehören nicht zum inhaltlichen Stand.
    metrics: snap.metrics.map(({ id, updatedAt: _u, ...m }) => ({ ...m, id: id.startsWith('m-') ? 'custom' : id })),
    entries: snap.entries
      .map((e) => ({ m: snap.metrics.find((m) => m.id === e.metricId)!.name, date: e.date, value: e.value }))
      .sort((a, b) => `${a.date}${a.m}`.localeCompare(`${b.date}${b.m}`)),
    days: snap.days
      .map((x) => ({ date: x.date, note: x.note, tags: x.tagIds.map((id) => tagName.get(id)).sort() }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    tags: snap.tags.map((t) => ({ name: t.name, color: t.color })).sort((a, b) => a.name.localeCompare(b.name)),
    goals: snap.goals.map(({ updatedAt: _u, ...g }) => g),
    settings: { heightCm: snap.settings.heightCm, theme: snap.settings.theme },
  };
}

describe('Import in die Datenbank', () => {
  it('JSON-Export, Alle Daten löschen und Import stellen denselben Stand her', async () => {
    const s = freshStore();
    await fill(s);
    const before = await state(s);
    const file = JSON.stringify(buildBackup(await s.snapshot()));
    await s.clearAll();
    const plan = planImport(await s.snapshot(), parseBackup(JSON.parse(file)));
    expect(plan.counts.invalid).toBe(0);
    await s.applyImport(plan, 'overwrite');
    expect(await state(s)).toEqual(before);
  });

  it('CSV-Export und erneuter Import liefern dieselben Werte, Tags und Notizen', async () => {
    const s = freshStore();
    await fill(s);
    const snap = await s.snapshot();
    const csv = buildCsv(snap.metrics, snap.entries, snap.days, snap.tags);
    const before = await state(s);
    await s.clearAll();
    // Nach dem Löschen heißt die Messgröße wieder "Gewicht"; Namen aus der CSV legen sie neu an.
    await s.updateMetric('weight', { name: 'Körpergewicht' });
    await s.applyImport(planImport(await s.snapshot(), parseOwnCsv(csv)), 'keep');
    const after = await state(s);
    expect(after.entries).toEqual(before.entries);
    expect(after.days).toEqual(before.days);
  });

  it('Konflikte: behalten oder überschreiben', async () => {
    const s = freshStore();
    await s.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: '', tagIds: [] });
    const data = parseOwnCsv('Datum;Gewicht (kg);Tags;Notiz\r\n2026-01-01;81;;\r\n2026-01-02;82;;\r\n');
    await s.applyImport(planImport(await s.snapshot(), data), 'keep');
    expect((await s.getDay(d('2026-01-01')))?.values.weight).toBe(80);
    expect((await s.getDay(d('2026-01-02')))?.values.weight).toBe(82);
    await s.applyImport(planImport(await s.snapshot(), data), 'overwrite');
    expect((await s.getDay(d('2026-01-01')))?.values.weight).toBe(81);
  });

  it('ein fehlerhafter Import verändert nichts (ganz oder gar nicht)', async () => {
    const s = freshStore();
    await fill(s);
    const before = await state(s);
    const plan = planImport(await s.snapshot(), parseOwnCsv('Datum;Gewicht (kg);Tags;Notiz\r\n2026-02-01;81;;\r\n'));
    // Ein Plan, der eine bereits vorhandene Messgröße neu anlegen will, muss scheitern.
    plan.newMetrics.push({ ...(await s.metric('weight'))! });
    await expect(s.applyImport(plan, 'overwrite')).rejects.toThrow();
    expect(await state(s)).toEqual(before);
  });
});
