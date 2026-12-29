import Dexie, { type EntityTable, type Transaction } from 'dexie';
import { APP } from '../../app.config';
import {
  DEFAULT_METRICS,
  DEFAULT_SETTINGS,
  DEFAULT_TAGS,
  type Day,
  type Entry,
  type Goal,
  type Metric,
  type Settings,
  type Tag,
} from '../lib/model';

/** Eindeutiger Name: Alle Projektseiten unter <name>.github.io teilen sich den Speicher. */
export const DB_NAME = `${APP.id}-daten`;

/**
 * Schema-Versionen. Regeln:
 * - Einträge nie ändern oder entfernen, nur neue Versionen anhängen.
 * - Jede Migration darf keine Daten verlieren und braucht einen Test in db.test.ts.
 */
export const SCHEMA_VERSIONS: readonly {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<void>;
}[] = [
  {
    version: 1,
    stores: {
      metrics: 'id, sortOrder',
      entries: '++id, &[metricId+date], metricId, date',
      days: 'date',
      tags: 'id',
      goals: 'metricId',
      settings: 'key',
    },
  },
  {
    // Version 2: Synchronisation. Neue Tabelle für Löschvermerke; Messgrößen,
    // Tags und Ziele bekommen eine Änderungszeit (vorhandene: 0 = "alt").
    version: 2,
    stores: { tombstones: 'key, table, deletedAt' },
    upgrade: async (tx) => {
      for (const table of ['metrics', 'tags', 'goals']) {
        await tx
          .table(table)
          .toCollection()
          .modify((r: { updatedAt?: number }) => {
            if (r.updatedAt === undefined) r.updatedAt = 0;
          });
      }
      await tx
        .table('settings')
        .toCollection()
        .modify((s: { heightUpdatedAt?: number }) => {
          if (s.heightUpdatedAt === undefined) s.heightUpdatedAt = 0;
        });
    },
  },
  {
    // Version 3: Die Synchronisation wurde wieder entfernt; ihre Tabelle mit
    // Löschvermerken wird nicht mehr gebraucht. Messwerte sind nicht betroffen.
    version: 3,
    stores: { tombstones: null },
  },
];

export const CURRENT_DB_VERSION = SCHEMA_VERSIONS[SCHEMA_VERSIONS.length - 1]!.version;

export class LotlinieDB extends Dexie {
  metrics!: EntityTable<Metric, 'id'>;
  entries!: EntityTable<Entry, 'id'>;
  days!: EntityTable<Day, 'date'>;
  tags!: EntityTable<Tag, 'id'>;
  goals!: EntityTable<Goal, 'metricId'>;
  settings!: EntityTable<Settings, 'key'>;

  constructor(name: string = DB_NAME, versions = SCHEMA_VERSIONS) {
    super(name);
    for (const v of versions) {
      const def = this.version(v.version).stores(v.stores);
      if (v.upgrade) def.upgrade(v.upgrade);
    }
    this.on('populate', (tx) => populateDefaults(tx));
  }
}

/** Startzustand einer neuen Datenbank (auch nach "Alle Daten löschen"). */
export async function populateDefaults(tx: Transaction): Promise<void> {
  await tx.table('metrics').bulkPut(DEFAULT_METRICS.map((m) => ({ ...m })));
  await tx.table('tags').bulkPut(DEFAULT_TAGS.map((t) => ({ ...t })));
  await tx.table('settings').put({ ...DEFAULT_SETTINGS });
}
