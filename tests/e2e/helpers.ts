import type { Page } from '@playwright/test';

/**
 * Legt erfundene Testwerte direkt in IndexedDB an (schneller als über die Oberfläche).
 * days: Anzahl Tage bis heute; weight/waist: Funktion des Tagesabstands (0 = heute).
 */
export async function seed(
  page: Page,
  opts: { days: number; weight?: boolean; waistEvery?: number; tagged?: [number, number] },
): Promise<void> {
  await page.goto('./');
  await page.getByLabel('Gewicht (kg)').waitFor();
  await page.evaluate(async ({ days, weight, waistEvery, tagged }) => {
    const req = indexedDB.open('lotlinie-daten');
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const tx = db.transaction(['entries', 'days'], 'readwrite');
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (weight !== false) {
        tx.objectStore('entries').add({ metricId: 'weight', date: iso, value: Math.round((80 + i * 0.03 + Math.sin(i) * 0.4) * 10) / 10, updatedAt: 1 });
      }
      if (waistEvery && i % waistEvery === 0) {
        tx.objectStore('entries').add({ metricId: 'waist', date: iso, value: Math.round((92 + i * 0.02) * 10) / 10, updatedAt: 1 });
      }
      if (tagged && i >= tagged[0] && i <= tagged[1]) {
        tx.objectStore('days').put({ date: iso, note: i === tagged[0] ? 'Testnotiz' : '', tagIds: ['urlaub'], updatedAt: 1 });
      }
    }
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  }, { days: opts.days, weight: opts.weight ?? true, waistEvery: opts.waistEvery ?? 0, tagged: opts.tagged ?? null });
}
