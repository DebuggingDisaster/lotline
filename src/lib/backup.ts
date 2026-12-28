import { APP } from '../../app.config';
import { isIsoDate } from './date';
import type { Day, Entry, Goal, Metric, Settings, Tag } from './model';
import { emptyImport, ImportError, type ImportData } from './import/types';

/** Version des Exportformats. Bei Änderungen erhöhen und eine Migration ergänzen. */
export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupData {
  metrics: Metric[];
  entries: Entry[];
  days: Day[];
  tags: Tag[];
  goals: Goal[];
  settings: Settings;
}

export interface BackupFile {
  app: string;
  schemaVersion: number;
  exportedAt: string;
  data: Omit<BackupData, 'entries'> & { entries: Omit<Entry, 'id'>[] };
}

export function buildBackup(data: BackupData, now: Date = new Date()): BackupFile {
  return {
    app: APP.id,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    data: {
      metrics: data.metrics,
      entries: data.entries.map(({ metricId, date, value, updatedAt }) => ({ metricId, date, value, updatedAt })),
      days: data.days,
      tags: data.tags,
      goals: data.goals,
      settings: data.settings,
    },
  };
}

/**
 * Migrationen älterer Formate: Schlüssel ist die Ausgangsversion,
 * die Funktion liefert die Daten in der nächsten Version.
 * Jede Migration braucht einen Test in backup.test.ts.
 */
export const BACKUP_MIGRATIONS: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {};

export function looksLikeBackup(json: unknown): boolean {
  return isObject(json) && json.app === APP.id && 'schemaVersion' in json && 'data' in json;
}

/** Prüft und übersetzt ein eigenes Backup in die einheitliche Importform. */
export function parseBackup(json: unknown): ImportData {
  if (!looksLikeBackup(json)) throw new ImportError('Die Datei ist kein Backup dieser App.');
  const file = json as Record<string, unknown>;
  let version = file.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ImportError('Die Datei ist beschädigt (ungültige Formatversion).');
  }
  if (version > BACKUP_SCHEMA_VERSION) {
    throw new ImportError('Das Backup stammt aus einer neueren Version der App. Bitte die App aktualisieren.');
  }
  if (!isObject(file.data)) throw new ImportError('Die Datei ist beschädigt (Daten fehlen).');
  let data = file.data;
  while (version < BACKUP_SCHEMA_VERSION) {
    const migrate = BACKUP_MIGRATIONS[version];
    if (!migrate) throw new ImportError(`Formatversion ${version} wird nicht unterstützt.`);
    data = migrate(data);
    version += 1;
  }

  const out = emptyImport('backup');
  const metrics = arrayOf(data.metrics, 'metrics');
  for (const [i, m] of metrics.entries()) {
    if (!isObject(m) || typeof m.id !== 'string' || typeof m.name !== 'string' || typeof m.unit !== 'string') {
      out.problems.push({ where: `Messgröße ${i + 1}`, reason: 'unvollständig' });
      continue;
    }
    out.metrics.push({
      ref: m.id,
      id: m.id,
      name: m.name,
      unit: m.unit,
      ...num('decimals', m.decimals),
      ...num('min', m.min),
      ...num('max', m.max),
      ...num('minSpan', m.minSpan),
      ...(m.trendProfile === 'frequent' || m.trendProfile === 'rare' ? { trendProfile: m.trendProfile } : {}),
      ...(typeof m.archived === 'boolean' ? { archived: m.archived } : {}),
      ...num('sortOrder', m.sortOrder),
    });
  }
  for (const [i, e] of arrayOf(data.entries, 'entries').entries()) {
    if (!isObject(e) || typeof e.metricId !== 'string' || typeof e.date !== 'string' || typeof e.value !== 'number') {
      out.problems.push({ where: `Wert ${i + 1}`, reason: 'unvollständig' });
      continue;
    }
    out.entries.push({ ref: e.metricId, date: e.date, value: e.value, where: `Wert ${i + 1}` });
  }
  const tagNames = new Map<string, string>();
  for (const [i, t] of arrayOf(data.tags, 'tags').entries()) {
    if (!isObject(t) || typeof t.id !== 'string' || typeof t.name !== 'string') {
      out.problems.push({ where: `Tag ${i + 1}`, reason: 'unvollständig' });
      continue;
    }
    tagNames.set(t.id, t.name);
    out.tags.push({ id: t.id, name: t.name, ...(typeof t.color === 'string' ? { color: t.color } : {}) });
  }
  for (const [i, d] of arrayOf(data.days, 'days').entries()) {
    if (!isObject(d) || typeof d.date !== 'string' || !Array.isArray(d.tagIds)) {
      out.problems.push({ where: `Tag-Eintrag ${i + 1}`, reason: 'unvollständig' });
      continue;
    }
    const tags = d.tagIds.flatMap((id) => (typeof id === 'string' && tagNames.has(id) ? [tagNames.get(id)!] : []));
    out.days.push({ date: d.date, note: typeof d.note === 'string' ? d.note : '', tags, where: `Tag ${d.date}` });
  }
  for (const [i, g] of arrayOf(data.goals, 'goals').entries()) {
    if (
      !isObject(g) ||
      typeof g.metricId !== 'string' ||
      typeof g.target !== 'number' ||
      typeof g.startValue !== 'number' ||
      typeof g.startDate !== 'string' ||
      !isIsoDate(g.startDate)
    ) {
      out.problems.push({ where: `Ziel ${i + 1}`, reason: 'unvollständig' });
      continue;
    }
    out.goals.push({ ref: g.metricId, target: g.target, startValue: g.startValue, startDate: g.startDate });
  }
  if (isObject(data.settings)) {
    const s = data.settings;
    out.settings = {
      ...(typeof s.heightCm === 'number' || s.heightCm === null ? { heightCm: s.heightCm } : {}),
      ...(s.theme === 'system' || s.theme === 'light' || s.theme === 'dark' ? { theme: s.theme } : {}),
    };
  }
  return out;
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function arrayOf(x: unknown, name: string): unknown[] {
  if (x === undefined) return [];
  if (!Array.isArray(x)) throw new ImportError(`Die Datei ist beschädigt (${name} ist keine Liste).`);
  return x;
}

function num<K extends string>(key: K, v: unknown): Partial<Record<K, number>> {
  return typeof v === 'number' && Number.isFinite(v) ? ({ [key]: v } as Record<K, number>) : {};
}
