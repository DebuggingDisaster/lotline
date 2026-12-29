/**
 * Synchronisation über Dateien, z. B. in einem Nextcloud-Ordner.
 *
 * Prinzip:
 * - Jedes Gerät schreibt seinen vollständigen Stand in eine eigene Sync-Datei
 *   (lotlinie-sync-<gerät>-<id>.json). Es beschreibt nie die Datei eines anderen
 *   Geräts; so entstehen beim Synchronisieren der Dateien keine Konflikte.
 * - Jedes Gerät liest die Dateien der anderen und führt sie mit dem eigenen
 *   Stand zusammen: Pro Eintrag gewinnt die jüngste Änderung. Löschungen sind
 *   als Löschvermerk mit Zeitpunkt enthalten und konkurrieren genauso.
 * - Das Zusammenführen ist symmetrisch und wiederholbar: Zwei Geräte, die die
 *   Datei des jeweils anderen einlesen, landen beim selben Stand; ein zweiter
 *   Abgleich mit derselben Datei ändert nichts mehr.
 *
 * Sync-Dateien sind keine Backups: eigenes Format, eigener Ordner.
 */
import { APP } from '../../app.config';
import { isIsoDate, type IsoDate } from './date';
import { slug } from './filename';
import { ImportError } from './import/types';
import { entryKey, tombstoneKey, type Day, type Entry, type Goal, type Metric, type SyncTable, type Tag, type Tombstone } from './model';

export const SYNC_FORMAT = `${APP.id}-sync`;
export const SYNC_VERSION = 1;

export type SyncEntry = Omit<Entry, 'id'>;

/** Synchronisierter Stand eines Geräts. */
export interface SyncState {
  metrics: Metric[];
  entries: SyncEntry[];
  days: Day[];
  tags: Tag[];
  goals: Goal[];
  height: { heightCm: number | null; updatedAt: number };
  tombstones: Tombstone[];
}

export interface SyncFile {
  format: string;
  version: number;
  deviceId: string;
  deviceName: string;
  writtenAt: string;
  data: SyncState;
}

export interface SyncDevice {
  id: string;
  name: string;
}

// ---------- Dateien ----------

export function syncFilename(device: SyncDevice): string {
  return `${APP.id}-sync-${slug(device.name) || 'geraet'}-${device.id}.json`;
}

const SYNC_FILE = new RegExp(`^${APP.id}-sync-.+\\.json$`);

export function isSyncFilename(name: string): boolean {
  return SYNC_FILE.test(name);
}

export function buildSyncFile(state: SyncState, device: SyncDevice, now: Date = new Date()): SyncFile {
  return {
    format: SYNC_FORMAT,
    version: SYNC_VERSION,
    deviceId: device.id,
    deviceName: device.name,
    writtenAt: now.toISOString(),
    data: state,
  };
}

export function looksLikeSyncFile(json: unknown): boolean {
  return typeof json === 'object' && json !== null && (json as { format?: unknown }).format === SYNC_FORMAT;
}

export interface ParsedSyncFile {
  deviceId: string;
  deviceName: string;
  writtenAt: string;
  state: SyncState;
  /** Unlesbare Datensätze, die übersprungen wurden. */
  skipped: number;
}

/** Prüft eine Sync-Datei; unbrauchbare Datensätze werden übersprungen, nicht übernommen. */
export function parseSyncFile(json: unknown): ParsedSyncFile {
  if (!looksLikeSyncFile(json)) throw new ImportError('Die Datei ist keine Sync-Datei dieser App.');
  const f = json as Record<string, unknown>;
  if (f.version !== SYNC_VERSION) {
    throw new ImportError('Die Sync-Datei stammt aus einer anderen Version der App. Bitte beide Geräte aktualisieren.');
  }
  const d = f.data as Record<string, unknown> | undefined;
  if (typeof f.deviceId !== 'string' || !d || typeof d !== 'object') throw new ImportError('Die Sync-Datei ist beschädigt.');
  let skipped = 0;
  const list = <T>(x: unknown, ok: (v: Record<string, unknown>) => boolean): T[] => {
    if (!Array.isArray(x)) return [];
    return x.filter((v) => {
      const good = typeof v === 'object' && v !== null && ok(v as Record<string, unknown>);
      if (!good) skipped += 1;
      return good;
    }) as T[];
  };
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const str = (v: unknown) => typeof v === 'string' && v !== '';
  const height = (d.height ?? {}) as Record<string, unknown>;
  const state: SyncState = {
    metrics: list<Metric>(
      d.metrics,
      (m) =>
        str(m.id) && str(m.name) && str(m.unit) && num(m.decimals) && num(m.min) && num(m.max) && (m.min as number) < (m.max as number) &&
        num(m.minSpan) && (m.trendProfile === 'frequent' || m.trendProfile === 'rare') && num(m.sortOrder) && typeof m.archived === 'boolean',
    ),
    entries: list<SyncEntry>(d.entries, (e) => str(e.metricId) && typeof e.date === 'string' && isIsoDate(e.date) && num(e.value) && num(e.updatedAt)).map(
      ({ metricId, date, value, updatedAt }) => ({ metricId, date, value, updatedAt }),
    ),
    days: list<Day>(
      d.days,
      (x) => typeof x.date === 'string' && isIsoDate(x.date) && typeof x.note === 'string' && x.note.length <= 2000 && Array.isArray(x.tagIds) && x.tagIds.every(str) && num(x.updatedAt),
    ),
    tags: list<Tag>(d.tags, (t) => str(t.id) && str(t.name) && typeof t.color === 'string'),
    goals: list<Goal>(d.goals, (g) => str(g.metricId) && num(g.target) && num(g.startValue) && typeof g.startDate === 'string' && isIsoDate(g.startDate)),
    height: {
      heightCm: num(height.heightCm) ? (height.heightCm as number) : null,
      updatedAt: num(height.updatedAt) ? (height.updatedAt as number) : 0,
    },
    tombstones: list<Tombstone>(
      d.tombstones,
      (t) => ['metrics', 'entries', 'days', 'tags', 'goals'].includes(t.table as string) && str(t.id) && num(t.deletedAt),
    ).map((t) => ({ key: `${t.table}:${t.id}`, table: t.table, id: t.id, deletedAt: t.deletedAt })),
  };
  return {
    deviceId: f.deviceId,
    deviceName: typeof f.deviceName === 'string' ? f.deviceName : 'unbekanntes Gerät',
    writtenAt: typeof f.writtenAt === 'string' ? f.writtenAt : '',
    state,
    skipped,
  };
}

// ---------- Gleichnamige Tags und Messgrößen ----------

/**
 * Legen zwei Geräte unabhängig einen Tag "Fasten" an, haben beide verschiedene IDs.
 * Damit daraus kein doppelter Tag wird, werden die IDs des anderen Geräts auf die
 * eigenen abgebildet (Tags nach Name, Messgrößen nach Name und Einheit). Jedes Gerät
 * behält seine eigene ID; die Zuordnung ist auf beiden Seiten eindeutig.
 */
export function remapRemote(local: SyncState, remote: SyncState): SyncState {
  const tagMap = new Map<string, string>();
  const localTagIds = new Set(local.tags.map((t) => t.id));
  const remoteTagIds = new Set(remote.tags.map((t) => t.id));
  for (const rt of remote.tags) {
    if (localTagIds.has(rt.id)) continue;
    const lt = local.tags.find((t) => t.name.toLowerCase() === rt.name.toLowerCase() && !remoteTagIds.has(t.id));
    if (lt) tagMap.set(rt.id, lt.id);
  }
  const metricMap = new Map<string, string>();
  const localMetricIds = new Set(local.metrics.map((m) => m.id));
  const remoteMetricIds = new Set(remote.metrics.map((m) => m.id));
  for (const rm of remote.metrics) {
    if (localMetricIds.has(rm.id)) continue;
    const lm = local.metrics.find(
      (m) => m.name.toLowerCase() === rm.name.toLowerCase() && m.unit.toLowerCase() === rm.unit.toLowerCase() && !remoteMetricIds.has(m.id),
    );
    if (lm) metricMap.set(rm.id, lm.id);
  }
  if (!tagMap.size && !metricMap.size) return remote;
  const t = (id: string) => tagMap.get(id) ?? id;
  const m = (id: string) => metricMap.get(id) ?? id;
  const remapTombstone = (x: Tombstone): Tombstone => {
    let id = x.id;
    if (x.table === 'tags') id = t(id);
    else if (x.table === 'metrics' || x.table === 'goals') id = m(id);
    else if (x.table === 'entries') {
      const [metricId, date] = id.split('|') as [string, string];
      id = entryKey(m(metricId), date);
    }
    return { ...x, id, key: `${x.table}:${id}` };
  };
  return {
    metrics: remote.metrics.filter((x) => !metricMap.has(x.id)),
    entries: remote.entries.map((e) => ({ ...e, metricId: m(e.metricId) })),
    days: remote.days.map((d) => ({ ...d, tagIds: [...new Set(d.tagIds.map(t))] })),
    tags: remote.tags.filter((x) => !tagMap.has(x.id)),
    goals: remote.goals.map((g) => ({ ...g, metricId: m(g.metricId) })),
    height: remote.height,
    tombstones: remote.tombstones.map(remapTombstone),
  };
}

// ---------- Zusammenführen ----------

export interface MergeResult {
  upserts: { metrics: Metric[]; entries: SyncEntry[]; days: Day[]; tags: Tag[]; goals: Goal[] };
  deletes: { metrics: string[]; entries: { metricId: string; date: IsoDate }[]; days: IsoDate[]; tags: string[]; goals: string[] };
  /** Löschvermerke, die übernommen werden, damit sie weitergegeben werden. */
  tombstones: Tombstone[];
  height: { heightCm: number | null; updatedAt: number } | null;
  counts: { added: number; updated: number; deleted: number };
  /** Datensätze, die nicht übernommen werden konnten (z. B. Wert ohne Messgröße). */
  skipped: number;
}

interface TableSpec<T> {
  table: SyncTable;
  key: (r: T) => string;
  time: (r: T) => number;
  /** Inhalt ohne Änderungszeit und interne IDs, für den Vergleich. */
  content: (r: T) => unknown;
}

const METRICS: TableSpec<Metric> = {
  table: 'metrics',
  key: (m) => m.id,
  time: (m) => m.updatedAt ?? 0,
  content: ({ updatedAt: _, ...m }) => m,
};
const ENTRIES: TableSpec<SyncEntry> = {
  table: 'entries',
  key: (e) => entryKey(e.metricId, e.date),
  time: (e) => e.updatedAt,
  content: (e) => e.value,
};
const DAYS: TableSpec<Day> = {
  table: 'days',
  key: (d) => d.date,
  time: (d) => d.updatedAt,
  content: (d) => [d.note, [...d.tagIds].sort()],
};
const TAGS: TableSpec<Tag> = { table: 'tags', key: (t) => t.id, time: (t) => t.updatedAt ?? 0, content: ({ updatedAt: _, ...t }) => t };
const GOALS: TableSpec<Goal> = { table: 'goals', key: (g) => g.metricId, time: (g) => g.updatedAt ?? 0, content: ({ updatedAt: _, ...g }) => g };

type Outcome<T> =
  | { kind: 'keep' }
  | { kind: 'upsert'; value: T; isNew: boolean }
  | { kind: 'delete'; tombstone: Tombstone }
  | { kind: 'adopt-tombstone'; tombstone: Tombstone };

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Entscheidet für eine Tabelle Schlüssel für Schlüssel: Die jüngste Änderung gewinnt. */
function mergeTable<T>(spec: TableSpec<T>, local: T[], remote: T[], localTombs: Tombstone[], remoteTombs: Tombstone[]): Map<string, Outcome<T>> {
  const L = new Map(local.map((r) => [spec.key(r), r]));
  const R = new Map(remote.map((r) => [spec.key(r), r]));
  const LT = new Map(localTombs.filter((t) => t.table === spec.table).map((t) => [t.id, t]));
  const RT = new Map(remoteTombs.filter((t) => t.table === spec.table).map((t) => [t.id, t]));
  const keys = new Set([...L.keys(), ...R.keys(), ...LT.keys(), ...RT.keys()]);
  const out = new Map<string, Outcome<T>>();
  /** Letztes Ereignis einer Seite: Datensatz oder Löschung, je nachdem, was jünger ist. */
  const event = (rec: T | undefined, tomb: Tombstone | undefined): { time: number; deleted: boolean } => {
    const rt = rec ? spec.time(rec) : -1;
    if (tomb && tomb.deletedAt > rt) return { time: tomb.deletedAt, deleted: true };
    return { time: rt, deleted: false };
  };
  for (const k of keys) {
    const l = L.get(k);
    const r = R.get(k);
    const lt = LT.get(k);
    const rt = RT.get(k);
    const le = event(l, lt);
    const re = event(r, rt);
    // Jüngstes Ereignis gewinnt; bei Gleichstand gewinnt ein Datensatz gegen eine Löschung,
    // damit im Zweifel nichts verloren geht.
    const remoteWins = re.time > le.time || (re.time === le.time && !re.deleted && le.deleted);
    const remoteIsTomb = re.deleted;
    if (!remoteWins) {
      out.set(k, { kind: 'keep' });
      continue;
    }
    if (remoteIsTomb) {
      if (l) out.set(k, { kind: 'delete', tombstone: rt! });
      else if (!lt || lt.deletedAt < rt!.deletedAt) out.set(k, { kind: 'adopt-tombstone', tombstone: rt! });
      else out.set(k, { kind: 'keep' });
    } else if (r) {
      if (l && same(spec.content(l), spec.content(r))) out.set(k, { kind: 'keep' });
      else out.set(k, { kind: 'upsert', value: r, isNew: !l });
    }
  }
  return out;
}

/**
 * Führt den Stand eines anderen Geräts mit dem eigenen zusammen.
 * Liefert nur die nötigen Änderungen am eigenen Stand.
 */
export function mergeSync(local: SyncState, remoteRaw: SyncState): MergeResult {
  const remote = remapRemote(local, remoteRaw);
  const res: MergeResult = {
    upserts: { metrics: [], entries: [], days: [], tags: [], goals: [] },
    deletes: { metrics: [], entries: [], days: [], tags: [], goals: [] },
    tombstones: [],
    height: null,
    counts: { added: 0, updated: 0, deleted: 0 },
    skipped: 0,
  };

  /** onUpsert liefert false, wenn der Datensatz nicht übernommen werden kann. */
  const apply = <T>(outcomes: Map<string, Outcome<T>>, onUpsert: (v: T) => boolean, onDelete: (key: string) => void) => {
    for (const [key, o] of outcomes) {
      if (o.kind === 'upsert') {
        if (!onUpsert(o.value)) {
          res.skipped += 1;
          continue;
        }
        if (o.isNew) res.counts.added += 1;
        else res.counts.updated += 1;
      } else if (o.kind === 'delete') {
        onDelete(key);
        res.tombstones.push(o.tombstone);
        res.counts.deleted += 1;
      } else if (o.kind === 'adopt-tombstone') {
        res.tombstones.push(o.tombstone);
      }
    }
  };

  // Messgrößen zuerst; Werte und Ziele hängen davon ab.
  const push = <T>(list: T[]) => (v: T) => {
    list.push(v);
    return true;
  };
  const metricOutcomes = mergeTable(METRICS, local.metrics, remote.metrics, local.tombstones, remote.tombstones);
  apply(metricOutcomes, push(res.upserts.metrics), (id) => res.deletes.metrics.push(id));
  const finalMetrics = new Set(local.metrics.map((m) => m.id));
  for (const id of res.deletes.metrics) finalMetrics.delete(id);
  for (const m of res.upserts.metrics) finalMetrics.add(m.id);

  apply(mergeTable(TAGS, local.tags, remote.tags, local.tombstones, remote.tombstones), push(res.upserts.tags), (id) => res.deletes.tags.push(id));

  // Werte und Ziele nur übernehmen, wenn ihre Messgröße danach existiert.
  apply(
    mergeTable(ENTRIES, local.entries, remote.entries, local.tombstones, remote.tombstones),
    (e) => finalMetrics.has(e.metricId) && push(res.upserts.entries)(e),
    (key) => {
      const [metricId, date] = key.split('|') as [string, IsoDate];
      res.deletes.entries.push({ metricId, date });
    },
  );
  apply(mergeTable(DAYS, local.days, remote.days, local.tombstones, remote.tombstones), push(res.upserts.days), (date) =>
    res.deletes.days.push(date as IsoDate),
  );
  apply(
    mergeTable(GOALS, local.goals, remote.goals, local.tombstones, remote.tombstones),
    (g) => finalMetrics.has(g.metricId) && push(res.upserts.goals)(g),
    (id) => res.deletes.goals.push(id),
  );

  // Wird eine Messgröße gelöscht, verschwinden auch ihre Werte und ihr Ziel.
  for (const id of res.deletes.metrics) {
    const tomb = res.tombstones.find((t) => t.table === 'metrics' && t.id === id)!;
    for (const e of local.entries) {
      if (e.metricId !== id || res.deletes.entries.some((x) => x.metricId === id && x.date === e.date)) continue;
      res.deletes.entries.push({ metricId: id, date: e.date });
      res.tombstones.push({ key: tombstoneKey('entries', entryKey(id, e.date)), table: 'entries', id: entryKey(id, e.date), deletedAt: tomb.deletedAt });
      res.counts.deleted += 1;
    }
    if (local.goals.some((g) => g.metricId === id) && !res.deletes.goals.includes(id)) {
      res.deletes.goals.push(id);
      res.tombstones.push({ key: tombstoneKey('goals', id), table: 'goals', id, deletedAt: tomb.deletedAt });
    }
  }

  // Körpergröße: neuere Angabe gewinnt.
  if (remote.height.updatedAt > local.height.updatedAt && remote.height.heightCm !== local.height.heightCm) {
    res.height = remote.height;
    res.counts.updated += 1;
  }
  return res;
}

/** Wendet ein Ergebnis auf einen Stand an (für Tests und zur Kontrolle; die App schreibt in die Datenbank). */
export function applyToState(s: SyncState, r: MergeResult): SyncState {
  const upsert = <T>(list: T[], items: T[], key: (x: T) => string) => {
    const map = new Map(list.map((x) => [key(x), x]));
    for (const i of items) map.set(key(i), i);
    return [...map.values()];
  };
  const tombs = new Map(s.tombstones.map((t) => [t.key, t]));
  for (const t of r.tombstones) tombs.set(t.key, t);
  for (const k of upsertedKeys(r)) tombs.delete(k);
  const delEntries = new Set(r.deletes.entries.map((e) => entryKey(e.metricId, e.date)));
  const finalTags = new Set(upsert(s.tags, r.upserts.tags, (t) => t.id).filter((t) => !r.deletes.tags.includes(t.id)).map((t) => t.id));
  return {
    metrics: upsert(s.metrics, r.upserts.metrics, (m) => m.id).filter((m) => !r.deletes.metrics.includes(m.id)),
    entries: upsert(s.entries, r.upserts.entries, (e) => entryKey(e.metricId, e.date)).filter((e) => !delEntries.has(entryKey(e.metricId, e.date))),
    days: upsert(s.days, r.upserts.days, (d) => d.date)
      .filter((d) => !r.deletes.days.includes(d.date))
      .map((d) => ({ ...d, tagIds: d.tagIds.filter((id) => finalTags.has(id)) })),
    tags: upsert(s.tags, r.upserts.tags, (t) => t.id).filter((t) => !r.deletes.tags.includes(t.id)),
    goals: upsert(s.goals, r.upserts.goals, (g) => g.metricId).filter((g) => !r.deletes.goals.includes(g.metricId)),
    height: r.height ?? s.height,
    // Wieder angelegte Datensätze haben keinen gültigen Löschvermerk mehr.
    tombstones: [...tombs.values()],
  };
}

/** Schlüssel der Löschvermerke, die durch übernommene Datensätze ungültig werden. */
export function upsertedKeys(r: MergeResult): string[] {
  return [
    ...r.upserts.metrics.map((m) => tombstoneKey('metrics', m.id)),
    ...r.upserts.entries.map((e) => tombstoneKey('entries', entryKey(e.metricId, e.date))),
    ...r.upserts.days.map((d) => tombstoneKey('days', d.date)),
    ...r.upserts.tags.map((t) => tombstoneKey('tags', t.id)),
    ...r.upserts.goals.map((g) => tombstoneKey('goals', g.metricId)),
  ];
}

/** Kurze Prüfsumme (FNV-1a) des Stands, um unveränderte Dateien nicht neu zu schreiben. */
export function stateHash(state: SyncState): string {
  const text = JSON.stringify(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16)}-${text.length}`;
}

/** Kurzfassung eines Ergebnisses, z. B. "3 neu, 1 geändert". */
export function describeCounts(c: MergeResult['counts']): string {
  const parts = [c.added && `${c.added} neu`, c.updated && `${c.updated} geändert`, c.deleted && `${c.deleted} gelöscht`].filter(Boolean);
  return parts.length ? parts.join(', ') : 'keine Änderungen';
}
