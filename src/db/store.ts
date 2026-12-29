import { isIsoDate, type IsoDate } from '../lib/date';
import { newId } from '../lib/id';
import {
  DEFAULT_SETTINGS,
  TAG_COLORS,
  inRange,
  roundTo,
  type Day,
  type Entry,
  type Goal,
  type Metric,
  type Settings,
  type Tag,
  type SyncTable,
  entryKey,
  tombstoneKey,
} from '../lib/model';
import type { ImportPlan, Snapshot, Status } from '../lib/import/plan';
import { upsertedKeys, type MergeResult, type SyncState } from '../lib/sync';
import { LotlinieDB, populateDefaults } from './db';

/** Fehler, deren Text direkt in der Oberfläche angezeigt werden kann. */
export class ValidationError extends Error {
  override name = 'ValidationError';
}

export const NOTE_MAX = 2000;
export const TAG_NAME_MAX = 40;

/** Alle Angaben eines Tages. */
export interface DayRecord {
  date: IsoDate;
  values: Record<string, number>;
  note: string;
  tagIds: string[];
}

/** Zum Rückgängigmachen einer Löschung. */
export interface DaySnapshot {
  entries: Entry[];
  day: Day | undefined;
}

export interface SaveDayInput {
  date: IsoDate;
  /** Nur die enthaltenen Messgrößen werden geändert; null löscht den Wert. */
  values: Record<string, number | null>;
  note: string;
  tagIds: string[];
}

const ALL_TABLES = ['metrics', 'entries', 'days', 'tags', 'goals', 'settings', 'tombstones'] as const;

export class Store {
  constructor(readonly db: LotlinieDB) {}

  // ---------- Löschvermerke (für die Synchronisation) ----------
  // Nur innerhalb einer Transaktion aufrufen, die "tombstones" einschließt.

  private async tomb(table: SyncTable, id: string, at = Date.now()): Promise<void> {
    await this.db.tombstones.put({ key: tombstoneKey(table, id), table, id, deletedAt: at });
  }

  private async untomb(table: SyncTable, id: string): Promise<void> {
    await this.db.tombstones.delete(tombstoneKey(table, id));
  }

  // ---------- Messgrößen ----------

  async metrics(): Promise<Metric[]> {
    return this.db.metrics.orderBy('sortOrder').toArray();
  }

  async activeMetrics(): Promise<Metric[]> {
    return (await this.metrics()).filter((m) => !m.archived);
  }

  async metric(id: string): Promise<Metric | undefined> {
    return this.db.metrics.get(id);
  }

  async countEntries(metricId: string): Promise<number> {
    return this.db.entries.where('metricId').equals(metricId).count();
  }

  async addMetric(input: Omit<Metric, 'id' | 'sortOrder' | 'archived'>): Promise<Metric> {
    validateMetric(input);
    return this.db.transaction('rw', this.db.metrics, async () => {
      await this.assertUniqueMetricName(input.name);
      const all = await this.db.metrics.toArray();
      const metric: Metric = {
        ...input,
        name: input.name.trim(),
        unit: input.unit.trim(),
        id: `m-${newId()}`,
        sortOrder: all.reduce((max, m) => Math.max(max, m.sortOrder), -1) + 1,
        archived: false,
        updatedAt: Date.now(),
      };
      await this.db.metrics.add(metric);
      return metric;
    });
  }

  async updateMetric(id: string, changes: Partial<Omit<Metric, 'id' | 'sortOrder'>>): Promise<void> {
    await this.db.transaction('rw', this.db.metrics, this.db.entries, async () => {
      const current = await this.db.metrics.get(id);
      if (!current) throw new ValidationError('Messgröße nicht gefunden.');
      const next = { ...current, ...changes, id };
      validateMetric(next);
      if (next.unit.trim() !== current.unit && (await this.countEntries(id)) > 0) {
        throw new ValidationError('Die Einheit lässt sich nicht mehr ändern, weil bereits Werte existieren.');
      }
      if (next.name.trim().toLowerCase() !== current.name.toLowerCase()) {
        await this.assertUniqueMetricName(next.name, id);
      }
      const outside = await this.db.entries
        .where('metricId')
        .equals(id)
        .filter((e) => !inRange(next, e.value))
        .count();
      if (outside > 0) {
        throw new ValidationError(
          `${outside} vorhandene ${outside === 1 ? 'Wert liegt' : 'Werte liegen'} außerhalb des neuen Bereichs.`,
        );
      }
      await this.db.metrics.put({ ...next, name: next.name.trim(), unit: next.unit.trim(), updatedAt: Date.now() });
    });
  }

  /** Neue Reihenfolge als Liste von IDs. */
  async reorderMetrics(ids: string[]): Promise<void> {
    await this.db.transaction('rw', this.db.metrics, async () => {
      const now = Date.now();
      for (const [i, id] of ids.entries()) {
        const m = await this.db.metrics.get(id);
        if (m && m.sortOrder !== i) await this.db.metrics.update(id, { sortOrder: i, updatedAt: now });
      }
    });
  }

  async deleteMetric(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.metrics, this.db.entries, this.db.goals, this.db.tombstones, async () => {
      const now = Date.now();
      for (const e of await this.db.entries.where('metricId').equals(id).toArray()) await this.tomb('entries', entryKey(e.metricId, e.date), now);
      if (await this.db.goals.get(id)) await this.tomb('goals', id, now);
      await this.tomb('metrics', id, now);
      await this.db.entries.where('metricId').equals(id).delete();
      await this.db.goals.delete(id);
      await this.db.metrics.delete(id);
    });
  }

  private async assertUniqueMetricName(name: string, exceptId?: string): Promise<void> {
    const n = name.trim().toLowerCase();
    const clash = (await this.db.metrics.toArray()).find((m) => m.id !== exceptId && m.name.toLowerCase() === n);
    if (clash) throw new ValidationError(`Eine Messgröße „${clash.name}“ gibt es schon.`);
  }

  // ---------- Werte und Tage ----------

  async getDay(date: IsoDate): Promise<DayRecord | undefined> {
    const [entries, day] = await Promise.all([
      this.db.entries.where('date').equals(date).toArray(),
      this.db.days.get(date),
    ]);
    if (entries.length === 0 && !day) return undefined;
    return {
      date,
      values: Object.fromEntries(entries.map((e) => [e.metricId, e.value])),
      note: day?.note ?? '',
      tagIds: day?.tagIds ?? [],
    };
  }

  async saveDay(input: SaveDayInput): Promise<void> {
    const { date } = input;
    if (!isIsoDate(date)) throw new ValidationError('Ungültiges Datum.');
    const note = input.note.trim();
    if (note.length > NOTE_MAX) throw new ValidationError(`Die Notiz ist zu lang (höchstens ${NOTE_MAX} Zeichen).`);
    const tagIds = [...new Set(input.tagIds)];
    const filled = Object.values(input.values).some((v) => v !== null);
    if (!filled && note === '' && tagIds.length === 0) {
      throw new ValidationError('Bitte mindestens ein Feld ausfüllen.');
    }

    const now = Date.now();
    await this.db.transaction('rw', [this.db.metrics, this.db.entries, this.db.days, this.db.tags, this.db.tombstones], async () => {
      const knownTags = new Set((await this.db.tags.toArray()).map((t) => t.id));
      if (tagIds.some((id) => !knownTags.has(id))) throw new ValidationError('Unbekannter Tag.');

      for (const [metricId, raw] of Object.entries(input.values)) {
        const metric = await this.db.metrics.get(metricId);
        if (!metric) throw new ValidationError('Unbekannte Messgröße.');
        const existing = await this.db.entries.where({ metricId, date }).first();
        if (raw === null) {
          if (existing?.id !== undefined) {
            await this.db.entries.delete(existing.id);
            await this.tomb('entries', entryKey(metricId, date), now);
          }
          continue;
        }
        const value = roundTo(raw, metric.decimals);
        if (!inRange(metric, value)) {
          throw new ValidationError(
            `${metric.name}: erlaubt sind ${metric.min} bis ${metric.max} ${metric.unit}.`,
          );
        }
        if (existing) {
          if (existing.value !== value) await this.db.entries.update(existing.id!, { value, updatedAt: now });
        } else {
          await this.db.entries.add({ metricId, date, value, updatedAt: now });
          await this.untomb('entries', entryKey(metricId, date));
        }
      }

      const day = await this.db.days.get(date);
      if (note === '' && tagIds.length === 0) {
        if (day) {
          await this.db.days.delete(date);
          await this.tomb('days', date, now);
        }
      } else if (!day || day.note !== note || !sameSet(day.tagIds, tagIds)) {
        await this.db.days.put({ date, note, tagIds, updatedAt: now });
        await this.untomb('days', date);
      }
    });
  }

  async deleteDay(date: IsoDate): Promise<DaySnapshot> {
    return this.db.transaction('rw', this.db.entries, this.db.days, this.db.tombstones, async () => {
      const entries = await this.db.entries.where('date').equals(date).toArray();
      const day = await this.db.days.get(date);
      const now = Date.now();
      for (const e of entries) await this.tomb('entries', entryKey(e.metricId, e.date), now);
      if (day) await this.tomb('days', date, now);
      await this.db.entries.where('date').equals(date).delete();
      await this.db.days.delete(date);
      return { entries, day };
    });
  }

  async restoreDay(snapshot: DaySnapshot): Promise<void> {
    // Wiederhergestellte Angaben gelten als neue Änderung, damit sie beim Abgleich
    // die eben angelegten Löschvermerke auf anderen Geräten überstimmen.
    await this.db.transaction('rw', this.db.entries, this.db.days, this.db.tombstones, async () => {
      const now = Date.now();
      for (const e of snapshot.entries) {
        const clash = await this.db.entries.where({ metricId: e.metricId, date: e.date }).first();
        if (clash?.id !== undefined) await this.db.entries.delete(clash.id);
        await this.db.entries.add({ ...e, updatedAt: now });
        await this.untomb('entries', entryKey(e.metricId, e.date));
      }
      if (snapshot.day) {
        await this.db.days.put({ ...snapshot.day, updatedAt: now });
        await this.untomb('days', snapshot.day.date);
      }
    });
  }

  /** Alle Tage mit Angaben, neueste zuerst. */
  async listDays(tagId?: string): Promise<DayRecord[]> {
    const [entries, days] = await Promise.all([this.db.entries.toArray(), this.db.days.toArray()]);
    const map = new Map<IsoDate, DayRecord>();
    const get = (date: IsoDate) => {
      let r = map.get(date);
      if (!r) {
        r = { date, values: {}, note: '', tagIds: [] };
        map.set(date, r);
      }
      return r;
    };
    for (const e of entries) get(e.date).values[e.metricId] = e.value;
    for (const d of days) {
      const r = get(d.date);
      r.note = d.note;
      r.tagIds = d.tagIds;
    }
    let list = [...map.values()];
    if (tagId) list = list.filter((r) => r.tagIds.includes(tagId));
    return list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  /** Werte einer Messgröße, älteste zuerst. */
  async entriesFor(metricId: string): Promise<Entry[]> {
    const list = await this.db.entries.where('metricId').equals(metricId).toArray();
    return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  async days(): Promise<Day[]> {
    return this.db.days.toArray();
  }

  /** Letzter Wert vor dem Datum, für die Plausibilitätsprüfung. */
  async previousValue(metricId: string, before: IsoDate): Promise<Entry | undefined> {
    const list = await this.db.entries
      .where('metricId')
      .equals(metricId)
      .filter((e) => e.date < before)
      .toArray();
    return list.sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  }

  /** Jüngste Änderung an Werten oder Tagen (ms), 0 wenn leer. */
  async lastChangeAt(): Promise<number> {
    let max = 0;
    await this.db.entries.each((e) => {
      if (e.updatedAt > max) max = e.updatedAt;
    });
    await this.db.days.each((d) => {
      if (d.updatedAt > max) max = d.updatedAt;
    });
    return max;
  }

  // ---------- Tags ----------

  async tags(): Promise<Tag[]> {
    const list = await this.db.tags.toArray();
    return list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }

  async addTag(name: string, color?: string): Promise<Tag> {
    const clean = validateTagName(name);
    return this.db.transaction('rw', this.db.tags, async () => {
      const all = await this.db.tags.toArray();
      assertUniqueTag(all, clean);
      const tag: Tag = {
        id: `t-${newId()}`,
        name: clean,
        color: color ?? TAG_COLORS[all.length % TAG_COLORS.length]!,
        updatedAt: Date.now(),
      };
      await this.db.tags.add(tag);
      return tag;
    });
  }

  async updateTag(id: string, changes: Partial<Omit<Tag, 'id'>>): Promise<void> {
    await this.db.transaction('rw', this.db.tags, async () => {
      const tag = await this.db.tags.get(id);
      if (!tag) throw new ValidationError('Tag nicht gefunden.');
      const next = { ...tag, ...changes };
      next.name = validateTagName(next.name);
      assertUniqueTag(await this.db.tags.toArray(), next.name, id);
      await this.db.tags.put({ ...next, updatedAt: Date.now() });
    });
  }

  async countDaysWithTag(id: string): Promise<number> {
    return this.db.days.filter((d) => d.tagIds.includes(id)).count();
  }

  /** Entfernt den Tag von allen Tagen; Messwerte bleiben erhalten. */
  async deleteTag(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.tags, this.db.days, this.db.tombstones, async () => {
      const affected = await this.db.days.filter((d) => d.tagIds.includes(id)).toArray();
      const now = Date.now();
      for (const d of affected) {
        const tagIds = d.tagIds.filter((t) => t !== id);
        if (tagIds.length === 0 && d.note === '') {
          await this.db.days.delete(d.date);
          await this.tomb('days', d.date, now);
        } else await this.db.days.put({ ...d, tagIds, updatedAt: now });
      }
      await this.db.tags.delete(id);
      await this.tomb('tags', id, now);
    });
  }

  // ---------- Ziele ----------

  async goals(): Promise<Goal[]> {
    return this.db.goals.toArray();
  }

  async setGoal(goal: Goal): Promise<void> {
    const metric = await this.db.metrics.get(goal.metricId);
    if (!metric) throw new ValidationError('Unbekannte Messgröße.');
    if (!inRange(metric, goal.target)) {
      throw new ValidationError(`Ziel: erlaubt sind ${metric.min} bis ${metric.max} ${metric.unit}.`);
    }
    if (!inRange(metric, goal.startValue)) throw new ValidationError('Ungültiger Startwert.');
    if (!isIsoDate(goal.startDate)) throw new ValidationError('Ungültiges Startdatum.');
    await this.db.transaction('rw', this.db.goals, this.db.tombstones, async () => {
      await this.db.goals.put({ ...goal, target: roundTo(goal.target, metric.decimals), updatedAt: Date.now() });
      await this.untomb('goals', goal.metricId);
    });
  }

  async deleteGoal(metricId: string): Promise<void> {
    await this.db.transaction('rw', this.db.goals, this.db.tombstones, async () => {
      if (!(await this.db.goals.get(metricId))) return;
      await this.db.goals.delete(metricId);
      await this.tomb('goals', metricId);
    });
  }

  // ---------- Einstellungen ----------

  async settings(): Promise<Settings> {
    return (await this.db.settings.get('app')) ?? { ...DEFAULT_SETTINGS };
  }

  async updateSettings(changes: Partial<Omit<Settings, 'key'>>): Promise<void> {
    if (changes.heightCm !== undefined && changes.heightCm !== null) {
      if (!Number.isFinite(changes.heightCm) || changes.heightCm < 50 || changes.heightCm > 250) {
        throw new ValidationError('Körpergröße: erlaubt sind 50 bis 250 cm.');
      }
    }
    await this.db.transaction('rw', this.db.settings, async () => {
      const current = (await this.db.settings.get('app')) ?? { ...DEFAULT_SETTINGS };
      const heightChanged = changes.heightCm !== undefined && changes.heightCm !== current.heightCm;
      await this.db.settings.put({
        ...current,
        ...changes,
        ...(heightChanged ? { heightUpdatedAt: Date.now() } : {}),
        key: 'app',
      });
    });
  }

  // ---------- Alles ----------

  /** Vollständiger Datenbestand in einer konsistenten Lesetransaktion. */
  async snapshot(): Promise<Snapshot> {
    return this.db.transaction('r', ALL_TABLES as unknown as string[], async () => {
      const [metrics, entries, days, tags, goals, settings] = await Promise.all([
        this.metrics(),
        this.db.entries.toArray(),
        this.db.days.toArray(),
        this.db.tags.toArray(),
        this.db.goals.toArray(),
        this.settings(),
      ]);
      return { metrics, entries, days, tags, goals, settings };
    });
  }

  /**
   * Führt einen Importplan in einer einzigen Transaktion aus: ganz oder gar nicht.
   * Konflikte werden je nach Wahl behalten oder überschrieben.
   */
  async applyImport(plan: ImportPlan, conflicts: 'keep' | 'overwrite'): Promise<{ written: number }> {
    const take = (s: Status) => s === 'new' || (s === 'conflict' && conflicts === 'overwrite');
    const now = Date.now();
    let written = 0;
    await this.db.transaction('rw', ALL_TABLES as unknown as string[], async () => {
      for (const m of plan.newMetrics) {
        if (await this.db.metrics.get(m.id)) throw new Error(`Messgröße ${m.id} existiert bereits.`);
        await this.db.metrics.add({ ...m, updatedAt: now });
        await this.untomb('metrics', m.id);
      }
      for (const item of plan.metricUpdates) {
        if (!item.value || !take(item.status)) continue;
        await this.db.metrics.put({ ...item.value, updatedAt: now });
        written += 1;
      }
      for (const t of plan.newTags) {
        if (await this.db.tags.get(t.id)) throw new Error(`Tag ${t.id} existiert bereits.`);
        await this.db.tags.add({ ...t, updatedAt: now });
        await this.untomb('tags', t.id);
      }
      for (const item of plan.entries) {
        if (!item.value || !take(item.status)) continue;
        const { metricId, date, value } = item.value;
        const ex = await this.db.entries.where({ metricId, date }).first();
        if (ex) await this.db.entries.update(ex.id!, { value, updatedAt: now });
        else await this.db.entries.add({ metricId, date, value, updatedAt: now });
        await this.untomb('entries', entryKey(metricId, date));
        written += 1;
      }
      for (const item of plan.days) {
        if (!item.value || !take(item.status)) continue;
        await this.db.days.put({ ...item.value, updatedAt: now });
        await this.untomb('days', item.value.date);
        written += 1;
      }
      for (const item of plan.goals) {
        if (!item.value || !take(item.status)) continue;
        await this.db.goals.put({ ...item.value, updatedAt: now });
        await this.untomb('goals', item.value.metricId);
        written += 1;
      }
      const settings = await this.settings();
      let changed = false;
      for (const item of plan.settings) {
        if (!item.value || !take(item.status)) continue;
        Object.assign(settings, item.value);
        if (item.value.heightCm !== undefined) settings.heightUpdatedAt = now;
        changed = true;
        written += 1;
      }
      if (changed) await this.db.settings.put(settings);
    });
    return { written };
  }

  // ---------- Synchronisation ----------

  /** Eigener Stand für die Sync-Datei, einschließlich Löschvermerken. */
  async syncState(): Promise<SyncState> {
    return this.db.transaction('r', ALL_TABLES as unknown as string[], async () => {
      const [snap, tombstones] = await Promise.all([this.snapshot(), this.db.tombstones.toArray()]);
      return {
        metrics: snap.metrics,
        entries: snap.entries.map(({ metricId, date, value, updatedAt }) => ({ metricId, date, value, updatedAt })),
        days: snap.days,
        tags: snap.tags,
        goals: snap.goals,
        height: { heightCm: snap.settings.heightCm, updatedAt: snap.settings.heightUpdatedAt ?? 0 },
        tombstones,
      };
    });
  }

  /**
   * Übernimmt das Ergebnis eines Abgleichs in einer einzigen Transaktion.
   * Änderungszeiten werden unverändert übernommen, damit alle Geräte dieselben
   * Zeiten sehen und beim nächsten Abgleich nichts hin- und herspringt.
   */
  async applyMerge(r: MergeResult): Promise<void> {
    await this.db.transaction('rw', ALL_TABLES as unknown as string[], async () => {
      for (const m of r.upserts.metrics) await this.db.metrics.put({ ...m });
      for (const t of r.upserts.tags) await this.db.tags.put({ ...t });
      for (const e of r.upserts.entries) {
        const ex = await this.db.entries.where({ metricId: e.metricId, date: e.date }).first();
        if (ex) await this.db.entries.update(ex.id!, { value: e.value, updatedAt: e.updatedAt });
        else await this.db.entries.add({ ...e });
      }
      for (const g of r.upserts.goals) await this.db.goals.put({ ...g });
      for (const { metricId, date } of r.deletes.entries) await this.db.entries.where({ metricId, date }).delete();
      for (const id of r.deletes.goals) await this.db.goals.delete(id);
      for (const id of r.deletes.metrics) await this.db.metrics.delete(id);
      for (const id of r.deletes.tags) await this.db.tags.delete(id);
      for (const date of r.deletes.days) await this.db.days.delete(date);

      // Tage: nur Tags behalten, die es (noch) gibt. Die Änderungszeit bleibt unverändert,
      // weil das andere Gerät dieselbe Bereinigung selbst vornimmt.
      const tagIds = new Set((await this.db.tags.toArray()).map((t) => t.id));
      for (const d of r.upserts.days) await this.db.days.put({ ...d, tagIds: d.tagIds.filter((id) => tagIds.has(id)) });
      if (r.deletes.tags.length) {
        await this.db.days
          .filter((d) => d.tagIds.some((id) => !tagIds.has(id)))
          .modify((d) => {
            d.tagIds = d.tagIds.filter((id) => tagIds.has(id));
          });
      }

      if (r.tombstones.length) await this.db.tombstones.bulkPut(r.tombstones.map((t) => ({ ...t })));
      const stale = upsertedKeys(r);
      if (stale.length) await this.db.tombstones.bulkDelete(stale);

      if (r.height) {
        const s = await this.settings();
        await this.db.settings.put({ ...s, heightCm: r.height.heightCm, heightUpdatedAt: r.height.updatedAt });
      }
    });
  }

  async markBackup(at: number = Date.now()): Promise<void> {
    await this.updateSettings({ lastBackupAt: at });
  }

  /** Löscht alle Daten und stellt den Startzustand her. */
  async clearAll(): Promise<void> {
    await this.db.transaction('rw', ALL_TABLES as unknown as string[], async (tx) => {
      for (const t of ALL_TABLES) await this.db.table(t).clear();
      await populateDefaults(tx);
    });
  }
}

function validateMetric(m: Omit<Metric, 'id' | 'sortOrder' | 'archived'>): void {
  if (m.name.trim() === '' || m.name.trim().length > 40) throw new ValidationError('Bitte einen Namen (bis 40 Zeichen) angeben.');
  if (m.unit.trim() === '' || m.unit.trim().length > 12) throw new ValidationError('Bitte eine Einheit (bis 12 Zeichen) angeben.');
  if (/[;()"]/.test(m.name) || /[;()"]/.test(m.unit)) {
    throw new ValidationError('Name und Einheit dürfen kein Semikolon, keine Klammern und keine Anführungszeichen enthalten.');
  }
  if (!Number.isInteger(m.decimals) || m.decimals < 0 || m.decimals > 3) throw new ValidationError('Nachkommastellen: 0 bis 3.');
  if (!Number.isFinite(m.min) || !Number.isFinite(m.max) || m.min >= m.max) {
    throw new ValidationError('Der kleinste erlaubte Wert muss unter dem größten liegen.');
  }
  if (!Number.isFinite(m.minSpan) || m.minSpan <= 0) throw new ValidationError('Die Mindestspanne muss größer als null sein.');
  if (m.trendProfile !== 'frequent' && m.trendProfile !== 'rare') throw new ValidationError('Ungültige Messhäufigkeit.');
}

function validateTagName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean === '') throw new ValidationError('Bitte einen Namen angeben.');
  if (clean.length > TAG_NAME_MAX) throw new ValidationError(`Höchstens ${TAG_NAME_MAX} Zeichen.`);
  if (clean.includes(',')) throw new ValidationError('Tag-Namen dürfen kein Komma enthalten.');
  return clean;
}

function assertUniqueTag(all: Tag[], name: string, exceptId?: string): void {
  const n = name.toLowerCase();
  if (all.some((t) => t.id !== exceptId && t.name.toLowerCase() === n)) {
    throw new ValidationError(`Den Tag „${name}“ gibt es schon.`);
  }
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}
