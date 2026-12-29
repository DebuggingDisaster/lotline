import { describe, expect, it } from 'vitest';
import type { IsoDate } from './date';
import { DEFAULT_METRICS, DEFAULT_TAGS, entryKey, tombstoneKey, type Tombstone } from './model';
import {
  applyToState,
  buildSyncFile,
  isSyncFilename,
  mergeSync,
  parseSyncFile,
  syncFilename,
  type SyncState,
} from './sync';

const d = (s: string) => s as IsoDate;

function base(): SyncState {
  return {
    metrics: DEFAULT_METRICS.map((m) => ({ ...m, updatedAt: 0 })),
    entries: [],
    days: [],
    tags: DEFAULT_TAGS.map((t) => ({ ...t, updatedAt: 0 })),
    goals: [],
    height: { heightCm: null, updatedAt: 0 },
    tombstones: [],
  };
}

const entry = (metricId: string, date: string, value: number, updatedAt: number) => ({ metricId, date: d(date), value, updatedAt });
const tomb = (table: Tombstone['table'], id: string, deletedAt: number): Tombstone => ({ key: tombstoneKey(table, id), table, id, deletedAt });

/** Beide Geräte lesen die Datei des jeweils anderen. */
function syncBoth(a: SyncState, b: SyncState): [SyncState, SyncState] {
  const a2 = applyToState(a, mergeSync(a, b));
  const b2 = applyToState(b, mergeSync(b, a2));
  return [applyToState(a2, mergeSync(a2, b2)), b2];
}

function norm(s: SyncState) {
  const sort = <T>(l: T[], k: (x: T) => string) => [...l].sort((x, y) => k(x).localeCompare(k(y)));
  return {
    metrics: sort(s.metrics, (m) => m.id),
    entries: sort(s.entries, (e) => entryKey(e.metricId, e.date)),
    days: sort(s.days, (x) => x.date),
    tags: sort(s.tags, (t) => t.id),
    goals: sort(s.goals, (g) => g.metricId),
    height: s.height,
  };
}

describe('Sync-Dateien', () => {
  it('Dateiname je Gerät, eigenes Format', () => {
    expect(syncFilename({ id: 'a1b2c3', name: 'Mein Händy' })).toBe('lotlinie-sync-mein-haendy-a1b2c3.json');
    expect(isSyncFilename('lotlinie-sync-laptop-x.json')).toBe(true);
    expect(isSyncFilename('lotlinie-2026-12-29.json')).toBe(false);
    expect(isSyncFilename('lotlinie-auto-2026-12-29.json')).toBe(false);
  });

  it('übersteht JSON und überspringt kaputte Datensätze', () => {
    const s = base();
    s.entries.push(entry('weight', '2026-01-01', 80, 5));
    const json = JSON.parse(JSON.stringify(buildSyncFile(s, { id: 'x', name: 'Laptop' })));
    json.data.entries.push({ metricId: 'weight', date: '2026-02-30', value: 1, updatedAt: 1 }, null);
    const p = parseSyncFile(json);
    expect(p.deviceName).toBe('Laptop');
    expect(p.state.entries).toEqual([entry('weight', '2026-01-01', 80, 5)]);
    expect(p.skipped).toBe(2);
  });

  it('lehnt Backups und fremde Versionen ab', () => {
    expect(() => parseSyncFile({ app: 'lotlinie', schemaVersion: 1, data: {} })).toThrow('keine Sync-Datei');
    expect(() => parseSyncFile({ format: 'lotlinie-sync', version: 99, deviceId: 'x', data: {} })).toThrow('anderen Version');
  });
});

describe('Zusammenführen', () => {
  it('übernimmt neue Werte des anderen Geräts', () => {
    const a = base();
    const b = base();
    b.entries.push(entry('weight', '2026-01-01', 80, 10));
    b.days.push({ date: d('2026-01-01'), note: 'vom Handy', tagIds: ['urlaub'], updatedAt: 10 });
    const r = mergeSync(a, b);
    expect(r.counts).toEqual({ added: 2, updated: 0, deleted: 0 });
    expect(applyToState(a, r).entries).toEqual([entry('weight', '2026-01-01', 80, 10)]);
  });

  it('bei Änderungen auf beiden Geräten gewinnt die jüngere', () => {
    const a = base();
    const b = base();
    a.entries.push(entry('weight', '2026-01-01', 80, 10));
    b.entries.push(entry('weight', '2026-01-01', 81, 20));
    expect(applyToState(a, mergeSync(a, b)).entries[0]?.value).toBe(81);
    expect(mergeSync(b, a).counts).toEqual({ added: 0, updated: 0, deleted: 0 });
  });

  it('Löschungen werden übernommen und kommen nicht zurück', () => {
    const a = base();
    const b = base();
    a.entries.push(entry('weight', '2026-01-01', 80, 10));
    b.tombstones.push(tomb('entries', entryKey('weight', '2026-01-01'), 20));
    const r = mergeSync(a, b);
    expect(r.counts.deleted).toBe(1);
    const a2 = applyToState(a, r);
    expect(a2.entries).toEqual([]);
    // Ein drittes Gerät mit dem alten Wert bringt ihn nicht zurück.
    const c = base();
    c.entries.push(entry('weight', '2026-01-01', 80, 10));
    expect(mergeSync(a2, c).counts).toEqual({ added: 0, updated: 0, deleted: 0 });
  });

  it('ein später erneut eingetragener Wert schlägt eine ältere Löschung', () => {
    const a = base();
    const b = base();
    a.tombstones.push(tomb('entries', entryKey('weight', '2026-01-01'), 10));
    b.entries.push(entry('weight', '2026-01-01', 79, 20));
    const a2 = applyToState(a, mergeSync(a, b));
    expect(a2.entries).toEqual([entry('weight', '2026-01-01', 79, 20)]);
    expect(a2.tombstones).toEqual([]);
  });

  it('gleichnamige Tags werden nicht doppelt angelegt', () => {
    const a = base();
    const b = base();
    a.tags.push({ id: 't-a', name: 'Fasten', color: '#111111', updatedAt: 5 });
    b.tags.push({ id: 't-b', name: 'fasten', color: '#222222', updatedAt: 6 });
    b.days.push({ date: d('2026-01-01'), note: '', tagIds: ['t-b'], updatedAt: 7 });
    const a2 = applyToState(a, mergeSync(a, b));
    expect(a2.tags.filter((t) => t.name.toLowerCase() === 'fasten')).toHaveLength(1);
    expect(a2.days[0]?.tagIds).toEqual(['t-a']);
  });

  it('eine gelöschte Messgröße nimmt ihre Werte und ihr Ziel mit', () => {
    const a = base();
    a.entries.push(entry('waist', '2026-01-01', 90, 5));
    a.goals.push({ metricId: 'waist', target: 85, startValue: 90, startDate: d('2026-01-01'), updatedAt: 5 });
    const b = base();
    b.metrics = b.metrics.filter((m) => m.id !== 'waist');
    b.tombstones.push(tomb('metrics', 'waist', 20));
    const a2 = applyToState(a, mergeSync(a, b));
    expect(a2.metrics.map((m) => m.id)).toEqual(['weight']);
    expect(a2.entries).toEqual([]);
    expect(a2.goals).toEqual([]);
  });

  it('Werte zu unbekannten Messgrößen werden übersprungen', () => {
    const a = base();
    const b = base();
    b.entries.push(entry('m-gibtsnicht', '2026-01-01', 1, 5));
    const r = mergeSync(a, b);
    expect(r.skipped).toBe(1);
    expect(r.counts.added).toBe(0);
  });

  it('Körpergröße: neuere Angabe gewinnt', () => {
    const a = base();
    const b = base();
    a.height = { heightCm: 180, updatedAt: 5 };
    b.height = { heightCm: 181, updatedAt: 9 };
    expect(applyToState(a, mergeSync(a, b)).height.heightCm).toBe(181);
    expect(mergeSync(b, a).height).toBeNull();
  });

  it('wiederholter Abgleich ändert nichts mehr', () => {
    const a = base();
    const b = base();
    b.entries.push(entry('weight', '2026-01-01', 80, 10));
    b.tombstones.push(tomb('days', '2025-12-31', 3));
    const a2 = applyToState(a, mergeSync(a, b));
    expect(mergeSync(a2, b).counts).toEqual({ added: 0, updated: 0, deleted: 0 });
  });

  it('beide Geräte kommen zum selben Stand (gemischte Änderungen)', () => {
    const a = base();
    const b = base();
    // Gemeinsamer Ausgangsstand
    for (const s of [a, b]) {
      s.entries.push(entry('weight', '2026-01-01', 80, 1), entry('weight', '2026-01-02', 81, 1), entry('waist', '2026-01-02', 92, 1));
      s.days.push({ date: d('2026-01-02'), note: 'alt', tagIds: ['krank'], updatedAt: 1 });
    }
    // Laptop: Wert ändern, Tag-Eintrag löschen, neuen Tag anlegen
    a.entries[1] = entry('weight', '2026-01-02', 80.5, 10);
    a.days = [];
    a.tombstones.push(tomb('days', '2026-01-02', 11));
    a.tags.push({ id: 't-sport', name: 'Sport', color: '#000000', updatedAt: 12 });
    // Handy: anderen Wert löschen, neuen Wert eintragen, Körpergröße setzen
    b.entries = b.entries.filter((e) => !(e.metricId === 'weight' && e.date === '2026-01-01'));
    b.tombstones.push(tomb('entries', entryKey('weight', '2026-01-01'), 13));
    b.entries.push(entry('weight', '2026-01-03', 79.9, 14));
    b.height = { heightCm: 178, updatedAt: 15 };

    const [a2, b2] = syncBoth(a, b);
    expect(norm(a2)).toEqual(norm(b2));
    expect(norm(a2).entries.map((e) => `${e.date}:${e.value}`)).toEqual(['2026-01-02:92', '2026-01-02:80.5', '2026-01-03:79.9']);
    expect(a2.days).toEqual([]);
    expect(a2.tags.some((t) => t.id === 't-sport')).toBe(true);
    expect(a2.height.heightCm).toBe(178);
  });
});

describe('Hilfen', () => {
  it('Prüfsumme ändert sich nur mit dem Inhalt', async () => {
    const { stateHash } = await import('./sync');
    const a = base();
    const b = base();
    expect(stateHash(a)).toBe(stateHash(b));
    b.entries.push(entry('weight', '2026-01-01', 80, 1));
    expect(stateHash(a)).not.toBe(stateHash(b));
  });
  it('beschreibt Ergebnisse kurz', async () => {
    const { describeCounts } = await import('./sync');
    expect(describeCounts({ added: 3, updated: 1, deleted: 0 })).toBe('3 neu, 1 geändert');
    expect(describeCounts({ added: 0, updated: 0, deleted: 0 })).toBe('keine Änderungen');
  });
});
