import type { IsoDate } from './date';
import { BOM, escapeFormula, parseCsv, stringifyCsv, unescapeFormula } from './csv';
import { isIsoDate } from './date';
import { emptyImport, ImportError, type ImportData } from './import/types';
import type { Day, Entry, Metric, Tag } from './model';
import { formatInput, parseDecimal } from './number';

export const CSV_DATE = 'Datum';
export const CSV_TAGS = 'Tags';
export const CSV_NOTE = 'Notiz';
const TAG_SEPARATOR = ', ';

export function metricHeader(m: Pick<Metric, 'name' | 'unit'>): string {
  return `${m.name} (${m.unit})`;
}

/**
 * Eine Zeile pro Tag (älteste zuerst), Semikolon, Dezimalkomma, UTF-8 mit BOM.
 * Spalten: Datum, je Messgröße "Name (Einheit)", Tags, Notiz.
 * Archivierte Messgrößen erscheinen, wenn sie Werte haben.
 */
export function buildCsv(metrics: Metric[], entries: Entry[], days: Day[], tags: Tag[]): string {
  const withValues = new Set(entries.map((e) => e.metricId));
  const cols = [...metrics].sort((a, b) => a.sortOrder - b.sortOrder).filter((m) => !m.archived || withValues.has(m.id));
  const tagName = new Map(tags.map((t) => [t.id, t.name]));
  const byDate = new Map<IsoDate, { values: Map<string, number>; day?: Day }>();
  const row = (d: IsoDate) => {
    let r = byDate.get(d);
    if (!r) byDate.set(d, (r = { values: new Map() }));
    return r;
  };
  for (const e of entries) row(e.date).values.set(e.metricId, e.value);
  for (const d of days) row(d.date).day = d;

  const header = [CSV_DATE, ...cols.map((m) => escapeFormula(metricHeader(m))), CSV_TAGS, CSV_NOTE];
  const rows = [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, r]) => [
      date,
      ...cols.map((m) => {
        const v = r.values.get(m.id);
        return v === undefined ? '' : formatInput(v, m.decimals);
      }),
      escapeFormula((r.day?.tagIds ?? []).flatMap((id) => tagName.get(id) ?? []).join(TAG_SEPARATOR)),
      escapeFormula(r.day?.note ?? ''),
    ]);
  return BOM + stringifyCsv([header, ...rows], ';');
}

const METRIC_HEADER = /^(.+) \(([^()]+)\)$/;

/** Erkennt eine von dieser App exportierte CSV-Datei. */
export function looksLikeOwnCsv(text: string): boolean {
  const first = (text.startsWith(BOM) ? text.slice(1) : text).split(/\r?\n/, 1)[0] ?? '';
  const cells = first.split(';');
  return (
    cells.length >= 3 &&
    cells[0] === CSV_DATE &&
    cells[cells.length - 2] === CSV_TAGS &&
    cells[cells.length - 1] === CSV_NOTE &&
    cells.slice(1, -2).every((c) => METRIC_HEADER.test(unescapeFormula(c.replace(/^"|"$/g, ''))))
  );
}

export function metricRef(name: string, unit: string): string {
  return `${name.trim().toLowerCase()}|${unit.trim().toLowerCase()}`;
}

/** Liest eine eigene CSV-Datei in die einheitliche Importform. */
export function parseOwnCsv(text: string): ImportData {
  const rows = parseCsv(text, ';');
  const header = rows[0];
  if (!header || header[0] !== CSV_DATE) throw new ImportError('Unbekanntes CSV-Format.');
  const out = emptyImport('csv');
  const metricCols: { index: number; ref: string }[] = [];
  for (let i = 1; i < header.length - 2; i++) {
    const m = METRIC_HEADER.exec(unescapeFormula(header[i]!));
    if (!m) throw new ImportError(`Spalte „${header[i]}“ ist keine Messgröße.`);
    const ref = metricRef(m[1]!, m[2]!);
    metricCols.push({ index: i, ref });
    out.metrics.push({ ref, name: m[1]!.trim(), unit: m[2]!.trim() });
  }
  const tagsIdx = header.length - 2;
  const noteIdx = header.length - 1;
  const seenTags = new Set<string>();

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]!;
    const where = `Zeile ${r + 1}`;
    const date = (cells[0] ?? '').trim();
    if (!isIsoDate(date)) {
      out.problems.push({ where, reason: `ungültiges Datum „${date}“` });
      continue;
    }
    for (const { index, ref } of metricCols) {
      const raw = cells[index] ?? '';
      const v = parseDecimal(raw);
      if (v === null) continue;
      if (Number.isNaN(v)) {
        out.problems.push({ where, reason: `„${raw}“ ist keine Zahl` });
        continue;
      }
      out.entries.push({ ref, date, value: v, where });
    }
    const tags = unescapeFormula(cells[tagsIdx] ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const note = unescapeFormula(cells[noteIdx] ?? '');
    for (const t of tags) {
      if (!seenTags.has(t.toLowerCase())) {
        seenTags.add(t.toLowerCase());
        out.tags.push({ name: t });
      }
    }
    if (tags.length || note.trim()) out.days.push({ date, note, tags, where });
  }
  return out;
}
