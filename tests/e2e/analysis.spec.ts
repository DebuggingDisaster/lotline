import { expect, test } from '@playwright/test';
import { seed } from './helpers';

test('ohne Werte erscheint ein Hinweis statt eines Diagramms', async ({ page }) => {
  await page.goto('./#/auswertung');
  await expect(page.getByText('Noch keine Werte für Gewicht.')).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
});

test('ein Wert: Punkt, Hinweis und fehlender Trend', async ({ page }) => {
  await seed(page, { days: 1 });
  await page.goto('./#/auswertung');
  await expect(page.locator('.chart canvas')).toBeVisible();
  await expect(page.getByText('Ein Wert. Für Durchschnitt und Trend')).toBeVisible();
  await expect(page.getByText('Noch zu wenige Messungen')).toBeVisible();
});

test('Diagramm mit Trend, Tooltip, Tastatur, Zoom und Zeitraum', async ({ page }) => {
  await seed(page, { days: 120, tagged: [10, 14] });
  await page.goto('./#/auswertung');
  await expect(page.getByLabel('30 Tage')).toBeChecked();
  const chart = page.locator('.chart');
  await expect(chart.locator('canvas')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Trend' }).or(page.locator('#st-trend').locator('..'))).toContainText('pro Woche');
  await expect(page.locator('.legend')).toContainText('Urlaub');

  // Überfahren zeigt Details
  const box = (await chart.locator('.u-over').boundingBox())!;
  await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2);
  await expect(page.locator('.chart-tip')).toBeVisible();
  await expect(page.locator('.chart-tip')).toContainText('Messwert:');
  await expect(page.locator('.chart-tip')).toContainText('Ø 7 Tage:');

  // Tastatur: Pfeiltaste wählt einen Punkt und sagt ihn an
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(chart.locator('[aria-live]')).toContainText('Messwert');

  // Zoom und Zurücksetzen
  await page.getByRole('button', { name: 'Vergrößern' }).click();
  await expect(page.getByRole('button', { name: 'Zurücksetzen' })).toBeVisible();
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect(page.getByRole('button', { name: 'Zurücksetzen' })).toBeHidden();

  // Verschieben per Ziehen
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Zurücksetzen' })).toBeVisible();

  await page.getByLabel('1 Jahr').check();
  await expect(page.getByRole('button', { name: 'Zurücksetzen' })).toBeHidden();
});

test('Vergleichsansicht: zwei Diagramme mit gemeinsamem Cursor', async ({ page }) => {
  await seed(page, { days: 90, waistEvery: 7 });
  await page.goto('./#/auswertung');
  await page.getByRole('radio', { name: 'Vergleich' }).check();
  await expect(page.locator('.chart')).toHaveCount(2);
  await expect(page.locator('.chart-title').first()).toContainText('Gewicht');
  await expect(page.locator('.chart-title').last()).toContainText('Bauchumfang');
  const box = (await page.locator('.chart .u-over').first().boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + 20);
  // Der Cursor des zweiten Diagramms folgt.
  await expect(page.locator('.chart').last().locator('.u-cursor-x')).toBeVisible();
});

test('Ziel und Körpergröße erscheinen in der Auswertung', async ({ page }) => {
  await seed(page, { days: 60, waistEvery: 7 });
  await page.goto('./#/einstellungen');
  await page.locator('#ziele').getByLabel('Gewicht (kg)').fill('75');
  await page.getByRole('button', { name: /Speichern.*Ziel Gewicht/ }).click();
  await expect(page.locator('#ziele')).toContainText('Start:');
  await page.getByLabel('Körpergröße (cm)').fill('180');
  await page.getByRole('button', { name: /Speichern.*Körpergröße/ }).click();
  await expect(page.locator('.toast')).toContainText('Körpergröße gespeichert');

  await page.goto('./#/auswertung');
  await expect(page.locator('.legend')).toContainText('Ziel');
  await expect(page.locator('#st-goal').locator('..')).toContainText('75,0 kg');
  await expect(page.locator('#st-goal').locator('..')).toContainText('% des Weges');

  await page.getByLabel('Messgröße').selectOption('Bauchumfang');
  await expect(page.locator('#st-ratio').locator('..')).toContainText('0,51');
  await expect(page.locator('#st-ratio').locator('..')).toContainText('keine Diagnose');
});

test('flüssig mit 10 Jahren täglicher Werte', async ({ page }) => {
  await seed(page, { days: 3650, waistEvery: 7 });
  const start = Date.now();
  await page.goto('./#/auswertung');
  await page.getByLabel('gesamter Zeitraum').check();
  await expect(page.locator('.chart canvas')).toBeVisible();
  await expect(page.locator('#st-trend').locator('..')).toContainText('pro Woche');
  expect(Date.now() - start).toBeLessThan(5000);
  const box = (await page.locator('.chart .u-over').boundingBox())!;
  const t = Date.now();
  for (let i = 0; i < 20; i++) await page.mouse.move(box.x + (box.width * i) / 20, box.y + box.height / 2);
  expect(Date.now() - t).toBeLessThan(3000);
});

test('Vorjahr einblenden: Legende und Tooltip', async ({ page }) => {
  await seed(page, { days: 420 });
  await page.goto('./#/auswertung');
  await page.getByLabel('30 Tage').check();
  await expect(page.locator('.legend')).not.toContainText('Vorjahr');
  await page.getByLabel('Vorjahr').check();
  await expect(page.locator('.legend')).toContainText('Vorjahr (Ø 7 Tage)');
  const box = (await page.locator('.chart .u-over').boundingBox())!;
  await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2);
  await expect(page.locator('.chart-tip')).toContainText('Vorjahr Ø 7 Tage:');

  // Nur in der Einzelansicht
  await page.getByRole('radio', { name: 'Vergleich' }).check();
  await expect(page.getByLabel('Vorjahr')).toHaveCount(0);
});

test('Diagramm als Bild teilen (Desktop: Download als PNG)', async ({ page }, info) => {
  await seed(page, { days: 60, waistEvery: 7 });
  await page.goto('./#/auswertung');
  await page.getByRole('radio', { name: 'Vergleich' }).check();
  await expect(page.locator('.chart canvas')).toHaveCount(2);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Als Bild teilen' }).click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/^lotlinie-diagramm-gewicht-bauchumfang-\d{4}-\d{2}-\d{2}\.png$/);
  const path = `${info.outputDir}/bild.png`;
  await d.saveAs(path);
  const { readFile } = await import('node:fs/promises');
  const png = await readFile(path);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  const height = png.readUInt32BE(20);
  const width = png.readUInt32BE(16);
  expect(width).toBeGreaterThan(200);
  expect(height).toBeGreaterThan(400);
});
