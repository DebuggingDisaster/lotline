import { describe, expect, it } from 'vitest';
import { BOM, detectDelimiter, escapeFormula, parseCsv, stringifyCsv, unescapeFormula } from './csv';

describe('parseCsv', () => {
  it('liest Anführungszeichen, Zeilenumbrüche und Trennzeichen in Zellen', () => {
    const text = `${BOM}a;b;c\r\n1;"x;y";"Zeile1\nZeile2"\r\n"sagt ""hallo""";;\n\n`;
    expect(parseCsv(text, ';')).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x;y', 'Zeile1\nZeile2'],
      ['sagt "hallo"', '', ''],
    ]);
  });
  it('kommt ohne abschließenden Zeilenumbruch aus', () => {
    expect(parseCsv('a,b\n1,2', ',')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('stringifyCsv', () => {
  it('ist mit parseCsv umkehrbar', () => {
    const rows = [
      ['Datum', 'Notiz'],
      ['2026-01-01', 'mit ; Semikolon'],
      ['2026-01-02', 'mit "Zitat"\nund Umbruch'],
      ['2026-01-03', ' Leerzeichen '],
    ];
    const s = stringifyCsv(rows, ';');
    expect(s.endsWith('\r\n')).toBe(true);
    expect(parseCsv(s, ';')).toEqual(rows);
  });
});

describe('detectDelimiter', () => {
  it('erkennt Semikolon, Komma und Tab', () => {
    expect(detectDelimiter('Datum;Gewicht\n2026-01-01;80,5\n')).toBe(';');
    expect(detectDelimiter('date,weight\n2026-01-01,80.5\n')).toBe(',');
    expect(detectDelimiter('date\tweight\n2026-01-01\t80.5\n')).toBe('\t');
  });
  it('lässt sich von Kommas in Dezimalzahlen nicht täuschen', () => {
    expect(detectDelimiter('Datum;Gewicht;Notiz\n01.01.2026;80,5;a\n02.01.2026;80,1;b\n')).toBe(';');
  });
});

describe('Formel-Entschärfung', () => {
  it('entschärft und stellt exakt wieder her', () => {
    for (const s of ['=SUMME(A1)', '+49 123', '-5 kg', '@cmd', '\tTab', "'zitiert", "'=x", 'normal', '']) {
      expect(unescapeFormula(escapeFormula(s)), s).toBe(s);
    }
    expect(escapeFormula('=1+1')).toBe("'=1+1");
    expect(escapeFormula('-5 kg')).toBe("'-5 kg");
    expect(escapeFormula("'x")).toBe("''x");
    expect(escapeFormula('normal')).toBe('normal');
  });
});
