/** Import von CSV-Dateien aus anderen Apps und Tabellen. */
import { detectDelimiter, parseCsv, type Delimiter } from '../csv';
import { isIsoDate, type IsoDate } from '../date';
import type { Metric } from '../model';
import { emptyImport, type ImportData } from './types';

export type DateFormat = 'YMD' | 'DMY' | 'MDY';
export type Decimal = ',' | '.';
export type Conversion = 'none' | 'lb-kg' | 'in-cm';

export const DATE_FORMATS: { value: DateFormat; label: string }[] = [
  { value: 'YMD', label: 'Jahr-Monat-Tag (2026-04-03)' },
  { value: 'DMY', label: 'Tag.Monat.Jahr (03.04.2026)' },
  { value: 'MDY', label: 'Monat/Tag/Jahr (04/03/2026)' },
];

export type ColumnRole =
  | { kind: 'ignore' }
  | { kind: 'date' }
  | { kind: 'metric'; metricId: string; conversion: Conversion }
  | { kind: 'note' }
  | { kind: 'tags' };

export interface CsvOptions {
  delimiter: Delimiter;
  decimal: Decimal;
  /** null: mehrdeutig, der Nutzer muss wählen. */
  dateFormat: DateFormat | null;
  hasHeader: boolean;
  columns: ColumnRole[];
}

export interface CsvAnalysis {
  options: CsvOptions;
  /** Alle Formate, zu denen die Datumsspalte passt. */
  dateCandidates: DateFormat[];
  header: string[];
  rows: string[][];
}

export const LB_TO_KG = 0.45359237;
export const IN_TO_CM = 2.54;

interface DateParts {
  date: IsoDate;
  time?: string;
}

const DATE_RE = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}:?\d{2}|Uhr)?$/i;

/** Liest ein Datum im angegebenen Format. Zweistellige Jahre zählen als 20xx. */
export function parseDate(text: string, format: DateFormat): DateParts | null {
  const m = DATE_RE.exec(text.trim());
  if (!m) return null;
  const [a, b, c] = [m[1]!, m[2]!, m[3]!];
  let y: string, mo: string, d: string;
  if (format === 'YMD') {
    if (a.length !== 4) return null;
    [y, mo, d] = [a, b, c];
  } else {
    if (a.length > 2 || b.length > 2 || (c.length !== 4 && c.length !== 2)) return null;
    y = c.length === 2 ? `20${c}` : c;
    [d, mo] = format === 'DMY' ? [a, b] : [b, a];
  }
  const iso = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  if (!isIsoDate(iso)) return null;
  const out: DateParts = { date: iso };
  if (m[4] !== undefined) out.time = `${m[4].padStart(2, '0')}:${m[5]}:${m[6] ?? '00'}`;
  return out;
}

/** Formate, zu denen alle (nicht leeren) Werte passen. */
export function dateCandidates(values: string[]): DateFormat[] {
  const filled = values.map((v) => v.trim()).filter(Boolean);
  if (!filled.length) return [];
  return (['YMD', 'DMY', 'MDY'] as const).filter((f) => filled.every((v) => parseDate(v, f) !== null));
}

/** Nur ein Format passt eindeutig; sonst null (nie raten). */
function chooseDateFormat(c: DateFormat[]): DateFormat | null {
  return c.length === 1 ? c[0]! : null;
}

export function parseNumber(text: string, decimal: Decimal): number | null {
  let s = text.trim().replace(/\s/g, '');
  if (s === '') return null;
  // Einheiten am Ende abschneiden, z. B. "80,5 kg"
  s = s.replace(/[a-zA-Z%]+$/, '');
  if (decimal === ',') s = s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  else s = s.replace(/,(?=\d{3}(\D|$))/g, '');
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : Number.NaN;
}

function detectDecimal(cells: string[], delimiter: Delimiter): Decimal {
  let comma = 0;
  let dot = 0;
  for (const c of cells) {
    const t = c.trim();
    if (/^[+-]?\d+,\d+$/.test(t)) comma += 1;
    else if (/^[+-]?\d+\.\d+$/.test(t)) dot += 1;
  }
  if (comma > dot) return ',';
  if (dot > comma) return '.';
  return delimiter === ';' ? ',' : '.';
}

const NAME_HINTS: { re: RegExp; role: (metrics: Metric[], header: string) => ColumnRole | null }[] = [
  { re: /^(datum|date|day|tag|zeit|time|timestamp|zeitpunkt)$/i, role: () => ({ kind: 'date' }) },
  { re: /(notiz|note|comment|kommentar|bemerkung)/i, role: () => ({ kind: 'note' }) },
  { re: /^(tags|labels|schlagworte)$/i, role: () => ({ kind: 'tags' }) },
  { re: /(gewicht|weight|körpergewicht|masse\b|mass\b)/i, role: (ms, h) => metricRole(ms, 'weight', /\b(lb|lbs|pounds?|pfund)\b/i.test(h) ? 'lb-kg' : 'none') },
  { re: /(bauch|taille|waist)/i, role: (ms, h) => metricRole(ms, 'waist', /\b(in|inch|inches|zoll)\b|"/i.test(h) ? 'in-cm' : 'none') },
];

function metricRole(metrics: Metric[], id: string, conversion: Conversion): ColumnRole | null {
  return metrics.some((m) => m.id === id) ? { kind: 'metric', metricId: id, conversion } : null;
}

function guessColumn(header: string, metrics: Metric[]): ColumnRole {
  const h = header.trim();
  // Exakter Name einer vorhandenen Messgröße, z. B. "Hüfte (cm)" oder "Hüfte".
  const plain = h.replace(/\s*\([^)]*\)\s*$/, '').toLowerCase();
  const exact = metrics.find((m) => m.name.toLowerCase() === plain);
  if (exact) return { kind: 'metric', metricId: exact.id, conversion: 'none' };
  for (const hint of NAME_HINTS) {
    if (hint.re.test(h)) {
      const r = hint.role(metrics, h);
      if (r) return r;
    }
  }
  return { kind: 'ignore' };
}

/** Erkennt Trennzeichen, Kopfzeile, Dezimal- und Datumsformat und schlägt eine Spaltenzuordnung vor. */
export function analyzeCsv(text: string, metrics: Metric[], delimiter?: Delimiter): CsvAnalysis {
  const d = delimiter ?? detectDelimiter(text);
  const all = parseCsv(text, d);
  const first = all[0] ?? [];
  const width = Math.max(0, ...all.slice(0, 50).map((r) => r.length));
  const looksLikeData = (row: string[]) => row.some((c) => dateCandidates([c]).length > 0 || /^[+-]?\d+([.,]\d+)?$/.test(c.trim()));
  const hasHeader = first.length > 0 && !looksLikeData(first);
  const header = hasHeader ? first : Array.from({ length: width }, (_, i) => `Spalte ${i + 1}`);
  const rows = hasHeader ? all.slice(1) : all;

  const columns = header.map((h) => (hasHeader ? guessColumn(h, metrics) : ({ kind: 'ignore' } as ColumnRole)));
  // Datumsspalte: per Name erkannt oder erste Spalte, deren Werte als Datum lesbar sind.
  let dateIdx = columns.findIndex((c) => c.kind === 'date');
  const sample = (i: number) => rows.slice(0, 500).map((r) => r[i] ?? '');
  if (dateIdx < 0 || dateCandidates(sample(dateIdx)).length === 0) {
    if (dateIdx >= 0) columns[dateIdx] = { kind: 'ignore' };
    dateIdx = header.findIndex((_, i) => dateCandidates(sample(i)).length > 0);
    if (dateIdx >= 0) columns[dateIdx] = { kind: 'date' };
  }
  // Nur eine Spalte pro Messgröße automatisch zuordnen.
  const seen = new Set<string>();
  columns.forEach((c, i) => {
    if (c.kind !== 'metric') return;
    if (seen.has(c.metricId)) columns[i] = { kind: 'ignore' };
    seen.add(c.metricId);
  });
  const candidates = dateIdx >= 0 ? dateCandidates(rows.map((r) => r[dateIdx] ?? '')) : [];
  const numberCells = rows.slice(0, 500).flatMap((r) => r.filter((_, i) => i !== dateIdx));
  return {
    options: {
      delimiter: d,
      decimal: detectDecimal(numberCells, d),
      dateFormat: chooseDateFormat(candidates),
      hasHeader,
      columns,
    },
    dateCandidates: candidates,
    header,
    rows,
  };
}

/** Übersetzt die Tabelle mit den gewählten Einstellungen in die einheitliche Importform. */
export function readForeignCsv(rows: string[][], options: CsvOptions, metrics: Metric[], firstLine: number): ImportData {
  const out = emptyImport('csv');
  const dateIdx = options.columns.findIndex((c) => c.kind === 'date');
  if (dateIdx < 0 || !options.dateFormat) return out;
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const used = new Set<string>();
  options.columns.forEach((c) => {
    if (c.kind === 'metric' && byId.has(c.metricId) && !used.has(c.metricId)) {
      used.add(c.metricId);
      const m = byId.get(c.metricId)!;
      out.metrics.push({ ref: m.id, id: m.id, name: m.name, unit: m.unit });
    }
  });
  const days = new Map<string, { note: string[]; tags: Set<string>; where: string }>();
  rows.forEach((row, r) => {
    const where = `Zeile ${firstLine + r}`;
    const raw = row[dateIdx] ?? '';
    if (raw.trim() === '') return;
    const parts = parseDate(raw, options.dateFormat!);
    if (!parts) {
      out.problems.push({ where, reason: `Datum „${raw}“ passt nicht zum gewählten Format` });
      return;
    }
    options.columns.forEach((c, i) => {
      const cell = row[i] ?? '';
      if (c.kind === 'metric' && byId.has(c.metricId)) {
        const v = parseNumber(cell, options.decimal);
        if (v === null) return;
        if (Number.isNaN(v)) {
          out.problems.push({ where, reason: `„${cell}“ ist keine Zahl` });
          return;
        }
        const value = c.conversion === 'lb-kg' ? v * LB_TO_KG : c.conversion === 'in-cm' ? v * IN_TO_CM : v;
        out.entries.push({ ref: c.metricId, date: parts.date, value, ...(parts.time ? { time: parts.time } : {}), where });
      } else if ((c.kind === 'note' || c.kind === 'tags') && cell.trim()) {
        let d = days.get(parts.date);
        if (!d) days.set(parts.date, (d = { note: [], tags: new Set(), where }));
        if (c.kind === 'note') d.note.push(cell.trim());
        else for (const t of cell.split(/[,;|]/)) if (t.trim()) d.tags.add(t.trim());
      }
    });
  });
  for (const [date, d] of days) {
    out.days.push({ date, note: d.note.join('\n'), tags: [...d.tags], where: d.where });
    for (const t of d.tags) if (!out.tags.some((x) => x.name.toLowerCase() === t.toLowerCase())) out.tags.push({ name: t });
  }
  return out;
}
