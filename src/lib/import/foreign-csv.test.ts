import { describe, expect, it } from 'vitest';
import { DEFAULT_METRICS } from '../model';
import { analyzeCsv, dateCandidates, parseDate, parseNumber, readForeignCsv } from './foreign-csv';

const metrics = DEFAULT_METRICS.map((m) => ({ ...m }));

describe('Datumsformate', () => {
  it('liest gängige Formate mit Uhrzeit', () => {
    expect(parseDate('2026-04-03', 'YMD')).toEqual({ date: '2026-04-03' });
    expect(parseDate('3.4.2026', 'DMY')).toEqual({ date: '2026-04-03' });
    expect(parseDate('04/03/2026 7:05', 'MDY')).toEqual({ date: '2026-04-03', time: '07:05:00' });
    expect(parseDate('2026-04-03T07:05:09Z', 'YMD')).toEqual({ date: '2026-04-03', time: '07:05:09' });
    expect(parseDate('03.04.26', 'DMY')).toEqual({ date: '2026-04-03' });
    expect(parseDate('31.02.2026', 'DMY')).toBeNull();
    expect(parseDate('2026-04-03', 'DMY')).toBeNull();
  });

  it('rät nie bei mehrdeutigen Angaben', () => {
    expect(dateCandidates(['03/04/2026', '05/06/2026'])).toEqual(['DMY', 'MDY']);
    expect(dateCandidates(['03/04/2026', '13/04/2026'])).toEqual(['DMY']);
    expect(dateCandidates(['03/04/2026', '04/13/2026'])).toEqual(['MDY']);
    expect(dateCandidates(['2026-01-01'])).toEqual(['YMD']);
  });
});

describe('Zahlen', () => {
  it('beachtet das Dezimalzeichen', () => {
    expect(parseNumber('80,5', ',')).toBe(80.5);
    expect(parseNumber('80.5', '.')).toBe(80.5);
    expect(parseNumber('1.234,5', ',')).toBe(1234.5);
    expect(parseNumber('1,234.5', '.')).toBe(1234.5);
    expect(parseNumber('80,5 kg', ',')).toBe(80.5);
    expect(parseNumber('', ',')).toBeNull();
    expect(parseNumber('abc', ',')).toBeNaN();
  });
});

describe('Analyse und Einlesen', () => {
  it('erkennt Komma-CSV mit Punkt, Pfund und eindeutigem US-Datum', () => {
    const text = 'Date,Weight (lb),Waist (in),Notes\n04/13/2026,176.4,36,"good, day"\n04/14/2026 06:30,176.0,,\n04/14/2026 18:00,177.2,,\n';
    const a = analyzeCsv(text, metrics);
    expect(a.options).toMatchObject({ delimiter: ',', decimal: '.', dateFormat: 'MDY', hasHeader: true });
    expect(a.options.columns).toEqual([
      { kind: 'date' },
      { kind: 'metric', metricId: 'weight', conversion: 'lb-kg' },
      { kind: 'metric', metricId: 'waist', conversion: 'in-cm' },
      { kind: 'note' },
    ]);
    const data = readForeignCsv(a.rows, a.options, metrics, 2);
    expect(data.entries.map((e) => [e.ref, e.date, e.time, Math.round(e.value * 100) / 100])).toEqual([
      ['weight', '2026-04-13', undefined, 80.01],
      ['waist', '2026-04-13', undefined, 91.44],
      ['weight', '2026-04-14', '06:30:00', 79.83],
      ['weight', '2026-04-14', '18:00:00', 80.38],
    ]);
    expect(data.days).toEqual([{ date: '2026-04-13', note: 'good, day', tags: [], where: 'Zeile 2' }]);
  });

  it('erkennt Semikolon, Dezimalkomma und lässt mehrdeutige Daten offen', () => {
    const a = analyzeCsv('Datum;Gewicht\n03/04/2026;80,5\n05/06/2026;80,1\n', metrics);
    expect(a.options).toMatchObject({ delimiter: ';', decimal: ',', dateFormat: null });
    expect(a.dateCandidates).toEqual(['DMY', 'MDY']);
    expect(readForeignCsv(a.rows, a.options, metrics, 2).entries).toEqual([]);
    const chosen = readForeignCsv(a.rows, { ...a.options, dateFormat: 'DMY' }, metrics, 2);
    expect(chosen.entries.map((e) => e.date)).toEqual(['2026-04-03', '2026-06-05']);
  });

  it('kommt ohne Kopfzeile aus und meldet fehlerhafte Zeilen', () => {
    const a = analyzeCsv('2026-01-01;80,5\n2026-01-02;x\n', metrics);
    expect(a.options.hasHeader).toBe(false);
    expect(a.options.columns[0]).toEqual({ kind: 'date' });
    const data = readForeignCsv(a.rows, { ...a.options, columns: [{ kind: 'date' }, { kind: 'metric', metricId: 'weight', conversion: 'none' }] }, metrics, 1);
    expect(data.entries).toHaveLength(1);
    expect(data.problems).toEqual([{ where: 'Zeile 2', reason: '„x“ ist keine Zahl' }]);
  });
});
