import { expect, test, type Page } from '@playwright/test';

/** Ordnerdialog durch einen Ordner im privaten Dateisystem des Browsers (OPFS) ersetzen. */
async function mockPicker(page: Page, folder = 'Exporte') {
  await page.addInitScript((name) => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
  }, folder);
}

async function files(page: Page, folder = 'Exporte'): Promise<string[]> {
  return page.evaluate(async (name) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
    const out: string[] = [];
    for await (const [n, h] of dir.entries()) if (h.kind === 'file' && !n.endsWith('.crswap')) out.push(n);
    return out.sort();
  }, folder);
}

test('Exporte landen im gewählten Ordner und überschreiben nichts', async ({ page }) => {
  await mockPicker(page);
  await page.goto('./');
  await page.getByLabel('Gewicht (kg)').fill('80');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();

  await page.goto('./#/einstellungen');
  await page.locator('#speicherort').getByRole('button', { name: 'Ordner wählen …' }).click();
  await expect(page.locator('#speicherort')).toContainText('Exporte');
  // Mit Daten und ohne bisheriges Backup schreibt die App sofort ein automatisches Backup.
  await expect(page.locator('.toast')).toContainText('Automatisches Backup gespeichert in „Exporte“');

  const date = new Date();
  const d = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

  // Zweimal JSON: zweite Datei bekommt "(2)"
  for (const suffix of ['', ' (2)']) {
    await page.getByRole('button', { name: 'Backup exportieren (JSON)' }).click();
    await expect(page.locator('.toast')).toContainText(`Backup gespeichert in „Exporte“ als lotlinie-${d}${suffix}.json`);
  }
  await page.getByRole('button', { name: 'Tabelle exportieren (CSV)' }).click();
  await expect(page.locator('.toast')).toContainText(`als lotlinie-${d}.csv`);

  await expect.poll(() => files(page)).toEqual(expect.arrayContaining([`lotlinie-${d} (2).json`, `lotlinie-${d}.csv`, `lotlinie-${d}.json`]));
});

test('Exporte in den Ordner abschaltbar: dann wieder Download', async ({ page }) => {
  await mockPicker(page);
  await page.goto('./#/einstellungen');
  const section = page.locator('#speicherort');
  await section.getByRole('button', { name: 'Ordner wählen …' }).click();
  await expect(section).toContainText('Exporte');
  await section.getByLabel('Auch manuelle Exporte in diesen Ordner speichern').uncheck();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tabelle exportieren (CSV)' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  await expect(page.locator('.toast')).toContainText('Tabelle erstellt');
});

test('ohne Ordner-Unterstützung: Anzeige, wohin gespeichert wird', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });
  await page.goto('./#/einstellungen');
  const section = page.locator('#speicherort');
  await expect(section).toContainText('Download-Ordner des Browsers');
  await expect(section.getByRole('button', { name: 'Ordner wählen …' })).toHaveCount(0);
});
