import { expect, test } from '@playwright/test';

test('eigene Messgröße anlegen, nutzen, sortieren, ausblenden und löschen', async ({ page }) => {
  await page.goto('./#/einstellungen');
  const section = page.locator('#messgroessen');
  await section.getByRole('button', { name: /^Hüfte/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Messgröße' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Hüfte');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(section.locator('.list')).toContainText('Hüfte');

  // Erscheint in der Eingabe
  await page.goto('./#/eingabe');
  await page.getByLabel('Hüfte (cm)').fill('101,5');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();

  // Einheit ist jetzt gesperrt
  await page.goto('./#/einstellungen');
  await section.getByRole('button', { name: /Bearbeiten.*Hüfte/ }).click();
  const edit = page.getByRole('dialog', { name: 'Hüfte bearbeiten' });
  await expect(edit.getByLabel('Einheit')).toBeDisabled();
  await expect(edit).toContainText('schon 1 Wert existiert');
  await edit.getByRole('button', { name: 'Abbrechen' }).click();

  // Reihenfolge
  await section.getByRole('button', { name: 'Nach oben: Hüfte' }).click();
  await expect(section.locator('.list li').nth(1)).toContainText('Hüfte');
  await page.goto('./#/eingabe');
  await expect(page.locator('.metric-field label').nth(1)).toHaveText('Hüfte (cm)');

  // Ausblenden: Feld verschwindet, Wert bleibt
  await page.goto('./#/einstellungen');
  await section.getByRole('button', { name: /Ausblenden.*Hüfte/ }).click();
  await expect(section).toContainText('ausgeblendet');
  await page.goto('./#/eingabe');
  await expect(page.getByLabel('Hüfte (cm)')).toHaveCount(0);
  await page.goto('./#/verlauf');
  await expect(page.locator('.history')).toContainText('101,5');

  // Löschen erst nach Warnung mit Anzahl und Eintippen des Namens
  await page.goto('./#/einstellungen');
  await section.getByRole('button', { name: /Löschen.*Hüfte/ }).click();
  const confirm = page.getByRole('dialog', { name: /Hüfte endgültig löschen/ });
  await expect(confirm).toContainText('1 Wert unwiderruflich');
  await expect(confirm.getByRole('button', { name: 'Endgültig löschen' })).toBeDisabled();
  await confirm.getByLabel(/eintippen/).fill('Hüfte');
  await confirm.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(section.locator('.list')).not.toContainText('Hüfte');
});

test('Blutdruck-Vorlage legt zwei Messgrößen an; Validierung im Editor', async ({ page }) => {
  await page.goto('./#/einstellungen');
  const section = page.locator('#messgroessen');
  await section.getByRole('button', { name: /^Blutdruck/ }).click();
  await expect(section.locator('.list')).toContainText('Blutdruck systolisch');
  await expect(section.locator('.list')).toContainText('Blutdruck diastolisch');

  await section.getByRole('button', { name: 'Neue Messgröße …' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Messgröße' });
  await dialog.getByLabel('Name').fill('Puls');
  await dialog.getByLabel('Einheit').fill('bpm');
  await dialog.getByLabel('Kleinster Wert').fill('200');
  await dialog.getByLabel('Größter Wert').fill('30');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByRole('alert')).toContainText('kleinste erlaubte Wert');
  await dialog.getByLabel('Kleinster Wert').fill('30');
  await dialog.getByLabel('Größter Wert').fill('220');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(section.locator('.list')).toContainText('Puls');
});
