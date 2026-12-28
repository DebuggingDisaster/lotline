import { expect, test } from '@playwright/test';

test('zeigt die vier Bereiche und wechselt zwischen ihnen', async ({ page }) => {
  await page.goto('./');
  const nav = page.getByRole('navigation', { name: 'Bereiche' });
  for (const name of ['Eingabe', 'Auswertung', 'Verlauf', 'Einstellungen']) {
    await expect(nav.getByRole('link', { name })).toBeVisible();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Eingabe' })).toBeVisible();

  await nav.getByRole('link', { name: 'Verlauf' }).click();
  await expect(page).toHaveURL(/#\/verlauf$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Verlauf' })).toBeFocused();
  await expect(nav.getByRole('link', { name: 'Verlauf' })).toHaveAttribute('aria-current', 'page');

  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Eingabe' })).toBeVisible();
});

test('öffnet einen Bereich direkt über die Adresse', async ({ page }) => {
  await page.goto('./#/einstellungen');
  await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
});

test('lädt nur von der eigenen Adresse und verletzt keine CSP', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  const problems: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol !== 'data:' && url.protocol !== 'blob:' && url.origin !== origin) foreign.push(r.url());
  });
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));

  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByText('Tags und Notiz').click();
  for (const name of ['Auswertung', 'Verlauf', 'Einstellungen']) {
    await page.getByRole('navigation').getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  }

  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("connect-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
  expect(foreign).toEqual([]);
  expect(problems).toEqual([]);
});
