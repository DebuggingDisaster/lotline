import { expect, test } from '@playwright/test';

test('Manifest und Symbole passen zum Pfad', async ({ page, baseURL }) => {
  await page.goto('./');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  expect(href).toBe('/lotline/manifest.webmanifest');
  const manifest = await (await page.request.get(new URL(href!, baseURL).toString())).json();
  expect(manifest).toMatchObject({ name: 'Lotlinie', start_url: '/lotline/', scope: '/lotline/', display: 'standalone', lang: 'de' });
  for (const icon of manifest.icons) {
    const res = await page.request.get(new URL(icon.src, new URL(href!, baseURL)).toString());
    expect(res.ok(), icon.src).toBe(true);
  }
});

test('startet und speichert offline', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Seite einmal neu laden, damit der Service Worker sie kontrolliert.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel('Gewicht (kg)')).toBeEditable();
  await page.getByLabel('Gewicht (kg)').fill('80,2');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();
  await page.goto('./#/auswertung');
  await expect(page.locator('.chart canvas')).toBeVisible();
  await context.setOffline(false);
});

test('Alle Daten löschen: Backup-Angebot und doppelte Bestätigung', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Gewicht (kg)').fill('80');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();
  // Backup-Hinweis auf der Startseite
  await expect(page.getByRole('complementary', { name: 'Hinweis zur Sicherung' })).toContainText('noch keine Sicherung');

  await page.goto('./#/einstellungen');
  await expect(page.locator('#speicher')).toContainText('Dauerhafter Speicher');
  await page.getByRole('button', { name: 'Alle Daten löschen …' }).click();
  await expect(page.getByRole('dialog')).toContainText('Vorher ein Backup exportieren?');
  await page.getByRole('button', { name: 'Ohne Backup weiter' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Weiter' }).click();
  const last = page.getByRole('dialog', { name: 'Wirklich alles löschen?' });
  await expect(last.getByRole('button', { name: 'Alles löschen' })).toBeDisabled();
  await last.getByLabel(/eintippen/).fill('LÖSCHEN');
  await last.getByRole('button', { name: 'Alles löschen' }).click();
  await expect(page.locator('.toast')).toContainText('Alle Daten wurden gelöscht');
  await page.goto('./#/verlauf');
  await expect(page.getByText('Noch keine Einträge.')).toBeVisible();
});

test('Abbrechen beim Löschen ändert nichts', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Gewicht (kg)').fill('80');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();
  await page.goto('./#/einstellungen');
  await page.getByRole('button', { name: 'Alle Daten löschen …' }).click();
  await page.getByRole('button', { name: 'Ohne Backup weiter' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
  await page.goto('./#/verlauf');
  await expect(page.locator('.history > li')).toHaveCount(1);
});
