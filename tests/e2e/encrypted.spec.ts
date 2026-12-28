import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { seed } from './helpers';

test('verschlüsseltes Backup: Export, falsches Passwort, Import', async ({ page, browser }, info) => {
  await seed(page, { days: 20, tagged: [2, 3] });
  await page.goto('./#/verlauf');
  await expect(page.locator('.history > li').first()).toBeVisible();
  const before = await page.locator('.history').innerText();

  await page.goto('./#/einstellungen');
  await page.getByRole('button', { name: 'Verschlüsseltes Backup …' }).click();
  const dialog = page.getByRole('dialog', { name: 'Verschlüsseltes Backup' });
  await expect(dialog).toContainText('Ohne Passwort ist das Backup verloren');
  await dialog.getByLabel('Passwort', { exact: true }).fill('ein langer Satz');
  await dialog.getByLabel('Passwort wiederholen').fill('ein langer Satz!');
  await dialog.getByRole('button', { name: 'Verschlüsseln und speichern' }).click();
  await expect(dialog.getByRole('alert')).toContainText('stimmen nicht überein');
  await dialog.getByLabel('Passwort wiederholen').fill('ein langer Satz');
  await dialog.getByRole('button', { name: 'Verschlüsseln und speichern' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Hinweis bestätigen');
  await dialog.getByLabel(/verstanden/).check();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Verschlüsseln und speichern' }).click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/^lotlinie-\d{4}-\d{2}-\d{2}\.verschluesselt\.json$/);
  const path = `${info.outputDir}/${d.suggestedFilename()}`;
  await d.saveAs(path);
  const content = await readFile(path, 'utf8');
  expect(content).not.toContain('Testnotiz');
  expect(JSON.parse(content).kdf.iterations).toBeGreaterThanOrEqual(600000);

  // Leeres Gerät
  const other = await browser.newPage();
  await other.goto(page.url());
  await other.locator('#sicherung input[type=file]').setInputFiles(path);
  await other.getByLabel('Passwort').fill('falsch falsch');
  await other.getByRole('button', { name: 'Entschlüsseln' }).click();
  await expect(other.getByRole('alert')).toContainText('Passwort ist falsch');
  await expect(other.getByRole('alert')).toContainText('nichts verändert');
  await other.getByLabel('Passwort').fill('ein langer Satz');
  await other.getByRole('button', { name: 'Entschlüsseln' }).click();
  await expect(other.getByRole('heading', { name: 'Vorschau: Verschlüsseltes Backup' })).toBeVisible();
  await other.getByRole('button', { name: 'Importieren' }).click();
  await expect(other.locator('.toast')).toContainText('Import abgeschlossen');
  await other.goto('./#/verlauf');
  await expect(other.locator('.history > li').first()).toBeVisible();
  expect(await other.locator('.history').innerText()).toBe(before);
});
