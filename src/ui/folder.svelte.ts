/**
 * Gewählter Speicherort für Backups und Exporte (File System Access API).
 *
 * Nur Chromium am Desktop erlaubt, einen Ordner dauerhaft freizugeben. Der Browser
 * nennt aus Sicherheitsgründen nur den Ordnernamen, nie den vollständigen Pfad,
 * und ein getippter Pfad lässt sich nicht verwenden: Der Ordner wird deshalb
 * immer über den Ordnerdialog gewählt.
 */
import { device } from '../db/device';
import { uniqueName } from '../lib/filename';

export const folderSupported = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

export async function permission(dir: FileSystemDirectoryHandle, ask: boolean): Promise<PermissionState> {
  const opts = { mode: 'readwrite' as const };
  const current = (await dir.queryPermission?.(opts)) ?? 'granted';
  if (current === 'granted' || !ask) return current;
  return (await dir.requestPermission?.(opts)) ?? 'denied';
}

export async function listFiles(dir: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = [];
  for await (const [name, handle] of dir.entries()) if (handle.kind === 'file') names.push(name);
  return names;
}

/**
 * Ordnerdialog öffnen (nur aus einem Klick heraus). null = abgebrochen.
 * `id` lässt den Browser sich je Zweck den zuletzt gewählten Ort merken.
 */
export async function pickDirectory(id: 'lotlinie-backup' | 'lotlinie-sync'): Promise<FileSystemDirectoryHandle | null> {
  if (!window.showDirectoryPicker) return null;
  try {
    return await window.showDirectoryPicker({ id, mode: 'readwrite', startIn: 'documents' });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null;
    throw e;
  }
}

/** Fehler, wenn Backup- und Sync-Ordner derselbe Ordner wären. */
export class SameFolderError extends Error {
  override name = 'SameFolderError';
}

async function same(a: FileSystemDirectoryHandle | null, b: FileSystemDirectoryHandle): Promise<boolean> {
  return !!a && (await a.isSameEntry(b));
}

/** Backup-Ordner wählen und merken. false = abgebrochen. */
export async function chooseFolder(): Promise<boolean> {
  const dir = await pickDirectory('lotlinie-backup');
  if (!dir) return false;
  if (await same((await device.sync()).dir, dir)) {
    throw new SameFolderError('Das ist der Sync-Ordner. Backups bitte in einem eigenen Ordner speichern.');
  }
  await device.updateAutoBackup({ dir, dirName: dir.name, lastError: null });
  return true;
}

/** Sync-Ordner wählen und merken. false = abgebrochen. */
export async function chooseSyncFolder(): Promise<boolean> {
  const dir = await pickDirectory('lotlinie-sync');
  if (!dir) return false;
  if (await same((await device.autoBackup()).dir, dir)) {
    throw new SameFolderError('Das ist der Backup-Ordner. Für die Synchronisation bitte einen eigenen Ordner wählen.');
  }
  await device.updateSync({ dir, dirName: dir.name, lastError: null, seen: {}, lastWrittenHash: '' });
  return true;
}

export async function forgetFolder(): Promise<void> {
  await device.updateAutoBackup({ dir: null, dirName: '', lastError: null });
}

export interface WriteOptions {
  /** Aus einem Klick heraus: Der Browser darf nach der Freigabe fragen. */
  interactive: boolean;
  /** Vorhandene Datei gleichen Namens ersetzen; sonst wird "(2)" angehängt. */
  overwrite: boolean;
}

/**
 * Schreibt eine Datei in den gewählten Ordner. Liefert den tatsächlichen
 * Dateinamen, oder null, wenn kein Ordner gewählt ist oder die Freigabe fehlt.
 * Fehler beim Schreiben (Ordner gelöscht usw.) werden weitergereicht.
 */
export async function writeToChosenFolder(name: string, content: string | Blob, opts: WriteOptions): Promise<string | null> {
  return writeToFolder((await device.autoBackup()).dir, name, content, opts);
}

/** Wie writeToChosenFolder, für einen beliebigen Ordner (z. B. den Sync-Ordner). */
export async function writeToFolder(
  dir: FileSystemDirectoryHandle | null,
  name: string,
  content: string | Blob,
  opts: WriteOptions,
): Promise<string | null> {
  if (!dir) return null;
  if ((await permission(dir, opts.interactive)) !== 'granted') return null;
  const finalName = opts.overwrite ? name : uniqueName(name, new Set(await listFiles(dir)));
  const file = await dir.getFileHandle(finalName, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(content);
    await writable.close();
  } catch (e) {
    // Halb geschriebene Datei verwerfen; die Zieldatei bleibt unverändert.
    await writable.abort().catch(() => {});
    throw e;
  }
  return finalName;
}
