import { describe, expect, it } from 'vitest';
import type { IsoDate } from '../lib/date';
import { buildSyncFile, mergeSync, parseSyncFile } from '../lib/sync';
import type { Store } from './store';
import { freshStore } from './testing';

const d = (s: string) => s as IsoDate;
const wait = () => new Promise((r) => setTimeout(r, 3));

/** Gerät a liest die Sync-Datei von Gerät b (über echtes JSON). */
async function pull(a: Store, b: Store, name = 'B') {
  const file = JSON.parse(JSON.stringify(buildSyncFile(await b.syncState(), { id: name, name })));
  const r = mergeSync(await a.syncState(), parseSyncFile(file).state);
  await a.applyMerge(r);
  return r.counts;
}

async function view(s: Store) {
  const days = await s.listDays();
  const tags = new Map((await s.tags()).map((t) => [t.id, t.name]));
  return days.map((x) => ({ ...x, tagIds: x.tagIds.map((id) => tags.get(id)).sort() }));
}

describe('Synchronisation zwischen zwei Datenbanken', () => {
  it('Laptop und Handy gleichen Werte, Notizen, Tags und Löschungen ab', async () => {
    const laptop = freshStore();
    const handy = freshStore();

    await laptop.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: 'Laptop', tagIds: ['urlaub'] });
    await handy.saveDay({ date: d('2026-01-02'), values: { weight: 79.5, waist: 91 }, note: '', tagIds: [] });
    const sport = await handy.addTag('Sport');
    await handy.saveDay({ date: d('2026-01-03'), values: {}, note: 'Lauf', tagIds: [sport.id] });

    // 2 Werte, 1 Tag mit Notiz, 1 neuer Tag
    expect(await pull(laptop, handy)).toMatchObject({ added: 4 });
    expect(await pull(handy, laptop)).toMatchObject({ added: 2 });
    expect(await view(laptop)).toEqual(await view(handy));

    // Handy löscht einen Tag, Laptop ändert einen Wert
    await wait();
    await handy.deleteDay(d('2026-01-03'));
    await laptop.saveDay({ date: d('2026-01-02'), values: { weight: 79.4 }, note: '', tagIds: [] });
    await pull(laptop, handy);
    await pull(handy, laptop);
    const v = await view(laptop);
    expect(v).toEqual(await view(handy));
    expect(v.map((x) => x.date)).toEqual(['2026-01-02', '2026-01-01']);
    expect(v[0]!.values).toEqual({ weight: 79.4, waist: 91 });

    // Nochmal abgleichen ändert nichts
    expect(await pull(laptop, handy)).toEqual({ added: 0, updated: 0, deleted: 0 });
  });

  it('Rückgängig nach dem Löschen setzt sich beim Abgleich durch', async () => {
    const a = freshStore();
    const b = freshStore();
    await a.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: '', tagIds: [] });
    await pull(b, a);
    await wait();
    const snap = await a.deleteDay(d('2026-01-01'));
    await pull(b, a);
    expect(await b.getDay(d('2026-01-01'))).toBeUndefined();
    await wait();
    await a.restoreDay(snap);
    await pull(b, a);
    expect((await b.getDay(d('2026-01-01')))?.values.weight).toBe(80);
  });

  it('Alle Daten löschen auf einem Gerät löscht nichts auf dem anderen', async () => {
    const a = freshStore();
    const b = freshStore();
    await a.saveDay({ date: d('2026-01-01'), values: { weight: 80 }, note: '', tagIds: [] });
    await pull(b, a);
    await a.clearAll();
    expect(await pull(b, a)).toMatchObject({ deleted: 0 });
    expect((await b.getDay(d('2026-01-01')))?.values.weight).toBe(80);
    // Das zurückgesetzte Gerät bekommt die Daten beim nächsten Abgleich zurück.
    await pull(a, b);
    expect((await a.getDay(d('2026-01-01')))?.values.weight).toBe(80);
  });

  it('Körpergröße und Ziele werden abgeglichen', async () => {
    const a = freshStore();
    const b = freshStore();
    await a.updateSettings({ heightCm: 180 });
    await a.setGoal({ metricId: 'weight', target: 75, startValue: 80, startDate: d('2026-01-01') });
    await pull(b, a);
    expect((await b.settings()).heightCm).toBe(180);
    expect((await b.goals())[0]).toMatchObject({ target: 75 });
  });
});
