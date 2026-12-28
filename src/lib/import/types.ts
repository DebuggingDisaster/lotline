import type { Theme, TrendProfile } from '../model';

/** Messgröße, wie sie in einer Importdatei beschrieben ist. */
export interface IncomingMetric {
  /** Schlüssel, über den Werte auf diese Messgröße verweisen. */
  ref: string;
  /** ID aus einem eigenen Backup. */
  id?: string;
  name: string;
  unit: string;
  decimals?: number;
  min?: number;
  max?: number;
  minSpan?: number;
  trendProfile?: TrendProfile;
  archived?: boolean;
  sortOrder?: number;
}

export interface IncomingEntry {
  ref: string;
  date: string;
  value: number;
  /** Uhrzeit als sortierbarer Text (HH:MM:SS), falls bekannt; für "frühester Wert". */
  time?: string;
  /** Fundstelle für Meldungen, z. B. "Zeile 12". */
  where?: string;
}

export interface IncomingDay {
  date: string;
  note: string;
  tags: string[];
  where?: string;
}

export interface IncomingGoal {
  ref: string;
  target: number;
  startValue: number;
  startDate: string;
}

export interface Problem {
  where: string;
  reason: string;
}

/** Einheitliche Form aller Importquellen. */
export interface ImportData {
  source: 'backup' | 'csv' | 'health';
  metrics: IncomingMetric[];
  entries: IncomingEntry[];
  days: IncomingDay[];
  tags: { id?: string; name: string; color?: string }[];
  goals: IncomingGoal[];
  settings?: { heightCm?: number | null; theme?: Theme };
  /** Zeilen oder Datensätze, die sich gar nicht lesen ließen. */
  problems: Problem[];
}

export class ImportError extends Error {
  override name = 'ImportError';
}

export function emptyImport(source: ImportData['source']): ImportData {
  return { source, metrics: [], entries: [], days: [], tags: [], goals: [], problems: [] };
}
