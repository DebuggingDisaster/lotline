import { APP } from '../../app.config';
import { store } from '../db';
import { device } from '../db/device';
import { buildBackup } from '../lib/backup';
import { buildCsv } from '../lib/csv-export';
import { today } from '../lib/date';
import { saveFile, shareOrSave } from './files';
import { folderSupported, writeToChosenFolder } from './folder.svelte';

export function exportFilename(kind: 'json' | 'encrypted' | 'csv'): string {
  const base = `${APP.id}-${today()}`;
  return kind === 'json' ? `${base}.json` : kind === 'csv' ? `${base}.csv` : `${base}.verschluesselt.json`;
}

/** Wo eine Datei gelandet ist. */
export interface SaveResult {
  /** Tatsächlicher Dateiname (bei Namensgleichheit mit "(2)" usw.). */
  name: string;
  /** Name des gewählten Ordners, oder null bei Download bzw. Teilen-Menü. */
  folder: string | null;
}

/**
 * Speichert einen Export: in den gewählten Ordner, wenn einer eingestellt und
 * "Exporte in den Ordner" an ist, sonst als Download bzw. über das Teilen-Menü.
 * Muss aus einem Klick heraus aufgerufen werden, damit der Browser die
 * Ordnerfreigabe erfragen darf. null = abgebrochen.
 */
export async function saveExport(
  content: string | Blob,
  filename: string,
  type: string,
  options: { preferShare?: boolean } = {},
): Promise<SaveResult | null> {
  const config = await device.autoBackup();
  if (folderSupported && config.dir && config.exportToFolder) {
    const name = await writeToChosenFolder(filename, content, { interactive: true, overwrite: false });
    if (name) return { name, folder: config.dirName };
    // Freigabe verweigert: wie ohne Ordner weiter.
  }
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const ok = options.preferShare ? await shareOrSave(blob, filename, type) : await saveFile(blob, filename, type);
  return ok ? { name: filename, folder: null } : null;
}

/** Rückmeldung für den Nutzer, z. B. "Backup gespeichert in „Backups“ als lotlinie-2026-12-29.json." */
export function savedMessage(what: string, r: SaveResult): string {
  return r.folder ? `${what} gespeichert in „${r.folder}“ als ${r.name}.` : `${what} erstellt: ${r.name}`;
}

export async function backupJson(): Promise<string> {
  return JSON.stringify(buildBackup(await store.snapshot()), null, 2);
}

export async function exportJson(): Promise<SaveResult | null> {
  const r = await saveExport(await backupJson(), exportFilename('json'), 'application/json');
  if (r) await markSaved(r);
  return r;
}

/**
 * Backup vermerken. Landete es im gewählten Ordner, zählt es auch als Ordner-Backup
 * (das automatische Backup wird dann erst nach dem nächsten Intervall fällig).
 */
export async function markSaved(r: SaveResult): Promise<void> {
  const now = Date.now();
  await store.markBackup(now);
  if (r.folder) await device.updateAutoBackup({ lastRunAt: now, lastError: null });
}

export async function exportCsv(): Promise<SaveResult | null> {
  const s = await store.snapshot();
  return saveExport(buildCsv(s.metrics, s.entries, s.days, s.tags), exportFilename('csv'), 'text/csv;charset=utf-8');
}
