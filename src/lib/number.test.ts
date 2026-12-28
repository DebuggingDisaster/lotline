import { describe, expect, it } from 'vitest';
import { formatInput, formatNumber, formatPercent, formatSigned, parseDecimal } from './number';

describe('parseDecimal', () => {
  it('akzeptiert Komma und Punkt', () => {
    expect(parseDecimal('80,5')).toBe(80.5);
    expect(parseDecimal('80.5')).toBe(80.5);
    expect(parseDecimal(' 80 ')).toBe(80);
    expect(parseDecimal('0,05')).toBe(0.05);
  });
  it('leer ist null', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('   ')).toBeNull();
  });
  it('unlesbar ist NaN', () => {
    for (const s of ['abc', '80,5,1', '1.000,5', '80,', ',5', '8e2', '80 kg']) expect(parseDecimal(s), s).toBeNaN();
  });
});

describe('Formatierung', () => {
  it('nutzt Dezimalkomma und feste Stellen', () => {
    expect(formatNumber(80.44, 1)).toBe('80,4');
    expect(formatNumber(80, 1)).toBe('80,0');
    expect(formatNumber(1234.5, 1)).toBe('1234,5');
    expect(formatNumber(-0.25, 2)).toBe('−0,25');
  });
  it('zeigt Vorzeichen', () => {
    expect(formatSigned(0.34, 1)).toBe('+0,3');
    expect(formatSigned(-0.34, 1)).toBe('−0,3');
    expect(formatSigned(0.01, 1)).toBe('+0,0');
    expect(formatSigned(-0.001, 2)).toBe('−0,00');
    expect(formatSigned(0, 1)).toBe('±0,0');
  });
  it('Eingabe und Prozent', () => {
    expect(formatInput(-1.5, 1)).toBe('-1,5');
    expect(formatPercent(0.123)).toBe('12 %');
  });
});
