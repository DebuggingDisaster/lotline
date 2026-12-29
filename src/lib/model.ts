import type { IsoDate } from './date';

export type TrendProfile = 'frequent' | 'rare';
export type Theme = 'system' | 'light' | 'dark';

export interface Metric {
  id: string;
  name: string;
  unit: string;
  decimals: number;
  min: number;
  max: number;
  /** Kleinste Spanne der y-Achse im Diagramm. */
  minSpan: number;
  trendProfile: TrendProfile;
  sortOrder: number;
  archived: boolean;
  /** Letzte Änderung (ms) für die Synchronisation; fehlt bei Daten vor Version 2 (= 0). */
  updatedAt?: number;
}

export interface Entry {
  id?: number;
  metricId: string;
  date: IsoDate;
  value: number;
  /** Zeitpunkt der letzten Änderung (ms seit 1970). */
  updatedAt: number;
}

export interface Day {
  date: IsoDate;
  note: string;
  tagIds: string[];
  updatedAt: number;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  /** Letzte Änderung (ms) für die Synchronisation; fehlt = 0. */
  updatedAt?: number;
}

export interface Goal {
  metricId: string;
  target: number;
  startValue: number;
  startDate: IsoDate;
  /** Letzte Änderung (ms) für die Synchronisation; fehlt = 0. */
  updatedAt?: number;
}

export interface Settings {
  key: 'app';
  heightCm: number | null;
  /** Letzte Änderung der Körpergröße (ms) für die Synchronisation; fehlt = 0. */
  heightUpdatedAt?: number;
  theme: Theme;
  /** Zeitpunkt des letzten Exports (ms) oder null. */
  lastBackupAt: number | null;
}

export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  heightCm: null,
  theme: 'system',
  lastBackupAt: null,
};

export const DEFAULT_METRICS: readonly Metric[] = [
  {
    id: 'weight',
    name: 'Gewicht',
    unit: 'kg',
    decimals: 1,
    min: 20,
    max: 400,
    minSpan: 4,
    trendProfile: 'frequent',
    sortOrder: 0,
    archived: false,
  },
  {
    id: 'waist',
    name: 'Bauchumfang',
    unit: 'cm',
    decimals: 1,
    min: 30,
    max: 250,
    minSpan: 4,
    trendProfile: 'rare',
    sortOrder: 1,
    archived: false,
  },
];

/** Tabellen, die synchronisiert werden. */
export type SyncTable = 'metrics' | 'entries' | 'days' | 'tags' | 'goals';

/**
 * Löschvermerk: Damit Gelöschtes beim Abgleich nicht von einem anderen Gerät
 * zurückkommt, merkt sich die App, was wann gelöscht wurde.
 * id: Messgröße/Tag-ID, Datum (days), Messgrößen-ID (goals) oder "metricId|date" (entries).
 */
export interface Tombstone {
  key: string;
  table: SyncTable;
  id: string;
  deletedAt: number;
}

export function tombstoneKey(table: SyncTable, id: string): string {
  return `${table}:${id}`;
}

export function entryKey(metricId: string, date: string): string {
  return `${metricId}|${date}`;
}

/** Farben für Tags: in hell und dunkel ausreichend kräftig. */
export const TAG_COLORS = ['#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#2563eb', '#b45309', '#6b7280'];

export const DEFAULT_TAGS: readonly Tag[] = [
  { id: 'urlaub', name: 'Urlaub', color: TAG_COLORS[0]! },
  { id: 'krank', name: 'krank', color: TAG_COLORS[1]! },
  { id: 'training', name: 'neues Training', color: TAG_COLORS[2]! },
];

export interface MetricTemplate {
  name: string;
  unit: string;
  decimals: number;
  min: number;
  max: number;
  minSpan: number;
  trendProfile: TrendProfile;
}

export const METRIC_TEMPLATES: readonly MetricTemplate[] = [
  { name: 'Hüfte', unit: 'cm', decimals: 1, min: 30, max: 250, minSpan: 4, trendProfile: 'rare' },
  { name: 'Brust', unit: 'cm', decimals: 1, min: 30, max: 250, minSpan: 4, trendProfile: 'rare' },
  { name: 'Körperfett', unit: '%', decimals: 1, min: 2, max: 75, minSpan: 3, trendProfile: 'frequent' },
  { name: 'Blutdruck systolisch', unit: 'mmHg', decimals: 0, min: 50, max: 260, minSpan: 20, trendProfile: 'frequent' },
  { name: 'Blutdruck diastolisch', unit: 'mmHg', decimals: 0, min: 30, max: 180, minSpan: 15, trendProfile: 'frequent' },
];

/** Prüft einen Wert gegen den erlaubten Bereich der Messgröße. */
export function inRange(metric: Pick<Metric, 'min' | 'max'>, value: number): boolean {
  return Number.isFinite(value) && value >= metric.min && value <= metric.max;
}

/** Rundet auf die Nachkommastellen der Messgröße. */
export function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
