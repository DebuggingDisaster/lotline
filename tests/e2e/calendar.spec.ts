import { expect, test } from '@playwright/test';
import { seed } from './helpers';

test('Messkalender: gemessene Tage, Blättern, Tag öffnen', async ({ page }) => {
  await seed(page, { days: 45, tagged: [1, 2] });
  await page.goto('./#/verlauf');
  await page.getByRole('radio', { name: 'Kalender' }).check();
  const cal = page.getByRole('region', { name: 'Messkalender' });

  const now = new Date();
  const monthName = now.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  await expect(cal.getByRole('heading', { level: 2 })).toHaveText(monthName);
  await expect(cal).toContainText(`Gemessen an ${now.getDate()} von ${now.getDate()} Tagen bisher.`);
  await expect(cal.getByRole('button', { name: 'Nächster Monat' })).toBeDisabled();

  // Heute: Link mit Messwert im Namen
  const todayLink = cal.locator('a.cal-day.today');
  await expect(todayLink).toHaveAttribute('aria-label', /Gewicht \d+,\d kg/);

  // Vormonat
  await cal.getByRole('button', { name: 'Vorheriger Monat' }).click();
  await expect(cal.getByRole('heading', { level: 2 })).not.toHaveText(monthName);
  await cal.getByRole('button', { name: 'Heute' }).click();
  await expect(cal.getByRole('heading', { level: 2 })).toHaveText(monthName);

  // Tag öffnen
  await todayLink.click();
  await expect(page).toHaveURL(/#\/eingabe\?datum=\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();

  // Ansicht bleibt beim Zurückkehren erhalten
  await page.getByRole('navigation').getByRole('link', { name: 'Verlauf' }).click();
  await expect(page.getByRole('radio', { name: 'Kalender' })).toBeChecked();
});
