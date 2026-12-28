/**
 * Trendberechnung. Alle Funktionen sind rein und rechnen mit Kalendertagen
 * (nicht Millisekunden), damit Zeitumstellungen keine Rolle spielen.
 */
import { addDays, dayNumber, startOfWeek, type IsoDate } from './date';
import type { TrendProfile } from './model';

export interface Point {
  date: IsoDate;
  value: number;
}

/** Tage, über die der gleitende Durchschnitt reicht (einschließlich des Tages selbst). */
export const AVERAGE_DAYS = 7;
/** Größere Lücken unterbrechen die Durchschnittslinie. */
export const MAX_GAP_DAYS = 14;

export const TREND_RULES: Record<TrendProfile, { windowDays: number; minValues: number; minSpanDays: number }> = {
  frequent: { windowDays: 28, minValues: 6, minSpanDays: 14 },
  rare: { windowDays: 90, minValues: 4, minSpanDays: 28 },
};

/** Sortiert nach Datum (älteste zuerst), ohne das Original zu ändern. */
export function sortPoints(points: readonly Point[]): Point[] {
  return [...points].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Gleitender Durchschnitt je Messpunkt: Mittel der vorhandenen Werte aus den
 * letzten 7 Kalendertagen einschließlich des Tages. Fehlende Tage werden nicht aufgefüllt.
 * Erwartet nach Datum sortierte Punkte.
 */
export function movingAverage(points: readonly Point[], days = AVERAGE_DAYS): number[] {
  const out: number[] = [];
  let start = 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    sum += p.value;
    const d = dayNumber(p.date);
    while (dayNumber(points[start]!.date) <= d - days) {
      sum -= points[start]!.value;
      start += 1;
    }
    out.push(sum / (i - start + 1));
  }
  return out;
}

/** Indizes i, nach denen eine Lücke von mehr als `maxGap` Tagen folgt. */
export function gapsAfter(points: readonly Point[], maxGap = MAX_GAP_DAYS): Set<number> {
  const gaps = new Set<number>();
  for (let i = 0; i + 1 < points.length; i++) {
    if (dayNumber(points[i + 1]!.date) - dayNumber(points[i]!.date) > maxGap) gaps.add(i);
  }
  return gaps;
}

export type Direction = 'up' | 'down' | 'none';

export interface TrendOk {
  ok: true;
  /** Steigung pro Tag. */
  slope: number;
  perWeek: number;
  /** 95-%-Konfidenzintervall der Steigung pro Woche. */
  ciLow: number;
  ciHigh: number;
  direction: Direction;
  /** Wert der Trendgeraden am Fensterende (heute). */
  valueToday: number;
  n: number;
  from: IsoDate;
  to: IsoDate;
}

export interface TrendMissing {
  ok: false;
  n: number;
  minValues: number;
  spanDays: number;
  minSpanDays: number;
  windowDays: number;
}

export type Trend = TrendOk | TrendMissing;

/**
 * Lineare Regression über die Einzelwerte im Zeitfenster, das heute endet.
 * Erwartet nach Datum sortierte Punkte.
 */
export function trend(points: readonly Point[], today: IsoDate, profile: TrendProfile): Trend {
  const rule = TREND_RULES[profile];
  const t0 = dayNumber(today);
  const first = t0 - rule.windowDays + 1;
  const win = points.filter((p) => {
    const d = dayNumber(p.date);
    return d >= first && d <= t0;
  });
  const n = win.length;
  const spanDays = n ? dayNumber(win[n - 1]!.date) - dayNumber(win[0]!.date) : 0;
  if (n < rule.minValues || spanDays < rule.minSpanDays) {
    return { ok: false, n, minValues: rule.minValues, spanDays, minSpanDays: rule.minSpanDays, windowDays: rule.windowDays };
  }
  const xs = win.map((p) => dayNumber(p.date) - t0);
  const ys = win.map((p) => p.value);
  const mx = mean(xs);
  const my = mean(ys);
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - mx) ** 2;
    sxy += (xs[i]! - mx) * (ys[i]! - my);
  }
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let ssr = 0;
  for (let i = 0; i < n; i++) ssr += (ys[i]! - (intercept + slope * xs[i]!)) ** 2;
  const se = Math.sqrt(ssr / (n - 2) / sxx);
  const t = tQuantile(0.975, n - 2);
  const lo = slope - t * se;
  const hi = slope + t * se;
  // Rundungsrauschen bei exakt konstanten Werten nicht als Trend werten.
  const scale = Math.max(1e-9, Math.abs(my) * 1e-12);
  const direction: Direction = lo <= scale && hi >= -scale ? 'none' : slope > 0 ? 'up' : 'down';
  return {
    ok: true,
    slope,
    perWeek: slope * 7,
    ciLow: lo * 7,
    ciHigh: hi * 7,
    direction,
    valueToday: intercept,
    n,
    from: win[0]!.date,
    to: win[n - 1]!.date,
  };
}

/** Was für einen Trend noch fehlt, als Satz. */
export function describeMissing(m: TrendMissing): string {
  const parts: string[] = [];
  if (m.n < m.minValues) {
    const k = m.minValues - m.n;
    parts.push(`${k} ${k === 1 ? 'weiterer Wert' : 'weitere Werte'} in den letzten ${m.windowDays} Tagen`);
  }
  if (m.spanDays < m.minSpanDays) {
    parts.push(`Messungen über mindestens ${m.minSpanDays} Tage verteilt (bisher ${m.spanDays})`);
  }
  return `Noch zu wenige Messungen. Es fehlen: ${parts.join(' und ')}.`;
}

export type GoalEstimate =
  | { kind: 'date'; date: IsoDate }
  /** Trend zeigt zum Ziel, aber erst in mehr als 12 Monaten. */
  | { kind: 'beyond' }
  /** Kein klarer Trend oder Trend vom Ziel weg. */
  | { kind: 'none' }
  /** Die Trendlinie liegt heute schon auf oder jenseits des Ziels. */
  | { kind: 'reached' };

/** Voraussichtliches Zieldatum: nur bei klarem Trend in Richtung Ziel und höchstens 12 Monate voraus. */
export function estimateGoal(t: Trend, target: number, today: IsoDate, startValue?: number): GoalEstimate {
  if (!t.ok || t.direction === 'none') return { kind: 'none' };
  const remaining = target - t.valueToday;
  // Liegt die Linie schon jenseits des Ziels (vom Start aus gesehen)?
  if (startValue !== undefined && Math.sign(target - startValue) !== 0 && Math.sign(remaining) !== Math.sign(target - startValue)) {
    return { kind: 'reached' };
  }
  if (remaining === 0) return { kind: 'reached' };
  if (Math.sign(remaining) !== Math.sign(t.slope)) return { kind: 'none' };
  // Kleine Toleranz gegen Rundungsrauschen (3,0 / 0,1 = 30,000000000000004).
  const days = Math.ceil(remaining / t.slope - 1e-9);
  const date = addDays(today, days);
  return date <= addMonths(today, 12) ? { kind: 'date', date } : { kind: 'beyond' };
}

function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}` as IsoDate;
}

export interface PeriodStat {
  from: IsoDate;
  to: IsoDate;
  n: number;
  mean: number | null;
}

export interface Comparison {
  current: PeriodStat;
  previous: PeriodStat;
  /** Differenz der Durchschnitte, wenn beide vorhanden. */
  diff: number | null;
}

function stat(points: readonly Point[], from: IsoDate, to: IsoDate): PeriodStat {
  const vals = points.filter((p) => p.date >= from && p.date <= to).map((p) => p.value);
  return { from, to, n: vals.length, mean: vals.length ? mean(vals) : null };
}

function compare(points: readonly Point[], cur: [IsoDate, IsoDate], prev: [IsoDate, IsoDate]): Comparison {
  const current = stat(points, ...cur);
  const previous = stat(points, ...prev);
  return {
    current,
    previous,
    diff: current.mean !== null && previous.mean !== null ? current.mean - previous.mean : null,
  };
}

/** Diese Woche (ab Montag bis heute) zur vollständigen Vorwoche. */
export function weekComparison(points: readonly Point[], today: IsoDate): Comparison {
  const start = startOfWeek(today);
  return compare(points, [start, today], [addDays(start, -7), addDays(start, -1)]);
}

/** Dieser Monat (bis heute) zum vollständigen Vormonat. */
export function monthComparison(points: readonly Point[], today: IsoDate): Comparison {
  const start = `${today.slice(0, 8)}01` as IsoDate;
  const prevEnd = addDays(start, -1);
  const prevStart = `${prevEnd.slice(0, 8)}01` as IsoDate;
  return compare(points, [start, today], [prevStart, prevEnd]);
}


function mean(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

// ---------- t-Verteilung ----------

/** Quantil der t-Verteilung (z. B. p = 0,975) für df Freiheitsgrade. */
export function tQuantile(p: number, df: number): number {
  if (!(p > 0 && p < 1) || !(df > 0)) throw new RangeError('ungültige Parameter');
  if (p === 0.5) return 0;
  if (p < 0.5) return -tQuantile(1 - p, df);
  // Bisektion auf der Verteilungsfunktion: robust und für unsere Zwecke schnell genug.
  let lo = 0;
  let hi = 1;
  while (tCdf(hi, df) < p) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > 1e-12; i++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Verteilungsfunktion der t-Verteilung. */
export function tCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const tail = 0.5 * regIncBeta(x, df / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
}

/** Regularisierte unvollständige Betafunktion I_x(a, b). */
function regIncBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lnFront = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  if (x < (a + 1) / (a + b + 2)) return (Math.exp(lnFront) * betaCf(x, a, b)) / a;
  return 1 - (Math.exp(lnFront) * betaCf(1 - x, b, a)) / b;
}

/** Kettenbruch nach Lentz. */
function betaCf(x: number, a: number, b: number): number {
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return h;
}

/** Logarithmus der Gammafunktion (Lanczos). */
function lnGamma(z: number): number {
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  const x = z - 1;
  let a = c[0]!;
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i]! / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
