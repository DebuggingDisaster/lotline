import { describe, expect, it } from 'vitest';
import { HealthScanner } from './health';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [ <!ELEMENT HealthData (Record*)> ]>
<HealthData locale="de_DE">
 <ExportDate value="2026-12-28 10:00:00 +0100"/>
 <Record type="HKQuantityTypeIdentifierBodyMassIndex" sourceName="Waage" unit="count" startDate="2026-03-01 07:00:00 +0100" endDate="2026-03-01 07:00:00 +0100" value="24.5"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Waage &amp; Co" unit="kg" creationDate="2026-03-01 07:01:00 +0100" startDate="2026-03-01 07:00:00 +0100" endDate="2026-03-01 07:00:00 +0100" value="80.4"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Waage" unit="lb" startDate="2026-03-02 23:30:00 -0500" endDate="2026-03-02 23:30:00 -0500" value="176">
  <MetadataEntry key="HKWasUserEntered" value="1"/>
 </Record>
 <Record type="HKQuantityTypeIdentifierWaistCircumference" sourceName="Ich" unit="in" startDate="2026-03-03 08:00:00 +0100" endDate="2026-03-03 08:00:00 +0100" value="36"/>
 <Record type="HKQuantityTypeIdentifierWaistCircumference" sourceName="Ich" unit="yd" startDate="2026-03-04 08:00:00 +0100" endDate="2026-03-04 08:00:00 +0100" value="1"/>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Uhr" unit="count" startDate="2026-03-01 07:00:00 +0100" endDate="2026-03-01 07:00:00 +0100" value="1000"/>
</HealthData>
`;

function scan(chunks: string[]) {
  const s = new HealthScanner();
  for (const c of chunks) s.push(c);
  return { data: s.finish(), counts: s.counts };
}

describe('Apple Health', () => {
  it('liest Gewicht und Bauchumfang mit Einheiten', () => {
    const { data, counts } = scan([XML]);
    expect(counts).toEqual({ weight: 2, waist: 1 });
    expect(data.entries.map((e) => [e.ref, e.date, e.time, Math.round(e.value * 100) / 100])).toEqual([
      ['weight', '2026-03-01', '07:00:00', 80.4],
      ['weight', '2026-03-02', '23:30:00', 79.83],
      ['waist', '2026-03-03', '08:00:00', 91.44],
    ]);
    expect(data.problems).toEqual([{ where: 'Apple Health', reason: '1 Werte mit unbekannter Einheit „yd (Bauchumfang)“ übersprungen' }]);
  });

  it('ergibt bei beliebiger Stückelung dasselbe', () => {
    const whole = scan([XML]).data.entries;
    for (const size of [1, 7, 13, 64, 200]) {
      const chunks: string[] = [];
      for (let i = 0; i < XML.length; i += size) chunks.push(XML.slice(i, i + size));
      expect(scan(chunks).data.entries, `Stückgröße ${size}`).toEqual(whole);
    }
  });

  it('behält den Kalendertag der Messung (keine UTC-Umrechnung)', () => {
    const { data } = scan([
      '<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-12-31 23:59:00 +0100" value="80"/>',
    ]);
    expect(data.entries[0]?.date).toBe('2026-12-31');
  });
});
