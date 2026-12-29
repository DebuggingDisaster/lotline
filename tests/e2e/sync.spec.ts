import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

/** Ein "Gerät" = eigener Browser-Kontext mit eigener Datenbank. */
async function newDevice(browser: Browser, baseURL: string, name: string) {
  const ctx = await browser.newContext({ baseURL, locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true });
  // Ordnerdialog: je Zweck ein eigener Ordner im privaten Dateisystem (OPFS)
  await ctx.addInitScript(() => {
    window.showDirectoryPicker = async (opts) =>
      (await navigator.storage.getDirectory()).getDirectoryHandle(opts?.id === 'lotlinie-sync' ? 'Sync' : 'Backups', { create: true });
  });
  const page = await ctx.newPage();
  await page.goto('./#/einstellungen');
  const input = page.locator('#sync').getByLabel('Name dieses Geräts');
  await input.fill(name);
  await input.blur();
  await expect(page.locator('#sync code')).toContainText(`lotlinie-sync-${name.toLowerCase()}-`);
  return page;
}

async function addValue(page: Page, back: number, value: string, note = '') {
  await page.goto('./#/eingabe');
  for (let i = 0; i < back; i++) await page.getByRole('button', { name: 'Vorheriger Tag' }).click();
  await expect(page.getByLabel('Gewicht (kg)')).toBeEditable();
  await page.getByLabel('Gewicht (kg)').fill(value);
  if (note) {
    await page.getByText('Tags und Notiz').click();
    await page.getByLabel('Notiz').fill(note);
  }
  await page.getByRole('button', { name: 'Speichern' }).click();
  const dlg = page.getByRole('dialog', { name: 'Wert prüfen' });
  if (await dlg.isVisible().catch(() => false)) await dlg.getByRole('button', { name: 'Trotzdem speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();
}

async function exportSync(page: Page, dir: string): Promise<string> {
  await page.goto('./#/einstellungen');
  const download = page.waitForEvent('download');
  await page.locator('#sync').getByRole('button', { name: 'Eigene Sync-Datei speichern' }).click();
  const d = await download;
  const path = `${dir}/${d.suggestedFilename()}`;
  await d.saveAs(path);
  return path;
}

async function importSync(page: Page, path: string) {
  await page.goto('./#/einstellungen');
  await page.locator('#sync').getByLabel('Sync-Datei eines anderen Geräts einlesen …').setInputFiles(path);
  const dlg = page.getByRole('dialog', { name: 'Daten übernehmen?' });
  await expect(dlg).toBeVisible();
  const text = await dlg.innerText();
  await dlg.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.locator('.toast')).toContainText('Übernommen von');
  return text;
}

async function history(page: Page) {
  await page.goto('./#/verlauf');
  await page.waitForTimeout(200);
  const items = page.locator('.history > li');
  return (await items.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').replace(/Bearbeiten.*?Löschen.*?\d{4}/, '').trim());
}

test('von Hand: Laptop und Handy gleichen Werte und Löschungen ab', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'chromium', 'Zwei Geräte genügen in einem Projekt');
  await mkdir(info.outputDir, { recursive: true });
  const laptop = await newDevice(browser, baseURL!, 'Laptop');
  const handy = await newDevice(browser, baseURL!, 'Handy');

  await addValue(laptop, 2, '80,2', 'vom Laptop');
  await addValue(handy, 1, '80,0');

  // Handy liest den Laptop
  const fromLaptop = await exportSync(laptop, info.outputDir);
  expect(fromLaptop).toMatch(/lotlinie-sync-laptop-[0-9a-f]{8}\.json$/);
  expect(await importSync(handy, fromLaptop)).toContain('„Laptop“');
  // Laptop liest das Handy
  await importSync(laptop, await exportSync(handy, info.outputDir));
  expect(await history(laptop)).toEqual(await history(handy));
  expect((await history(laptop)).length).toBe(2);

  // Handy löscht einen Tag; Laptop übernimmt die Löschung
  await handy.goto('./#/verlauf');
  await handy.locator('.history > li').filter({ hasText: 'vom Laptop' }).getByRole('button', { name: /Löschen/ }).click();
  await expect(handy.locator('.history > li')).toHaveCount(1);
  const text = await importSync(laptop, await exportSync(handy, info.outputDir));
  expect(text).toContain('gelöscht');
  expect(await history(laptop)).toEqual(await history(handy));

  // Laptop sieht das Handy in der Geräteliste
  await laptop.goto('./#/einstellungen');
  await expect(laptop.locator('#sync')).toContainText('Andere Geräte');
  await expect(laptop.locator('#sync .list')).toContainText('Handy');
});

test('Sync-Ordner: eigene Datei schreiben, Datei des anderen Geräts einlesen', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'chromium', 'Zwei Geräte genügen in einem Projekt');
  await mkdir(info.outputDir, { recursive: true });
  const handy = await newDevice(browser, baseURL!, 'Handy');
  await addValue(handy, 0, '79,8', 'vom Handy');
  const handyFile = await exportSync(handy, info.outputDir);

  const laptop = await newDevice(browser, baseURL!, 'Laptop');
  await addValue(laptop, 1, '80,1');
  await laptop.goto('./#/einstellungen');
  const sync = laptop.locator('#sync');
  await sync.getByRole('button', { name: 'Sync-Ordner wählen …' }).click();
  await expect(sync.locator('.folder-name')).toHaveText('Sync');

  // Die eigene Datei liegt im Sync-Ordner
  const listSync = () =>
    laptop.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Sync', { create: true });
      const out: string[] = [];
      for await (const [n] of dir.entries()) if (!n.endsWith('.crswap')) out.push(n);
      return out.sort();
    });
  await expect.poll(listSync).toEqual([expect.stringMatching(/^lotlinie-sync-laptop-[0-9a-f]{8}\.json$/)]);

  // Datei des Handys in den Ordner legen (wie es Nextcloud tun würde) und abgleichen
  const content = await readFile(handyFile, 'utf8');
  await laptop.evaluate(async (text) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Sync', { create: true });
    const w = await (await dir.getFileHandle('lotlinie-sync-handy-test.json', { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }, content);
  await sync.getByRole('button', { name: 'Jetzt abgleichen' }).click();
  await expect(laptop.locator('.toast')).toContainText('Abgeglichen mit „Handy“: 2 neu') // Wert und Notiz;
  const h = await history(laptop);
  expect(h.join(' ')).toContain('vom Handy');
  expect(h).toHaveLength(2);

  // Backup-Ordner darf nicht der Sync-Ordner sein
  await laptop.goto('./#/einstellungen');
  await laptop.evaluate(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Sync', { create: true });
  });
  await laptop.locator('#speicherort').getByRole('button', { name: 'Ordner wählen …' }).click();
  await expect(laptop.locator('.toast')).toContainText('Das ist der Sync-Ordner');
  await expect(laptop.locator('#speicherort')).toContainText('Kein Ordner gewählt');
});

test('eine Sync-Datei wird im Backup-Import abgelehnt', async ({ page }, info) => {
  await mkdir(info.outputDir, { recursive: true });
  await page.goto('./#/einstellungen');
  const download = page.waitForEvent('download');
  await page.locator('#sync').getByRole('button', { name: 'Eigene Sync-Datei speichern' }).click();
  const d = await download;
  const path = `${info.outputDir}/${d.suggestedFilename()}`;
  await d.saveAs(path);
  await page.locator('#sicherung input[type=file]').setInputFiles(path);
  await expect(page.getByRole('alert')).toContainText('Das ist eine Sync-Datei, kein Backup');
});
