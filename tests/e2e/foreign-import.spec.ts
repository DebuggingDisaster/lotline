import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

async function choose(page: import('@playwright/test').Page, path: string) {
  await page.goto('./#/einstellungen');
  await page.locator('#sicherung input[type=file]').setInputFiles(path);
}

test('fremde CSV: mehrdeutiges Datum erfragen, Pfund umrechnen, Durchschnitt wählen', async ({ page }, info) => {
  await mkdir(info.outputDir, { recursive: true });
  const path = `${info.outputDir}/waage.csv`;
  await writeFile(path, 'Date,Weight (lb),Comment\n03/04/2026 07:00,176.4,=HACK()\n03/04/2026 19:00,178.6,\n05/04/2026,175.0,\n');
  await choose(page, path);

  await expect(page.getByRole('heading', { name: 'Tabelle zuordnen' })).toBeVisible();
  await expect(page.getByText('Die Datumsangaben sind mehrdeutig')).toBeVisible();
  await expect(page.getByLabel('Trennzeichen')).toHaveValue(',');
  await expect(page.getByLabel('Dezimalzeichen')).toHaveValue('.');
  await expect(page.getByRole('checkbox', { name: 'Werte in Pfund' })).toBeChecked();
  const next = page.getByRole('button', { name: 'Weiter zur Vorschau' });
  await expect(next).toBeDisabled();

  await page.getByLabel('Datumsformat').selectOption('DMY');
  await next.click();
  await expect(page.getByRole('heading', { name: 'Vorschau: Tabelle' })).toBeVisible();
  await expect(page.getByText('1 weitere Werte am selben Tag')).toBeVisible();
  await expect(page.locator('.summary-grid .new .n')).toHaveText('3');
  await expect(page.getByText('Gewicht, 03.04.2026: 80,0 kg')).toBeAttached();

  await page.getByLabel('Durchschnitt nehmen').check();
  await expect(page.getByText('Gewicht, 03.04.2026: 80,5 kg')).toBeAttached();
  await page.getByRole('button', { name: 'Importieren' }).click();
  await expect(page.locator('.toast')).toContainText('Import abgeschlossen');

  await page.goto('./#/verlauf');
  await expect(page.locator('.history')).toContainText('80,5');
  await expect(page.locator('.history')).toContainText('=HACK()');
  await expect(page.locator('.history')).toContainText('79,4');
});

test('Apple Health: export.xml im Web Worker lesen', async ({ page }, info) => {
  await mkdir(info.outputDir, { recursive: true });
  const path = `${info.outputDir}/export.xml`;
  const records = Array.from({ length: 2000 }, (_, i) => {
    const d = new Date(Date.UTC(2025, 0, 1 + Math.floor(i / 4)));
    const iso = d.toISOString().slice(0, 10);
    return i % 4 === 0
      ? `<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Waage" unit="kg" startDate="${iso} 07:00:00 +0100" endDate="${iso} 07:00:00 +0100" value="${(80 + (i % 7) / 10).toFixed(1)}"/>`
      : `<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Uhr" unit="count" startDate="${iso} 08:00:00 +0100" endDate="${iso} 09:00:00 +0100" value="${i}"/>`;
  });
  records.push('<Record type="HKQuantityTypeIdentifierWaistCircumference" sourceName="Ich" unit="in" startDate="2025-06-01 08:00:00 +0200" endDate="2025-06-01 08:00:00 +0200" value="36"/>');
  await writeFile(path, `<?xml version="1.0" encoding="UTF-8"?>\n<HealthData locale="de_DE">\n${records.join('\n')}\n</HealthData>\n`);
  await choose(page, path);
  await expect(page.getByRole('heading', { name: /Vorschau: Apple Health \(500 Gewichts- und 1 Bauchumfang-Werte\)/ })).toBeVisible();
  await expect(page.locator('.summary-grid .new .n')).toHaveText('501');
  await page.getByRole('button', { name: 'Importieren' }).click();
  await expect(page.locator('.toast')).toContainText('501 Angaben');
  await page.goto('./#/eingabe?datum=2025-06-01');
  await expect(page.getByLabel('Bauchumfang (cm)')).toHaveValue('91,4');
});
