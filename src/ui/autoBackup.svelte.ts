/**
 * Automatisches Backup im Browser.
 *
 * Zwei Betriebsarten:
 * - Ordner (Chromium am Desktop): Die App schreibt bei Fälligkeit selbst eine
 *   Datei in den gewählten Ordner. Der Browser merkt sich die Freigabe; nach
 *   einem Neustart des Browsers muss sie manchmal einmal bestätigt werden.
 * - Erinnerung (iPhone, Android, Firefox, Safari): Ein Ordner lässt sich dort
 *   nicht dauerhaft freigeben. Bei Fälligkeit erscheint ein Hinweis, ein Tipp
 *   speichert das Backup als Download bzw. über das Teilen-Menü.
 */
import { device, type AutoBackupConfig } from '../db/device';
import { store } from '../db';
import { autoBackupFilename, filesToDelete, isDue } from '../lib/autoBackup';
import { showToast } from './dialogs.svelte';
import { backupJson } from './exporting';

export const folderSupported = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

export const autoState = $state<{
  config: AutoBackupConfig | null;
  /** Ein Backup steht an (Änderungen und Intervall verstrichen). */
  due: boolean;
  /** Der Ordner ist gewählt, aber der Browser verlangt eine Bestätigung. */
  needsPermission: boolean;
  running: boolean;
}>({ config: null, due: false, needsPermission: false, running: false });

async function permission(dir: FileSystemDirectoryHandle, ask: boolean): Promise<PermissionState> {
  const opts = { mode: 'readwrite' as const };
  const current = (await dir.queryPermission?.(opts)) ?? 'granted';
  if (current === 'granted' || !ask) return current;
  return (await dir.requestPermission?.(opts)) ?? 'denied';
}

/** Lädt Einstellungen und Fälligkeit neu. */
export async function refreshAutoBackup(): Promise<void> {
  const [config, settings, lastChangeAt] = await Promise.all([device.autoBackup(), store.settings(), store.lastChangeAt()]);
  autoState.config = config;
  autoState.due = config.enabled && isDue({ lastChangeAt, lastBackupAt: settings.lastBackupAt, frequency: config.frequency, now: Date.now() });
  autoState.needsPermission = !!config.dir && (await permission(config.dir, false)) !== 'granted';
}

/**
 * Schreibt ein Backup in den gewählten Ordner und räumt alte automatische
 * Backups auf. `interactive` darf nur aus einem Klick heraus true sein, weil
 * der Browser die Freigabe sonst nicht erfragen kann.
 */
export async function writeToFolder(interactive: boolean): Promise<boolean> {
  const config = await device.autoBackup();
  if (!config.dir || autoState.running) return false;
  autoState.running = true;
  try {
    if ((await permission(config.dir, interactive)) !== 'granted') {
      autoState.needsPermission = true;
      return false;
    }
    const name = autoBackupFilename();
    const file = await config.dir.getFileHandle(name, { create: true });
    const writable = await file.createWritable();
    await writable.write(await backupJson());
    await writable.close();

    if (config.keep > 0) {
      const names: string[] = [];
      for await (const [entry, handle] of config.dir.entries()) if (handle.kind === 'file') names.push(entry);
      for (const old of filesToDelete(names, config.keep)) await config.dir.removeEntry(old);
    }
    const now = Date.now();
    await store.markBackup(now);
    await device.updateAutoBackup({ lastRunAt: now, lastError: null });
    return true;
  } catch (e) {
    const message =
      e instanceof DOMException && e.name === 'NotFoundError'
        ? 'Der Ordner wurde nicht gefunden. Bitte neu wählen.'
        : e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Der Zugriff auf den Ordner wurde verweigert.'
          : 'Das Backup konnte nicht geschrieben werden.';
    console.error(e);
    await device.updateAutoBackup({ lastError: message });
    return false;
  } finally {
    autoState.running = false;
    await refreshAutoBackup();
  }
}

/** Prüft, ob ein Backup fällig ist, und schreibt es ohne Rückfrage, wenn möglich. */
export async function runAutoBackupIfDue(): Promise<void> {
  await refreshAutoBackup();
  const c = autoState.config;
  if (!c?.enabled || !c.dir || !autoState.due || autoState.needsPermission) return;
  if (await writeToFolder(false)) showToast(`Automatisches Backup gespeichert in „${c.dirName}“.`, undefined, 4000);
}

/** Ordner wählen (nur aus einem Klick heraus aufrufen). */
export async function chooseFolder(): Promise<boolean> {
  if (!window.showDirectoryPicker) return false;
  let dir: FileSystemDirectoryHandle;
  try {
    dir = await window.showDirectoryPicker({ id: 'lotlinie-backup', mode: 'readwrite', startIn: 'documents' });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return false;
    throw e;
  }
  await device.updateAutoBackup({ dir, dirName: dir.name, lastError: null });
  await refreshAutoBackup();
  return true;
}

export async function forgetFolder(): Promise<void> {
  await device.updateAutoBackup({ dir: null, dirName: '', lastError: null });
  await refreshAutoBackup();
}

export async function updateAutoBackupConfig(changes: Partial<Omit<AutoBackupConfig, 'key'>>): Promise<void> {
  await device.updateAutoBackup(changes);
  await refreshAutoBackup();
}

let started = false;

/** Beim Start, regelmäßig und beim Zurückkehren zur App prüfen. */
export function startAutoBackup(): void {
  if (started) return;
  started = true;
  setTimeout(() => void runAutoBackupIfDue(), 2000);
  setInterval(() => void runAutoBackupIfDue(), 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void runAutoBackupIfDue();
  });
}
