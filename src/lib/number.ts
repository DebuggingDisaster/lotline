/** Zahlen einlesen und im deutschen Format ausgeben. */

const DECIMAL = /^[+-]?\d+(?:[.,]\d+)?$/;

/**
 * Liest eine Dezimalzahl mit Komma oder Punkt. Leere Eingabe ergibt null,
 * unlesbare NaN. Tausendertrennzeichen werden bewusst nicht akzeptiert.
 */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(/\s/g, '');
  if (s === '') return null;
  if (!DECIMAL.test(s)) return Number.NaN;
  return Number(s.replace(',', '.'));
}

const formats = new Map<number, Intl.NumberFormat>();

function fmt(decimals: number): Intl.NumberFormat {
  let f = formats.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat('de-DE', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: false,
    });
    formats.set(decimals, f);
  }
  return f;
}

/** 80,4 */
export function formatNumber(value: number, decimals: number): string {
  return fmt(decimals).format(value).replace('-', '−');
}

/** +0,3 bzw. −0,3; nur exakt null wird zu ±0 (das Vorzeichen bleibt auch bei gerundeter Null sichtbar). */
export function formatSigned(value: number, decimals: number): string {
  const s = fmt(decimals).format(Math.abs(value));
  if (value === 0) return `±${s}`;
  return `${value > 0 ? '+' : '−'}${s}`;
}

/** Für Eingabefelder: ohne typografisches Minus. */
export function formatInput(value: number, decimals: number): string {
  return fmt(decimals).format(value);
}

export function formatPercent(fraction: number, decimals = 0): string {
  return `${formatNumber(fraction * 100, decimals)} %`;
}
