/** CSV lesen und schreiben (RFC 4180), unabhängig von der Oberfläche. */

export type Delimiter = ';' | ',' | '\t';

export const BOM = '﻿';

/** Zerlegt CSV-Text in Zeilen und Zellen. Leere Zeilen entfallen. */
export function parseCsv(text: string, delimiter: Delimiter): string[][] {
  const s = text.startsWith(BOM) ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  const pushRow = () => {
    row.push(cell);
    cell = '';
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };
  while (i < s.length) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      cell += c;
      i += 1;
      continue;
    }
    if (c === '"' && cell === '') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\r') {
      if (s[i + 1] === '\n') i += 1;
      pushRow();
    } else if (c === '\n') {
      pushRow();
    } else {
      cell += c;
    }
    i += 1;
  }
  if (cell !== '' || row.length > 0) pushRow();
  return rows;
}

/** Wählt das Trennzeichen, das in den ersten Zeilen am gleichmäßigsten vorkommt. */
export function detectDelimiter(text: string): Delimiter {
  const sample = (text.startsWith(BOM) ? text.slice(1) : text).slice(0, 20_000);
  const lines = sample.split(/\r?\n/).filter((l) => l.trim() !== '').slice(0, 20);
  let best: Delimiter = ';';
  let bestScore = -1;
  for (const d of [';', ',', '\t'] as const) {
    const counts = lines.map((l) => countOutsideQuotes(l, d));
    const first = counts[0] ?? 0;
    if (first === 0) continue;
    const consistent = counts.filter((c) => c === first).length;
    const score = consistent * 100 + first;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

function countOutsideQuotes(line: string, d: string): number {
  let n = 0;
  let q = false;
  for (const c of line) {
    if (c === '"') q = !q;
    else if (c === d && !q) n += 1;
  }
  return n;
}

const FORMULA_START = /^[=+\-@\t\r']/;

/**
 * Entschärft Text, den eine Tabellenkalkulation als Formel lesen würde,
 * mit einem vorangestellten Apostroph. Auch ein führender Apostroph wird
 * verdoppelt, damit der eigene Import den Text exakt wiederherstellen kann.
 */
export function escapeFormula(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

export function unescapeFormula(text: string): string {
  return text.startsWith("'") && FORMULA_START.test(text.slice(1)) ? text.slice(1) : text;
}

function quote(cell: string, delimiter: Delimiter): string {
  if (cell.includes(delimiter) || /["\r\n]/.test(cell) || cell !== cell.trim()) {
    return `"${cell.replaceAll('"', '""')}"`;
  }
  return cell;
}

/** Baut CSV mit CRLF-Zeilenenden. Formel-Entschärfung erfolgt vorher durch den Aufrufer. */
export function stringifyCsv(rows: string[][], delimiter: Delimiter): string {
  return rows.map((r) => r.map((c) => quote(c, delimiter)).join(delimiter)).join('\r\n') + '\r\n';
}
