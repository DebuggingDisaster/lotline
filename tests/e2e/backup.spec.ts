import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

async function addDay(page: Page, back: number, values: { Gewicht?: string; Bauchumfang?: string }, note = '') {
  await page.goto('./#/eingabe');
  await expect(page.getByLabel('Gewicht (kg)')).toBeEditable();
  for (let i = 0; i < back; i++) {
    await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  }
  await expect(page.getByLabel('Gewicht (kg)')).toBeEditable();
  if (values.Gewicht) await page.getByLabel('Gewicht (kg)').fill(values.Gewicht);
  if (values.Bauchumfang) await page.getByLabel('Bauchumfang (cm)').fill(values.Bauchumfang);
  if (note) {
    await page.getByText('Tags und Notiz').click();
    await page.getByRole('button', { name: 'Urlaub' }).click();
    await page.getByLabel('Notiz').fill(note);
  }
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();
}

async function exportFile(page: Page, button: string, dir: string) {
  await page.goto('./#/einstellungen');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const d = await download;
  const path = `${dir}/${d.suggestedFilename()}`;
  await d.saveAs(path);
  return { name: d.suggestedFilename(), path };
}

async function importFile(page: Page, path: string) {
  await page.goto('./#/einstellungen');
  await page.locator('#sicherung input[type=file]').setInputFiles(path);
  await expect(page.getByRole('heading', { name: /Vorschau/ })).toBeVisible();
}

async function historyText(page: Page) {
  await page.goto('./#/verlauf');
  await expect(page.locator('.history > li').first()).toBeVisible();
  return page.locator('.history').innerText();
}

test('JSON-Backup in ein leeres Gerät importieren ergibt denselben Verlauf', async ({ page, browser }, info) => {
  await page.goto('./');
  await addDay(page, 0, { Gewicht: '80,4' }, 'Notiz =1+1');
  await addDay(page, 3, { Gewicht: '81', Bauchumfang: '92,5' });
  const before = await historyText(page);

  const file = await exportFile(page, 'Backup exportieren (JSON)', info.outputDir);
  expect(file.name).toMatch(/^lotlinie-\d{4}-\d{2}-\d{2}\.json$/);
  const json = JSON.parse(await readFile(file.path, 'utf8'));
  expect(json).toMatchObject({ app: 'lotlinie', schemaVersion: 1 });
  await expect(page.getByText('Letztes Backup:')).not.toContainText('noch nie');

  const other = await browser.newPage();
  await other.goto(page.url());
  await importFile(other, file.path);
  await expect(other.locator('.summary-grid .new .n')).toHaveText('4');
  await other.getByRole('button', { name: 'Importieren' }).click();
  await expect(other.locator('.toast')).toContainText('Import abgeschlossen');
  expect(await historyText(other)).toBe(before);
});

test('CSV-Export und Import mit Konflikt: behalten oder überschreiben', async ({ page }, info) => {
  await page.goto('./');
  await addDay(page, 1, { Gewicht: '80' }, 'Hallo; "Welt"');
  const file = await exportFile(page, 'Tabelle exportieren (CSV)', info.outputDir);
  expect(file.name).toMatch(/^lotlinie-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile(file.path, 'utf8');
  expect(csv.startsWith('﻿Datum;Gewicht (kg);Bauchumfang (cm);Tags;Notiz\r\n')).toBe(true);
  expect(csv).toContain(';80,0;;Urlaub;"Hallo; ""Welt"""');

  // Wert ändern, dann die alte Tabelle importieren: ein Konflikt.
  await addDay(page, 1, { Gewicht: '79' });
  await importFile(page, file.path);
  await expect(page.locator('.summary-grid .conflict .n')).toHaveText('1');
  await expect(page.locator('.summary-grid .identical .n')).toHaveText('1');
  await page.getByLabel('Mit Werten aus der Datei überschreiben').check();
  await page.getByRole('button', { name: 'Importieren' }).click();
  await expect(page.locator('.toast')).toContainText('Import abgeschlossen');
  expect(await historyText(page)).toMatch(/80,0\skg/);
});

test('fehlerhafte oder abgebrochene Importe ändern nichts', async ({ page }, info) => {
  await page.goto('./');
  await addDay(page, 0, { Gewicht: '80' });
  const before = await historyText(page);

  await mkdir(info.outputDir, { recursive: true });
  const broken = `${info.outputDir}/kaputt.json`;
  await writeFile(broken, '{"app":"lotlinie","schemaVersion":1,"data":');
  await page.goto('./#/einstellungen');
  await page.locator('#sicherung input[type=file]').setInputFiles(broken);
  await expect(page.getByRole('alert')).toContainText('beschädigt');

  const csv = `${info.outputDir}/neu.csv`;
  await writeFile(csv, '﻿Datum;Gewicht (kg);Tags;Notiz\r\n2020-01-01;70;;\r\n2020-01-02;999;;\r\n');
  await importFile(page, csv);
  await expect(page.locator('.summary-grid .invalid .n')).toHaveText('1');
  await page.getByRole('link', { name: 'Abbrechen' }).click();
  expect(await historyText(page)).toBe(before);
});
