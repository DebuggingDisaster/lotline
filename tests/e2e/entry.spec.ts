import { expect, test, type Page } from '@playwright/test';

async function enter(page: Page, values: { Gewicht?: string; Bauchumfang?: string }) {
  if (values.Gewicht !== undefined) await page.getByLabel('Gewicht (kg)').fill(values.Gewicht);
  if (values.Bauchumfang !== undefined) await page.getByLabel('Bauchumfang (cm)').fill(values.Bauchumfang);
  await page.getByRole('button', { name: 'Speichern' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByLabel('Gewicht (kg)')).toBeVisible();
});

test('Wert eintippen und speichern, danach zum Bearbeiten laden', async ({ page }) => {
  await enter(page, { Gewicht: '80,4' });
  await expect(page.getByRole('status')).toContainText('Gespeichert für heute');
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Gewicht (kg)')).toHaveValue('80,4');

  // Punkt als Dezimaltrennzeichen
  await enter(page, { Gewicht: '80.6' });
  await expect(page.getByLabel('Gewicht (kg)')).toHaveValue('80,6');
});

test('verlangt mindestens ein Feld und lehnt Werte außerhalb des Bereichs ab', async ({ page }) => {
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('alert')).toHaveText(/mindestens ein Feld/);

  await enter(page, { Gewicht: '500' });
  await expect(page.getByText('Erlaubt sind 20 bis 400 kg.')).toBeVisible();
  await expect(page.getByLabel('Gewicht (kg)')).toHaveAttribute('aria-invalid', 'true');

  await enter(page, { Gewicht: 'abc' });
  await expect(page.getByText('Bitte eine Zahl eingeben')).toBeVisible();
});

test('fragt bei mehr als 10 % Abweichung nach, erlaubt aber das Speichern', async ({ page }) => {
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await enter(page, { Gewicht: '80' });
  await page.getByRole('button', { name: 'Nächster Tag' }).click();
  await expect(page.getByLabel('Gewicht (kg)')).toHaveValue('');

  await enter(page, { Gewicht: '90' });
  const dialog = page.getByRole('dialog', { name: 'Wert prüfen' });
  await expect(dialog).toContainText('13 % Unterschied');
  await dialog.getByRole('button', { name: 'Korrigieren' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeHidden();

  await page.getByRole('button', { name: 'Speichern' }).click();
  await dialog.getByRole('button', { name: 'Trotzdem speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();
});

test('Tags und Notiz speichern, Verlauf filtern, löschen und rückgängig machen', async ({ page }) => {
  await page.getByLabel('Gewicht (kg)').fill('80');
  await page.getByText('Tags und Notiz').click();
  await page.getByRole('button', { name: 'Urlaub' }).click();
  await page.getByLabel('Notiz').fill('<b>kein HTML</b>');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();

  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await enter(page, { Bauchumfang: '92' });

  await page.getByRole('navigation').getByRole('link', { name: 'Verlauf' }).click();
  const items = page.locator('.history > li');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('80,0 kg');
  await expect(items.first()).toContainText('<b>kein HTML</b>');
  await expect(items.first().locator('b')).toHaveCount(0);

  await page.getByLabel('Filter').selectOption({ label: 'Tag: Urlaub' });
  await expect(items).toHaveCount(1);
  await page.getByLabel('Filter').selectOption({ label: 'Alle Tage' });

  await items.first().getByRole('button', { name: /Löschen/ }).click();
  await expect(items).toHaveCount(1);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('Urlaub');
});

test('Bearbeiten aus dem Verlauf öffnet den Tag in der Eingabe', async ({ page }) => {
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await enter(page, { Gewicht: '81,2' });
  await page.getByRole('navigation').getByRole('link', { name: 'Verlauf' }).click();
  await page.getByRole('link', { name: /Bearbeiten/ }).click();
  await expect(page.getByLabel('Gewicht (kg)')).toHaveValue('81,2');
});

test('Messanleitung neben dem Bauchumfang', async ({ page }) => {
  await page.getByRole('button', { name: 'Wie messen?' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bauchumfang messen' });
  await expect(dialog).toContainText('Beckenkamm');
  await expect(dialog).toContainText('gleichen Tageszeit');
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await expect(dialog).toBeHidden();
});

test('Tags verwalten: anlegen, umbenennen, löschen nach Rückfrage', async ({ page }) => {
  await page.getByText('Tags und Notiz').click();
  await page.getByRole('button', { name: 'krank' }).click();
  await enter(page, { Gewicht: '80' });

  await page.getByRole('navigation').getByRole('link', { name: 'Einstellungen' }).click();
  await page.getByPlaceholder('Neuer Tag').fill('Fasten');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page.locator('.list').getByText('Fasten', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Umbenennen.*Fasten/ }).click();
  await page.getByLabel('Neuer Name').fill('Intervallfasten');
  await page.locator('.list').getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('.list').getByText('Intervallfasten', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Löschen.*krank/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('von 1 Tag entfernt');
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.locator('.list').getByText('krank', { exact: true })).toHaveCount(0);

  await page.getByRole('navigation').getByRole('link', { name: 'Verlauf' }).click();
  await expect(page.locator('.history > li')).toContainText('80,0 kg');
});

test('Farbschema dunkel lässt sich wählen', async ({ page }) => {
  await page.getByRole('navigation').getByRole('link', { name: 'Einstellungen' }).click();
  await page.getByLabel('Dunkel').check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('letzten Wert übernehmen und anpassen', async ({ page }) => {
  await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await enter(page, { Gewicht: '80,4' });
  await page.getByRole('button', { name: 'Nächster Tag' }).click();
  await expect(page.getByLabel('Gewicht (kg)')).toHaveValue('');
  const suggest = page.getByRole('button', { name: /Letzten Wert übernehmen: 80,4 kg \(gestern\)/ });
  await expect(suggest).toBeVisible();
  await expect(page.getByRole('button', { name: /Letzten Wert übernehmen.*cm/ })).toHaveCount(0);
  await suggest.click();
  await expect(page.getByLabel('Gewicht (kg)')).toHaveValue('80,4');
  await expect(page.getByLabel('Gewicht (kg)')).toBeFocused();
  await expect(suggest).toBeHidden();
  await page.keyboard.type('80,1');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();
  await expect(page.getByLabel('Gewicht (kg)')).toHaveValue('80,1');
});
