import { describe, expect, it } from 'vitest';
import { addDays, type IsoDate } from './date';
import {
  describeMissing,
  estimateGoal,
  gapsAfter,
  monthComparison,
  movingAverage,
  tCdf,
  tQuantile,
  trend,
  weekComparison,
  type Point,
  type TrendOk,
} from './trend';

const d = (s: string) => s as IsoDate;
const TODAY = d('2026-12-28');

/** Werte an Tagen relativ zu heute (0 = heute, -1 = gestern). */
function series(offsets: number[], f: (offset: number) => number, today = TODAY): Point[] {
  return offsets.map((o) => ({ date: addDays(today, o), value: f(o) }));
}
const range = (from: number, to: number, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

describe('t-Verteilung', () => {
  it('liefert bekannte 97,5-%-Quantile', () => {
    const table: [number, number][] = [
      [1, 12.7062],
      [2, 4.3027],
      [4, 2.7764],
      [5, 2.5706],
      [10, 2.2281],
      [26, 2.0555],
      [30, 2.0423],
      [100, 1.984],
    ];
    for (const [df, q] of table) expect(tQuantile(0.975, df)).toBeCloseTo(q, 3);
  });
  it('ist symmetrisch', () => {
    expect(tCdf(0, 5)).toBeCloseTo(0.5, 12);
    expect(tCdf(-2, 7) + tCdf(2, 7)).toBeCloseTo(1, 12);
  });
});

describe('gleitender Durchschnitt', () => {
  it('mittelt die vorhandenen Werte der letzten 7 Kalendertage', () => {
    const pts = series([-10, -9, -4, -3, 0], (o) => 100 + o);
    // -10: [90]; -9: [90,91]; -4: [-10..-4] → 90,91,96; -3: [-9..-3] → 91,96,97; 0: [-6..0] → 96,97,100
    expect(movingAverage(pts)).toEqual([90, 90.5, (90 + 91 + 96) / 3, (91 + 96 + 97) / 3, (96 + 97 + 100) / 3]);
  });
  it('füllt Lücken nicht auf', () => {
    const pts = series([-20, 0], (o) => (o === 0 ? 80 : 90));
    expect(movingAverage(pts)).toEqual([90, 80]);
  });
  it('erkennt Lücken über 14 Tage', () => {
    const pts = series([-40, -30, -15, -1, 0], () => 80);
    expect([...gapsAfter(pts)]).toEqual([1]);
    expect([...gapsAfter(series([-14, 0], () => 1))]).toEqual([]);
    expect([...gapsAfter(series([-15, 0], () => 1))]).toEqual([0]);
  });
  it('ist schnell genug für 10 Jahre täglicher Werte', () => {
    const pts = series(range(-3650, 0), (o) => 80 + Math.sin(o));
    const t = performance.now();
    movingAverage(pts);
    gapsAfter(pts);
    expect(performance.now() - t).toBeLessThan(100);
  });
});

describe('Trend', () => {
  it('konstante Werte: kein klarer Trend', () => {
    const t = trend(series(range(-27, 0), () => 80), TODAY, 'frequent') as TrendOk;
    expect(t.ok).toBe(true);
    expect(t.perWeek).toBe(0);
    expect(t.direction).toBe('none');
  });

  it('exakte Gerade: genaue Steigung, klarer Trend', () => {
    const t = trend(series(range(-27, 0), (o) => 80 + o * 0.1), TODAY, 'frequent') as TrendOk;
    expect(t.perWeek).toBeCloseTo(0.7, 10);
    expect(t.valueToday).toBeCloseTo(80, 10);
    expect(t.ciLow).toBeCloseTo(0.7, 8);
    expect(t.ciHigh).toBeCloseTo(0.7, 8);
    expect(t.direction).toBe('up');
    const down = trend(series(range(-27, 0), (o) => 80 - o * 0.05), TODAY, 'frequent') as TrendOk;
    expect(down.direction).toBe('down');
  });

  it('nutzt nur das Fenster, das heute endet', () => {
    const pts = [...series(range(-100, -29), () => 200), ...series(range(-27, 0), (o) => 80 + o * 0.1)];
    const t = trend(pts, TODAY, 'frequent') as TrendOk;
    expect(t.n).toBe(28);
    expect(t.perWeek).toBeCloseTo(0.7, 10);
  });

  it('Lücken: rechnet nach echtem Datum, nicht nach Index', () => {
    const t = trend(series([-27, -26, -25, -3, -2, -1, 0], (o) => 80 + o * 0.2), TODAY, 'frequent') as TrendOk;
    expect(t.perWeek).toBeCloseTo(1.4, 10);
  });

  it('Ausreißer: verbreitern das Konfidenzintervall', () => {
    const clean = series(range(-27, 0, 3), (o) => 80 + o * 0.02 + (o % 2 ? 0.1 : -0.1));
    const a = trend(clean, TODAY, 'frequent') as TrendOk;
    const withOutlier = clean.map((p, i) => (i === 4 ? { ...p, value: p.value + 6 } : p));
    const b = trend(withOutlier, TODAY, 'frequent') as TrendOk;
    expect(b.ciHigh - b.ciLow).toBeGreaterThan((a.ciHigh - a.ciLow) * 5);
    expect(b.direction).toBe('none');
  });

  it('zu wenige Werte: nennt, was fehlt', () => {
    const few = trend(series([-5, -3, 0], () => 80), TODAY, 'frequent');
    expect(few.ok).toBe(false);
    if (!few.ok) {
      expect(few).toMatchObject({ n: 3, minValues: 6, spanDays: 5, minSpanDays: 14 });
      expect(describeMissing(few)).toBe(
        'Noch zu wenige Messungen. Es fehlen: 3 weitere Werte in den letzten 28 Tagen und Messungen über mindestens 14 Tage verteilt (bisher 5).',
      );
    }
    const short = trend(series(range(-10, 0), () => 80), TODAY, 'frequent');
    expect(short.ok).toBe(false);
    const rareOk = trend(series([-60, -40, -20, 0], (o) => 90 + o * 0.01), TODAY, 'rare');
    expect(rareOk.ok).toBe(true);
    const rareShort = trend(series([-20, -10, -5, 0], () => 90), TODAY, 'rare');
    expect(rareShort.ok).toBe(false);
  });

  it('Zeitumstellung: Tage zählen gleich lang', () => {
    const today = d('2026-04-10'); // Fenster enthält den 29.03.2026 (Sommerzeit)
    const t = trend(series(range(-27, 0), (o) => 80 + o * 0.1, today), today, 'frequent') as TrendOk;
    expect(t.perWeek).toBeCloseTo(0.7, 10);
    const autumn = d('2026-11-05'); // enthält den 25.10.2026
    const t2 = trend(series(range(-27, 0), (o) => 80 + o * 0.1, autumn), autumn, 'frequent') as TrendOk;
    expect(t2.perWeek).toBeCloseTo(0.7, 10);
  });

  it('Jahreswechsel: Fenster über Silvester', () => {
    const today = d('2027-01-10');
    const t = trend(series(range(-27, 0), (o) => 80 - o * 0.1, today), today, 'frequent') as TrendOk;
    expect(t.from).toBe('2026-12-14');
    expect(t.perWeek).toBeCloseTo(-0.7, 10);
  });
});

describe('voraussichtliches Zieldatum', () => {
  const rising = trend(series(range(-27, 0), (o) => 80 + o * 0.1), TODAY, 'frequent'); // steigt um 0,1 pro Tag
  const down = trend(series(range(-27, 0), (o) => 80 - o * 0.1), TODAY, 'frequent'); // fällt um 0,1 pro Tag

  it('schätzt bei klarem Trend Richtung Ziel', () => {
    expect(estimateGoal(down, 77, TODAY)).toEqual({ kind: 'date', date: '2027-01-27' });
    expect(estimateGoal(down, 77, TODAY, 85)).toEqual({ kind: 'date', date: '2027-01-27' });
  });
  it('nichts bei Trend vom Ziel weg oder ohne klaren Trend', () => {
    expect(estimateGoal(rising, 77, TODAY)).toEqual({ kind: 'none' });
    expect(estimateGoal(trend(series(range(-27, 0), () => 80), TODAY, 'frequent'), 77, TODAY)).toEqual({ kind: 'none' });
  });
  it('höchstens 12 Monate voraus', () => {
    expect(estimateGoal(down, 44, TODAY)).toEqual({ kind: 'date', date: '2027-12-23' });
    expect(estimateGoal(down, 40, TODAY)).toEqual({ kind: 'beyond' });
  });
  it('erkennt ein bereits erreichtes Ziel', () => {
    expect(estimateGoal(down, 81, TODAY, 85)).toEqual({ kind: 'reached' });
  });
});

describe('Zeitvergleiche', () => {
  const pts = series(range(-70, 0), (o) => 80 + o * 0.1);

  it('Woche ab Montag zur Vorwoche, mit Anzahl', () => {
    const c = weekComparison(pts, d('2026-12-31')); // Donnerstag
    expect(c.current).toMatchObject({ from: '2026-12-28', to: '2026-12-31', n: 1 });
    expect(c.previous).toMatchObject({ from: '2026-12-21', to: '2026-12-27', n: 7 });
    expect(c.previous.mean).toBeCloseTo(80 - 0.4, 10);
  });

  it('Monat zum Vormonat über den Jahreswechsel', () => {
    const c = monthComparison(pts, d('2027-01-03'));
    expect(c.current).toMatchObject({ from: '2027-01-01', to: '2027-01-03', n: 0, mean: null });
    expect(c.previous).toMatchObject({ from: '2026-12-01', to: '2026-12-31', n: 28 });
    expect(c.diff).toBeNull();
  });

  it('Monatsgrenzen bei Schaltjahr', () => {
    const c = monthComparison([], d('2028-03-15'));
    expect(c.previous).toMatchObject({ from: '2028-02-01', to: '2028-02-29' });
  });
});
