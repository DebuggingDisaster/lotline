/** Aufbereitung der Diagrammdaten, getrennt von der Darstellung. */
import { addDays, dayNumber, isIsoDate, toLocalDate, type IsoDate } from './date';
import type { Day } from './model';
import { gapsAfter, movingAverage, type Point } from './trend';

export type RangeKey = '30' | '90' | '365' | 'all' | 'custom';

export const RANGES: { key: RangeKey; label: string; long: string }[] = [
  { key: '30', label: '30 T', long: '30 Tage' },
  { key: '90', label: '90 T', long: '90 Tage' },
  { key: '365', label: '1 J', long: '1 Jahr' },
  { key: 'all', label: 'Alles', long: 'gesamter Zeitraum' },
  { key: 'custom', label: 'Eigener', long: 'eigener Zeitraum' },
];

export interface CustomRange {
  from: IsoDate;
  to: IsoDate;
}

export interface ChartSeries {
  /** Sekunden seit 1970, lokale Mitternacht. */
  x: number[];
  values: (number | null)[];
  avg: (number | null)[];
  /** Datum je x; null an eingefügten Lückenpunkten. */
  dates: (IsoDate | null)[];
}

export function toSeconds(date: IsoDate): number {
  return toLocalDate(date).getTime() / 1000;
}

/**
 * Baut die Reihen für das Diagramm. Nach Lücken über 14 Tagen wird ein
 * Leerpunkt eingefügt, damit die Durchschnittslinie dort unterbrochen ist.
 */
export function buildChartSeries(points: readonly Point[]): ChartSeries {
  const avg = movingAverage(points);
  const gaps = gapsAfter(points);
  const out: ChartSeries = { x: [], values: [], avg: [], dates: [] };
  points.forEach((p, i) => {
    out.x.push(toSeconds(p.date));
    out.values.push(p.value);
    out.avg.push(avg[i]!);
    out.dates.push(p.date);
    if (gaps.has(i)) {
      out.x.push((toSeconds(p.date) + toSeconds(points[i + 1]!.date)) / 2);
      out.values.push(null);
      out.avg.push(null);
      out.dates.push(null);
    }
  });
  return out;
}

/**
 * Sichtbarer Zeitraum als Datumsgrenzen. Ein eigener Zeitraum wird geordnet
 * und endet spätestens heute; mindestens zwei Tage, damit das Diagramm Breite hat.
 */
export function rangeBounds(key: RangeKey, today: IsoDate, first: IsoDate | undefined, custom?: CustomRange): [IsoDate, IsoDate] {
  if (key === 'custom' && custom && isIsoDate(custom.from) && isIsoDate(custom.to)) {
    let [from, to] = custom.from <= custom.to ? [custom.from, custom.to] : [custom.to, custom.from];
    if (to > today) to = today;
    if (from > to) from = to;
    if (from === to) from = addDays(to, -1);
    return [from, to];
  }
  if (key === 'custom') key = '90';
  if (key === 'all') {
    const start = first && first < today ? first : addDays(today, -29);
    return [start, today];
  }
  return [addDays(today, -(Number(key) - 1)), today];
}

/**
 * y-Bereich: passt sich den Daten an, zeigt aber mindestens `minSpan`,
 * damit kleine Schwankungen nicht dramatisch wirken.
 */
export function yRange(min: number | null, max: number | null, minSpan: number): [number, number] {
  if (min === null || max === null || !Number.isFinite(min) || !Number.isFinite(max)) return [0, minSpan];
  let lo = min;
  let hi = max;
  const pad = (hi - lo) * 0.08;
  lo -= pad;
  hi += pad;
  if (hi - lo < minSpan) {
    const c = (lo + hi) / 2;
    lo = c - minSpan / 2;
    hi = c + minSpan / 2;
  }
  return [lo, hi];
}

export interface TagRun {
  tagId: string;
  from: IsoDate;
  to: IsoDate;
}

/** Fasst aufeinanderfolgende Tage mit demselben Tag zu Bändern zusammen. */
export function tagRuns(days: readonly Day[]): TagRun[] {
  const byTag = new Map<string, IsoDate[]>();
  for (const d of days) {
    for (const t of d.tagIds) {
      const list = byTag.get(t);
      if (list) list.push(d.date);
      else byTag.set(t, [d.date]);
    }
  }
  const runs: TagRun[] = [];
  for (const [tagId, dates] of byTag) {
    dates.sort();
    let from = dates[0]!;
    let prev = from;
    for (const date of dates.slice(1)) {
      if (dayNumber(date) - dayNumber(prev) === 1) {
        prev = date;
        continue;
      }
      runs.push({ tagId, from, to: prev });
      from = prev = date;
    }
    runs.push({ tagId, from, to: prev });
  }
  return runs.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.tagId.localeCompare(b.tagId)));
}

/** Nachkommastellen für Achsenbeschriftungen passend zum Abstand der Linien. */
export function axisDecimals(step: number): number {
  if (step >= 1) return 0;
  if (step >= 0.1) return 1;
  return 2;
}

/** Verschiebt ein Datum um ganze Jahre; der 29. Februar wird in Nicht-Schaltjahren zum 28. */
export function shiftYears(date: IsoDate, years: number): IsoDate {
  const y = Number(date.slice(0, 4)) + years;
  const md = date.slice(5);
  const candidate = `${String(y).padStart(4, '0')}-${md}`;
  return (isIsoDate(candidate) ? candidate : `${String(y).padStart(4, '0')}-02-28`) as IsoDate;
}

export interface PreviousYearSeries {
  /** Datum im aktuellen Jahr (um ein Jahr verschoben); null = Lücke. */
  dates: (IsoDate | null)[];
  avg: (number | null)[];
  /** Verschobenes Datum → Durchschnitt, für den Tooltip. */
  byDate: Map<IsoDate, number>;
}

/**
 * 7-Tage-Durchschnitt aller Werte, um ein Jahr nach vorn verschoben. So liegt
 * z. B. der März des Vorjahres über dem diesjährigen März. Der Durchschnitt wird
 * auf den Originaldaten berechnet; Lücken über 14 Tage unterbrechen die Linie.
 */
export function previousYearSeries(points: readonly Point[]): PreviousYearSeries {
  const avg = movingAverage(points);
  const gaps = gapsAfter(points);
  const out: PreviousYearSeries = { dates: [], avg: [], byDate: new Map() };
  points.forEach((p, i) => {
    const shifted = shiftYears(p.date, 1);
    out.dates.push(shifted);
    out.avg.push(avg[i]!);
    out.byDate.set(shifted, avg[i]!);
    if (gaps.has(i)) {
      out.dates.push(null);
      out.avg.push(null);
    }
  });
  return out;
}
