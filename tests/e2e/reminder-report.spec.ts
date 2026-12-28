import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { seed } from './helpers';

test('Kalenderdatei mit wöchentlicher Erinnerung', async ({ page }, info) => {
  await page.goto('./#/einstellungen');
  const section = page.locator('#erinnerung');
  await section.getByRole('radio', { name: 'Wöchentlich' }).check();
  await section.getByLabel('Wochentag').selectOption('Samstag');
  await section.getByLabel('Uhrzeit').fill('08:15');
  const download = page.waitForEvent('download');
  await section.getByRole('button', { name: /Kalenderdatei/ }).click();
  const d = await download;
  expect(d.suggestedFilename()).toBe('lotlinie-erinnerung.ics');
  const path = `${info.outputDir}/x.ics`;
  await d.saveAs(path);
  const ics = await readFile(path, 'utf8');
  expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=SA');
  expect(ics).toMatch(/DTSTART:\d{8}T081500\r\n/);
  expect(ics).toContain('BEGIN:VALARM');
});

test('Bericht: Auswahl, helles Druckbild, Notizen standardmäßig aus', async ({ page }, info) => {
  await seed(page, { days: 120, waistEvery: 7, tagged: [5, 8] });
  await page.goto('./#/einstellungen');
  await page.getByRole('link', { name: 'Bericht erstellen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bericht' })).toBeVisible();
  await expect(page.getByLabel('Notizen')).not.toBeChecked();
  await expect(page.getByLabel('Tags')).not.toBeChecked();
  const report = page.getByRole('article', { name: 'Bericht' });
  await expect(report.locator('canvas')).toHaveCount(2);
  await expect(report).toContainText('Trend:');
  await expect(report).not.toContainText('Testnotiz');

  await page.getByLabel('Wertetabelle').check();
  await page.getByLabel('Notizen').check();
  await expect(report).toContainText('Testnotiz');
  await page.getByRole('checkbox', { name: 'Bauchumfang' }).uncheck();
  await expect(report.locator('canvas')).toHaveCount(1);

  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(page.getByRole('navigation')).toBeHidden();
  await expect(page.getByRole('button', { name: /Drucken/ })).toBeHidden();
  const bg = await report.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe('rgb(255, 255, 255)');
  if (info.project.name === 'chromium') await page.pdf({ path: `${info.outputDir}/bericht.pdf`, format: 'A4' });
});

test('eigener Zeitraum in Bericht und Auswertung', async ({ page }) => {
  await seed(page, { days: 200 });
  await page.goto('./#/bericht');
  await page.getByLabel('eigener Zeitraum').check();
  const now = new Date();
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const de = (d: Date) => d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 120);
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 100);
  await page.getByLabel('Von', { exact: true }).fill(iso(from));
  await page.getByLabel('Bis', { exact: true }).fill(iso(to));
  const report = page.getByRole('article', { name: 'Bericht' });
  await expect(report.locator('.report-head')).toContainText(`${de(from)} bis ${de(to)}`);
  await expect(report).toContainText('21 Messungen');

  await page.goto('./#/auswertung');
  await page.getByLabel('eigener Zeitraum').check();
  await expect(page.getByLabel('Von', { exact: true })).toBeVisible();
  await expect(page.locator('.chart canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zurücksetzen' })).toBeHidden();
});
