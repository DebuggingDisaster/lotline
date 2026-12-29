import { expect, test, type Page } from '@playwright/test';

/**
 * Der echte Ordnerdialog lässt sich nicht automatisieren. Stattdessen liefert
 * showDirectoryPicker einen Ordner im privaten Dateisystem des Browsers (OPFS);
 * das sind echte Ordner-Handles mit derselben Schnittstelle.
 */
async function mockPicker(page: Page) {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle('Backups', { create: true });
    };
  });
}

async function listFolder(page: Page) {
  return page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Backups', { create: true });
    const names: string[] = [];
    for await (const [name, h] of dir.entries()) if (h.kind === 'file') names.push(name);
    const out: Record<string, string> = {};
    for (const n of names) {
      try {
        out[n] = await (await dir.getFileHandle(n)).getFile().then((f) => f.text());
      } catch (e) {
        out[n] = `FEHLER ${(e as Error).name}`;
      }
    }
    return out;
  });
}

async function addValue(page: Page, value: string) {
  await page.goto('./');
  await page.getByLabel('Gewicht (kg)').fill(value);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Angaben vorhanden')).toBeVisible();
}

test('Standard: wöchentlich, Hinweis mit Jetzt sichern ohne Ordner', async ({ page }) => {
  await addValue(page, '80');
  const hint = page.getByRole('complementary', { name: 'Hinweis zur Sicherung' });
  await expect(hint).toContainText('noch keine Sicherung');
  await page.goto('./#/einstellungen');
  const section = page.locator('#auto-backup');
  await expect(section.getByLabel('Regelmäßig sichern')).toBeChecked();
  await expect(section.getByRole('radio', { name: 'Wöchentlich' })).toBeChecked();

  await page.goto('./');
  const download = page.waitForEvent('download');
  await hint.getByRole('button', { name: 'Jetzt sichern' }).click();
  expect((await download).suggestedFilename()).toMatch(/^lotlinie-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(hint).toBeHidden();
});

test('Ordner wählen schreibt sofort ein Backup und räumt alte auf', async ({ page }) => {
  await mockPicker(page);
  await addValue(page, '80,4');
  // Alte automatische Backups und eine fremde Datei vorbereiten
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Backups', { create: true });
    for (const n of ['lotlinie-auto-2020-01-01.json', 'lotlinie-auto-2020-01-08.json', 'lotlinie-auto-2020-01-15.json', 'lotlinie-auto-2020-01-22.json', 'lotlinie-auto-2020-01-29.json', 'eigene-datei.txt']) {
      const w = await (await dir.getFileHandle(n, { create: true })).createWritable();
      await w.write('alt');
      await w.close();
    }
  });

  await page.goto('./#/einstellungen');
  const section = page.locator('#auto-backup');
  await section.getByRole('radio', { name: 'Täglich' }).check();
  await page.locator('#speicherort').getByRole('button', { name: 'Ordner wählen …' }).click();
  await expect(page.locator('.toast')).toContainText('Automatisches Backup gespeichert in „Backups“');
  await expect(section).toContainText('Ordner „Backups“');
  await expect(page.locator('#speicherort .folder-name')).toHaveText('Backups');

  await section.getByLabel('Aufbewahren').selectOption('5');
  await section.getByRole('button', { name: 'Jetzt sichern' }).click();
  // Warten, bis Schreiben und Aufräumen abgeschlossen sind.
  await expect
    .poll(async () => Object.keys(await listFolder(page)).filter((n) => n.startsWith('lotlinie-auto-')).sort(), { timeout: 10_000 })
    .toHaveLength(5);

  const files = await listFolder(page);
  const names = Object.keys(files).sort();
  expect(names).toContain('eigene-datei.txt');
  expect(names.filter((n) => n.startsWith('lotlinie-auto-'))).toHaveLength(5);
  expect(names).not.toContain('lotlinie-auto-2020-01-01.json');
  const today = names.find((n) => !n.startsWith('lotlinie-auto-2020') && n.startsWith('lotlinie-auto-'))!;
  expect(JSON.parse(files[today]!)).toMatchObject({ app: 'lotlinie', schemaVersion: 1 });
  expect(files[today]).toContain('80.4');

  // Kontrolle zeigt, was tatsächlich im Ordner liegt
  await page.goto('./#/einstellungen');
  await expect(page.locator('#auto-backup .check-line')).toContainText('liegen 5 automatische Backups, das neueste vom');

  // Kein Hinweis mehr auf der Startseite
  await page.goto('./');
  await expect(page.getByRole('complementary', { name: 'Hinweis zur Sicherung' })).toBeHidden();
});

test('ohne Ordner-Unterstützung: Erklärung statt Ordnerwahl', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });
  await page.goto('./#/einstellungen');
  const section = page.locator('#auto-backup');
  await expect(section).toContainText('erlaubt keinen festen Backup-Ordner');
  await expect(page.getByRole('button', { name: 'Ordner wählen …' })).toHaveCount(0);
  await section.getByRole('radio', { name: 'Monatlich' }).check();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const req = indexedDB.open('lotlinie-geraet');
        const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
        const get = db.transaction('config').objectStore('config').get('autoBackup');
        const v = await new Promise<{ frequency?: string } | undefined>((r) => (get.onsuccess = () => r(get.result)));
        db.close();
        return v?.frequency;
      }),
    )
    .toBe('monthly');
  await page.reload();
  await expect(page.locator('#auto-backup').getByRole('radio', { name: 'Monatlich' })).toBeChecked();
});

test('ausschalten: Hinweis erst nach 30 Tagen bzw. wenn noch nie gesichert', async ({ page }) => {
  await addValue(page, '80');
  await page.goto('./#/einstellungen');
  await page.locator('#auto-backup').getByLabel('Regelmäßig sichern').uncheck();
  await expect(page.locator('#auto-backup').getByRole('radio', { name: 'Wöchentlich' })).toHaveCount(0);
  await page.goto('./');
  await expect(page.getByRole('complementary', { name: 'Hinweis zur Sicherung' })).toContainText('noch keine Sicherung');
});

test('ein Download verschiebt das automatische Backup im Ordner nicht', async ({ page }) => {
  await mockPicker(page);
  await page.goto('./#/einstellungen');
  await page.locator('#speicherort').getByRole('button', { name: 'Ordner wählen …' }).click();
  await expect(page.locator('#speicherort .folder-name')).toHaveText('Backups');
  // Manuelle Exporte nicht in den Ordner, sondern als Download; warten, bis gespeichert
  await page.locator('#speicherort').getByLabel('Auch manuelle Exporte in diesen Ordner speichern').uncheck();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const req = indexedDB.open('lotlinie-geraet');
        const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
        const get = db.transaction('config').objectStore('config').get('autoBackup');
        const v = await new Promise<{ exportToFolder?: boolean } | undefined>((r) => (get.onsuccess = () => r(get.result)));
        db.close();
        return v?.exportToFolder;
      }),
    )
    .toBe(false);

  await addValue(page, '80');
  await page.goto('./#/einstellungen');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Backup exportieren (JSON)' }).click();
  await download;
  await expect(page.locator('#auto-backup .check-line')).toContainText('noch kein automatisches Backup');

  // Beim nächsten Start schreibt die App das fällige Ordner-Backup trotzdem.
  await page.reload();
  await expect
    .poll(async () => Object.keys(await listFolder(page)).some((n) => n.startsWith('lotlinie-auto-')), { timeout: 10_000 })
    .toBe(true);
  await page.goto('./#/einstellungen');
  await expect(page.locator('#auto-backup .check-line')).toContainText('liegt 1 automatisches Backup');
});
