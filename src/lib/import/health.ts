/**
 * Liest Gewicht und Bauchumfang aus dem Apple-Health-Export (export.xml).
 * Die Datei kann mehrere Gigabyte groß sein; der Scanner verarbeitet sie
 * deshalb stückweise und behält nur die benötigten Datensätze.
 */
import { isIsoDate } from '../date';
import { emptyImport, type ImportData } from './types';
import { IN_TO_CM, LB_TO_KG } from './foreign-csv';

const TYPES: Record<string, { ref: 'weight' | 'waist'; convert: Record<string, number> }> = {
  HKQuantityTypeIdentifierBodyMass: { ref: 'weight', convert: { kg: 1, g: 0.001, lb: LB_TO_KG, st: 6.35029318 } },
  HKQuantityTypeIdentifierWaistCircumference: { ref: 'waist', convert: { cm: 1, m: 100, mm: 0.1, in: IN_TO_CM, ft: 30.48 } },
};

const ATTR = /(\w+)="([^"]*)"/g;
const START = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/;

export class HealthScanner {
  private buffer = '';
  private line = 0;
  readonly data: ImportData = emptyImport('health');
  /** Anzahl gefundener Datensätze je Messgröße. */
  readonly counts = { weight: 0, waist: 0 };
  private unknownUnits = new Map<string, number>();

  constructor() {
    this.data.metrics.push(
      { ref: 'weight', id: 'weight', name: 'Gewicht', unit: 'kg' },
      { ref: 'waist', id: 'waist', name: 'Bauchumfang', unit: 'cm' },
    );
  }

  push(chunk: string): void {
    this.buffer += chunk;
    let pos = 0;
    for (;;) {
      const start = this.buffer.indexOf('<Record ', pos);
      if (start < 0) {
        // Ein angeschnittenes "<Record" am Ende aufheben.
        pos = Math.max(pos, this.buffer.length - 8);
        break;
      }
      const end = this.buffer.indexOf('>', start);
      if (end < 0) {
        pos = start;
        break;
      }
      this.record(this.buffer.slice(start, end));
      pos = end + 1;
    }
    this.buffer = this.buffer.slice(pos);
  }

  finish(): ImportData {
    for (const [key, n] of this.unknownUnits) {
      this.data.problems.push({ where: 'Apple Health', reason: `${n} Werte mit unbekannter Einheit „${key}“ übersprungen` });
    }
    return this.data;
  }

  private record(tag: string): void {
    // Schneller Vorfilter: die meisten Datensätze sind andere Typen.
    if (!tag.includes('HKQuantityTypeIdentifierBodyMass"') && !tag.includes('HKQuantityTypeIdentifierWaistCircumference"')) return;
    const attrs: Record<string, string> = {};
    for (const m of tag.matchAll(ATTR)) attrs[m[1]!] = m[2]!;
    const type = TYPES[attrs.type ?? ''];
    if (!type) return;
    this.line += 1;
    const where = `Health-Eintrag ${this.line}`;
    const startDate = START.exec(attrs.startDate ?? '');
    const value = Number(attrs.value);
    if (!startDate || !isIsoDate(startDate[1]!) || !Number.isFinite(value)) {
      this.data.problems.push({ where, reason: 'unvollständig' });
      return;
    }
    const unit = attrs.unit ?? '';
    const factor = type.convert[unit];
    if (factor === undefined) {
      const key = `${unit} (${type.ref === 'weight' ? 'Gewicht' : 'Bauchumfang'})`;
      this.unknownUnits.set(key, (this.unknownUnits.get(key) ?? 0) + 1);
      return;
    }
    this.counts[type.ref] += 1;
    // Das Datum steht in der Ortszeit der Messung; es wird nicht umgerechnet.
    this.data.entries.push({ ref: type.ref, date: startDate[1]!, time: startDate[2]!, value: value * factor, where });
  }
}
